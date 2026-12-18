// Copied from the toys project (src/toys/paint-with-waves/tank.ts) by its tools/sync-site.mjs: change it there.
// The wave's state on the GPU and the passes that step it (tank.wgsl).
// The CPU's wave.ts is its twin: the same step, checked against it in
// gpu.check.ts.
import { shader } from "./shared/gpu";
import tankCode from "./tank.wgsl";
import { COURANT, MAX_SOURCES, phaseAt, type Source } from "./wave";

const PARAMS_BYTES = 48; // Params in tank.wgsl
const SLOT_BYTES = 256; // a dynamic offset must be a multiple of 256
const MAX_STEPS = 64; // steps a frame, at most: one slot each
const GROUP = 8; // the shader's workgroup size, each way
const SOURCE_BYTES = 32; // Source in tank.wgsl: a vec4f and a float, padded

/** The sources as the tank drives them: where they are, their height, their frequency. */
export interface TankDrive {
  sources: readonly Source[]; // at most MAX_SOURCES
  amplitude: number;
  omega: number; // radians a step
}

export interface Tank {
  readonly width: number;
  readonly height: number;
  /** The buffer that holds the heights now (it changes after each step). */
  readonly heights: GPUBuffer;
  /** The wave speed per cell, for the print to draw the walls. */
  readonly speed: GPUBuffer;
  /** Steps taken since the tank was made: the source's clock. */
  readonly steps: number;
  /** How strongly the sponge swallows waves, 0 to 1: at 0 the edges reflect. */
  absorb: number;
  spongeCells: number;
  /** Read at each encodeSteps, so a scene may move or re-time its sources between frames. */
  drive: TankDrive | null;
  /** Sets every height back to rest and the clock to 0. */
  clear(): void;
  /** Uploads a wave speed per cell (0 wall … 1 open water), width × height. */
  setSpeed(speed: Float32Array<ArrayBuffer>): void;
  /** Adds a strike before the next steps. One a frame: a later call replaces it. */
  strike(x: number, y: number, radius: number, strength: number): void;
  /**
   * Records `count` steps (at most 64, and the pending strike first) into the
   * encoder. Once a submit: its params are written to the queue now, so a
   * second call before the submit would overwrite the first one's.
   */
  encodeSteps(encoder: GPUCommandEncoder, count: number): void;
  /** The mean of the height squared per cell, for the Intensity print. */
  readonly energy: GPUBuffer;
  /**
   * Copies one cell's height and energy at the end of the encoder's work, if
   * no earlier probe is still being read. Call `afterSubmit` once it is sent.
   */
  probe(encoder: GPUCommandEncoder, x: number, y: number): void;
  /** Starts reading back a probe sent with the last submit. */
  afterSubmit(): void;
  /** The last probe read back: a frame or two old. */
  probed: { x: number; y: number; height: number; energy: number } | null;
  /** Copies the heights (or the energy) now back to the CPU: for checks, not for frames. */
  read(which?: "heights" | "energy"): Promise<Float32Array>;
  dispose(): void;
}

export async function createTank(
  device: GPUDevice,
  width: number,
  height: number,
): Promise<Tank> {
  const tankModule = await shader(device, tankCode, "tank");
  const layout = device.createBindGroupLayout({
    label: "tank",
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.COMPUTE,
        buffer: {
          type: "uniform",
          hasDynamicOffset: true,
          minBindingSize: PARAMS_BYTES,
        },
      },
      {
        binding: 1,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "storage" },
      },
      {
        binding: 2,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "storage" },
      },
      {
        binding: 3,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "read-only-storage" },
      },
      {
        binding: 4,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "read-only-storage" },
      },
      {
        binding: 5,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: "storage" },
      },
    ],
  });
  const pipelineLayout = device.createPipelineLayout({
    bindGroupLayouts: [layout],
  });
  const pipeline = (entryPoint: string): Promise<GPUComputePipeline> =>
    device.createComputePipelineAsync({
      label: entryPoint,
      layout: pipelineLayout,
      compute: { module: tankModule, entryPoint },
    });
  const [stepPipeline, strikePipeline] = await Promise.all([
    pipeline("stepWave"),
    pipeline("addStrike"),
  ]);

  const cells = width * height;
  const params = device.createBuffer({
    label: "tank params",
    size: SLOT_BYTES * MAX_STEPS,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const speed = device.createBuffer({
    label: "wave speed",
    size: cells * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(speed, 0, new Float32Array(cells).fill(1));
  const sourceBuffer = device.createBuffer({
    label: "sources",
    size: MAX_SOURCES * SOURCE_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const sourceValues = new Float32Array((MAX_SOURCES * SOURCE_BYTES) / 4);
  const fields = [0, 1].map((n) =>
    device.createBuffer({
      label: `heights ${n}`,
      size: cells * 4,
      usage:
        GPUBufferUsage.STORAGE |
        GPUBufferUsage.COPY_SRC |
        GPUBufferUsage.COPY_DST,
    }),
  ) as [GPUBuffer, GPUBuffer];
  // The mean of the height squared, per cell: the pattern's strength.
  const energy = device.createBuffer({
    label: "energy",
    size: cells * 4,
    usage:
      GPUBufferUsage.STORAGE |
      GPUBufferUsage.COPY_SRC |
      GPUBufferUsage.COPY_DST,
  });
  // The probe: one cell's height and energy, copied after the steps into a
  // small buffer the CPU maps when the GPU is done. Never waited on: the
  // answer lands a frame or two later, and a new probe waits until it has.
  const probeBuffer = device.createBuffer({
    label: "probe",
    size: 8,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  let probeState: "idle" | "copied" | "mapping" = "idle";
  let probeAt: [number, number] = [0, 0];
  // groups[k] reads fields[k] as now and writes fields[1 − k].
  const groups = [0, 1].map((k) =>
    device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: params, size: PARAMS_BYTES } },
        { binding: 1, resource: { buffer: fields[k]! } },
        { binding: 2, resource: { buffer: fields[1 - k]! } },
        { binding: 3, resource: { buffer: speed } },
        { binding: 4, resource: { buffer: sourceBuffer } },
        { binding: 5, resource: { buffer: energy } },
      ],
    }),
  );

  let current = 0; // which of the two fields holds the heights now
  let steps = 0;
  let pending: [number, number, number, number] | null = null;
  const values = new ArrayBuffer(SLOT_BYTES * MAX_STEPS);
  const u32 = new Uint32Array(values);
  const f32 = new Float32Array(values);
  const dispatchX = Math.ceil(width / GROUP);
  const dispatchY = Math.ceil(height / GROUP);

  const tank: Tank = {
    width,
    height,
    get heights() {
      return fields[current]!;
    },
    speed,
    get steps() {
      return steps;
    },
    absorb: 1,
    spongeCells: 24,
    drive: null,
    clear() {
      const zeros = new Float32Array(cells);
      device.queue.writeBuffer(fields[0], 0, zeros);
      device.queue.writeBuffer(fields[1], 0, zeros);
      device.queue.writeBuffer(energy, 0, zeros);
      steps = 0;
      pending = null;
    },
    setSpeed(values) {
      device.queue.writeBuffer(speed, 0, values);
    },
    strike(x, y, radius, strength) {
      pending = [x, y, radius, strength];
    },
    encodeSteps(encoder, count) {
      const n = Math.min(count, MAX_STEPS);
      const drive = tank.drive;
      if (drive) {
        if (drive.sources.length > MAX_SOURCES)
          throw new Error(`at most ${MAX_SOURCES} sources`);
        sourceValues.fill(0);
        drive.sources.forEach((source, k) =>
          sourceValues.set(
            [source.x, source.y, source.toX, source.toY, source.delay],
            (k * SOURCE_BYTES) / 4,
          ),
        );
        device.queue.writeBuffer(sourceBuffer, 0, sourceValues);
      }
      // One slot of params a step; only the drive's phase differs.
      for (let k = 0; k < Math.max(1, n); k += 1) {
        const at = (k * SLOT_BYTES) / 4;
        u32[at] = width;
        u32[at + 1] = height;
        f32[at + 2] = COURANT * COURANT;
        f32[at + 3] = tank.spongeCells;
        f32[at + 4] = tank.absorb;
        u32[at + 5] = drive ? drive.sources.length : 0;
        f32[at + 6] = drive?.amplitude ?? 0;
        f32[at + 7] = drive ? phaseAt(drive.omega, steps + k) : 0;
        f32.set(k === 0 && pending ? pending : [0, 0, 1, 0], at + 8);
      }
      device.queue.writeBuffer(
        params,
        0,
        values,
        0,
        Math.max(1, n) * SLOT_BYTES,
      );
      const pass = encoder.beginComputePass({ label: "steps" });
      if (pending) {
        pass.setPipeline(strikePipeline);
        pass.setBindGroup(0, groups[current]!, [0]);
        pass.dispatchWorkgroups(dispatchX, dispatchY);
        pending = null;
      }
      pass.setPipeline(stepPipeline);
      for (let k = 0; k < n; k += 1) {
        pass.setBindGroup(0, groups[current]!, [k * SLOT_BYTES]);
        pass.dispatchWorkgroups(dispatchX, dispatchY);
        current = 1 - current;
      }
      pass.end();
      steps += n;
    },
    probe(encoder, x, y) {
      if (probeState !== "idle") return;
      const cx = Math.min(width - 1, Math.max(0, Math.floor(x)));
      const cy = Math.min(height - 1, Math.max(0, Math.floor(y)));
      const at = (cy * width + cx) * 4;
      encoder.copyBufferToBuffer(fields[current]!, at, probeBuffer, 0, 4);
      encoder.copyBufferToBuffer(energy, at, probeBuffer, 4, 4);
      probeState = "copied";
      probeAt = [cx, cy];
    },
    probed: null,
    afterSubmit() {
      if (probeState !== "copied") return;
      probeState = "mapping";
      const [x, y] = probeAt;
      probeBuffer.mapAsync(GPUMapMode.READ).then(
        () => {
          const [h, e] = new Float32Array(probeBuffer.getMappedRange());
          probeBuffer.unmap();
          tank.probed = { x, y, height: h!, energy: e! };
          probeState = "idle";
        },
        () => (probeState = "idle"), // the tank was disposed meanwhile
      );
    },
    energy,
    async read(which = "heights") {
      const staging = device.createBuffer({
        label: "read back",
        size: cells * 4,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      const encoder = device.createCommandEncoder();
      const from = which === "energy" ? energy : fields[current]!;
      encoder.copyBufferToBuffer(from, 0, staging, 0, cells * 4);
      device.queue.submit([encoder.finish()]);
      await staging.mapAsync(GPUMapMode.READ);
      const out = new Float32Array(staging.getMappedRange().slice(0));
      staging.destroy();
      return out;
    },
    dispose() {
      params.destroy();
      speed.destroy();
      sourceBuffer.destroy();
      fields[0].destroy();
      fields[1].destroy();
      energy.destroy();
      probeBuffer.destroy();
    },
  };
  return tank;
}

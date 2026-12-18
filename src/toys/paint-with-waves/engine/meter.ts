// Copied from the toys project (src/toys/paint-with-waves/meter.ts) by its tools/sync-site.mjs: change it there.
// The targets' meter on the GPU (targets.wgsl): after a frame's steps, the
// mean energy in each target, copied into a small buffer the CPU maps when
// the GPU is done. Never waited on, as the probe isn't: `means` is a frame or
// two old, and a new measure waits until the last one has been read.
import { shader } from "./shared/gpu";
import { type CellTarget, MAX_TARGETS } from "./targets";
import meterCode from "./targets.wgsl";

const METER_BYTES = 16 + 16 * MAX_TARGETS; // Meter in targets.wgsl
const MEANS_BYTES = 4 * MAX_TARGETS;

export interface Meter {
  /** The targets to measure, in cells (at most four). */
  set(targets: readonly CellTarget[]): void;
  /**
   * Measures the energy as it stands at the end of the encoder's work, if the
   * last measure has been read; `tag` comes back with its means (the toy tags
   * each measure with the edit it measured).
   */
  encode(encoder: GPUCommandEncoder, tag?: number): void;
  /** Starts reading back a measure sent with the last submit. */
  afterSubmit(): void;
  /** The last means read back, one per target; null before the first. */
  readonly means: readonly number[] | null;
  /** The tag of the measure `means` came from. */
  readonly tag: number;
  /** The means now, waited on: for checks, not for frames. */
  read(): Promise<number[]>;
  dispose(): void;
}

export async function createMeter(
  device: GPUDevice,
  energy: GPUBuffer,
  width: number,
  height: number,
): Promise<Meter> {
  const meterModule = await shader(device, meterCode, "targets");
  const pipeline = await device.createComputePipelineAsync({
    label: "meter",
    layout: "auto",
    compute: { module: meterModule, entryPoint: "measure" },
  });
  const uniform = device.createBuffer({
    label: "meter",
    size: METER_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const out = device.createBuffer({
    label: "means",
    size: MEANS_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
  });
  const back = device.createBuffer({
    label: "means read back",
    size: MEANS_BYTES,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 1, resource: { buffer: energy } },
      { binding: 2, resource: { buffer: out } },
    ],
  });
  let count = 0;
  let state: "idle" | "copied" | "mapping" = "idle";
  let sentTag = 0;
  const meter: Meter = {
    set(targets) {
      if (targets.length > MAX_TARGETS)
        throw new Error(`at most ${MAX_TARGETS} targets`);
      count = targets.length;
      const values = new ArrayBuffer(METER_BYTES);
      new Uint32Array(values, 0, 4).set([width, height, count, 0]);
      const f32 = new Float32Array(values, 16);
      targets.forEach((t, k) => f32.set([t.x, t.y, t.r, 0], k * 4));
      device.queue.writeBuffer(uniform, 0, values);
    },
    encode(encoder, tag = 0) {
      if (count === 0 || state !== "idle") return;
      sentTag = tag;
      const pass = encoder.beginComputePass({ label: "meter" });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(count);
      pass.end();
      encoder.copyBufferToBuffer(out, 0, back, 0, MEANS_BYTES);
      state = "copied";
    },
    means: null,
    tag: 0,
    afterSubmit() {
      if (state !== "copied") return;
      state = "mapping";
      const n = count;
      const tag = sentTag;
      back.mapAsync(GPUMapMode.READ).then(
        () => {
          const all = new Float32Array(back.getMappedRange().slice(0));
          back.unmap();
          const got = meter as { means: number[] | null; tag: number };
          got.means = [...all.slice(0, n)];
          got.tag = tag;
          state = "idle";
        },
        () => (state = "idle"), // disposed meanwhile
      );
    },
    async read() {
      state = "idle";
      const encoder = device.createCommandEncoder();
      meter.encode(encoder);
      device.queue.submit([encoder.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      const all = new Float32Array(back.getMappedRange().slice(0));
      back.unmap();
      state = "idle";
      return [...all.slice(0, count)];
    },
    dispose() {
      uniform.destroy();
      out.destroy();
      back.destroy();
    },
  };
  return meter;
}

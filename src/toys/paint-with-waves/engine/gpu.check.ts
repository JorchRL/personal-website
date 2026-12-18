// Copied from the toys project (src/toys/paint-with-waves/gpu.check.ts) by its tools/sync-site.mjs: change it there.
// The GPU against its twin: the same strike, 200 steps on each, compared cell
// by cell. Run by the GPU test page (src/gpuTest/), which the smoke test opens.
import { createMeter } from "./meter";
import { createTank } from "./tank";
import { type CellTarget, meanEnergy } from "./targets";
import { bar, createField, omegaFor, phaseAt, pin, step, strike } from "./wave";

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

export async function checkTwin(device: GPUDevice): Promise<CheckResult> {
  const width = 97;
  const height = 61;
  const steps = 200;
  // A wall with a gap, the sponge on, a bar, a slanted bar, two pins with
  // delays, and a strike: every term of the step.
  const speed = new Float32Array(width * height).fill(1);
  for (let y = 0; y < height; y += 1)
    if (y < 25 || y > 32) speed[y * width + 48] = 0;
  const medium = { speed, spongeCells: 12, absorb: 0.8 };
  const drive = {
    sources: [
      bar(15, 0, 15, 61),
      pin(70, 20, 0.7),
      pin(70, 40.5, 2.1),
      bar(40, 8, 58, 30.5, 1.3), // slanted
    ],
    amplitude: 0.4,
    omega: omegaFor(20),
  };

  const field = createField(width, height);
  strike(field, 30.5, 22, 3, 1.6);
  for (let n = 0; n < steps; n += 1)
    step(field, {
      medium,
      drive: { ...drive, phase: phaseAt(drive.omega, n) },
    });

  const tank = await createTank(device, width, height);
  tank.setSpeed(speed);
  tank.spongeCells = medium.spongeCells;
  tank.absorb = 0.8;
  tank.drive = drive;
  tank.strike(30.5, 22, 3, 1.6);
  for (let done = 0; done < steps; done += 50) {
    const encoder = device.createCommandEncoder();
    tank.encodeSteps(encoder, 50);
    device.queue.submit([encoder.finish()]);
  }
  const gpu = await tank.read();
  const gpuEnergy = await tank.read("energy");
  // The probe: one cell read back the way the toy reads it.
  const encoder = device.createCommandEncoder();
  tank.probe(encoder, 70, 20);
  device.queue.submit([encoder.finish()]);
  tank.afterSubmit();
  for (let wait = 0; wait < 100 && !tank.probed; wait += 1)
    await new Promise((r) => setTimeout(r, 10));
  const probed = tank.probed;
  tank.dispose();
  const probeOk =
    probed !== null &&
    probed.height === gpu[20 * width + 70] &&
    probed.energy === gpuEnergy[20 * width + 70];

  let worst = 0;
  let peak = 0;
  let worstEnergy = 0;
  let peakEnergy = 0;
  for (let i = 0; i < gpu.length; i += 1) {
    worst = Math.max(worst, Math.abs(gpu[i]! - field.now[i]!));
    peak = Math.max(peak, Math.abs(field.now[i]!));
    worstEnergy = Math.max(
      worstEnergy,
      Math.abs(gpuEnergy[i]! - field.energy[i]!),
    );
    peakEnergy = Math.max(peakEnergy, field.energy[i]!);
  }
  // Float rounding only: the GPU may fuse a multiply and an add where the CPU
  // rounds twice, and its sin and exp are its own, so the two drift apart by
  // a few ulps a step, not more.
  const ok =
    peak > 0.01 &&
    worst < 1e-4 * Math.max(1, peak) &&
    peakEnergy > 1e-4 &&
    worstEnergy < 1e-4 * Math.max(1, peakEnergy) &&
    probeOk;
  return {
    name: "ripple tank: the GPU matches the CPU twin over 200 steps, with a wall, the sponge, a bar, a slanted bar and two delayed pins, with the running energy and a probe",
    ok,
    detail: `largest difference ${worst.toExponential(2)}, peak height ${peak.toFixed(3)}; energy ${worstEnergy.toExponential(2)} at a peak of ${peakEnergy.toFixed(4)}; probe ${probeOk ? "matches" : "differs"}`,
  };
}

/**
 * The targets' meter against its twin: the GPU's means over four circles
 * (one clipped by the plate's corner, one smaller than a cell's spacing)
 * against targets.ts's meanEnergy over the same energy, read back.
 */
export async function checkMeter(device: GPUDevice): Promise<CheckResult> {
  const width = 97;
  const height = 61;
  const tank = await createTank(device, width, height);
  tank.drive = {
    sources: [pin(30, 30), bar(70, 5, 80, 55, 0.3)],
    amplitude: 0.4,
    omega: omegaFor(20),
  };
  for (let done = 0; done < 300; done += 50) {
    const encoder = device.createCommandEncoder();
    tank.encodeSteps(encoder, 50);
    device.queue.submit([encoder.finish()]);
  }
  const energy = await tank.read("energy");
  const targets: CellTarget[] = [
    { x: 30, y: 30, r: 9.5 },
    { x: 2, y: 3, r: 12 },
    { x: 60.3, y: 40.7, r: 0.6 },
    { x: 75, y: 30, r: 20 },
  ];
  const meter = await createMeter(device, tank.energy, width, height);
  meter.set(targets);
  const gpu = await meter.read();
  meter.dispose();
  tank.dispose();
  const cpu = targets.map((t) => meanEnergy(energy, width, height, t));
  let worst = 0;
  for (let k = 0; k < cpu.length; k += 1)
    worst = Math.max(
      worst,
      Math.abs(gpu[k]! - cpu[k]!) / Math.max(1e-6, Math.abs(cpu[k]!)),
    );
  // Float sums in a different order: a few parts in ten million, not more.
  const ok = cpu.every((v) => v > 1e-5) && worst < 1e-4;
  return {
    name: "paint with waves: the targets' meter matches its CPU twin over four circles, one clipped by a corner and one of a single cell",
    ok,
    detail: `means ${cpu.map((v) => v.toExponential(2)).join(", ")}; largest relative difference ${worst.toExponential(2)}`,
  };
}

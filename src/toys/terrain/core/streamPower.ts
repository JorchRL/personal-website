// Stage 3b: hydraulic erosion on the grid, by the stream-power law, the
// model landscape-evolution codes use. Rivers cut down at a rate that grows
// with their drainage area A (how much water) and their slope S:
//
//   dh/dt = -K · A^m · S        (n = 1)
//
// plus hillslope diffusion, dh/dt = D ∇²h, which rounds hilltops and fills
// hollows. Each step: fill the pits (priority-flood with a small epsilon;
// the raise counts as deposition, sediment settling in lakes), route water by
// D8, accumulate drainage area, then solve the incision implicitly from the
// sea upward (Braun & Willett, 2013): a cell's new height depends on its
// receiver's new height, already known,
//
//   h_i ← (h_i + F · h_r) / (1 + F),   F = K · dt · A^m / distance
//
// which is stable at any time step. The model is detachment-limited: what a
// river cuts leaves the map; only diffusion and pit filling lay material down.

import { CELL, type Grid } from "./field";
import { accumulate, d8Receivers, priorityFlood, receiverDistance } from "./flow";

export type StreamParams = {
  /** Erodibility K, scaled for the display (K · dt per step, in m^(1-2m)). */
  k: number;
  /** The drainage-area exponent m (n is 1). */
  m: number;
  /** Hillslope diffusion D · dt, in m² per step. */
  diffusion: number;
  /** Time steps. */
  steps: number;
};

export const STREAM_DEFAULTS: StreamParams = {
  k: 0.02,
  m: 0.45,
  diffusion: 3,
  steps: 20,
};

export class StreamPowerEroder {
  readonly eroded: Grid;
  readonly deposited: Grid;
  done = 0;
  private before: Float32Array;

  constructor(
    readonly height: Grid,
    readonly n: number,
    readonly p: StreamParams,
  ) {
    this.eroded = new Float32Array(n * n);
    this.deposited = new Float32Array(n * n);
    this.before = new Float32Array(n * n);
  }

  get finished(): boolean {
    return this.done >= this.p.steps;
  }

  run(steps: number) {
    const end = Math.min(this.p.steps, this.done + steps);
    for (; this.done < end; this.done++) this.step();
  }

  private step() {
    const { height: h, n, p } = this;
    this.before.set(h);
    // 1. Fill pits, so every cell drains to the sea.
    const { filled, order } = priorityFlood(h, n, 0, 1e-3);
    for (let i = 0; i < h.length; i++) h[i] = filled[i];
    // 2. Route and accumulate drainage area (m²).
    const recv = d8Receivers(filled, n);
    const dist = receiverDistance(recv, n);
    const area = accumulate(recv, order);
    // 3. Implicit incision, downstream first.
    const cellArea = CELL * CELL;
    for (let k = 0; k < order.length; k++) {
      const i = order[k];
      const r = recv[i];
      if (r === i || h[i] <= 0) continue;
      const f = (p.k * Math.pow(area[i] * cellArea, p.m)) / (dist[i] * CELL);
      const next = (h[i] + f * h[r]) / (1 + f);
      // Never cut below the receiver (n = 1 keeps that anyway; float safety).
      h[i] = Math.max(next, h[r]);
    }
    // 4. Hillslope diffusion on land (explicit; D·dt/dx² stays under 1/4).
    const c = Math.min(0.24, p.diffusion / (CELL * CELL));
    const lap = new Float32Array(n * n);
    for (let y = 1; y < n - 1; y++) {
      for (let x = 1; x < n - 1; x++) {
        const i = y * n + x;
        lap[i] = h[i - 1] + h[i + 1] + h[i - n] + h[i + n] - 4 * h[i];
      }
    }
    for (let i = 0; i < h.length; i++) if (h[i] > 0) h[i] += c * lap[i];
    // 5. Book-keeping.
    for (let i = 0; i < h.length; i++) {
      const d = h[i] - this.before[i];
      if (d < 0) this.eroded[i] -= d;
      else this.deposited[i] += d;
    }
  }
}

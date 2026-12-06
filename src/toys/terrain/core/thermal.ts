// Stage 4: thermal erosion, or talus slippage (Musgrave, Kolb & Mace, 1989).
// Loose rock does not stay on a slope steeper than its angle of repose. Each
// pass, every cell compares itself with its 8 neighbours: where the drop to a
// neighbour is steeper than the talus angle, the cell sheds half of its
// largest excess times `rate`, shared among those lower neighbours in
// proportion to their excess. Moves are gathered first and applied together,
// so the order cells are visited in does not matter and material is conserved
// exactly (up to float rounding). Only cells above the sea shed material (the
// sea floor is left alone, which also saves most of the work); any cell can
// receive it.

import { CELL, type Grid } from "./field";

export type ThermalParams = {
  /** The angle of repose, in degrees. */
  talus: number;
  /** Passes over the grid. */
  iterations: number;
  /** Share of the excess moved per pass (0–1). */
  rate: number;
};

export const THERMAL_DEFAULTS: ThermalParams = {
  talus: 34,
  iterations: 30,
  rate: 0.5,
};

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];
const DIST = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

export class ThermalEroder {
  readonly eroded: Grid;
  readonly deposited: Grid;
  done = 0;
  private delta: Float32Array;

  constructor(
    readonly height: Grid,
    readonly n: number,
    readonly p: ThermalParams,
  ) {
    this.eroded = new Float32Array(n * n);
    this.deposited = new Float32Array(n * n);
    this.delta = new Float32Array(n * n);
  }

  get finished(): boolean {
    return this.done >= this.p.iterations;
  }

  run(passes: number) {
    const end = Math.min(this.p.iterations, this.done + passes);
    for (; this.done < end; this.done++) this.pass();
  }

  private pass() {
    const { height: h, n, p, delta } = this;
    const tan = Math.tan((p.talus * Math.PI) / 180);
    const excess = new Float32Array(8);
    delta.fill(0);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        if (h[i] <= 0) continue;
        let sum = 0;
        let most = 0;
        for (let k = 0; k < 8; k++) {
          const nx = x + DX[k];
          const ny = y + DY[k];
          excess[k] = 0;
          if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
          const drop = h[i] - h[ny * n + nx];
          const e = drop - tan * DIST[k] * CELL;
          if (e > 0) {
            excess[k] = e;
            sum += e;
            if (e > most) most = e;
          }
        }
        if (sum === 0) continue;
        const move = p.rate * most * 0.5;
        delta[i] -= move;
        for (let k = 0; k < 8; k++) {
          if (excess[k] === 0) continue;
          delta[(y + DY[k]) * n + x + DX[k]] += (move * excess[k]) / sum;
        }
      }
    }
    for (let i = 0; i < h.length; i++) {
      const d = delta[i];
      h[i] += d;
      if (d < 0) this.eroded[i] -= d;
      else this.deposited[i] += d;
    }
  }
}

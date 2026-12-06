// Stage 1: the base heightfield. One fractal of gradient noise per cell,
// sampled at the cell's centre in map coordinates, through the domain warp.
// Each octave's share is kept as its own layer, so the octaves can be shown
// one by one and added up in order. Values are unitless, about [-1, 1];
// stage 2 turns them into metres.

import { type Grid, N } from "./field";
import { type FractalParams, fractal, warpPoint } from "./noise";

export type BaseParams = FractalParams;

export const BASE_DEFAULTS: BaseParams = {
  kind: "ridged",
  octaves: 7,
  frequency: 2.4,
  gain: 0.45,
  lacunarity: 2.03,
  warp: 0.06,
};

export type BaseResult = {
  /** The fractal, about [-1, 1]. */
  height: Grid;
  /** Each octave's share: they add up to `height`. */
  octaves: Grid[];
};

export function baseField(p: BaseParams, seed: number, n = N): BaseResult {
  const height = new Float32Array(n * n);
  const octaves = Array.from({ length: p.octaves }, () => new Float32Array(n * n));
  const parts: number[] = [];
  const warpFrequency = Math.max(1, p.frequency * 0.6);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const [u, v] = warpPoint((x + 0.5) / n, (y + 0.5) / n, p.warp, warpFrequency, seed);
      const i = y * n + x;
      height[i] = fractal(u, v, p, seed, parts);
      for (let o = 0; o < parts.length; o++) octaves[o][i] = parts[o];
    }
  }
  return { height, octaves };
}

/** The sum of the first `k` octave layers: the field as it builds up. */
export function partialSum(octaves: Grid[], k: number): Grid {
  const out = new Float32Array(octaves[0]?.length ?? 0);
  for (let o = 0; o < Math.min(k, octaves.length); o++) {
    const layer = octaves[o];
    for (let i = 0; i < out.length; i++) out[i] += layer[i];
  }
  return out;
}

// Stage 2: continent shaping and the sea. The base fractal knows nothing of
// coasts, so it is mixed with a continent mask: high in the middle of the
// map, falling to deep water at its edges, its outline roughened by fBm so
// the coast is not a circle. Then the sea level is set by the share of the
// map that should be land (a percentile, so the coast is where that share
// ends), and heights are turned into metres: land is raised to a power
// (above 1, lowlands flatten and peaks sharpen), sea floor scaled to a depth.
// Sea level is 0 m from here on.

import { type Grid, N } from "./field";
import { fbm } from "./noise";

export type ShapeParams = {
  /** The continent's radius, in map half-widths. */
  radius: number;
  /** How much fBm bends the coast (0 = a round island). */
  coast: number;
  /** The share of the map above sea level. */
  land: number;
  /** The highest peak, in metres. */
  peak: number;
  /** Land heights are raised to this power. */
  exponent: number;
  /** How much the noise's relief counts against the mask's. */
  relief: number;
};

export const SHAPE_DEFAULTS: ShapeParams = {
  radius: 0.82,
  coast: 0.45,
  land: 0.42,
  peak: 1200,
  exponent: 1.35,
  relief: 0.8,
};

/** The deepest sea floor, metres below sea level. */
export const SEA_DEPTH = 320;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The continent mask in [0, 1]: 1 inland, 0 in the open sea and at the map's edge. */
export function continentMask(p: ShapeParams, seed: number, n = N): Grid {
  const mask = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      const dx = (u - 0.5) * 2;
      const dy = (v - 0.5) * 2;
      const d = Math.sqrt(dx * dx + dy * dy) / p.radius + p.coast * fbm(u, v, 2.5, 5, seed);
      // The map's own edge is always sea, whatever the radius.
      const edge = Math.min(u, v, 1 - u, 1 - v);
      mask[y * n + x] = (1 - smoothstep(0.45, 1.05, d)) * smoothstep(0.0, 0.08, edge);
    }
  }
  return mask;
}

/** The height below which `share` of the values lie. */
export function percentile(values: Grid, share: number): number {
  const sorted = Float32Array.from(values).sort();
  const i = Math.min(sorted.length - 1, Math.max(0, Math.floor(share * sorted.length)));
  return sorted[i];
}

export function shapeContinent(base: Grid, p: ShapeParams, seed: number, n = N): { height: Grid; mask: Grid } {
  const mask = continentMask(p, seed, n);
  const e = new Float32Array(n * n);
  for (let i = 0; i < e.length; i++) {
    e[i] = base[i] * p.relief + (mask[i] * 2 - 1) * (1.15 - p.relief);
  }
  const sea = percentile(e, 1 - p.land);
  let maxUp = 1e-6;
  let maxDown = 1e-6;
  for (let i = 0; i < e.length; i++) {
    e[i] -= sea;
    if (e[i] > maxUp) maxUp = e[i];
    if (-e[i] > maxDown) maxDown = -e[i];
  }
  const height = new Float32Array(n * n);
  for (let i = 0; i < e.length; i++) {
    const v = e[i];
    height[i] = v >= 0 ? p.peak * Math.pow(v / maxUp, p.exponent) : -SEA_DEPTH * Math.pow(-v / maxDown, 0.6);
  }
  return { height, mask };
}

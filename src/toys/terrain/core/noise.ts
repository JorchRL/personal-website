// Gradient noise and the fractals built from it (stage 1's tools).
//
// Gradient noise (Perlin's idea): put a random unit vector at every integer
// lattice point; the value at a point is the blend of each corner's vector
// dotted with the offset from that corner, blended with a quintic fade so the
// result has continuous first and second derivatives. It is zero at every
// lattice point and its largest magnitude is sqrt(2)/2, so it is scaled by
// sqrt(2) to fill [-1, 1].
//
// The random vector comes from an integer hash of the lattice point and the
// seed, picked from a table of 16 fixed directions: no permutation table, no
// Math.sin, so every engine gives the same numbers, and the same function is
// written in GLSL for the fine detail the shader adds (render/glsl.ts).
//
// A fractal sums octaves: each one's frequency is `lacunarity` times the
// last, its amplitude `gain` times the last. fBm adds the noise as it is;
// billow folds it (|n|), which rounds hills and creases valleys; ridged
// inverts the fold (1 - |n|, squared) and weights each octave by the one
// before, so detail gathers on the ridges. Domain warping (Quilez) offsets
// the point being sampled by another fractal first, which bends the shapes.

const S = 0.9238795325112867; // cos 22.5°
const C = 0.3826834323650898; // sin 22.5°
const R = 0.7071067811865476; // cos 45°
/** 16 unit vectors, every 22.5°. */
const GRAD_X = [1, S, R, C, 0, -C, -R, -S, -1, -S, -R, -C, 0, C, R, S];
const GRAD_Y = [0, C, R, S, 1, S, R, C, 0, -C, -R, -S, -1, -S, -R, -C];

/** A 32-bit hash of a lattice point and a seed. Written the same in GLSL. */
export function hash2(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ seed) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** 2D gradient noise in [-1, 1]. Zero at integer points; C2-continuous. */
export function gnoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const g00 = hash2(ix, iy, seed) & 15;
  const g10 = hash2(ix + 1, iy, seed) & 15;
  const g01 = hash2(ix, iy + 1, seed) & 15;
  const g11 = hash2(ix + 1, iy + 1, seed) & 15;
  const n00 = GRAD_X[g00] * fx + GRAD_Y[g00] * fy;
  const n10 = GRAD_X[g10] * (fx - 1) + GRAD_Y[g10] * fy;
  const n01 = GRAD_X[g01] * fx + GRAD_Y[g01] * (fy - 1);
  const n11 = GRAD_X[g11] * (fx - 1) + GRAD_Y[g11] * (fy - 1);
  const u = fade(fx);
  const v = fade(fy);
  const a = n00 + (n10 - n00) * u;
  const b = n01 + (n11 - n01) * u;
  return (a + (b - a) * v) * 1.4142135623730951;
}

export type NoiseKind = "fbm" | "ridged" | "billow";

export type FractalParams = {
  kind: NoiseKind;
  /** How many octaves (1–10). */
  octaves: number;
  /** Cycles of the first octave across the map. */
  frequency: number;
  /** Each octave's amplitude relative to the last (persistence). */
  gain: number;
  /** Each octave's frequency relative to the last. */
  lacunarity: number;
  /** How far the domain warp pushes, in map widths (0 = no warp). */
  warp: number;
};

/**
 * Each octave is rotated by the 3-4-5 angle (cos 0.8, sin 0.6, exact in
 * binary-safe decimals), so the octaves' lattices never line up.
 */
function rotate(x: number, y: number): [number, number] {
  return [0.8 * x - 0.6 * y, 0.6 * x + 0.8 * y];
}

/**
 * A fractal at map coordinates (u, v in [0, 1]). Returns the sum divided by
 * the sum of amplitudes, so it stays in [-1, 1]. If `parts` is given, each
 * octave's share of the result is written into it (they add up to the result).
 */
export function fractal(u: number, v: number, p: FractalParams, seed: number, parts?: number[]): number {
  let x = u * p.frequency;
  let y = v * p.frequency;
  let amp = 1;
  let norm = 0;
  let sum = 0;
  let weight = 1;
  const contributions: number[] | null = parts ? [] : null;
  for (let o = 0; o < p.octaves; o++) {
    const n = gnoise(x, y, (seed + Math.imul(o, 0x9e3779b9)) >>> 0);
    let c: number;
    if (p.kind === "fbm") c = n;
    else if (p.kind === "billow") c = 2 * Math.abs(n) - 1;
    else {
      // Ridged multifractal: a sharp crest where the noise crosses zero,
      // weighted by the octave before (detail only where there is a ridge).
      let r = 1 - Math.abs(n);
      r *= r;
      const w = weight;
      weight = Math.min(1, Math.max(0, r * 1.6));
      c = 2 * r * w - 1;
    }
    sum += amp * c;
    norm += amp;
    contributions?.push(amp * c);
    amp *= p.gain;
    [x, y] = rotate(x * p.lacunarity, y * p.lacunarity);
    x += 17.31;
    y += 9.73;
  }
  if (parts && contributions) {
    parts.length = 0;
    for (const c of contributions) parts.push(c / norm);
  }
  return sum / norm;
}

/** Plain fBm, for the warp and the continent's coast. */
export function fbm(u: number, v: number, frequency: number, octaves: number, seed: number): number {
  return fractal(u, v, { kind: "fbm", octaves, frequency, gain: 0.5, lacunarity: 2, warp: 0 }, seed);
}

/**
 * Domain warp: the point moved by two fBm fields (one per axis), so the
 * fractal is sampled along bent lines. Returns the moved point.
 */
export function warpPoint(u: number, v: number, amount: number, frequency: number, seed: number): [number, number] {
  if (amount === 0) return [u, v];
  const qx = fbm(u, v, frequency, 4, seed ^ 0x1234567);
  const qy = fbm(u + 0.31, v + 0.77, frequency, 4, seed ^ 0x7654321);
  return [u + amount * qx, v + amount * qy];
}

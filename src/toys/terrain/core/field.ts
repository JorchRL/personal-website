// The heightfield: a square grid of N × N heights in metres, one per cell,
// stored row by row (index = y * N + x). The world is N cells across, each
// CELL metres wide. Helpers read it bilinearly, take its gradient and slope,
// and hash it (the determinism tests compare hashes).

/** Cells along a side. */
export const N = 512;
/** Metres per cell: the island is N × CELL = 10.24 km across. */
export const CELL = 20;
/** The world's side in metres. */
export const WORLD = N * CELL;

export type Grid = Float32Array;

export function makeGrid(n = N): Grid {
  return new Float32Array(n * n);
}

/** Bilinear height at a fractional cell position (x, y in cells), clamped to the grid. */
export function sampleBilinear(h: Grid, n: number, x: number, y: number): number {
  x = Math.min(Math.max(x, 0), n - 1.000001);
  y = Math.min(Math.max(y, 0), n - 1.000001);
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const i = iy * n + ix;
  const a = h[i];
  const b = h[i + 1];
  const c = h[i + n];
  const d = h[i + n + 1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

/** Slope as rise over run (tan of the angle), from central differences, per cell. */
export function slopeMap(h: Grid, n: number, cell = CELL): Grid {
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const ym = Math.max(y - 1, 0);
    const yp = Math.min(y + 1, n - 1);
    for (let x = 0; x < n; x++) {
      const xm = Math.max(x - 1, 0);
      const xp = Math.min(x + 1, n - 1);
      const dx = (h[y * n + xp] - h[y * n + xm]) / ((xp - xm) * cell);
      const dy = (h[yp * n + x] - h[ym * n + x]) / ((yp - ym) * cell);
      out[y * n + x] = Math.sqrt(dx * dx + dy * dy);
    }
  }
  return out;
}

export function minMax(h: Grid): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < h.length; i++) {
    const v = h[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

/** Sum in double precision (for the conservation checks). */
export function total(h: Grid): number {
  let s = 0;
  for (let i = 0; i < h.length; i++) s += h[i];
  return s;
}

/** FNV-1a over the grid's bytes, as 8 hex digits: equal worlds hash equal. */
export function hashGrid(h: Grid): string {
  const bytes = new Uint8Array(h.buffer, h.byteOffset, h.byteLength);
  let x = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    x ^= bytes[i];
    x = Math.imul(x, 0x01000193);
  }
  return (x >>> 0).toString(16).padStart(8, "0");
}

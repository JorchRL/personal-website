// Where water goes: the tools stages 3 (stream power) and 5 (water) share.
//
// Priority-flood (Barnes, Lehman & Mulla, 2014): start from every cell that
// drains already (the sea, the map's edge), keep a queue ordered by height,
// and grow inward, always from the lowest cell reached so far. A neighbour
// lower than the cell that reached it sits in a pit; it is raised to that
// cell's level (plus `epsilon`). With epsilon 0 the result is the surface
// with every pit filled flat, which is where lakes are; with a small epsilon
// every cell is strictly higher than the one that reached it, so water can
// always run downhill to the sea, across the lakes.
//
// D8 flow: each cell sends its water to the one of its 8 neighbours with the
// steepest drop. Visiting cells from the highest down, each adds what it has
// collected to its receiver: that is the flow accumulation, the number of
// cells upstream of each cell (its drainage area, in cells).

import { type Grid } from "./field";

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];
const DIST = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

/** A binary min-heap of cell indices keyed by height. Ties pop in the order they were pushed. */
class HeightQueue {
  private keys: Float64Array;
  private cells: Int32Array;
  private ages: Float64Array;
  private size = 0;
  private age = 0;
  constructor(capacity: number) {
    this.keys = new Float64Array(capacity);
    this.cells = new Int32Array(capacity);
    this.ages = new Float64Array(capacity);
  }
  get length() {
    return this.size;
  }
  private less(a: number, b: number) {
    return this.keys[a] < this.keys[b] || (this.keys[a] === this.keys[b] && this.ages[a] < this.ages[b]);
  }
  private swap(a: number, b: number) {
    const k = this.keys[a];
    this.keys[a] = this.keys[b];
    this.keys[b] = k;
    const c = this.cells[a];
    this.cells[a] = this.cells[b];
    this.cells[b] = c;
    const g = this.ages[a];
    this.ages[a] = this.ages[b];
    this.ages[b] = g;
  }
  push(cell: number, key: number) {
    let i = this.size++;
    this.keys[i] = key;
    this.cells[i] = cell;
    this.ages[i] = this.age++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }
  pop(): number {
    const top = this.cells[0];
    this.size--;
    if (this.size > 0) {
      this.keys[0] = this.keys[this.size];
      this.cells[0] = this.cells[this.size];
      this.ages[0] = this.ages[this.size];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.size && this.less(l, m)) m = l;
        if (r < this.size && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
}

export type Flood = {
  /** The surface with every pit filled (raised by epsilon per step if epsilon > 0). */
  filled: Float64Array;
  /** Cells in the order the flood reached them: lowest first, so every cell comes after the one it drains to. */
  order: Int32Array;
};

/**
 * Fills the pits of `h` (n × n). Cells at or below `sea`, and the map's edge,
 * are outlets: they keep their height and the flood starts from them.
 */
export function priorityFlood(h: Grid, n: number, sea: number, epsilon: number): Flood {
  const filled = new Float64Array(n * n);
  const order = new Int32Array(n * n);
  const seen = new Uint8Array(n * n);
  const queue = new HeightQueue(n * n);
  let count = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (h[i] <= sea || x === 0 || y === 0 || x === n - 1 || y === n - 1) {
        filled[i] = h[i];
        seen[i] = 1;
        queue.push(i, h[i]);
      }
    }
  }
  while (queue.length) {
    const c = queue.pop();
    order[count++] = c;
    const cx = c % n;
    const cy = (c - cx) / n;
    for (let k = 0; k < 8; k++) {
      const x = cx + DX[k];
      const y = cy + DY[k];
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const j = y * n + x;
      if (seen[j]) continue;
      seen[j] = 1;
      filled[j] = Math.max(h[j], filled[c] + epsilon * DIST[k]);
      queue.push(j, filled[j]);
    }
  }
  return { filled, order };
}

/** Each cell's D8 receiver on surface `s`: the neighbour with the steepest drop, or itself if none is lower. */
export function d8Receivers(s: ArrayLike<number>, n: number): Int32Array {
  const recv = new Int32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      let best = i;
      let steepest = 0;
      for (let k = 0; k < 8; k++) {
        const nx = x + DX[k];
        const ny = y + DY[k];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const j = ny * n + nx;
        const drop = (s[i] - s[j]) / DIST[k];
        if (drop > steepest) {
          steepest = drop;
          best = j;
        }
      }
      recv[i] = best;
    }
  }
  return recv;
}

/** Distance from a cell to its receiver, in cells (1 or √2; 0 for an outlet). */
export function receiverDistance(recv: Int32Array, n: number): Float32Array {
  const out = new Float32Array(recv.length);
  for (let i = 0; i < recv.length; i++) {
    const j = recv[i];
    if (j === i) continue;
    out[i] = (i % n === j % n || Math.floor(i / n) === Math.floor(j / n)) ? 1 : Math.SQRT2;
  }
  return out;
}

/**
 * Flow accumulation: every cell starts with `rain` (1 per cell by default)
 * and passes all it has to its receiver. `order` lists cells downstream
 * first; walking it backwards visits every cell before its receiver.
 */
export function accumulate(recv: Int32Array, order: Int32Array, rain?: ArrayLike<number>): Float32Array {
  const a = new Float32Array(recv.length);
  for (let i = 0; i < a.length; i++) a[i] = rain ? rain[i] : 1;
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    const j = recv[i];
    if (j !== i) a[j] += a[i];
  }
  return a;
}

/** Cells sorted by height, lowest first: a downstream-first order for any receivers on `s`. */
export function orderByHeight(s: ArrayLike<number>): Int32Array {
  const idx = new Int32Array(s.length);
  for (let i = 0; i < idx.length; i++) idx[i] = i;
  return idx.sort((a, b) => s[a] - s[b] || a - b);
}

/**
 * Distance in metres from every cell to the nearest cell where `source` is
 * set: a two-pass chamfer transform with steps of 1 and √2 cells (within
 * about 8% of the true Euclidean distance).
 */
export function distanceTo(source: Uint8Array, n: number, cell: number): Float32Array {
  const d = new Float32Array(n * n);
  const far = 1e9;
  for (let i = 0; i < d.length; i++) d[i] = source[i] ? 0 : far;
  const a = cell;
  const b = cell * Math.SQRT2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + a);
      if (y > 0) {
        v = Math.min(v, d[i - n] + a);
        if (x > 0) v = Math.min(v, d[i - n - 1] + b);
        if (x < n - 1) v = Math.min(v, d[i - n + 1] + b);
      }
      d[i] = v;
    }
  }
  for (let y = n - 1; y >= 0; y--) {
    for (let x = n - 1; x >= 0; x--) {
      const i = y * n + x;
      let v = d[i];
      if (x < n - 1) v = Math.min(v, d[i + 1] + a);
      if (y < n - 1) {
        v = Math.min(v, d[i + n] + a);
        if (x < n - 1) v = Math.min(v, d[i + n + 1] + b);
        if (x > 0) v = Math.min(v, d[i + n - 1] + b);
      }
      d[i] = v;
    }
  }
  return d;
}

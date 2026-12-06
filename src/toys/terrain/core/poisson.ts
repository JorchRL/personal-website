// Poisson-disc sampling (Bridson, 2007): points spread at random but never
// closer than `radius`, which looks natural where a grid looks planted and
// pure randomness clumps. A background grid with cells of radius/√2 holds at
// most one point each, so checking a candidate means looking at the 5 × 5
// cells around it. From each point on an "active" list, up to `tries`
// candidates are drawn in the ring between r and 2r; the first one far
// enough from every point is kept and becomes active; a point that yields
// none retires. With `wrap`, distances are measured around the edges, so the
// pattern tiles seamlessly (the grass patch repeats this way).

import { Rng } from "./rng";

export function poissonDisc(
  width: number,
  height: number,
  radius: number,
  rng: Rng,
  options: { tries?: number; wrap?: boolean; limit?: number } = {},
): Float32Array {
  const tries = options.tries ?? 24;
  const wrap = options.wrap ?? false;
  const limit = options.limit ?? Infinity;
  const size = radius / Math.SQRT2;
  const cols = Math.max(1, Math.ceil(width / size));
  const rows = Math.max(1, Math.ceil(height / size));
  const cw = width / cols;
  const ch = height / rows;
  const grid = new Int32Array(cols * rows).fill(-1);
  const xs: number[] = [];
  const ys: number[] = [];
  const active: number[] = [];
  const r2 = radius * radius;

  const fits = (x: number, y: number) => {
    const gx = Math.min(cols - 1, Math.floor(x / cw));
    const gy = Math.min(rows - 1, Math.floor(y / ch));
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        let cx = gx + ox;
        let cy = gy + oy;
        if (wrap) {
          cx = (cx + cols) % cols;
          cy = (cy + rows) % rows;
        } else if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue;
        const k = grid[cy * cols + cx];
        if (k < 0) continue;
        let dx = Math.abs(xs[k] - x);
        let dy = Math.abs(ys[k] - y);
        if (wrap) {
          dx = Math.min(dx, width - dx);
          dy = Math.min(dy, height - dy);
        }
        if (dx * dx + dy * dy < r2) return false;
      }
    }
    return true;
  };
  const add = (x: number, y: number) => {
    const k = xs.length;
    xs.push(x);
    ys.push(y);
    active.push(k);
    grid[Math.min(rows - 1, Math.floor(y / ch)) * cols + Math.min(cols - 1, Math.floor(x / cw))] = k;
  };

  add(rng.next() * width, rng.next() * height);
  while (active.length && xs.length < limit) {
    const a = rng.int(active.length);
    const k = active[a];
    let found = false;
    for (let t = 0; t < tries; t++) {
      // A point in the ring r..2r, by rejection from the square around it.
      let dx = 0;
      let dy = 0;
      let d2 = 0;
      do {
        dx = (rng.next() * 2 - 1) * 2 * radius;
        dy = (rng.next() * 2 - 1) * 2 * radius;
        d2 = dx * dx + dy * dy;
      } while (d2 < r2 || d2 > 4 * r2);
      let x = xs[k] + dx;
      let y = ys[k] + dy;
      if (wrap) {
        x = (x + width) % width;
        y = (y + height) % height;
      } else if (x < 0 || y < 0 || x >= width || y >= height) continue;
      if (fits(x, y)) {
        add(x, y);
        found = true;
        break;
      }
    }
    if (!found) {
      active[a] = active[active.length - 1];
      active.pop();
    }
  }
  const out = new Float32Array(xs.length * 2);
  for (let i = 0; i < xs.length; i++) {
    out[2 * i] = xs[i];
    out[2 * i + 1] = ys[i];
  }
  return out;
}

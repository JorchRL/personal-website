// Stage 3a: hydraulic erosion by droplets (after Hans Theobald Beyer, 2015).
//
// A droplet lands at a random spot on land and runs downhill for up to
// `lifetime` steps of one cell. At each step it reads the height and
// gradient under it (bilinear), turns toward the downhill direction (keeping
// `inertia` of its old heading), moves, and compares heights. Its capacity
// for sediment grows with how far it dropped, its speed and its water:
//
//   capacity = max(drop · speed · water · K, minimum)
//
// Carrying more than that (or going uphill) it deposits at the cell it left;
// carrying less, it erodes, from a round brush of cells around that spot, so
// it cuts channels rather than single-cell pits, and never more than the drop
// itself (so it never digs below where it is going). Then it speeds up by
// the drop (speed² += drop · gravity; a sign many versions get backwards) and
// loses some water. Under the sea its capacity is zero, so it drops its load
// at the river mouth. At the end of its life it lays down what it still
// carries, so sediment is conserved: everything eroded is deposited somewhere
// on the map, except what a droplet carries off its edge (`exported`).
//
// Heights are in metres; the droplet works in units of `UNIT` metres, the
// scale its constants were tuned at.

import { type Grid } from "./field";
import { Rng } from "./rng";

export type DropletParams = {
  /** Droplets in total. */
  droplets: number;
  /** How much of its heading a droplet keeps each step (0–1). */
  inertia: number;
  /** Sediment capacity factor K. */
  capacity: number;
  /** Share of the free capacity eroded per step. */
  erode: number;
  /** Share of the excess sediment deposited per step. */
  deposit: number;
  /** Share of water lost per step. */
  evaporate: number;
  gravity: number;
  /** Most steps a droplet takes. */
  lifetime: number;
  /** The erosion brush's radius, in cells. */
  radius: number;
};

export const DROPLET_DEFAULTS: DropletParams = {
  droplets: 200_000,
  inertia: 0.05,
  capacity: 1,
  erode: 0.2,
  deposit: 0.1,
  evaporate: 0.02,
  gravity: 4,
  lifetime: 40,
  radius: 2.5,
};

/** The droplet's height unit, in metres. */
export const UNIT = 100;
const MIN_CAPACITY = 0.002;

type Brush = { dx: Int32Array; dy: Int32Array; w: Float32Array };

/** Cells within `radius`, weighted by (radius - distance), the weights summing to 1. */
export function makeBrush(radius: number): Brush {
  const dx: number[] = [];
  const dy: number[] = [];
  const w: number[] = [];
  const r = Math.ceil(radius);
  let sum = 0;
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d < radius) {
        dx.push(x);
        dy.push(y);
        w.push(radius - d);
        sum += radius - d;
      }
    }
  }
  return { dx: Int32Array.from(dx), dy: Int32Array.from(dy), w: Float32Array.from(w.map((v) => v / sum)) };
}

export class DropletEroder {
  /** Metres taken from each cell so far. */
  readonly eroded: Grid;
  /** Metres laid on each cell so far. */
  readonly deposited: Grid;
  /** Metres·cells carried off the map's edge so far. */
  exported = 0;
  /** Droplets run so far. */
  done = 0;
  private rng: Rng;
  private brush: Brush;

  constructor(
    /** Changed in place. */
    readonly height: Grid,
    readonly n: number,
    readonly p: DropletParams,
    seed: number,
  ) {
    this.eroded = new Float32Array(n * n);
    this.deposited = new Float32Array(n * n);
    this.rng = new Rng(seed);
    this.brush = makeBrush(p.radius);
  }

  get finished(): boolean {
    return this.done >= this.p.droplets;
  }

  /** Runs up to `count` more droplets. */
  run(count: number) {
    const end = Math.min(this.p.droplets, this.done + count);
    for (; this.done < end; this.done++) this.droplet();
  }

  private droplet() {
    const { height: h, n, p, rng } = this;
    // Land on land, if a few tries find it.
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 8; tries++) {
      x = rng.range(1, n - 2);
      y = rng.range(1, n - 2);
      if (h[Math.floor(y) * n + Math.floor(x)] > 0) break;
    }
    let dirX = 0;
    let dirY = 0;
    let speed = 1;
    let water = 1;
    let sediment = 0;

    for (let step = 0; step < p.lifetime; step++) {
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      const fx = x - cx;
      const fy = y - cy;
      const i = cy * n + cx;
      const a = h[i] / UNIT;
      const b = h[i + 1] / UNIT;
      const c = h[i + n] / UNIT;
      const d = h[i + n + 1] / UNIT;
      const here = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
      const gx = (b - a) * (1 - fy) + (d - c) * fy;
      const gy = (c - a) * (1 - fx) + (d - b) * fx;

      dirX = dirX * p.inertia - gx * (1 - p.inertia);
      dirY = dirY * p.inertia - gy * (1 - p.inertia);
      const len = Math.sqrt(dirX * dirX + dirY * dirY);
      if (len < 1e-12) {
        // Flat: pick a direction at random.
        dirX = rng.next() - 0.5;
        dirY = rng.next() - 0.5;
        const l = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
        dirX /= l;
        dirY /= l;
      } else {
        dirX /= len;
        dirY /= len;
      }
      const nx = x + dirX;
      const ny = y + dirY;
      if (nx < 0 || ny < 0 || nx >= n - 1 || ny >= n - 1) {
        this.exported += sediment * UNIT;
        return;
      }
      const there = this.heightAt(nx, ny);
      const drop = here - there; // positive downhill
      let capacity = Math.max(drop * speed * water * p.capacity, MIN_CAPACITY);
      if (there < 0) capacity = 0; // under the sea: everything settles

      if (sediment > capacity || drop < 0) {
        const amount = drop < 0 ? Math.min(-drop, sediment) : (sediment - capacity) * p.deposit;
        sediment -= amount;
        this.depositAt(i, fx, fy, amount * UNIT);
      } else {
        const want = Math.min((capacity - sediment) * p.erode, drop) * UNIT;
        sediment += this.erodeAt(cx, cy, want) / UNIT;
      }

      speed = Math.sqrt(Math.max(0, speed * speed + drop * p.gravity));
      water *= 1 - p.evaporate;
      x = nx;
      y = ny;
    }
    // Its life is over: lay down what it still carries, where it stopped.
    if (sediment > 0) this.spread(x, y, sediment * UNIT);
  }

  private heightAt(x: number, y: number): number {
    const { height: h, n } = this;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const fx = x - cx;
    const fy = y - cy;
    const i = cy * n + cx;
    return ((h[i] * (1 - fx) + h[i + 1] * fx) * (1 - fy) + (h[i + n] * (1 - fx) + h[i + n + 1] * fx) * fy) / UNIT;
  }

  /** Lays `amount` metres·cells on the four corners of the cell, bilinearly. */
  private depositAt(i: number, fx: number, fy: number, amount: number) {
    const { height: h, deposited: dep, n } = this;
    const w00 = amount * (1 - fx) * (1 - fy);
    const w10 = amount * fx * (1 - fy);
    const w01 = amount * (1 - fx) * fy;
    const w11 = amount * fx * fy;
    h[i] += w00;
    h[i + 1] += w10;
    h[i + n] += w01;
    h[i + n + 1] += w11;
    dep[i] += w00;
    dep[i + 1] += w10;
    dep[i + n] += w01;
    dep[i + n + 1] += w11;
  }

  /** Takes up to `amount` metres·cells from the brush around (cx, cy); returns what it took. */
  private erodeAt(cx: number, cy: number, amount: number): number {
    const { height: h, eroded, n, brush } = this;
    let taken = 0;
    for (let k = 0; k < brush.w.length; k++) {
      const x = cx + brush.dx[k];
      const y = cy + brush.dy[k];
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const j = y * n + x;
      const t = amount * brush.w[k];
      h[j] -= t;
      eroded[j] += t;
      taken += t;
    }
    return taken;
  }

  /** Lays `amount` over the brush around (x, y) (a droplet's last load, spread so it leaves no spike). */
  private spread(x: number, y: number, amount: number) {
    const { height: h, deposited: dep, n, brush } = this;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let inside = 0;
    for (let k = 0; k < brush.w.length; k++) {
      const bx = cx + brush.dx[k];
      const by = cy + brush.dy[k];
      if (bx >= 0 && by >= 0 && bx < n && by < n) inside += brush.w[k];
    }
    for (let k = 0; k < brush.w.length; k++) {
      const bx = cx + brush.dx[k];
      const by = cy + brush.dy[k];
      if (bx < 0 || by < 0 || bx >= n || by >= n) continue;
      const t = (amount * brush.w[k]) / inside;
      h[by * n + bx] += t;
      dep[by * n + bx] += t;
    }
  }
}

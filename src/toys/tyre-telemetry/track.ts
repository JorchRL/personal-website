// The circuit: a closed centripetal Catmull-Rom spline through a few control
// points (metres, y up), resampled every metre by arc length. Each sample
// keeps its position, unit tangent, left normal and signed curvature (+ for a
// left-hand bend). A point is located by the nearest sample, searched near
// the last answer and, when that fails, over the whole loop.

export const TRACK_WIDTH = 11;

/** Control points, anticlockwise from the start line on the main straight. */
const CONTROL: [number, number][] = [
  [-60, 0],
  [10, 0],
  [70, 0],
  [100, 6],
  [112, 24],
  [104, 42],
  [84, 46],
  [62, 48],
  [46, 60],
  [44, 82],
  [58, 100],
  [90, 112],
  [114, 130],
  [114, 154],
  [92, 168],
  [50, 170],
  [0, 166],
  [-30, 152],
  [-54, 160],
  [-84, 166],
  [-114, 150],
  [-124, 120],
  [-110, 96],
  [-92, 78],
  [-100, 50],
  [-120, 30],
  [-112, 8],
  [-90, 0],
];

export type Track = {
  n: number;
  /** Arc length between samples, m (about 1). */
  ds: number;
  length: number;
  x: Float64Array;
  y: Float64Array;
  /** Unit tangent. */
  tx: Float64Array;
  ty: Float64Array;
  /** Signed curvature, 1/m (+ left). */
  k: Float64Array;
  width: number;
  /** 1 where the bend is tight enough for kerbs on both edges. */
  kerb: Uint8Array;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  /** Bends: their apex sample and a number, for labels and kerbs. */
  corners: { i: number; no: number; sign: number }[];
};

function catmullRom(points: [number, number][], perSegment: number): [number, number][] {
  const out: [number, number][] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    // Centripetal parameterisation (alpha = 0.5): no cusps or loops.
    const d = (a: [number, number], b: [number, number]) => Math.max(1e-6, Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5);
    const t0 = 0;
    const t1 = t0 + d(p0, p1);
    const t2 = t1 + d(p1, p2);
    const t3 = t2 + d(p2, p3);
    for (let s = 0; s < perSegment; s++) {
      const t = t1 + ((t2 - t1) * s) / perSegment;
      const lerp = (a: [number, number], b: [number, number], ta: number, tb: number): [number, number] => {
        const f = (t - ta) / (tb - ta);
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      };
      const a1 = lerp(p0, p1, t0, t1);
      const a2 = lerp(p1, p2, t1, t2);
      const a3 = lerp(p2, p3, t2, t3);
      const b1 = lerp(a1, a2, t0, t2);
      const b2 = lerp(a2, a3, t1, t3);
      out.push(lerp(b1, b2, t1, t2));
    }
  }
  return out;
}

export function makeTrack(control: [number, number][] = CONTROL, width = TRACK_WIDTH): Track {
  const dense = catmullRom(control, 60);
  // Cumulative length of the dense polyline, closed.
  const m = dense.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[m];
  const n = Math.round(length);
  const ds = length / n;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j]);
    const a = dense[j];
    const b = dense[(j + 1) % m];
    x[i] = a[0] + (b[0] - a[0]) * f;
    y[i] = a[1] + (b[1] - a[1]) * f;
  }
  const tx = new Float64Array(n);
  const ty = new Float64Array(n);
  const k = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n;
    const q = (i + 1) % n;
    const dx = x[q] - x[p];
    const dy = y[q] - y[p];
    const l = Math.hypot(dx, dy);
    tx[i] = dx / l;
    ty[i] = dy / l;
  }
  // Curvature from the turn of the tangent over ±3 samples, smoothed.
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i - 3 + n) % n;
    const q = (i + 3) % n;
    const cross = tx[p] * ty[q] - ty[p] * tx[q];
    const dot = tx[p] * tx[q] + ty[p] * ty[q];
    raw[i] = Math.atan2(cross, dot) / (6 * ds);
  }
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let o = -4; o <= 4; o++) sum += raw[(i + o + n) % n];
    k[i] = sum / 9;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, x[i]);
    maxX = Math.max(maxX, x[i]);
    minY = Math.min(minY, y[i]);
    maxY = Math.max(maxY, y[i]);
  }
  // Corners: local peaks of |k| above a threshold, at least 30 m apart.
  const corners: Track["corners"] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.abs(k[i]);
    if (a < 0.022) continue;
    let peak = true;
    for (let o = -15; o <= 15 && peak; o++) if (Math.abs(k[(i + o + n) % n]) > a) peak = false;
    if (peak && (!corners.length || i - corners[corners.length - 1].i > 30))
      corners.push({ i, no: corners.length + 1, sign: Math.sign(k[i]) });
  }
  // Kerbs on both edges wherever the bend is tighter than 45 m, run on 6 m either side.
  const kerb = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (Math.abs(k[i]) < 1 / 45) continue;
    for (let o = -6; o <= 6; o++) kerb[(i + o + n) % n] = 1;
  }
  return { n, ds, length, x, y, tx, ty, k, width, kerb, bounds: { minX, maxX, minY, maxY }, corners };
}

export type Where = {
  /** Nearest sample. */
  i: number;
  /** Distance along the track from the start line, m. */
  s: number;
  /** Signed offset from the centre line, m (+ left). */
  d: number;
};

/** The nearest sample to (px, py): within ±window of `hint`, or over the whole loop. */
export function locate(track: Track, px: number, py: number, hint = -1, window = 12, out?: Where): Where {
  const { n, x, y } = track;
  let best = -1;
  let bestD = Infinity;
  if (hint >= 0) {
    for (let o = -window; o <= window; o++) {
      const i = (hint + o + n) % n;
      const d = (x[i] - px) ** 2 + (y[i] - py) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    // At the window's edge the nearest point may lie beyond it: search everywhere.
    const edge = Math.min((best - hint + n) % n, (hint - best + n) % n);
    if (edge >= window) best = -1;
  }
  if (best < 0) {
    bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const d = (x[i] - px) ** 2 + (y[i] - py) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  const w = out ?? ({} as Where);
  const dx = px - x[best];
  const dy = py - y[best];
  const along = dx * track.tx[best] + dy * track.ty[best];
  w.i = best;
  w.s = (((best * track.ds + along) % track.length) + track.length) % track.length;
  w.d = -dx * track.ty[best] + dy * track.tx[best];
  return w;
}

/** Off the track's edge: grass, with less grip and more rolling drag. */
export const GRASS = { grip: 0.55, rolling: 0.06 };
export const TARMAC = { grip: 1, rolling: 0 };
/** Kerbs reach this far past the edge, m. */
export const KERB = 1.2;

/**
 * Lap timing: a lap counts when the car crosses the start line forwards having
 * passed both checkpoints (a third and two thirds of the way round) since it
 * last crossed. A lap where the car's centre left the track and its kerbs is
 * marked invalid and cannot be the best.
 */
export class LapTimer {
  lap = 0;
  /** Time into the current lap, s; null before the first crossing. */
  current: number | null = null;
  last: number | null = null;
  lastValid = true;
  best: number | null = null;
  bestBy: string | null = null;
  valid = true;
  private checkpoints = 0;
  private lastS = -1;

  private length: number;

  constructor(length: number) {
    this.length = length;
  }

  /** Advance by dt with the car at distance s along the track and offset d from its centre. Returns true when a lap is completed. */
  update(dt: number, s: number, d: number, width: number, driver: string): boolean {
    let completed = false;
    if (this.current !== null) this.current += dt;
    if (Math.abs(d) > width / 2 + KERB + 1) this.valid = false;
    const L = this.length;
    if (this.lastS >= 0) {
      if (this.lastS < L / 3 && s >= L / 3 && s < L / 2) this.checkpoints |= 1;
      if (this.lastS < (2 * L) / 3 && s >= (2 * L) / 3 && s < (5 * L) / 6) this.checkpoints |= 2;
      const crossed = this.lastS > L - 30 && s < 30;
      if (crossed) {
        if (this.current !== null && this.checkpoints === 3) {
          this.last = this.current;
          this.lastValid = this.valid;
          if (this.valid && (this.best === null || this.current < this.best)) {
            this.best = this.current;
            this.bestBy = driver;
            completed = true;
          }
          this.lap++;
        } else if (this.current === null) this.lap = 1;
        this.current = 0;
        this.valid = true;
        this.checkpoints = 0;
      }
    }
    this.lastS = s;
    return completed;
  }

  reset() {
    this.lap = 0;
    this.current = null;
    this.last = null;
    this.best = null;
    this.bestBy = null;
    this.valid = true;
    this.checkpoints = 0;
    this.lastS = -1;
  }
}

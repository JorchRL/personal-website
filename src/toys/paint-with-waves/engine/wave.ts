// Copied from the toys project (src/toys/paint-with-waves/wave.ts) by its tools/sync-site.mjs: change it there.
// The scalar wave equation on a grid, in plain TypeScript: u_tt = c² ∇²u.
//
// The height u lives at cell centres. Leapfrog in time, the five-point
// Laplacian in space:
//
//   u(t+1) = 2 u(t) − u(t−1) + C² (left + right + up + down − 4 u(t))
//
// C, the Courant number, is how many cells the wave moves in one step. In two
// dimensions the scheme is stable only for C ≤ 1/√2: above it, the finest
// checkerboard ripple doubles every step.
//
// From step 4 the plate has a medium: each cell's own wave speed (a wall is
// speed 0), a sponge by the edges that swallows waves, and driven sources.

/** The wave's heights now and one step ago, row by row, y down. */
export interface Field {
  readonly width: number;
  readonly height: number;
  now: Float32Array;
  before: Float32Array;
  /** The mean of the height squared, over the last second or so of steps. */
  energy: Float32Array;
}

/**
 * How much of the gap a step closes between the mean and the height squared
 * now: a running mean whose memory is about 240 steps, a second of the toy,
 * some three periods of the longest wave. A steady pattern's energy stops
 * flickering; one that changes catches up within a second.
 */
export const ENERGY_RATE = 1 / 240;

/** The wave moves half a cell a step: safely under the limit. */
export const COURANT = 0.5;
export const COURANT_LIMIT = Math.SQRT1_2;

export function createField(width: number, height: number): Field {
  return {
    width,
    height,
    now: new Float32Array(width * height),
    before: new Float32Array(width * height),
    energy: new Float32Array(width * height),
  };
}

/**
 * What the waves meet: a wave speed per cell, 0 to 1 (0 a wall, 1 open
 * water, between slower water), and the sponge by the edges.
 */
export interface Medium {
  speed: Float32Array; // width × height, as the field
  /** How many cells deep the sponge reaches in from each edge. */
  spongeCells: number;
  /** How strongly the sponge swallows waves, 0 to 1: at 0 the edges reflect them. */
  absorb: number;
}

/**
 * A driven source: it sets the water's height near it to
 * amplitude × sin(phase − delay), as a bar or a pin dipped in the water and
 * moved up and down. It is a segment from (x, y) to (toX, toY): a pin is a
 * segment of no length, a bar any other. A delay makes it run behind the
 * others by that much of its cycle.
 */
export interface Source {
  x: number; // cells: one end
  y: number;
  toX: number; // cells: the other end, the same as (x, y) for a pin
  toY: number;
  delay: number; // radians behind the drive's phase
}

/** A pin at (x, y). */
export function pin(x: number, y: number, delay = 0): Source {
  return { x, y, toX: x, toY: y, delay };
}

/** A bar from (x, y) to (toX, toY). */
export function bar(
  x: number,
  y: number,
  toX: number,
  toY: number,
  delay = 0,
): Source {
  return { x, y, toX, toY, delay };
}

/** All the sources of a scene, moved together. */
export interface Drive {
  sources: readonly Source[];
  amplitude: number; // the height they move the water to, at most
  phase: number; // ω × the step's number: where the drive is in its cycle
}

/** The most sources a scene may have: the GPU's source buffer holds 16. */
export const MAX_SOURCES = 16;

export interface StepOptions {
  courant?: number;
  medium?: Medium | null;
  drive?: Drive | null;
}

/** Below this speed a cell is a wall: its height is held at 0. */
export const WALL_BELOW = 0.3;
/** How hard the sponge damps at the very edge (it rises as depth²). */
export const SPONGE_DAMPING = 0.16;
/** How hard the sponge pulls the height back to rest at the very edge. */
export const SPONGE_PULL = 0.02;

/** How strongly the sponge acts at (x, y): 0 outside it, 1 at the edge. */
export function spongeAt(
  x: number,
  y: number,
  width: number,
  height: number,
  cells: number,
): number {
  const fromEdge = Math.min(x, width - 1 - x, y, height - 1 - y);
  const s = Math.min(1, Math.max(0, 1 - fromEdge / cells));
  return s * s;
}

/**
 * One leapfrog step. The next height is written over `before`, which only
 * this cell reads, and then the two arrays swap names. Without a medium every
 * cell is open water and the edges reflect: a neighbour past the edge is read
 * as the edge cell itself.
 *
 *   next = (2 − d) u − (1 − d) before + (C c)² laplacian − p u
 *
 * with c the cell's speed, d the sponge's damping and p its pull. Near a
 * source the result is then moved toward the source's height, fully at its
 * centre and less a few cells away; source by source, in order. With no
 * sponge (d = p = 0) and c = 1 this is the step of 1.2, number for number.
 */
export function step(field: Field, options: StepOptions = {}): void {
  const { courant = COURANT, medium = null, drive = null } = options;
  const { width: w, height: h, now: u, before: next } = field;
  const c2 = courant * courant;
  for (let y = 0; y < h; y += 1) {
    const up = y > 0 ? -w : 0;
    const down = y < h - 1 ? w : 0;
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const speed = medium ? medium.speed[i]! : 1;
      if (speed < WALL_BELOW) {
        next[i] = 0;
        field.energy[i] = 0;
        continue;
      }
      const left = x > 0 ? -1 : 0;
      const right = x < w - 1 ? 1 : 0;
      const centre = u[i]!;
      const laplacian =
        u[i + left]! + u[i + right]! + u[i + up]! + u[i + down]! - 4 * centre;
      const sponge = medium?.absorb
        ? medium.absorb * spongeAt(x, y, w, h, medium.spongeCells)
        : 0;
      const damping = SPONGE_DAMPING * sponge;
      let value =
        (2 - damping) * centre -
        (1 - damping) * next[i]! +
        c2 * speed * speed * laplacian -
        SPONGE_PULL * sponge * centre;
      if (drive)
        for (const source of drive.sources) {
          const w = sourceWeight(x, y, source);
          if (w > 0)
            value +=
              w *
              (drive.amplitude * Math.sin(drive.phase - source.delay) - value);
        }
      next[i] = value;
      field.energy[i]! += (value * value - field.energy[i]!) * ENERGY_RATE;
    }
  }
  field.before = u;
  field.now = next;
}

/** A driven source's phase at step n, kept within one turn so a float holds it exactly enough. */
export function phaseAt(omega: number, n: number): number {
  return (omega * n) % (2 * Math.PI);
}

/** The angular frequency, a step, that gives waves of `wavelength` cells. */
export function omegaFor(wavelength: number, courant = COURANT): number {
  return (2 * Math.PI * courant) / wavelength;
}

/** The squared distance from cell (px, py) to a source's segment. */
export function distance2(px: number, py: number, source: Source): number {
  const ax = source.toX - source.x;
  const ay = source.toY - source.y;
  const length2 = ax * ax + ay * ay;
  const t =
    length2 > 1e-6
      ? Math.min(
          1,
          Math.max(0, ((px - source.x) * ax + (py - source.y) * ay) / length2),
        )
      : 0;
  const dx = px - source.x - ax * t;
  const dy = py - source.y - ay * t;
  return dx * dx + dy * dy;
}

/** How much of a cell a source sets: 1 on it, a narrow bell round it, 0 past 4 cells. */
export function sourceWeight(px: number, py: number, source: Source): number {
  const r2 = distance2(px, py, source);
  return r2 > 16 ? 0 : Math.exp(-r2 / 2.25);
}

/**
 * A strike: a Mexican hat of `strength` and `radius` cells at (x, y), added to
 * both time levels so the water starts at rest, displaced. Cut off at three
 * radii, as the GPU's.
 */
export function strike(
  field: Field,
  x: number,
  y: number,
  radius: number,
  strength: number,
): void {
  const { width: w, height: h } = field;
  const reach = Math.ceil(radius * 3);
  for (
    let j = Math.max(0, Math.floor(y - reach));
    j <= Math.min(h - 1, Math.ceil(y + reach));
    j += 1
  )
    for (
      let i = Math.max(0, Math.floor(x - reach));
      i <= Math.min(w - 1, Math.ceil(x + reach));
      i += 1
    ) {
      const r2 = ((i - x) ** 2 + (j - y) ** 2) / (radius * radius);
      if (r2 > 9) continue; // past three radii the hat is under 1e-3 of its height
      const bump = strength * (1 - r2) * Math.exp(-r2);
      field.now[j * w + i]! += bump;
      field.before[j * w + i]! += bump;
    }
}

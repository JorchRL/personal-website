// The ground: a seeded heightfield sampled on a square grid, and the queries
// the walker asks of it. The shape is a sum of noises (long swells, smaller
// undulations, tussocks), terraced into steps where a mask says so, with
// boulders added as faceted domes (the ground's height is the higher of the two).
//
// The grid is the truth. Height queries interpolate the grid's triangles,
// split along the same diagonal as the rendered mesh, so a foot planted at
// height(x, z) sits on the surface the viewer sees, not a few centimetres off.

import { mulberry32, gradientNoise, fbm } from "./random";
import { clamp, norm, smoothstep, v3, type V3 } from "./math";

export type TerrainParams = {
  seed: number;
  /** 0 (gentle) to 1 (broken ground): scales the undulations, the steps and the boulders. */
  roughness: number;
  /** Side of the square, metres. */
  size?: number;
  /** Grid spacing, metres. */
  cell?: number;
};

export type Rock = { x: number; z: number; rx: number; rz: number; yaw: number; height: number; base: number };

export type Terrain = {
  size: number;
  cell: number;
  /** Vertices along a side. */
  n: number;
  /** Heights, row by row: heights[j * n + i] is at x = −size/2 + i·cell, z = −size/2 + j·cell. */
  heights: Float32Array;
  /** 1 where a boulder's surface is the ground, per vertex (for colouring). */
  rock: Uint8Array;
  /** How strongly the terrace mask applies, per vertex, 0–255 (for colouring the steps' risers). */
  terrace: Uint8Array;
  rocks: Rock[];
  params: Required<TerrainParams>;
  /** The noise ground without boulders, defined everywhere (the distant hills are drawn from it). */
  ground: (x: number, z: number) => number;
};

const STEP_HEIGHT = 0.3;

/** The noise ground (no boulders), as a function of position. */
export function groundFunction(seed: number, roughness: number) {
  const swell = gradientNoise(seed);
  const mid = gradientNoise(seed + 101);
  const mask = gradientNoise(seed + 202);
  const fine = gradientNoise(seed + 303);
  const r = clamp(roughness, 0, 1);
  return (x: number, z: number) => {
    // Long swells: the lie of the moor.
    let h = fbm(swell, x * 0.035, z * 0.035, 4) * 2.4;
    // Undulations a creature notices.
    h += fbm(mid, x * 0.16, z * 0.16, 3) * (0.18 + 0.5 * r);
    // Steps: the height quantised into ledges with short risers, where the mask is high.
    const m = smoothstep(0.05, 0.32, fbm(mask, x * 0.05, z * 0.05, 2)) * smoothstep(0.05, 0.4, r);
    if (m > 0) {
      const q = h / STEP_HEIGHT;
      const base = Math.floor(q);
      const terraced = (base + smoothstep(0.86, 1, q - base)) * STEP_HEIGHT;
      h += (terraced - h) * m;
    }
    // Tussocks.
    h += fbm(fine, x * 0.85, z * 0.85, 2) * (0.02 + 0.07 * r);
    return h;
  };
}

/** The terrace mask alone (for colouring). */
function terraceMask(seed: number, roughness: number) {
  const mask = gradientNoise(seed + 202);
  return (x: number, z: number) =>
    smoothstep(0.05, 0.32, fbm(mask, x * 0.05, z * 0.05, 2)) * smoothstep(0.05, 0.4, clamp(roughness, 0, 1));
}

function placeRocks(seed: number, roughness: number, size: number, ground: (x: number, z: number) => number) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const count = Math.round(8 + 46 * clamp(roughness, 0, 1));
  const rocks: Rock[] = [];
  const half = size / 2 - 2;
  for (let tries = 0; rocks.length < count && tries < count * 20; tries++) {
    const x = (rng() * 2 - 1) * half;
    const z = (rng() * 2 - 1) * half;
    // Keep the creature's starting ground clear.
    if (Math.hypot(x, z) < 3) continue;
    const r = 0.3 + Math.pow(rng(), 2.2) * (0.6 + 0.8 * roughness);
    if (rocks.some((o) => Math.hypot(o.x - x, o.z - z) < (o.rx + r) * 0.9)) continue;
    const aspect = 0.6 + rng() * 0.4;
    rocks.push({
      x,
      z,
      rx: r,
      rz: r * aspect,
      yaw: rng() * Math.PI,
      height: r * (0.4 + rng() * 0.5),
      base: ground(x, z) - r * 0.12,
    });
  }
  return rocks;
}

/** A boulder's surface height at (x, z), or −Infinity outside its footprint. */
function rockHeight(rock: Rock, x: number, z: number, facets: (x: number, y: number) => number) {
  const dx = x - rock.x;
  const dz = z - rock.z;
  const c = Math.cos(rock.yaw);
  const s = Math.sin(rock.yaw);
  const u = (dx * c + dz * s) / rock.rx;
  const w = (-dx * s + dz * c) / rock.rz;
  const d2 = u * u + w * w;
  if (d2 >= 1) return -Infinity;
  // A dome, flattened on top and leaning one way, its faces broken by two
  // scales of noise (the grid's triangles cut them into facets).
  const dome = Math.pow(1 - d2, 0.32);
  const facet = 1 + 0.3 * facets(x * 1.3 + rock.x, z * 1.3 - rock.z) + 0.1 * facets(x * 4.1 - rock.z, z * 4.1 + rock.x);
  const lean = 1 + 0.25 * u;
  return rock.base + rock.height * dome * facet * lean;
}

/**
 * Builds the terrain a band of rows at a time: each `next()` does a slice of
 * the work, so a page can build it between frames without freezing.
 */
export function* buildTerrainSteps(params: TerrainParams): Generator<number, Terrain> {
  const size = params.size ?? 40;
  const cell = params.cell ?? 0.16;
  const full: Required<TerrainParams> = { seed: params.seed, roughness: params.roughness, size, cell };
  const n = Math.round(size / cell) + 1;
  const ground = groundFunction(params.seed, params.roughness);
  const mask = terraceMask(params.seed, params.roughness);
  const facets = gradientNoise(params.seed + 404);
  const rocks = placeRocks(params.seed, params.roughness, size, ground);
  const heights = new Float32Array(n * n);
  const rock = new Uint8Array(n * n);
  const terrace = new Uint8Array(n * n);
  const half = size / 2;
  for (let j = 0; j < n; j++) {
    const z = -half + j * cell;
    // Only the boulders whose footprint crosses this row.
    const near = rocks.filter((r) => Math.abs(r.z - z) <= Math.max(r.rx, r.rz));
    for (let i = 0; i < n; i++) {
      const x = -half + i * cell;
      let h = ground(x, z);
      let isRock = 0;
      for (const r of near) {
        const rh = rockHeight(r, x, z, facets);
        if (rh > h) {
          h = rh;
          isRock = 1;
        }
      }
      heights[j * n + i] = h;
      rock[j * n + i] = isRock;
      terrace[j * n + i] = Math.round(mask(x, z) * 255);
    }
    if (j % 16 === 15) yield j / n;
  }
  return { size, cell, n, heights, rock, terrace, rocks, params: full, ground };
}

export function buildTerrain(params: TerrainParams): Terrain {
  const steps = buildTerrainSteps(params);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** The ground's height at (x, z): the grid's triangles interpolated, clamped at its edges. */
export function heightAt(t: Terrain, x: number, z: number): number {
  const half = t.size / 2;
  const gx = clamp((x + half) / t.cell, 0, t.n - 1.000001);
  const gz = clamp((z + half) / t.cell, 0, t.n - 1.000001);
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const h = t.heights;
  const a = h[j * t.n + i];
  const b = h[j * t.n + i + 1];
  const c = h[(j + 1) * t.n + i];
  const d = h[(j + 1) * t.n + i + 1];
  // The cell's two triangles: (A, B, C) below the diagonal from B to C, (B, D, C) above it.
  if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

/** The ground's normal at (x, z), from central differences over `radius` metres (smoothed over the facets). */
export function normalAt(t: Terrain, x: number, z: number, radius = 0.2): V3 {
  const hx = heightAt(t, x + radius, z) - heightAt(t, x - radius, z);
  const hz = heightAt(t, x, z + radius) - heightAt(t, x, z - radius);
  return norm(v3(-hx, 2 * radius, -hz));
}

export type RayHit = { t: number; point: V3; normal: V3 };

/**
 * The first point where a ray meets the ground, or null within `maxDist`.
 * It marches in steps of half a cell (a triangle's slope cannot hide a crossing
 * from a step that short unless the ray grazes it), then bisects the last step.
 */
export function raycast(t: Terrain, origin: V3, dir: V3, maxDist: number): RayHit | null {
  const d = norm(dir);
  const above = (s: number) => origin.y + d.y * s - heightAt(t, origin.x + d.x * s, origin.z + d.z * s);
  if (above(0) <= 0) return hitAt(t, origin, d, 0);
  const step = t.cell * 0.5;
  let s0 = 0;
  for (let s = step; s0 < maxDist; s += step) {
    const s1 = Math.min(s, maxDist);
    if (above(s1) <= 0) {
      let lo = s0;
      let hi = s1;
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2;
        if (above(mid) > 0) lo = mid;
        else hi = mid;
      }
      return hitAt(t, origin, d, hi);
    }
    s0 = s1;
  }
  return null;
}

function hitAt(t: Terrain, origin: V3, d: V3, s: number): RayHit {
  const point = v3(origin.x + d.x * s, 0, origin.z + d.z * s);
  point.y = heightAt(t, point.x, point.z);
  return { t: s, point, normal: normalAt(t, point.x, point.z) };
}

/** Whether (x, z) lies inside the grid, `margin` metres in from its edge. */
export function inside(t: Terrain, x: number, z: number, margin = 0) {
  const half = t.size / 2 - margin;
  return Math.abs(x) <= half && Math.abs(z) <= half;
}

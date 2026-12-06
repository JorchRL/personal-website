// Tearing and cutting, by splitting particles. To split particle a across a
// plane through it, its triangles are sorted by which side of the plane their
// centres lie; the ones on the positive side get a copy of a (same place, same
// speed, same rest position), the others keep a. The mesh opens along the
// plane at a, and nothing else changes, so triangle indices stay valid.
//
// Tearing: an edge stretched past the threshold splits one of its ends across
// the plane perpendicular to it (the crack opens across the pull, at the tip),
// so the copy, now held only on the far side, snaps back toward it. Cutting:
// the particles near a cut split across the plane through the eye and the cut.
// After any split, topology.ts rebuilds the constraints.

import type { Constraints } from "./topology";
import { STRETCH } from "./topology";
import type { World } from "./world";

/**
 * Splits particle v across the plane through (px, py, pz) with normal
 * (nx, ny, nz). Returns the new particle, or −1 when all its triangles lie on
 * one side (nothing to split).
 */
export function splitParticle(world: World, c: Constraints, v: number, nx: number, ny: number, nz: number, px: number, py: number, pz: number): number {
  const { x, tris } = world;
  if (world.bodies[world.body[v]].kind !== "cloth") return -1;
  const fan = c.vtList.subarray(c.vtStart[v], c.vtStart[v + 1]);
  const plus: number[] = [];
  let minus = 0;
  for (const t of fan) {
    // The fan may be stale for a particle split earlier in this pass.
    if (tris[t * 3] !== v && tris[t * 3 + 1] !== v && tris[t * 3 + 2] !== v) continue;
    const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, cc = tris[t * 3 + 2] * 3;
    const cx = (x[a] + x[b] + x[cc]) / 3 - px;
    const cy = (x[a + 1] + x[b + 1] + x[cc + 1]) / 3 - py;
    const cz = (x[a + 2] + x[b + 2] + x[cc + 2]) / 3 - pz;
    if (cx * nx + cy * ny + cz * nz > 0) plus.push(t);
    else minus++;
  }
  if (plus.length === 0 || minus === 0) return -1;
  const copy = world.cloneParticle(v);
  for (const t of plus) for (let k = 0; k < 3; k++) if (tris[t * 3 + k] === v) tris[t * 3 + k] = copy;
  return copy;
}

/** Strain of distance constraint k: length over rest length, minus one. */
export function strainOf(world: World, c: Constraints, k: number): number {
  const a = c.da[k] * 3, b = c.db[k] * 3, x = world.x;
  return Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]) / c.dRest[k] - 1;
}

/** Whether particle v is on an edge of the cloth (one of its edges has a triangle on one side only). */
export function onBoundary(world: World, c: Constraints, v: number): boolean {
  const seen = new Map<number, number>();
  for (let e = c.vtStart[v]; e < c.vtStart[v + 1]; e++) {
    const t = c.vtList[e];
    for (let k = 0; k < 3; k++) {
      const o = world.tris[t * 3 + k];
      if (o !== v) seen.set(o, (seen.get(o) ?? 0) + 1);
    }
  }
  for (const n of seen.values()) if (n === 1) return true;
  return false;
}

/** A crack starts more easily where the cloth already has an edge: inside it, an edge must stretch this much further. */
export const INTERIOR_FACTOR = 1.6;

/**
 * Splits up to `limit` of the cloth's most-stretched weave (stretch) edges
 * past `threshold` (an edge touching the cloth's boundary or a crack) or
 * INTERIOR_FACTOR times it (an edge inside). Woven cloth tears from a nick:
 * without that, a hard pull tears a small flake out round the hand instead.
 * Returns how many particles it split (the caller then rebuilds).
 */
export function tearPass(world: World, c: Constraints, threshold: number, limit: number): number {
  const over: { k: number; s: number }[] = [];
  for (let k = 0; k < c.nd; k++) {
    if (c.dKind[k] !== STRETCH) continue;
    const s = strainOf(world, c, k);
    if (s <= threshold) continue;
    if (s > threshold * INTERIOR_FACTOR || onBoundary(world, c, c.da[k]) || onBoundary(world, c, c.db[k])) over.push({ k, s });
  }
  if (!over.length) return 0;
  over.sort((p, q) => q.s - p.s || p.k - q.k);
  const touched = new Set<number>();
  let splits = 0;
  const x = world.x;
  for (const { k } of over) {
    if (splits >= limit) break;
    const a = c.da[k], b = c.db[k];
    if (touched.has(a) || touched.has(b)) continue;
    const nx = x[b * 3] - x[a * 3], ny = x[b * 3 + 1] - x[a * 3 + 1], nz = x[b * 3 + 2] - x[a * 3 + 2];
    // Split the end with more triangles round it (the crack's tip inside the
    // cloth), else the other one.
    const fa = c.vtStart[a + 1] - c.vtStart[a];
    const fb = c.vtStart[b + 1] - c.vtStart[b];
    const [first, second] = fa >= fb ? [a, b] : [b, a];
    const sign = first === a ? 1 : -1;
    let done = splitParticle(world, c, first, sign * nx, sign * ny, sign * nz, x[first * 3], x[first * 3 + 1], x[first * 3 + 2]);
    if (done < 0) done = splitParticle(world, c, second, -sign * nx, -sign * ny, -sign * nz, x[second * 3], x[second * 3 + 1], x[second * 3 + 2]);
    if (done >= 0) {
      touched.add(a);
      touched.add(b);
      splits++;
    }
  }
  return splits;
}

/** Cuts: splits each listed particle across the plane through `point` with normal `normal`. Returns how many split. */
export function cutParticles(world: World, c: Constraints, list: ArrayLike<number>, normal: ArrayLike<number>, point: ArrayLike<number>): number {
  let splits = 0;
  const done = new Set<number>();
  for (let k = 0; k < list.length; k++) {
    const v = list[k];
    if (v < 0 || v >= c.vtStart.length - 1 || done.has(v)) continue;
    done.add(v);
    if (splitParticle(world, c, v, normal[0], normal[1], normal[2], point[0], point[1], point[2]) >= 0) splits++;
  }
  return splits;
}

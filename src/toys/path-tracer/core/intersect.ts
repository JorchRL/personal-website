// Ray–primitive intersection on the CPU: the same tests the shader runs
// (geometry.glsl.ts), used to pick the object under the pointer and to check
// the BVH against brute force. Each returns the ray distance t of the nearest
// hit beyond tMin, or Infinity.

import { BOX, PRIM_FLOATS, QUAD, SPHERE, type Primitives } from "./primitives";
import { cross, dot, sub, type Vec3 } from "./vec";

export type Ray = { o: Vec3; d: Vec3 };

const T_MIN = 1e-4;

export function intersectPrim(p: Primitives, i: number, ray: Ray, tMin = T_MIN): number {
  const D = p.data;
  const o = i * PRIM_FLOATS;
  const type = D[o + 3];
  const a: Vec3 = [D[o], D[o + 1], D[o + 2]];
  const b: Vec3 = [D[o + 4], D[o + 5], D[o + 6]];
  const c: Vec3 = [D[o + 8], D[o + 9], D[o + 10]];
  if (type === SPHERE) return sphere(a, b[0], ray, tMin);
  if (type === QUAD) return quad(a, b, c, ray, tMin);
  if (type === BOX) {
    const d: Vec3 = [D[o + 12], D[o + 13], D[o + 14]];
    const h: Vec3 = [D[o + 16], D[o + 17], D[o + 18]];
    return box(a, [b, c, d], h, ray, tMin);
  }
  return triangle(a, b, c, ray, tMin);
}

export function sphere(center: Vec3, r: number, ray: Ray, tMin: number): number {
  const oc = sub(ray.o, center);
  const bq = dot(oc, ray.d);
  const cq = dot(oc, oc) - r * r;
  const disc = bq * bq - cq;
  if (disc < 0) return Infinity;
  const s = Math.sqrt(disc);
  const t0 = -bq - s;
  if (t0 > tMin) return t0;
  const t1 = -bq + s;
  return t1 > tMin ? t1 : Infinity;
}

export function quad(corner: Vec3, u: Vec3, v: Vec3, ray: Ray, tMin: number): number {
  const n = cross(u, v);
  const denom = dot(n, ray.d);
  if (Math.abs(denom) < 1e-12) return Infinity;
  const t = dot(n, sub(corner, ray.o)) / denom;
  if (t <= tMin) return Infinity;
  const hit = sub([ray.o[0] + ray.d[0] * t, ray.o[1] + ray.d[1] * t, ray.o[2] + ray.d[2] * t], corner);
  // Coordinates along u and v: with n = u × v, α = ((hit × v) · n) / |n|², β = ((u × hit) · n) / |n|².
  const nn = dot(n, n);
  const alpha = dot(cross(hit, v), n) / nn;
  const beta = dot(cross(u, hit), n) / nn;
  return alpha >= 0 && alpha <= 1 && beta >= 0 && beta <= 1 ? t : Infinity;
}

export function box(center: Vec3, axes: [Vec3, Vec3, Vec3], half: Vec3, ray: Ray, tMin: number): number {
  // Slabs in the box's own frame.
  const rel = sub(ray.o, center);
  let tNear = -Infinity;
  let tFar = Infinity;
  for (let k = 0; k < 3; k++) {
    const o = dot(rel, axes[k]);
    const d = dot(ray.d, axes[k]);
    const inv = 1 / d;
    let t0 = (-half[k] - o) * inv;
    let t1 = (half[k] - o) * inv;
    if (t0 > t1) [t0, t1] = [t1, t0];
    tNear = Math.max(tNear, t0);
    tFar = Math.min(tFar, t1);
  }
  if (tNear > tFar) return Infinity;
  if (tNear > tMin) return tNear;
  return tFar > tMin ? tFar : Infinity;
}

/** Möller–Trumbore, two-sided. */
export function triangle(a: Vec3, b: Vec3, c: Vec3, ray: Ray, tMin: number): number {
  const e1 = sub(b, a);
  const e2 = sub(c, a);
  const pv = cross(ray.d, e2);
  const det = dot(e1, pv);
  if (Math.abs(det) < 1e-12) return Infinity;
  const inv = 1 / det;
  const tv = sub(ray.o, a);
  const u = dot(tv, pv) * inv;
  if (u < 0 || u > 1) return Infinity;
  const qv = cross(tv, e1);
  const v = dot(ray.d, qv) * inv;
  if (v < 0 || u + v > 1) return Infinity;
  const t = dot(e2, qv) * inv;
  return t > tMin ? t : Infinity;
}

/** The ray against the box [lo, hi]: the entry distance, or Infinity on a miss or a box behind. */
export function slab(lo: Vec3, hi: Vec3, ray: Ray, inv: Vec3, tMax: number): number {
  let t0 = 0;
  let t1 = tMax;
  for (let k = 0; k < 3; k++) {
    let a = (lo[k] - ray.o[k]) * inv[k];
    let b = (hi[k] - ray.o[k]) * inv[k];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  return t0 <= t1 ? t0 : Infinity;
}

/** Every primitive, in order: the reference the BVH is checked against. */
export function bruteForce(p: Primitives, ray: Ray): { t: number; prim: number } {
  let best = { t: Infinity, prim: -1 };
  for (let i = 0; i < p.count; i++) {
    const t = intersectPrim(p, i, ray);
    if (t < best.t) best = { t, prim: i };
  }
  return best;
}

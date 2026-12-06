// The scene's distance field on the CPU: the same tree walk the compiled
// shader does (transform, warp, children in order, smooth ops), built once
// into closures from the same packed numbers. Picking marches a ray through
// it to find what the pointer is over; the tests use it to check the
// compiler's semantics without a GPU.

import { kindOf, type ContainerKind, type ShapeKind } from "./kinds";
import { affineInverse, affinePoint, madd, type Ray, type Vec3 } from "./math";
import { analyse } from "./pack";
import type { Scene, SceneNode } from "./scene";

/** Distance and the id of the shape whose surface wins there. */
export type Sample = { d: number; id: string | null };

/** Quilez's polynomial smooth minimum, with h the weight of a (the shader's sminH). */
export function sminH(a: number, b: number, k: number): [number, number] {
  if (k < 1e-5) return a < b ? [a, 1] : [b, 0];
  const h = Math.min(Math.max(0.5 + (0.5 * (b - a)) / k, 0), 1);
  return [b + (a - b) * h - k * h * (1 - h), h];
}

export function combine(op: string, a: number, b: number, k: number): [number, number] {
  if (op === "subtract") {
    const [d, h] = sminH(-a, b, k);
    return [-d, h];
  }
  if (op === "intersect") {
    const [d, h] = sminH(-a, -b, k);
    return [-d, h];
  }
  return sminH(a, b, k);
}

type Fn = (p: Vec3) => Sample;

export function buildField(scene: Scene): (p: Vec3) => Sample {
  const info = analyse(scene);
  const build = (n: SceneNode): Fn | null => {
    const a = info.get(n.id);
    if (!a) return null;
    const k = kindOf(n.kind);
    const inv = affineInverse(a.local);
    const factor = a.info.factor;
    if (k.category === "shape") {
      const sk = k as ShapeKind;
      const params = a.info.extra[0] as [number, number, number, number];
      return (p) => ({ d: sk.sdf(affinePoint(inv, p), params) * factor, id: n.id });
    }
    const ck = k as ContainerKind;
    const [wa, wb] = a.info.extra as [[number, number, number, number], [number, number, number, number]];
    const list = listFn(n.children ?? []);
    return (p) => {
      const s = list(ck.warp(affinePoint(inv, p), wa, wb));
      return { d: s.d * factor, id: s.id };
    };
  };
  const listFn = (children: SceneNode[]): Fn => {
    const parts = children.flatMap((c) => {
      const f = build(c);
      return f ? [{ f, op: c.op?.type ?? "union", k: c.op?.k ?? 0 }] : [];
    });
    return (p) => {
      let d = 1e9;
      let id: string | null = null;
      parts.forEach((part, i) => {
        const s = part.f(p);
        if (i === 0) {
          d = s.d;
          id = s.id;
          return;
        }
        const [r, h] = combine(part.op, d, s.d, part.k);
        d = r;
        if (h <= 0.5) id = s.id;
      });
      return { d, id };
    };
  };
  return listFn(scene.nodes);
}

export type Pick = { id: string; t: number; point: Vec3; steps: number };

/** Sphere-traces a ray through the field: the first surface it meets, or null. */
export function march(field: (p: Vec3) => Sample, ray: Ray, maxT = 200, maxSteps = 256): Pick | null {
  let t = 0;
  for (let i = 0; i < maxSteps; i++) {
    const p = madd(ray.o, ray.d, t);
    const s = field(p);
    if (Math.abs(s.d) < 1e-4 * Math.max(t, 1)) return s.id ? { id: s.id, t, point: p, steps: i + 1 } : null;
    t += s.d;
    if (t > maxT || t < 0) return null;
  }
  return null;
}

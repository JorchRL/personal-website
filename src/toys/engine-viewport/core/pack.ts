// The scene's values, packed into the uniform block the compiled shader reads
// (the layout comes from core/compile.ts). Called whenever a value changes or
// an animated scene moves; never recompiles anything. It also works out each
// node's bounding sphere, bottom up: a shape's from its kind, a container's
// from its children (only the ones that can add volume: a union adds, a
// subtraction or intersection can only take away), pushed through the warp.

import { kindOf, type ContainerKind, type ShapeKind } from "./kinds";
import {
  affinePoint,
  affineInverse,
  column,
  hexToLinear,
  length,
  mat3Vec,
  normalize,
  scale as vscale,
  type Affine,
  type Vec3,
} from "./math";
import { localTransform, walk, type Scene, type SceneNode } from "./scene";
import type { Layout } from "./compile";

/** A radius that means "no bound": the cull test then never skips the node. */
export const UNBOUNDED = 1e9;
/** Added to every culling sphere, so normals and soft shadows near its edge are unchanged. */
export const CULL_MARGIN = 0.02;
/** How far past the selection's sphere a ray may pass and still draw its outline (about 2.5 pixels at 20 m). */
export const OUTLINE_MARGIN = 0.15;

export type Sphere = { c: Vec3; r: number };

/** The largest factor by which an affine transform stretches lengths. */
const maxScale = (a: Affine) => Math.max(length(column(a.m, 0)), length(column(a.m, 1)), length(column(a.m, 2)));
const minScale = (a: Affine) => Math.min(length(column(a.m, 0)), length(column(a.m, 1)), length(column(a.m, 2)));

function merge(a: Sphere | null, b: Sphere): Sphere {
  if (!a) return b;
  if (a.r >= UNBOUNDED || b.r >= UNBOUNDED) return { c: [0, 0, 0], r: UNBOUNDED };
  const d = length([b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]]);
  if (d + b.r <= a.r) return a;
  if (d + a.r <= b.r) return b;
  const r = (d + a.r + b.r) / 2;
  const dir: Vec3 = d > 1e-9 ? vscale([b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]], 1 / d) : [0, 0, 0];
  const c = [a.c[0] + dir[0] * (r - a.r), a.c[1] + dir[1] * (r - a.r), a.c[2] + dir[2] * (r - a.r)] as Vec3;
  return { c, r };
}

/** A node's own bound, in its own space (before its transform), and the factor and warp data it packs. */
type Info = { bound: Sphere; factor: number; extra: [number[], number[]] };

/**
 * Bounds and distance factors for every visible field node, in its parent's
 * space (after its own transform). Children first, so containers can merge.
 */
export function analyse(scene: Scene): Map<string, { parentBound: Sphere; info: Info; local: Affine }> {
  const out = new Map<string, { parentBound: Sphere; info: Info; local: Affine }>();
  const visit = (n: SceneNode): Sphere | null => {
    const k = kindOf(n.kind);
    if (n.hidden || (k.category !== "shape" && k.category !== "container")) return null;
    const local = localTransform(n);
    let info: Info;
    if (k.category === "shape") {
      const a = (k as ShapeKind).pack(n.params);
      const r = (k as ShapeKind).radius(a);
      info = { bound: { c: [0, 0, 0], r: Number.isFinite(r) ? r : UNBOUNDED }, factor: 1, extra: [a, []] };
    } else {
      const ck = k as ContainerKind;
      const [a, b] = ck.pack(n.params);
      let kids: Sphere | null = null;
      let first = true;
      for (const c of n.children ?? []) {
        const s = visit(c);
        if (!s) continue;
        // A union may bulge by up to k/4 where it blends (the polynomial smooth minimum).
        if (first || (c.op?.type ?? "union") === "union") kids = merge(kids, { c: s.c, r: s.r + (first ? 0 : (c.op?.k ?? 0) / 4) });
        first = false;
      }
      const inner = kids ?? { c: [0, 0, 0] as Vec3, r: 0 };
      let bound: Sphere;
      let L = 1;
      if (inner.r >= UNBOUNDED) {
        bound = inner;
        L = ck.lipschitz(a, 10);
      } else {
        const [c, r] = ck.bound(inner.c, inner.r, a, b);
        bound = { c, r };
        L = ck.lipschitz(a, length(inner.c) + inner.r);
      }
      info = { bound, factor: 1 / L, extra: [a, b] };
    }
    const parentBound: Sphere =
      info.bound.r >= UNBOUNDED
        ? { c: [0, 0, 0], r: UNBOUNDED }
        : { c: affinePoint(local, info.bound.c), r: info.bound.r * maxScale(local) };
    info.factor *= minScale(local);
    out.set(n.id, { parentBound, info, local });
    return parentBound;
  };
  scene.nodes.forEach(visit);
  return out;
}

/** The ids on the way to the selection and under it: these are never culled, so the outline sees them. */
function neverCull(scene: Scene, sel: string | null): Set<string> {
  const keep = new Set<string>();
  if (!sel) return keep;
  const go = (list: SceneNode[], trail: string[]): boolean => {
    for (const n of list) {
      if (n.id === sel) {
        trail.forEach((t) => keep.add(t));
        walk([n], (x) => keep.add(x.id));
        return true;
      }
      if (n.children && go(n.children, [...trail, n.id])) return true;
    }
    return false;
  };
  go(scene.nodes, []);
  return keep;
}

/** Writes every value the shader reads into `data` (length layout.slots × 4). */
export function pack(scene: Scene, layout: Layout, sel: string | null, data = new Float32Array(layout.slots * 4)) {
  const info = analyse(scene);
  const keep = neverCull(scene, sel);
  const set = (slot: number, x: number, y: number, z: number, w: number) => {
    data[slot * 4] = x;
    data[slot * 4 + 1] = y;
    data[slot * 4 + 2] = z;
    data[slot * 4 + 3] = w;
  };
  const world = new Map<string, Affine>();
  const visit = (list: SceneNode[], parent: Affine | null) => {
    for (const n of list) {
      const a = info.get(n.id);
      const w = a ? (parent ? composeAffine(parent, a.local) : a.local) : null;
      if (a && w) world.set(n.id, w);
      const o = layout.offsets.get(n.id);
      if (o !== undefined && a) {
        const inv = affineInverse(a.local);
        for (let r = 0; r < 3; r++) set(o + r, inv.m[r * 3], inv.m[r * 3 + 1], inv.m[r * 3 + 2], inv.t[r]);
        const k = n.op?.k ?? 0;
        set(o + 3, a.info.factor, k, n.id === sel ? 1 : 0, 0);
        const [p0, p1] = a.info.extra;
        set(o + 4, p0[0] ?? 0, p0[1] ?? 0, p0[2] ?? 0, p0[3] ?? 0);
        if (kindOf(n.kind).category === "shape") {
          const m = n.material!;
          const base = hexToLinear(m.color);
          const em = vscale(hexToLinear(m.emissive), m.emission);
          set(o + 5, base[0], base[1], base[2], m.roughness);
          set(o + 6, m.metalness, em[0], em[1], em[2]);
        } else {
          set(o + 5, p1[0] ?? 0, p1[1] ?? 0, p1[2] ?? 0, p1[3] ?? 0);
        }
      }
      if (n.children) visit(n.children, w ?? parent);
    }
  };
  visit(scene.nodes, null);

  // Lights, in world space.
  for (const { id, o } of layout.lights) {
    const loc = findNode(scene, id);
    if (!loc) continue;
    const w = worldOf(scene, id);
    const p = loc.params;
    const radiance = vscale(hexToLinear(String(p.color)), Number(p.intensity));
    const shadows = p.shadows ? 1 : 0;
    if (loc.kind === "directionalLight") {
      // A directional light shines down its local −Y; the shader wants the direction toward it.
      const toward = normalize(mat3Vec(w.m, [0, 1, 0]));
      const angle = (Number(p.angle) * Math.PI) / 180;
      set(o, toward[0], toward[1], toward[2], 0);
      set(o + 1, radiance[0], radiance[1], radiance[2], shadows);
      // Penumbra factor for the soft shadow: about 1 / tan(half the angular size).
      set(o + 2, 1 / Math.tan(Math.max(angle, 0.002) / 2), 0, 0, 0);
    } else {
      set(o, w.t[0], w.t[1], w.t[2], 1);
      set(o + 1, radiance[0], radiance[1], radiance[2], shadows);
      set(o + 2, 0, Number(p.range), Number(p.size), 0);
    }
  }

  // World-space bounds: the per-ray culling test and the bounds view. Each sphere is grown by the
  // node's blend radius (its fillet reaches that far out); a radius of 0 means unbounded (always
  // evaluated). The selection's outline is drawn by rays that pass near it, so its sphere grows by
  // OUTLINE_MARGIN, and its ancestors' spheres grow to hold it (a subtracted cutter can reach
  // outside its group's sphere).
  const worldBounds = worldSpaceBounds(scene, info);
  const grown = (id: string) => {
    const b = worldBounds.get(id);
    if (!b || b.r >= UNBOUNDED) return null;
    return { c: b.c, r: b.r + 1.5 * (findNode(scene, id)?.op?.k ?? 0) + CULL_MARGIN };
  };
  const selSphere = sel ? grown(sel) : null;
  layout.bounds.forEach(({ id, o }) => {
    const b = grown(id);
    if (!b) return set(o, 0, 0, 0, 0);
    let r = b.r;
    if (keep.has(id) && selSphere) {
      if (id === sel || r <= selSphere.r) r += OUTLINE_MARGIN;
      const d = Math.hypot(b.c[0] - selSphere.c[0], b.c[1] - selSphere.c[1], b.c[2] - selSphere.c[2]);
      r = Math.max(r, d + selSphere.r + OUTLINE_MARGIN);
    } else if (keep.has(id) && sel) r = 0;
    set(o, b.c[0], b.c[1], b.c[2], r);
  });
  return data;
}

function composeAffine(a: Affine, b: Affine): Affine {
  const m: number[] = new Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) m[i * 3 + j] = a.m[i * 3] * b.m[j] + a.m[i * 3 + 1] * b.m[3 + j] + a.m[i * 3 + 2] * b.m[6 + j];
  return { m, t: affinePoint(a, b.t) };
}

function findNode(scene: Scene, id: string): SceneNode | null {
  let hit: SceneNode | null = null;
  walk(scene.nodes, (n) => {
    if (n.id === id) hit = n;
  });
  return hit;
}

function worldOf(scene: Scene, id: string): Affine {
  let result: Affine = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
  const go = (list: SceneNode[], parent: Affine | null): boolean => {
    for (const n of list) {
      const l = localTransform(n);
      const w = parent ? composeAffine(parent, l) : l;
      if (n.id === id) {
        result = w;
        return true;
      }
      if (n.children && go(n.children, w)) return true;
    }
    return false;
  };
  go(scene.nodes, null);
  return result;
}

/** Each field node's bound in world space: its parent-space sphere through the parents' transforms. */
export function worldSpaceBounds(
  scene: Scene,
  info = analyse(scene),
): Map<string, Sphere> {
  const out = new Map<string, Sphere>();
  const go = (list: SceneNode[], parent: Affine | null) => {
    for (const n of list) {
      const a = info.get(n.id);
      if (!a) continue;
      const pb = a.parentBound;
      out.set(
        n.id,
        pb.r >= UNBOUNDED || !parent ? pb : { c: affinePoint(parent, pb.c), r: pb.r * maxScale(parent) },
      );
      // Children inside a warp (mirror, repeat, twist, bend) are not where their own transform says:
      // their world bound is the container's.
      const warped = kindOf(n.kind).kind !== "group";
      if (n.children) {
        if (warped) walk(n.children, (c) => info.has(c.id) && out.set(c.id, out.get(n.id)!));
        else go(n.children, parent ? composeAffine(parent, a.local) : a.local);
      }
    }
  };
  go(scene.nodes, null);
  return out;
}

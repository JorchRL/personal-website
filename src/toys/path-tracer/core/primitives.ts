// Scene objects → world-space primitives, each a 24-float record laid out
// exactly as the GPU reads it (six RGBA texels), so the CPU picking, the BVH
// builder and the tests all work on the bytes the shader sees.
//
//   texel 0: a.xyz, type           texel 3: d.xyz, object index
//   texel 1: b.xyz, material index texel 4: e.xyz, —
//   texel 2: c.xyz, light index    texel 5: f.xyz, —
//
//   sphere   a = centre, b.x = radius
//   quad     a = corner, b = edge u, c = edge v, d = unit normal (u × v)
//   box      a = centre, b, c, d = unit local axes, e = half extents
//   triangle a, b, c = corners, d, e, f = corner normals

import { getMesh } from "./meshes";
import type { Scene, SceneObject } from "./scene";
import { add, basisFromEuler, cross, length, max3, min3, mul, normalize, rotate, sub, type Vec3 } from "./vec";

export const PRIM_FLOATS = 24;
export const PRIM_TEXELS = 6;

export const SPHERE = 0;
export const QUAD = 1;
export const BOX = 2;
export const TRIANGLE = 3;

export type Primitives = {
  /** PRIM_FLOATS per primitive. */
  data: Float32Array;
  count: number;
};

const field = (data: Float32Array, i: number, slot: number): Vec3 => {
  const o = i * PRIM_FLOATS + slot * 4;
  return [data[o], data[o + 1], data[o + 2]];
};

export const primType = (p: Primitives, i: number) => p.data[i * PRIM_FLOATS + 3];
export const primMaterial = (p: Primitives, i: number) => p.data[i * PRIM_FLOATS + 7];
export const primLight = (p: Primitives, i: number) => p.data[i * PRIM_FLOATS + 11];
export const primObject = (p: Primitives, i: number) => p.data[i * PRIM_FLOATS + 15];
export const primField = (p: Primitives, i: number, slot: number) => field(p.data, i, slot);

/** How many primitives an object becomes. */
function primCount(o: SceneObject): number {
  return o.shape.kind === "mesh" ? getMesh(o.shape.mesh).positions.length / 9 : 1;
}

/** Writes every object of the scene as primitives. Material index = object index: each object owns its material. */
export function flatten(objects: SceneObject[]): Primitives {
  const count = objects.reduce((n, o) => n + primCount(o), 0);
  const data = new Float32Array(count * PRIM_FLOATS);
  let i = 0;
  const put = (type: number, obj: number, slots: Vec3[]) => {
    const o = i * PRIM_FLOATS;
    slots.forEach((v, s) => data.set(v, o + s * 4));
    data[o + 3] = type;
    data[o + 7] = obj;
    data[o + 11] = -1;
    data[o + 15] = obj;
    i++;
  };
  objects.forEach((obj, index) => {
    const basis = basisFromEuler(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
    const shape = obj.shape;
    switch (shape.kind) {
      case "sphere":
        put(SPHERE, index, [obj.position, [shape.radius, 0, 0]]);
        break;
      case "quad": {
        const [w, d] = shape.size;
        // u along local z, v along local x, so u × v = local +y: the face.
        const u = mul(basis[2], d);
        const v = mul(basis[0], w);
        const corner = sub(sub(obj.position, mul(u, 0.5)), mul(v, 0.5));
        put(QUAD, index, [corner, u, v, normalize(cross(u, v))]);
        break;
      }
      case "box":
        put(BOX, index, [obj.position, basis[0], basis[1], basis[2], mul(shape.size, 0.5)]);
        break;
      case "mesh": {
        const mesh = getMesh(shape.mesh);
        const s = shape.scale;
        const P = mesh.positions;
        const N = mesh.normals;
        for (let t = 0; t < P.length; t += 9) {
          const corner = (k: number): Vec3 => add(obj.position, rotate(basis, [P[t + k] * s, P[t + k + 1] * s, P[t + k + 2] * s]));
          const normal = (k: number): Vec3 => normalize(rotate(basis, [N[t + k], N[t + k + 1], N[t + k + 2]]));
          put(TRIANGLE, index, [corner(0), corner(3), corner(6), normal(0), normal(3), normal(6)]);
        }
        break;
      }
    }
  });
  return { data, count };
}

/** The axis-aligned box around primitive i, padded so a flat quad still has thickness. */
export function primBounds(p: Primitives, i: number): { min: Vec3; max: Vec3 } {
  const type = primType(p, i);
  const a = primField(p, i, 0);
  const b = primField(p, i, 1);
  const c = primField(p, i, 2);
  let lo: Vec3;
  let hi: Vec3;
  if (type === SPHERE) {
    const r = b[0];
    lo = sub(a, [r, r, r]);
    hi = add(a, [r, r, r]);
  } else if (type === QUAD) {
    const corners = [a, add(a, b), add(a, c), add(add(a, b), c)];
    lo = corners.reduce(min3);
    hi = corners.reduce(max3);
  } else if (type === BOX) {
    const d = primField(p, i, 3);
    const h = primField(p, i, 4);
    const ext: Vec3 = [0, 1, 2].map((k) => Math.abs(b[k]) * h[0] + Math.abs(c[k]) * h[1] + Math.abs(d[k]) * h[2]) as Vec3;
    lo = sub(a, ext);
    hi = add(a, ext);
  } else {
    lo = min3(min3(a, b), c);
    hi = max3(max3(a, b), c);
  }
  const pad = 1e-4;
  return { min: sub(lo, [pad, pad, pad]), max: add(hi, [pad, pad, pad]) };
}

/** Surface area of an emitting primitive (sphere or quad). */
export function primArea(p: Primitives, i: number): number {
  const type = primType(p, i);
  if (type === SPHERE) {
    const r = primField(p, i, 1)[0];
    return 4 * Math.PI * r * r;
  }
  if (type === QUAD) return length(cross(primField(p, i, 1), primField(p, i, 2)));
  return 0;
}

/** A scene's objects, flattened. */
export const scenePrimitives = (scene: Scene) => flatten(scene.objects);

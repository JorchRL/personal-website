// A scene packed for the GPU: the primitives in BVH order, the BVH nodes,
// one material per object, and the light list with the probability of
// picking each light (and the sky) for next-event estimation. Everything
// goes into RGBA32F textures TEX_W texels wide, fetched by index in the
// shader; the light list is a small uniform array.
//
// Materials, four texels each:
//   0: colour.rgb, kind        1: α (roughness²), ior, dispersion, —
//   2: σ_a.rgb (absorption per unit length), —   3: emitted radiance.rgb, —

import { buildBvh, NODE_FLOATS, type Bvh } from "./bvh";
import { flatten, primArea, primMaterial, primType, PRIM_FLOATS, QUAD, SPHERE } from "./primitives";
import type { Material, MaterialKind, Scene } from "./scene";
import { luminance, type Vec3 } from "./vec";

export const TEX_W = 2048;
export const MAX_LIGHTS = 16;
export const MATERIAL_TEXELS = 4;

export const KIND_CODE: Record<MaterialKind, number> = { diffuse: 0, metal: 1, plastic: 2, glass: 3, emissive: 4 };

/** Below this α a metal or glass is a perfect mirror or a smooth interface (a delta lobe). */
export const DELTA_ALPHA = 1e-3;
/** The narrowest lobe a coated (plastic) surface gets: it always takes light samples. */
export const MIN_COAT_ALPHA = 2e-3;

export type Packed = {
  bvh: Bvh;
  prims: Float32Array;
  nodes: Float32Array;
  materials: Float32Array;
  /** 4 floats per light: primitive index (BVH order), CDF upper bound, selection probability, type. */
  lights: Float32Array;
  lightCount: number;
  /** Probability that a light sample goes to the sky. */
  envProb: number;
};

/** Rows a texture needs for `texels` texels, TEX_W wide. */
export const rowsFor = (texels: number) => Math.max(1, Math.ceil(texels / TEX_W));

const pad = (data: Float32Array, texels: number) => {
  const out = new Float32Array(rowsFor(texels) * TEX_W * 4);
  out.set(data);
  return out;
};

export function emitted(m: Material): Vec3 {
  return m.kind === "emissive" ? [m.emission[0] * m.power, m.emission[1] * m.power, m.emission[2] * m.power] : [0, 0, 0];
}

export function alphaOf(m: Material): number {
  const a = m.roughness * m.roughness;
  if (m.kind === "plastic") return Math.max(MIN_COAT_ALPHA, a);
  return a < DELTA_ALPHA ? 0 : a;
}

export function packMaterials(scene: Scene): Float32Array {
  const data = new Float32Array(scene.objects.length * MATERIAL_TEXELS * 4);
  scene.objects.forEach((o, i) => {
    const m = o.material;
    const k = i * MATERIAL_TEXELS * 4;
    data.set([...m.color, KIND_CODE[m.kind]], k);
    data.set([alphaOf(m), m.ior, m.dispersion, 0], k + 4);
    data.set([...m.absorb.map((a) => -Math.log(Math.max(1e-4, a))), 0] as number[], k + 8);
    data.set([...emitted(m), 0], k + 12);
  });
  return pad(data, scene.objects.length * MATERIAL_TEXELS);
}

/**
 * Packs the scene. `envMeanLuminance` is the sky's mean radiance; with the
 * lights' powers (π · L · area) it sets how often a light sample goes to the
 * sky rather than to a lamp.
 */
export function packScene(scene: Scene, envMeanLuminance: number): Packed {
  const bvh = buildBvh(flatten(scene.objects));
  const p = bvh.prims;

  // The lights: emitting spheres and quads, in BVH order. Each primitive's light slot is written back into its record.
  const found: { prim: number; power: number; type: number }[] = [];
  for (let i = 0; i < p.count && found.length < MAX_LIGHTS; i++) {
    const type = primType(p, i);
    if (type !== SPHERE && type !== QUAD) continue;
    const m = scene.objects[primMaterial(p, i)].material;
    const L = luminance(emitted(m));
    if (L <= 0) continue;
    found.push({ prim: i, power: Math.PI * L * primArea(p, i), type });
  }
  const lightPower = found.reduce((s, l) => s + l.power, 0);

  // The sky's power through a sphere around the scene (radius from the root box, capped): π · L̄ · 4πR².
  const N = bvh.nodes;
  const lo = [0, 1, 2].map((k) => Math.min(N[k], N[7] < 0 ? Infinity : N[8 + k]));
  const hi = [4, 5, 6].map((k) => Math.max(N[k], N[15] < 0 ? -Infinity : N[8 + k]));
  const extent = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  const R = Math.min(3, Math.max(0.5, extent));
  const envPower = envMeanLuminance > 0 ? Math.PI * envMeanLuminance * 4 * Math.PI * R * R : 0;
  let envProb = envPower + lightPower > 0 ? envPower / (envPower + lightPower) : 0;
  if (envPower > 0 && lightPower > 0) envProb = Math.min(0.9, Math.max(0.1, envProb));
  if (lightPower === 0) envProb = envPower > 0 ? 1 : 0;

  const lights = new Float32Array(MAX_LIGHTS * 4);
  let cdf = 0;
  found.forEach((l, k) => {
    const share = lightPower > 0 ? l.power / lightPower : 0;
    cdf += share;
    lights.set([l.prim, k === found.length - 1 ? 1 : cdf, (1 - envProb) * share, l.type], k * 4);
    p.data[l.prim * PRIM_FLOATS + 11] = k;
  });

  return {
    bvh,
    prims: pad(p.data, p.count * (PRIM_FLOATS / 4)),
    nodes: pad(bvh.nodes, bvh.nodeCount * (NODE_FLOATS / 4)),
    materials: packMaterials(scene),
    lights,
    lightCount: found.length,
    envProb,
  };
}

// The sampling routines, in TypeScript, line for line as the shader has them
// (gl/glsl/sampler.ts, bsdf.ts, lights.ts), so their distributions and
// densities can be tested: each pdf integrates to one, each sampler draws
// what its pdf says, the sequence is stratified.
//
// Directions are in a local shading frame with the normal along +z; wo points
// away from the surface toward where the light goes (the viewer), wi toward
// where it comes from.

import type { Vec3 } from "./vec";

// ---------------------------------------------------------------------------
// The sequence: Sobol (0,2) points in pairs of dimensions, shuffled and
// Owen-scrambled per pixel and per pair by hashing (Burley 2020, "Practical
// Hash-based Owen Scrambling", with Vegdahl's 2021 improved Laine–Karras hash).
// ---------------------------------------------------------------------------

const u32 = (x: number) => x >>> 0;

export function reverseBits(x: number): number {
  x = u32(((x >>> 1) & 0x55555555) | ((x & 0x55555555) << 1));
  x = u32(((x >>> 2) & 0x33333333) | ((x & 0x33333333) << 2));
  x = u32(((x >>> 4) & 0x0f0f0f0f) | ((x & 0x0f0f0f0f) << 4));
  x = u32(((x >>> 8) & 0x00ff00ff) | ((x & 0x00ff00ff) << 8));
  return u32((x >>> 16) | (x << 16));
}

/** A permutation of the reversed bits that only lets lower bits affect higher ones: an Owen scramble. */
export function laineKarras(x: number, seed: number): number {
  x = u32(x ^ Math.imul(x, 0x3d20adea));
  x = u32(x + seed);
  x = u32(Math.imul(x, (seed >>> 16) | 1));
  x = u32(x ^ Math.imul(x, 0x05526c56));
  x = u32(x ^ Math.imul(x, 0x53a22864));
  return x;
}

export const owen = (x: number, seed: number) => reverseBits(laineKarras(reverseBits(x), seed));

/** A 32-bit integer hash (Wellons' lowbias32), for seeds. */
export function hash(x: number): number {
  x = u32(x ^ (x >>> 16));
  x = u32(Math.imul(x, 0x7feb352d));
  x = u32(x ^ (x >>> 15));
  x = u32(Math.imul(x, 0x846ca68b));
  return u32(x ^ (x >>> 16));
}

/** Sobol's second dimension: direction numbers v_i = v_{i-1} ^ (v_{i-1} >> 1). The first is the bit reversal. */
export function sobol1(index: number): number {
  let v = 0x80000000;
  let x = 0;
  for (let bit = 0; bit < 32 && index; bit++, index >>>= 1) {
    if (index & 1) x ^= v;
    v = u32(v ^ (v >>> 1));
  }
  return u32(x);
}

/**
 * Sobol's second dimension without the loop, bit-reversed: bit j of the result
 * is the XOR of the index's bits k ⊇ j (binomial(k, j) is odd exactly then, by
 * Lucas's theorem), a superset transform in five steps. sobol1(i) = reverseBits(sobol1Reversed(i)).
 */
export function sobol1Reversed(x: number): number {
  x = u32(x ^ ((x & 0xaaaaaaaa) >>> 1));
  x = u32(x ^ ((x & 0xcccccccc) >>> 2));
  x = u32(x ^ ((x & 0xf0f0f0f0) >>> 4));
  x = u32(x ^ ((x & 0xff00ff00) >>> 8));
  return u32(x ^ (x >>> 16));
}

/**
 * Sample `index` of 2D pair `dim` for the pixel whose seed is `pixelSeed`, in [0, 1)².
 * The index is shuffled (Owen-scrambled), then each coordinate Owen-scrambled:
 * owen(reverseBits(i)) = reverseBits(lk(i)) and owen(sobol1(i)) = reverseBits(lk(sobol1Reversed(i))),
 * so only three reversals remain.
 */
export function sobolOwen2(index: number, pixelSeed: number, dim: number): [number, number] {
  const seed = hash(u32(pixelSeed ^ Math.imul(dim + 1, 0x9e3779b9)));
  const i = owen(index, seed);
  const x = reverseBits(laineKarras(i, hash(u32(seed ^ 0xa511e9b3))));
  const y = reverseBits(laineKarras(sobol1Reversed(i), hash(u32(seed ^ 0x63d83595))));
  // 24 bits, so the float is never rounded up to 1.
  return [(x >>> 8) / 16777216, (y >>> 8) / 16777216];
}

// ---------------------------------------------------------------------------
// Hemisphere, sphere and cone
// ---------------------------------------------------------------------------

export function cosineHemisphere(u: [number, number]): Vec3 {
  const r = Math.sqrt(u[0]);
  const phi = 2 * Math.PI * u[1];
  return [r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(Math.max(0, 1 - u[0]))];
}
export const cosinePdf = (w: Vec3) => Math.max(0, w[2]) / Math.PI;

export function uniformSphere(u: [number, number]): Vec3 {
  const z = 1 - 2 * u[0];
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  const phi = 2 * Math.PI * u[1];
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}

/**
 * A direction in the cone about +z of half-angle θmax, uniform in solid angle.
 * oneMinusCos = 1 − cos θmax, passed in so a small cone keeps its precision.
 */
export function uniformCone(u: [number, number], oneMinusCos: number): Vec3 {
  const cosT = 1 - u[0] * oneMinusCos;
  const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
  const phi = 2 * Math.PI * u[1];
  return [sinT * Math.cos(phi), sinT * Math.sin(phi), cosT];
}
export const conePdf = (oneMinusCos: number) => 1 / (2 * Math.PI * oneMinusCos);

/** 1 − cos θmax of the cone a sphere of radius r subtends from distance d (> r), without cancellation. */
export function sphereOneMinusCos(r: number, d: number): number {
  const sin2 = Math.min(1, (r * r) / (d * d));
  return sin2 / (1 + Math.sqrt(1 - sin2));
}

// ---------------------------------------------------------------------------
// GGX (Trowbridge–Reitz), Smith height-correlated masking, visible-normal
// sampling (Heitz 2018).
// ---------------------------------------------------------------------------

export function ggxD(h: Vec3, a: number): number {
  const c2 = h[2] * h[2];
  if (h[2] <= 0) return 0;
  const a2 = a * a;
  const d = c2 * (a2 - 1) + 1;
  return a2 / (Math.PI * d * d);
}

export function smithLambda(w: Vec3, a: number): number {
  const c2 = w[2] * w[2];
  const s2 = Math.max(0, 1 - c2);
  if (s2 <= 0) return 0;
  const t2 = s2 / Math.max(c2, 1e-12);
  return (-1 + Math.sqrt(1 + a * a * t2)) / 2;
}
export const smithG1 = (w: Vec3, a: number) => 1 / (1 + smithLambda(w, a));
export const smithG2 = (wo: Vec3, wi: Vec3, a: number) => 1 / (1 + smithLambda(wo, a) + smithLambda(wi, a));

/** A microfacet normal drawn from the normals wo can see (wo.z > 0). */
export function sampleVndf(wo: Vec3, a: number, u: [number, number]): Vec3 {
  const vh = norm([a * wo[0], a * wo[1], wo[2]]);
  const lensq = vh[0] * vh[0] + vh[1] * vh[1];
  const t1: Vec3 = lensq > 0 ? [-vh[1] / Math.sqrt(lensq), vh[0] / Math.sqrt(lensq), 0] : [1, 0, 0];
  const t2 = crossv(vh, t1);
  const r = Math.sqrt(u[0]);
  const phi = 2 * Math.PI * u[1];
  const p1 = r * Math.cos(phi);
  let p2 = r * Math.sin(phi);
  const s = 0.5 * (1 + vh[2]);
  p2 = (1 - s) * Math.sqrt(Math.max(0, 1 - p1 * p1)) + s * p2;
  const p3 = Math.sqrt(Math.max(0, 1 - p1 * p1 - p2 * p2));
  const nh: Vec3 = [p1 * t1[0] + p2 * t2[0] + p3 * vh[0], p1 * t1[1] + p2 * t2[1] + p3 * vh[1], p1 * t1[2] + p2 * t2[2] + p3 * vh[2]];
  return norm([a * nh[0], a * nh[1], Math.max(1e-6, nh[2])]);
}

/** Density of sampleVndf's h: D_wo(h) = G1(wo) · max(0, wo·h) · D(h) / wo.z. */
export function vndfPdf(wo: Vec3, h: Vec3, a: number): number {
  return (smithG1(wo, a) * Math.max(0, dotv(wo, h)) * ggxD(h, a)) / wo[2];
}

/** Density of the reflected direction wi when h is drawn by sampleVndf: D_wo(h) / (4 wo·h). */
export function ggxReflectPdf(wo: Vec3, wi: Vec3, a: number): number {
  const h = norm([wo[0] + wi[0], wo[1] + wi[1], wo[2] + wi[2]]);
  const oh = dotv(wo, h);
  if (oh <= 0) return 0;
  return vndfPdf(wo, h, a) / (4 * oh);
}

export const reflect = (wo: Vec3, h: Vec3): Vec3 => {
  const d = 2 * dotv(wo, h);
  return [d * h[0] - wo[0], d * h[1] - wo[1], d * h[2] - wo[2]];
};

// ---------------------------------------------------------------------------
// Fresnel
// ---------------------------------------------------------------------------

/** Unpolarised Fresnel reflectance of a dielectric, exact. cosI > 0 on the incident side; eta = n_transmitted / n_incident. */
export function fresnelDielectric(cosI: number, eta: number): number {
  const sinT2 = (1 - cosI * cosI) / (eta * eta);
  if (sinT2 >= 1) return 1; // total internal reflection
  const cosT = Math.sqrt(1 - sinT2);
  const rs = (cosI - eta * cosT) / (cosI + eta * cosT);
  const rp = (eta * cosI - cosT) / (eta * cosI + cosT);
  return 0.5 * (rs * rs + rp * rp);
}

/** Schlick's approximation with an RGB reflectance at normal incidence (the metals' Fresnel). */
export function fresnelSchlick(cos: number, f0: Vec3): Vec3 {
  const m = Math.pow(1 - Math.max(0, Math.min(1, cos)), 5);
  return [f0[0] + (1 - f0[0]) * m, f0[1] + (1 - f0[1]) * m, f0[2] + (1 - f0[2]) * m];
}

/** Refracts wo (pointing away, on the +h side) through a facet h with relative index eta = n_t / n_i; null on total internal reflection. */
export function refract(wo: Vec3, h: Vec3, eta: number): Vec3 | null {
  const cosI = dotv(wo, h);
  const sinT2 = (1 - cosI * cosI) / (eta * eta);
  if (sinT2 >= 1) return null;
  const cosT = Math.sqrt(1 - sinT2);
  const k = cosI / eta - cosT;
  return [-wo[0] / eta + k * h[0], -wo[1] / eta + k * h[1], -wo[2] / eta + k * h[2]];
}

// ---------------------------------------------------------------------------
// The rough dielectric (Walter et al. 2007): reflection and transmission
// through GGX facets, the lobe picked by the facet's Fresnel. Its pdf, as a
// density over the whole sphere of wi.
// ---------------------------------------------------------------------------

export function roughDielectricPdf(wo: Vec3, wi: Vec3, a: number, eta: number): number {
  if (wi[2] > 0) {
    const h = norm([wo[0] + wi[0], wo[1] + wi[1], wo[2] + wi[2]]);
    const F = fresnelDielectric(dotv(wo, h), eta);
    return F * ggxReflectPdf(wo, wi, a);
  }
  // Transmission: the half vector of refraction, h ∝ −(wo + eta·wi), on the +z side.
  let h: Vec3 = [-(wo[0] + eta * wi[0]), -(wo[1] + eta * wi[1]), -(wo[2] + eta * wi[2])];
  h = norm(h);
  if (h[2] < 0) h = [-h[0], -h[1], -h[2]];
  const oh = dotv(wo, h);
  const ih = dotv(wi, h);
  if (oh <= 0 || ih >= 0) return 0;
  const F = fresnelDielectric(oh, eta);
  const denom = oh + eta * ih;
  const jacobian = (eta * eta * Math.abs(ih)) / (denom * denom);
  return (1 - F) * vndfPdf(wo, h, a) * jacobian;
}

/** Draws wi from the rough dielectric; returns it with the throughput weight f·|cos|/pdf (G2/G1 for either lobe). */
export function sampleRoughDielectric(
  wo: Vec3,
  a: number,
  eta: number,
  u: [number, number],
  uLobe: number,
): { wi: Vec3; weight: number } | null {
  const h = sampleVndf(wo, a, u);
  const F = fresnelDielectric(dotv(wo, h), eta);
  let wi: Vec3 | null;
  if (uLobe < F) {
    wi = reflect(wo, h);
    if (wi[2] <= 0) return null;
  } else {
    wi = refract(wo, h, eta);
    if (!wi || wi[2] >= 0) return null;
  }
  return { wi, weight: smithG2(wo, wi, a) / smithG1(wo, a) };
}

// ---------------------------------------------------------------------------
// Multiple importance sampling
// ---------------------------------------------------------------------------

/** Veach's power heuristic, β = 2, for one sample from each of two strategies. */
export function powerHeuristic(pdfA: number, pdfB: number): number {
  const a = pdfA * pdfA;
  const b = pdfB * pdfB;
  return a + b > 0 ? a / (a + b) : 0;
}

// ---------------------------------------------------------------------------

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}
function dotv(a: Vec3, b: Vec3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function crossv(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

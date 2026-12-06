// The XPBD constraint projections. Each constraint C(x) = 0 with compliance α
// (the inverse of its stiffness) moves its particles by
//
//   Δλ = −C / (Σ wᵢ |∇ᵢC|² + α / Δt²),   Δxᵢ = wᵢ ∇ᵢC Δλ
//
// with wᵢ the inverse masses and Δt the substep. The solver runs one
// iteration per substep ("small steps"), so the multiplier λ starts at zero
// each time and the α λ term of full XPBD drops out. α = 0 is a rigid
// constraint; a pinned particle (w = 0) never moves.

import type { Constraints } from "./topology";
import { SHEAR, SOFT, STRETCH } from "./topology";
import type { World } from "./world";

export type Compliance = {
  stretch: number;
  shear: number;
  /** A cloth edge shorter than its rest length: woven cloth buckles rather than resist it. */
  compress: number;
  /** A soft body's edges. */
  soft: number;
  bend: number;
  /** A jelly's tetrahedra, and a balloon's enclosed volume. */
  volume: number;
};

/**
 * Distance constraints: C = |xb − xa| − rest. A cloth edge (stretch or
 * shear) under compression takes the larger of its compliance and the
 * compression compliance.
 */
export function solveDistances(world: World, c: Constraints, comp: Compliance, dt: number) {
  const { x, w } = world;
  const { da, db, dRest, dKind, nd } = c;
  const inv = 1 / (dt * dt);
  const alphas = [0, 0, 0];
  alphas[STRETCH] = comp.stretch * inv;
  alphas[SHEAR] = comp.shear * inv;
  alphas[SOFT] = comp.soft * inv;
  const squash = [Math.max(comp.stretch, comp.compress) * inv, Math.max(comp.shear, comp.compress) * inv, alphas[SOFT]];
  for (let k = 0; k < nd; k++) {
    const a = da[k], b = db[k];
    const wa = w[a], wb = w[b];
    const ws = wa + wb;
    if (ws === 0) continue;
    const a3 = a * 3, b3 = b * 3;
    const dx = x[b3] - x[a3], dy = x[b3 + 1] - x[a3 + 1], dz = x[b3 + 2] - x[a3 + 2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-12) continue;
    const C = len - dRest[k];
    const dl = -C / (ws + (C < 0 ? squash : alphas)[dKind[k]]) / len;
    x[a3] -= wa * dl * dx;
    x[a3 + 1] -= wa * dl * dy;
    x[a3 + 2] -= wa * dl * dz;
    x[b3] += wb * dl * dx;
    x[b3 + 1] += wb * dl * dy;
    x[b3 + 2] += wb * dl * dz;
  }
}

/**
 * The gradients of the dihedral angle (topology.ts `dihedral`) with respect to
 * o1, o2, e0, e1, written into `g` (12 numbers). Bridson, Marino and Fedkiw's
 * formulas (2003): unlike the arccos form, they stay finite when the two
 * triangles are flat or folded shut. Returns the angle itself, or NaN for a
 * degenerate pair (a zero-area triangle).
 */
export function dihedralGradients(x: Float64Array, o1: number, o2: number, e0: number, e1: number, g: Float64Array): number {
  const a = o1 * 3, b = o2 * 3, c = e0 * 3, d = e1 * 3;
  const ex = x[d] - x[c], ey = x[d + 1] - x[c + 1], ez = x[d + 2] - x[c + 2];
  const le = Math.sqrt(ex * ex + ey * ey + ez * ez);
  // n1 = (o1 − e0) × (o1 − e1), n2 = (o2 − e1) × (o2 − e0)
  const p1x = x[a] - x[c], p1y = x[a + 1] - x[c + 1], p1z = x[a + 2] - x[c + 2];
  const q1x = x[a] - x[d], q1y = x[a + 1] - x[d + 1], q1z = x[a + 2] - x[d + 2];
  const n1x = p1y * q1z - p1z * q1y, n1y = p1z * q1x - p1x * q1z, n1z = p1x * q1y - p1y * q1x;
  const p2x = x[b] - x[d], p2y = x[b + 1] - x[d + 1], p2z = x[b + 2] - x[d + 2];
  const q2x = x[b] - x[c], q2y = x[b + 1] - x[c + 1], q2z = x[b + 2] - x[c + 2];
  const n2x = p2y * q2z - p2z * q2y, n2y = p2z * q2x - p2x * q2z, n2z = p2x * q2y - p2y * q2x;
  const s1 = n1x * n1x + n1y * n1y + n1z * n1z;
  const s2 = n2x * n2x + n2y * n2y + n2z * n2z;
  if (s1 < 1e-24 || s2 < 1e-24 || le < 1e-12) return NaN;
  const k1 = 1 / s1, k2 = 1 / s2;
  // ∇o1 = −|e| n1/|n1|², ∇o2 = −|e| n2/|n2|² (signs for this module's angle).
  g[0] = -le * n1x * k1; g[1] = -le * n1y * k1; g[2] = -le * n1z * k1;
  g[3] = -le * n2x * k2; g[4] = -le * n2y * k2; g[5] = -le * n2z * k2;
  // ∇e0 and ∇e1: the edge ends share the rest, so the four sum to zero.
  const t1 = (q1x * ex + q1y * ey + q1z * ez) / le; // (o1 − e1)·ê
  const t2 = (p2x * ex + p2y * ey + p2z * ez) / le; // (o2 − e1)·ê
  const u1 = (p1x * ex + p1y * ey + p1z * ez) / le; // (o1 − e0)·ê
  const u2 = (q2x * ex + q2y * ey + q2z * ez) / le; // (o2 − e0)·ê
  g[6] = -(t1 * n1x * k1 + t2 * n2x * k2);
  g[7] = -(t1 * n1y * k1 + t2 * n2y * k2);
  g[8] = -(t1 * n1z * k1 + t2 * n2z * k2);
  g[9] = u1 * n1x * k1 + u2 * n2x * k2;
  g[10] = u1 * n1y * k1 + u2 * n2y * k2;
  g[11] = u1 * n1z * k1 + u2 * n2z * k2;
  // The angle, as in topology.ts `dihedral`: atan2 of (n1 × n2)·ê and n1·n2.
  const cx = n1y * n2z - n1z * n2y, cy = n1z * n2x - n1x * n2z, cz = n1x * n2y - n1y * n2x;
  return Math.atan2((cx * ex + cy * ey + cz * ez) / le, n1x * n2x + n1y * n2y + n1z * n2z);
}

const grad = new Float64Array(12);

/** Bending: C = θ − θ₀ at each shared edge, with compliance α / k (k from the rest shape). */
export function solveBending(world: World, c: Constraints, comp: Compliance, dt: number) {
  const { x, w } = world;
  const { bq, bRest, bK, nb } = c;
  const inv = 1 / (dt * dt);
  for (let k = 0; k < nb; k++) {
    const i0 = bq[k * 4], i1 = bq[k * 4 + 1], i2 = bq[k * 4 + 2], i3 = bq[k * 4 + 3];
    const w0 = w[i0], w1 = w[i1], w2 = w[i2], w3 = w[i3];
    if (w0 + w1 + w2 + w3 === 0) continue;
    const theta = dihedralGradients(x, i0, i1, i2, i3, grad);
    if (theta !== theta) continue;
    let C = theta - bRest[k];
    if (C > Math.PI) C -= 2 * Math.PI;
    else if (C < -Math.PI) C += 2 * Math.PI;
    const g = grad;
    const sum =
      w0 * (g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) +
      w1 * (g[3] * g[3] + g[4] * g[4] + g[5] * g[5]) +
      w2 * (g[6] * g[6] + g[7] * g[7] + g[8] * g[8]) +
      w3 * (g[9] * g[9] + g[10] * g[10] + g[11] * g[11]);
    let dl = -C / (sum + (comp.bend / bK[k]) * inv);
    if (!Number.isFinite(dl)) continue;
    // A trust region: no particle moves more than a fifth of the hinge's
    // length in one projection. The angle is far from linear in the
    // positions, and a rigid hinge forced against pins or a fold otherwise
    // overshoots and blows up; in ordinary motion the corrections are far smaller.
    const le = Math.hypot(x[i3 * 3] - x[i2 * 3], x[i3 * 3 + 1] - x[i2 * 3 + 1], x[i3 * 3 + 2] - x[i2 * 3 + 2]);
    const move = Math.abs(dl) * Math.max(w0 * Math.hypot(g[0], g[1], g[2]), w1 * Math.hypot(g[3], g[4], g[5]), w2 * Math.hypot(g[6], g[7], g[8]), w3 * Math.hypot(g[9], g[10], g[11]));
    if (move > 0.2 * le) dl *= (0.2 * le) / move;
    for (let j = 0; j < 3; j++) {
      x[i0 * 3 + j] += w0 * dl * g[j];
      x[i1 * 3 + j] += w1 * dl * g[3 + j];
      x[i2 * 3 + j] += w2 * dl * g[6 + j];
      x[i3 * 3 + j] += w3 * dl * g[9 + j];
    }
  }
}

/** For each corner j, the other three in an order whose cross product gives ∂V/∂x_j × 6. */
const TET_ORDER = [
  [1, 3, 2],
  [0, 2, 3],
  [0, 3, 1],
  [0, 1, 2],
];

/** Tetrahedron volumes: C = V − V₀ (a jelly keeps its volume locally). */
export function solveTets(world: World, comp: Compliance, dt: number) {
  const { x, w, tets, tetRest, ntet } = world;
  const alpha = comp.volume / (dt * dt);
  const g = grad;
  for (let t = 0; t < ntet; t++) {
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      const [p, q, s] = TET_ORDER[j];
      const i0 = tets[t * 4 + p] * 3, i1 = tets[t * 4 + q] * 3, i2 = tets[t * 4 + s] * 3;
      const ux = x[i1] - x[i0], uy = x[i1 + 1] - x[i0 + 1], uz = x[i1 + 2] - x[i0 + 2];
      const vx = x[i2] - x[i0], vy = x[i2 + 1] - x[i0 + 1], vz = x[i2 + 2] - x[i0 + 2];
      g[j * 3] = (uy * vz - uz * vy) / 6;
      g[j * 3 + 1] = (uz * vx - ux * vz) / 6;
      g[j * 3 + 2] = (ux * vy - uy * vx) / 6;
      sum += w[tets[t * 4 + j]] * (g[j * 3] ** 2 + g[j * 3 + 1] ** 2 + g[j * 3 + 2] ** 2);
    }
    if (sum === 0) continue;
    const a = tets[t * 4] * 3, b = tets[t * 4 + 1] * 3, c = tets[t * 4 + 2] * 3, d = tets[t * 4 + 3] * 3;
    const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
    const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
    const qx = x[d] - x[a], qy = x[d + 1] - x[a + 1], qz = x[d + 2] - x[a + 2];
    const vol = (ux * (vy * qz - vz * qy) + uy * (vz * qx - vx * qz) + uz * (vx * qy - vy * qx)) / 6;
    const dl = -(vol - tetRest[t]) / (sum + alpha);
    for (let j = 0; j < 4; j++) {
      const i = tets[t * 4 + j];
      const s = w[i] * dl;
      x[i * 3] += s * g[j * 3];
      x[i * 3 + 1] += s * g[j * 3 + 1];
      x[i * 3 + 2] += s * g[j * 3 + 2];
    }
  }
}

/**
 * A closed skin's enclosed volume: C = V − p V₀, one constraint over the whole
 * balloon (p > 1 inflates it). ∇ᵢV = ⅙ Σ over its triangles (xⱼ × xₖ).
 * `scratch` holds 3 numbers per particle.
 */
export function solveVolume(world: World, triStart: number, triEnd: number, pStart: number, pEnd: number, target: number, comp: Compliance, dt: number, scratch: Float64Array) {
  const { x, w, tris } = world;
  scratch.fill(0, pStart * 3, pEnd * 3);
  let vol = 0;
  for (let t = triStart; t < triEnd; t++) {
    const ia = tris[t * 3] * 3, ib = tris[t * 3 + 1] * 3, ic = tris[t * 3 + 2] * 3;
    const ax = x[ia], ay = x[ia + 1], az = x[ia + 2];
    const bx = x[ib], by = x[ib + 1], bz = x[ib + 2];
    const cx = x[ic], cy = x[ic + 1], cz = x[ic + 2];
    // b × c, c × a, a × b
    const bcx = by * cz - bz * cy, bcy = bz * cx - bx * cz, bcz = bx * cy - by * cx;
    vol += ax * bcx + ay * bcy + az * bcz;
    scratch[ia] += bcx; scratch[ia + 1] += bcy; scratch[ia + 2] += bcz;
    scratch[ib] += cy * az - cz * ay; scratch[ib + 1] += cz * ax - cx * az; scratch[ib + 2] += cx * ay - cy * ax;
    scratch[ic] += ay * bz - az * by; scratch[ic + 1] += az * bx - ax * bz; scratch[ic + 2] += ax * by - ay * bx;
  }
  vol /= 6;
  let sum = 0;
  for (let i = pStart; i < pEnd; i++) {
    const g0 = scratch[i * 3] / 6, g1 = scratch[i * 3 + 1] / 6, g2 = scratch[i * 3 + 2] / 6;
    sum += w[i] * (g0 * g0 + g1 * g1 + g2 * g2);
  }
  if (sum === 0) return vol;
  const dl = -(vol - target) / (sum + comp.volume / (dt * dt));
  for (let i = pStart; i < pEnd; i++) {
    const s = (w[i] * dl) / 6;
    x[i * 3] += s * scratch[i * 3];
    x[i * 3 + 1] += s * scratch[i * 3 + 1];
    x[i * 3 + 2] += s * scratch[i * 3 + 2];
  }
  return vol;
}

/**
 * Tethers: C = |x − x_pin| − L ≤ 0, one-sided and rigid. A particle farther
 * from its pin than the path through the cloth is put back at that distance;
 * nearer, it is free. The pin does not move (w = 0), so the particle takes all
 * of the correction.
 */
export function solveTethers(world: World, c: Constraints, slack: number) {
  const { x } = world;
  const { tI, tP, tL, ntt } = c;
  for (let k = 0; k < ntt; k++) {
    const i = tI[k] * 3, p = tP[k] * 3;
    const dx = x[i] - x[p], dy = x[i + 1] - x[p + 1], dz = x[i + 2] - x[p + 2];
    const d2 = dx * dx + dy * dy + dz * dz;
    const L = tL[k] * slack;
    if (d2 <= L * L) continue;
    const s = L / Math.sqrt(d2);
    x[i] = x[p] + dx * s;
    x[i + 1] = x[p + 1] + dy * s;
    x[i + 2] = x[p + 2] + dz * s;
  }
}

/**
 * Damping along the edges, in the velocity pass: each edge loses the fraction
 * k of its ends' relative speed along it, shared by inverse mass (momentum is
 * kept). It takes energy out of stretching and of the lattice's fast
 * vibrations, and leaves rigid motion and bending alone.
 */
export function dampEdges(world: World, c: Constraints, k: number) {
  const { x, v, w } = world;
  const { da, db, nd } = c;
  for (let e = 0; e < nd; e++) {
    const a = da[e], b = db[e];
    const wa = w[a], wb = w[b];
    const ws = wa + wb;
    if (ws === 0) continue;
    const a3 = a * 3, b3 = b * 3;
    const dx = x[b3] - x[a3], dy = x[b3 + 1] - x[a3 + 1], dz = x[b3 + 2] - x[a3 + 2];
    const l2 = dx * dx + dy * dy + dz * dz;
    if (l2 < 1e-24) continue;
    const rel = ((v[b3] - v[a3]) * dx + (v[b3 + 1] - v[a3 + 1]) * dy + (v[b3 + 2] - v[a3 + 2]) * dz) / l2;
    const s = (k * rel) / ws;
    v[a3] += wa * s * dx;
    v[a3 + 1] += wa * s * dy;
    v[a3 + 2] += wa * s * dz;
    v[b3] -= wb * s * dx;
    v[b3 + 1] -= wb * s * dy;
    v[b3 + 2] -= wb * s * dz;
  }
}

/** Particle p held toward `target` by a spring of compliance α (zero rest length): one finger of the grab. */
export function solveAttachment(world: World, p: number, target: ArrayLike<number>, compliance: number, dt: number) {
  const { x, w } = world;
  const wp = w[p];
  if (wp === 0) return;
  // C = |x − t|, ∇C = n: the correction is −C wp / (wp + α̃) along n, i.e. a fraction of (x − t).
  const s = wp / (wp + compliance / (dt * dt));
  x[p * 3] -= s * (x[p * 3] - target[0]);
  x[p * 3 + 1] -= s * (x[p * 3 + 1] - target[1]);
  x[p * 3 + 2] -= s * (x[p * 3 + 2] - target[2]);
}

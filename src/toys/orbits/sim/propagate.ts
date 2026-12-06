// Two-body propagation on rails: a state (r0, v0) about a body of parameter μ,
// carried Δt seconds along its conic, exactly, with no integrator.
//
// It uses the universal variable χ (Battin; the form in Curtis, Algorithm 3.4,
// and Vallado's starting guesses), so ellipses, parabolas and hyperbolas take
// the same code and nothing breaks as e passes through 1:
//
//   √μ·Δt = (r0·v0/√μ)·χ²·C(αχ²) + (1 − α·r0)·χ³·S(αχ²) + r0·χ,   α = 1/a
//
// solved for χ by Newton's method, then the Lagrange coefficients f, g, ḟ, ġ
// give r = f·r0 + g·v0 and v = ḟ·r0 + ġ·v0. C and S are the Stumpff
// functions. For a closed orbit, whole periods are taken out of Δt first, so a
// time warp of a million seconds costs the same and loses nothing.

import { TAU, dot, norm, type V3 } from "./vec";

/** Stumpff C(z) = (1 − cos √z)/z, with its series near 0. */
export function stumpffC(z: number): number {
  if (z > 1e-6) return (1 - Math.cos(Math.sqrt(z))) / z;
  if (z < -1e-6) return (Math.cosh(Math.sqrt(-z)) - 1) / -z;
  return 1 / 2 - z / 24 + (z * z) / 720;
}

/** Stumpff S(z) = (√z − sin √z)/√z³, with its series near 0. */
export function stumpffS(z: number): number {
  if (z > 1e-6) {
    const s = Math.sqrt(z);
    return (s - Math.sin(s)) / (s * s * s);
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z);
    return (Math.sinh(s) - s) / (s * s * s);
  }
  return 1 / 6 - z / 120 + (z * z) / 5040;
}

export type State = { r: V3; v: V3 };

/** Carries (r0, v0) Δt seconds (either sign) along its conic about μ. */
export function propagateKepler(r0: V3, v0: V3, mu: number, dt: number): State {
  const r0n = norm(r0);
  const v0n2 = dot(v0, v0);
  const sqmu = Math.sqrt(mu);
  const rv = dot(r0, v0);
  const alpha = 2 / r0n - v0n2 / mu;

  // Closed orbit: remove whole periods.
  if (alpha > 1e-15) {
    const T = TAU / (Math.sqrt(mu) * alpha ** 1.5);
    if (Math.abs(dt) > T) dt = dt % T;
  }
  if (dt === 0) return { r: [...r0], v: [...v0] };

  // Vallado's starting guesses.
  let chi: number;
  if (alpha > 1e-15) {
    chi = sqmu * dt * alpha;
  } else if (alpha < -1e-15) {
    const a = 1 / alpha;
    const s = Math.sign(dt);
    const arg = (-2 * mu * alpha * dt) / (rv + s * Math.sqrt(-mu * a) * (1 - r0n * alpha));
    chi = arg > 0 ? s * Math.sqrt(-a) * Math.log(arg) : (sqmu * dt) / r0n;
  } else {
    chi = (sqmu * dt) / r0n;
  }

  let C = 0;
  let S = 0;
  let z = 0;
  let r = r0n;
  for (let iter = 0; iter < 80; iter++) {
    z = alpha * chi * chi;
    C = stumpffC(z);
    S = stumpffS(z);
    const chi2 = chi * chi;
    const F = (rv / sqmu) * chi2 * C + (1 - alpha * r0n) * chi2 * chi * S + r0n * chi - sqmu * dt;
    r = (rv / sqmu) * chi * (1 - z * S) + (1 - alpha * r0n) * chi2 * C + r0n;
    let d = F / r;
    // Keep a bad guess on a fast hyperbola from running away.
    const cap = Math.max(1, Math.abs(chi));
    if (d > cap) d = cap;
    else if (d < -cap) d = -cap;
    chi -= d;
    if (Math.abs(d) < 1e-12 * Math.max(1, Math.abs(chi))) break;
  }
  z = alpha * chi * chi;
  C = stumpffC(z);
  S = stumpffS(z);
  const chi2 = chi * chi;
  const f = 1 - (chi2 / r0n) * C;
  const g = dt - ((chi2 * chi) / sqmu) * S;
  const r1: V3 = [f * r0[0] + g * v0[0], f * r0[1] + g * v0[1], f * r0[2] + g * v0[2]];
  const r1n = norm(r1);
  const fd = (sqmu / (r1n * r0n)) * (z * S - 1) * chi;
  const gd = 1 - (chi2 / r1n) * C;
  return {
    r: r1,
    v: [fd * r0[0] + gd * v0[0], fd * r0[1] + gd * v0[1], fd * r0[2] + gd * v0[2]],
  };
}

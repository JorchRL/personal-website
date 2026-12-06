// Kepler's equation and the anomalies. Given the mean anomaly M (which grows
// uniformly with time), find where on the conic the body is:
//
//   ellipse (e < 1):    M = E − e·sin E        (E, the eccentric anomaly)
//   hyperbola (e > 1):  M = e·sinh H − H       (H, the hyperbolic anomaly)
//
// There is no closed form, so it is solved by Newton's method from a starting
// guess that converges for every eccentricity: M itself for a near-circular
// ellipse, π for an eccentric one (Danby's advice), and asinh(M/e) for a
// hyperbola. Each step's correction is clamped, so a poor guess near e → 1
// cannot overshoot into a far root.

import { TAU, wrapPi } from "./vec";

const TOL = 1e-14;
const MAX_ITER = 60;

/** The eccentric anomaly E for mean anomaly M on an ellipse (0 ≤ e < 1). Returns E in the same revolution as M. */
export function solveKeplerElliptic(M: number, e: number): number {
  // Solve within (−π, π], then put the revolutions back.
  const Mw = wrapPi(M);
  const turns = M - Mw;
  let E = e < 0.8 ? Mw : Math.PI * Math.sign(Mw || 1);
  for (let i = 0; i < MAX_ITER; i++) {
    const f = E - e * Math.sin(E) - Mw;
    const fp = 1 - e * Math.cos(E);
    let dE = -f / fp;
    if (dE > 1) dE = 1;
    else if (dE < -1) dE = -1;
    E += dE;
    if (Math.abs(dE) < TOL * (1 + Math.abs(E))) break;
  }
  return E + turns;
}

/** The hyperbolic anomaly H for mean anomaly M on a hyperbola (e > 1). */
export function solveKeplerHyperbolic(M: number, e: number): number {
  let H = Math.asinh(M / e);
  for (let i = 0; i < MAX_ITER; i++) {
    const f = e * Math.sinh(H) - H - M;
    const fp = e * Math.cosh(H) - 1;
    let dH = -f / fp;
    if (dH > 1) dH = 1;
    else if (dH < -1) dH = -1;
    H += dH;
    if (Math.abs(dH) < TOL * (1 + Math.abs(H))) break;
  }
  return H;
}

/** True anomaly from eccentric anomaly (ellipse). */
export function trueFromEccentric(E: number, e: number): number {
  return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
}

/** Eccentric anomaly from true anomaly (ellipse), in (−π, π]. */
export function eccentricFromTrue(nu: number, e: number): number {
  return 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
}

/** True anomaly from hyperbolic anomaly. */
export function trueFromHyperbolic(H: number, e: number): number {
  return 2 * Math.atan(Math.sqrt((e + 1) / (e - 1)) * Math.tanh(H / 2));
}

/** Hyperbolic anomaly from true anomaly (|ν| below the asymptote's angle). */
export function hyperbolicFromTrue(nu: number, e: number): number {
  return 2 * Math.atanh(Math.sqrt((e - 1) / (e + 1)) * Math.tan(nu / 2));
}

/** Mean anomaly from true anomaly: in (−π, π] for an ellipse, unbounded for a hyperbola. */
export function meanFromTrue(nu: number, e: number): number {
  if (e < 1) {
    const E = eccentricFromTrue(nu, e);
    return E - e * Math.sin(E);
  }
  const H = hyperbolicFromTrue(nu, e);
  return e * Math.sinh(H) - H;
}

/** True anomaly from mean anomaly, either kind of conic. For an ellipse, in (−π, π]. */
export function trueFromMean(M: number, e: number): number {
  if (e < 1) return trueFromEccentric(solveKeplerElliptic(wrapPi(M), e), e);
  return trueFromHyperbolic(solveKeplerHyperbolic(M, e), e);
}

/** The asymptote's true anomaly for a hyperbola: the craft never reaches |ν| ≥ this. */
export function asymptoteAnomaly(e: number): number {
  return Math.acos(-1 / e);
}

export { TAU };

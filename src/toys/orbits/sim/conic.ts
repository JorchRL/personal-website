// Questions answered on one conic without stepping along it: when the craft
// next reaches a given radius (a sphere's edge, a surface), when it next
// passes periapsis or apoapsis or a given true anomaly, and points along the
// arc between two times, spaced evenly in eccentric (or hyperbolic) anomaly so
// the curve is smooth where it bends hardest.
//
// Every time comes from the mean anomaly, which is linear in time: the time
// between anomalies ν₀ and ν₁ is (M(ν₁) − M(ν₀))/n.

import { stateToElements, positionAt, type Elements } from "./elements";
import { asymptoteAnomaly, meanFromTrue, trueFromEccentric, trueFromHyperbolic, eccentricFromTrue, hyperbolicFromTrue } from "./kepler";
import { TAU, wrapPi, type V3 } from "./vec";

/** The anomaly ν of an orbit's state, as a signed angle in (−π, π]. */
export const signedNu = (el: Elements): number => wrapPi(el.nu);

/** Mean motion for either conic. */
export const meanMotionOf = (el: Elements): number => Math.sqrt(el.mu / Math.abs(el.a) ** 3);

/**
 * Time from the state's anomaly to anomaly ν (the first time in the future,
 * or now). For an ellipse it wraps to within one period; for a hyperbola it is
 * null when the craft has passed ν (or ν lies beyond the asymptote).
 */
export function timeToAnomaly(el: Elements, nu: number): number | null {
  const n = meanMotionOf(el);
  const M0 = meanFromTrue(signedNu(el), el.e);
  if (el.e < 1) {
    const M1 = meanFromTrue(wrapPi(nu), el.e);
    let dM = (M1 - M0) % TAU;
    if (dM < 0) dM += TAU;
    return dM / n;
  }
  const lim = asymptoteAnomaly(el.e);
  const nw = wrapPi(nu);
  if (Math.abs(nw) >= lim) return null;
  const dM = meanFromTrue(nw, el.e) - M0;
  return dM >= 0 ? dM / n : null;
}

/** The anomalies where the conic crosses radius R: [outbound, inbound], or null if it never does. */
export function anomalyAtRadius(el: Elements, R: number): number | null {
  if (el.e < 1e-12) return null;
  const c = (el.p / R - 1) / el.e;
  if (c > 1 || c < -1) return null;
  return Math.acos(c);
}

/** Time until the craft next crosses radius R going outward (or inward), or null. */
export function timeToRadius(el: Elements, R: number, outward: boolean): number | null {
  const nuR = anomalyAtRadius(el, R);
  if (nuR === null) return null;
  return timeToAnomaly(el, outward ? nuR : -nuR);
}

/** Elements of a state, with its signed anomaly ready. */
export const elementsOf = (r: V3, v: V3, mu: number): Elements => stateToElements(r, v, mu);

/** n points (and their times after the state's own time) along the arc that lasts dt seconds. */
export function arcPoints(el: Elements, dt: number, n: number): { points: V3[]; times: number[] } {
  const points: V3[] = [];
  const times: number[] = [];
  const nu0 = signedNu(el);
  const mm = meanMotionOf(el);
  if (el.e < 1) {
    const E0 = eccentricFromTrue(nu0, el.e);
    const M0 = E0 - el.e * Math.sin(E0);
    // Where does the arc end, in unwrapped eccentric anomaly? Take whole
    // revolutions from the mean anomaly, then the rest by Kepler.
    const T = TAU / mm;
    const full = dt >= T - 1e-9;
    const M1 = M0 + mm * Math.min(dt, T);
    let E1: number;
    if (full) E1 = E0 + TAU;
    else {
      // Solve Kepler for M1 near E0.
      let E = E0 + (M1 - M0);
      for (let i = 0; i < 40; i++) {
        const d = (E - el.e * Math.sin(E) - M1) / (1 - el.e * Math.cos(E));
        E -= d;
        if (Math.abs(d) < 1e-13) break;
      }
      E1 = E;
    }
    for (let k = 0; k < n; k++) {
      const E = E0 + ((E1 - E0) * k) / (n - 1);
      const nu = trueFromEccentric(E, el.e);
      points.push(positionAt(el, nu));
      times.push((E - el.e * Math.sin(E) - M0) / mm);
    }
    return { points, times };
  }
  const H0 = hyperbolicFromTrue(nu0, el.e);
  const M0 = el.e * Math.sinh(H0) - H0;
  const M1 = M0 + mm * dt;
  let H = Math.asinh(M1 / el.e);
  for (let i = 0; i < 60; i++) {
    const d = (el.e * Math.sinh(H) - H - M1) / (el.e * Math.cosh(H) - 1);
    H -= d;
    if (Math.abs(d) < 1e-13) break;
  }
  const H1 = H;
  for (let k = 0; k < n; k++) {
    const Hk = H0 + ((H1 - H0) * k) / (n - 1);
    points.push(positionAt(el, trueFromHyperbolic(Hk, el.e)));
    times.push((el.e * Math.sinh(Hk) - Hk - M0) / mm);
  }
  return { points, times };
}

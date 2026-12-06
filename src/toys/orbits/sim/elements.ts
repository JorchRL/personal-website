// State vectors to classical orbital elements and back, about one body of
// gravitational parameter μ (G·M, m³/s²).
//
//   a     semi-major axis (m); negative for a hyperbola
//   e     eccentricity
//   i     inclination to the reference (xy) plane, [0, π]
//   raan  longitude of the ascending node Ω, from +x
//   argp  argument of periapsis ω, from the ascending node
//   nu    true anomaly ν, from periapsis
//   p     semi-latus rectum h²/μ (kept, since a is infinite on a parabola)
//
// Two cases have no well-defined angle, and both are handled so a round trip
// still returns the same state: an equatorial orbit has no node (Ω is set to 0
// and ω is measured from +x), and a circular orbit has no periapsis (ω is set
// to 0 and ν is measured from the node). Every angle comes from atan2 on a
// sine and a cosine, never from acos, so nothing loses precision near 0 or π.

import { TAU, cross, dot, norm, normalize, wrap2pi, type V3 } from "./vec";

export type Elements = {
  mu: number;
  a: number;
  e: number;
  i: number;
  raan: number;
  argp: number;
  nu: number;
  p: number;
};

const E_CIRCULAR = 1e-11;
const N_EQUATORIAL = 1e-11;

export function stateToElements(r: V3, v: V3, mu: number): Elements {
  const rn = norm(r);
  const v2 = dot(v, v);
  const h = cross(r, v);
  const hn = norm(h);
  const hh = normalize(h);
  const eVec: V3 = [
    ((v2 - mu / rn) * r[0] - dot(r, v) * v[0]) / mu,
    ((v2 - mu / rn) * r[1] - dot(r, v) * v[1]) / mu,
    ((v2 - mu / rn) * r[2] - dot(r, v) * v[2]) / mu,
  ];
  const e = norm(eVec);
  const energy = v2 / 2 - mu / rn;
  const a = Math.abs(energy) > 1e-300 ? -mu / (2 * energy) : Infinity;
  const p = (hn * hn) / mu;
  const i = Math.atan2(Math.hypot(h[0], h[1]), h[2]);

  // The line of nodes: z × h. On an equatorial orbit it vanishes; use +x.
  const nVec: V3 = [-h[1], h[0], 0];
  const equatorial = norm(nVec) < N_EQUATORIAL * hn;
  const nHat: V3 = equatorial ? [1, 0, 0] : normalize(nVec);
  const raan = equatorial ? 0 : wrap2pi(Math.atan2(nHat[1], nHat[0]));

  let argp: number;
  let nu: number;
  if (e < E_CIRCULAR) {
    argp = 0;
    nu = wrap2pi(Math.atan2(dot(cross(nHat, r), hh), dot(nHat, r)));
  } else {
    argp = wrap2pi(Math.atan2(dot(cross(nHat, eVec), hh), dot(nHat, eVec)));
    nu = wrap2pi(Math.atan2(dot(cross(eVec, r), hh), dot(eVec, r)));
  }
  return { mu, a, e, i, raan, argp, nu, p };
}

/** The perifocal-to-reference rotation, as its first two columns (P toward periapsis, Q 90° ahead). */
export function perifocalAxes(el: Pick<Elements, "i" | "raan" | "argp">): { P: V3; Q: V3; W: V3 } {
  const cO = Math.cos(el.raan);
  const sO = Math.sin(el.raan);
  const cw = Math.cos(el.argp);
  const sw = Math.sin(el.argp);
  const ci = Math.cos(el.i);
  const si = Math.sin(el.i);
  const P: V3 = [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si];
  const Q: V3 = [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si];
  const W: V3 = [sO * si, -cO * si, ci];
  return { P, Q, W };
}

/** The position on the conic at true anomaly ν, in the reference frame. */
export function positionAt(el: Elements, nu: number): V3 {
  const { P, Q } = perifocalAxes(el);
  const r = el.p / (1 + el.e * Math.cos(nu));
  const x = r * Math.cos(nu);
  const y = r * Math.sin(nu);
  return [P[0] * x + Q[0] * y, P[1] * x + Q[1] * y, P[2] * x + Q[2] * y];
}

export function elementsToState(el: Elements): { r: V3; v: V3 } {
  const { P, Q } = perifocalAxes(el);
  const c = Math.cos(el.nu);
  const s = Math.sin(el.nu);
  const rn = el.p / (1 + el.e * c);
  const k = Math.sqrt(el.mu / el.p);
  const x = rn * c;
  const y = rn * s;
  const vx = -k * s;
  const vy = k * (el.e + c);
  return {
    r: [P[0] * x + Q[0] * y, P[1] * x + Q[1] * y, P[2] * x + Q[2] * y],
    v: [P[0] * vx + Q[0] * vy, P[1] * vx + Q[1] * vy, P[2] * vx + Q[2] * vy],
  };
}

/** Builds elements from a, e and angles (degrees are the caller's business: these are radians). */
export function makeElements(
  mu: number,
  a: number,
  e: number,
  i = 0,
  raan = 0,
  argp = 0,
  nu = 0,
): Elements {
  return { mu, a, e, i, raan, argp, nu, p: a * (1 - e * e) };
}

export const periapsis = (el: Elements): number => el.p / (1 + el.e);
export const apoapsis = (el: Elements): number => (el.e < 1 ? el.p / (1 - el.e) : Infinity);
/** Orbital period (s), for a closed orbit. */
export const period = (el: Pick<Elements, "a" | "mu" | "e">): number =>
  el.e < 1 ? TAU * Math.sqrt((el.a * el.a * el.a) / el.mu) : Infinity;
/** Mean motion n = √(μ/|a|³) (rad/s). */
export const meanMotion = (el: Pick<Elements, "a" | "mu">): number => Math.sqrt(el.mu / Math.abs(el.a) ** 3);
/** Specific orbital energy ε = v²/2 − μ/r (J/kg). */
export const specificEnergy = (r: V3, v: V3, mu: number): number => dot(v, v) / 2 - mu / norm(r);

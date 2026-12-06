// The invented planetary system, and where each body is at a time t.
//
// The bodies are point masses on rails: each follows a fixed Keplerian orbit
// about its parent, solved from Kepler's equation at any t (no integration,
// so a body's place never drifts and costs the same at any time warp). The
// star sits still at the origin. Each body's sphere of influence is Laplace's
// radius, r_SOI = a·(m/M)^(2/5): inside it the craft is said to orbit that body
// alone (the patched-conics model, frames.ts).
//
// The scale is smaller than our own system, so a low orbit takes half an hour
// and the moon is five hours away: Ondra is 600 km in radius with a surface
// gravity of 9 m/s².

import { makeElements, elementsToState, type Elements } from "./elements";
import { solveKeplerElliptic, trueFromEccentric } from "./kepler";
import { add, type V3 } from "./vec";

export type BodyLook = {
  /** Which surface shader draws it (render/bodies.ts). */
  kind: "star" | "ocean" | "rock" | "giant";
  /** Atmosphere shell height (m), drawn only; there is no drag. */
  atmosphere?: number;
  /** Ring inner and outer radius (m). */
  rings?: [number, number];
};

export type Body = {
  name: string;
  /** G·M (m³/s²). */
  mu: number;
  radius: number;
  parent: number | null;
  /** The orbit about the parent at t = 0, with the mean anomaly at epoch in place of ν. */
  orbit: { a: number; e: number; i: number; raan: number; argp: number; M0: number } | null;
  /** Sphere-of-influence radius (m); Infinity for the star. */
  soi: number;
  /** Sidereal rotation period (s), for drawing. */
  day: number;
  /** The tilt of the spin axis toward +x (rad), for drawing. */
  tilt: number;
  look: BodyLook;
};

export type System = { bodies: Body[] };

export const STAR = 0;
export const ONDRA = 1;
export const PELL = 2;
export const SASKA = 3;

const deg = Math.PI / 180;

/** What the sandbox can change: multipliers on the defaults. */
export type SystemParams = {
  ondraMass: number;
  pellMass: number;
  pellDistance: number;
  starMass: number;
};

export const DEFAULT_PARAMS: SystemParams = { ondraMass: 1, pellMass: 1, pellDistance: 1, starMass: 1 };

/** The defaults: Anvar the star, Ondra (home) and its moon Pell, and Saska, a ringed giant further out. */
export function makeSystem(params: SystemParams = DEFAULT_PARAMS): System {
  const bodies: Body[] = [
    {
      name: "Anvar",
      mu: 1.2e18 * params.starMass,
      radius: 2.6e8,
      parent: null,
      orbit: null,
      soi: Infinity,
      day: 2.1e6,
      tilt: 0,
      look: { kind: "star" },
    },
    {
      name: "Ondra",
      mu: 3.24e12 * params.ondraMass,
      radius: 6.0e5,
      parent: STAR,
      orbit: { a: 1.35e10, e: 0.012, i: 0, raan: 0, argp: 40 * deg, M0: 2.1 },
      soi: 0,
      day: 21600,
      tilt: 14 * deg,
      look: { kind: "ocean", atmosphere: 7.0e4, rings: [1.55e6, 2.35e6] },
    },
    {
      name: "Pell",
      mu: 5.18e10 * params.pellMass,
      radius: 1.8e5,
      parent: ONDRA,
      orbit: { a: 9.0e6 * params.pellDistance, e: 0.018, i: 2.6 * deg, raan: 30 * deg, argp: 70 * deg, M0: 3.62 },
      soi: 0,
      day: 94248,
      tilt: 0,
      look: { kind: "rock" },
    },
    {
      name: "Saska",
      mu: 2.5e14,
      radius: 4.0e6,
      parent: STAR,
      orbit: { a: 3.5e10, e: 0.03, i: 1.4 * deg, raan: 110 * deg, argp: 200 * deg, M0: 2.6 },
      soi: 0,
      day: 36000,
      tilt: 22 * deg,
      look: { kind: "giant", rings: [5.6e6, 1.12e7] },
    },
  ];
  for (const b of bodies) {
    if (b.parent === null || !b.orbit) continue;
    const parent = bodies[b.parent];
    b.soi = b.orbit.a * (b.mu / parent.mu) ** 0.4;
  }
  return { bodies };
}

/** The children of a body (the bodies whose spheres of influence sit inside its own). */
export function childrenOf(sys: System, index: number): number[] {
  const out: number[] = [];
  sys.bodies.forEach((b, i) => {
    if (b.parent === index) out.push(i);
  });
  return out;
}

/** A body's elements about its parent at time t (ν solved from Kepler's equation). */
export function bodyElements(sys: System, index: number, t: number): Elements {
  const b = sys.bodies[index];
  const o = b.orbit!;
  const mu = sys.bodies[b.parent!].mu;
  const n = Math.sqrt(mu / (o.a * o.a * o.a));
  const E = solveKeplerElliptic(o.M0 + n * t, o.e);
  const nu = trueFromEccentric(E, o.e);
  return makeElements(mu, o.a, o.e, o.i, o.raan, o.argp, nu);
}

/** A body's position and velocity relative to its parent at time t. */
export function bodyStateRel(sys: System, index: number, t: number): { r: V3; v: V3 } {
  if (sys.bodies[index].parent === null) return { r: [0, 0, 0], v: [0, 0, 0] };
  return elementsToState(bodyElements(sys, index, t));
}

/** A body's position and velocity relative to the star (the inertial frame) at time t. */
export function bodyStateGlobal(sys: System, index: number, t: number): { r: V3; v: V3 } {
  let r: V3 = [0, 0, 0];
  let v: V3 = [0, 0, 0];
  for (let i: number | null = index; i !== null; i = sys.bodies[i].parent) {
    const s = bodyStateRel(sys, i, t);
    r = add(r, s.r);
    v = add(v, s.v);
  }
  return { r, v };
}

/** Body `index`'s position relative to body `frame`, at time t. */
export function bodyPositionIn(sys: System, index: number, frame: number, t: number): V3 {
  if (index === frame) return [0, 0, 0];
  const a = bodyStateGlobal(sys, index, t).r;
  const b = bodyStateGlobal(sys, frame, t).r;
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/**
 * A body's inertial acceleration at time t: its Kepler acceleration toward its
 * parent plus the parent's own. Exactly what its rails motion implies; the
 * n-body mode subtracts it to integrate in that body's (non-inertial) frame.
 */
export function bodyAcceleration(sys: System, index: number, t: number): V3 {
  const out: V3 = [0, 0, 0];
  for (let i: number | null = index; i !== null && sys.bodies[i].parent !== null; i = sys.bodies[i].parent) {
    const { r } = bodyStateRel(sys, i, t);
    const mu = sys.bodies[sys.bodies[i].parent!].mu;
    const rn = Math.hypot(r[0], r[1], r[2]);
    const k = -mu / (rn * rn * rn);
    out[0] += k * r[0];
    out[1] += k * r[1];
    out[2] += k * r[2];
  }
  return out;
}

/** The chain from a body up to the star, the body first. */
export function ancestry(sys: System, index: number): number[] {
  const out: number[] = [];
  for (let i: number | null = index; i !== null; i = sys.bodies[i].parent) out.push(i);
  return out;
}

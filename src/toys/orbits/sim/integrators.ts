// Three ways to step ṙ = v, v̇ = a(t, r) forward by a fixed h. The craft uses
// whichever is selected; the integrator lab (lab.ts) runs all three on the same
// orbit to show how their energy errors differ.
//
//   Explicit Euler      first order, one force evaluation. Not symplectic:
//                       on an orbit its energy error grows every step, and the
//                       orbit spirals outward.
//   Velocity Verlet     second order, two evaluations (kick–drift–kick
//                       leapfrog). Symplectic and time-reversible: its energy
//                       error oscillates within a bound and does not grow.
//   RK4                 fourth order, four evaluations. Far more accurate per
//                       step, but not symplectic: its energy error is tiny and
//                       grows slowly, without a bound.

import type { V3 } from "./vec";

export type Accel = (t: number, r: V3) => V3;
export type Integrator = "euler" | "verlet" | "rk4";

export const INTEGRATORS: { id: Integrator; name: string; order: number; evals: number }[] = [
  { id: "euler", name: "Explicit Euler", order: 1, evals: 1 },
  { id: "verlet", name: "Velocity Verlet", order: 2, evals: 2 },
  { id: "rk4", name: "RK4", order: 4, evals: 4 },
];

export function eulerStep(t: number, r: V3, v: V3, h: number, acc: Accel): [V3, V3] {
  const a = acc(t, r);
  return [
    [r[0] + h * v[0], r[1] + h * v[1], r[2] + h * v[2]],
    [v[0] + h * a[0], v[1] + h * a[1], v[2] + h * a[2]],
  ];
}

export function verletStep(t: number, r: V3, v: V3, h: number, acc: Accel): [V3, V3] {
  const a0 = acc(t, r);
  const hh = h / 2;
  const vh: V3 = [v[0] + hh * a0[0], v[1] + hh * a0[1], v[2] + hh * a0[2]];
  const r1: V3 = [r[0] + h * vh[0], r[1] + h * vh[1], r[2] + h * vh[2]];
  const a1 = acc(t + h, r1);
  return [r1, [vh[0] + hh * a1[0], vh[1] + hh * a1[1], vh[2] + hh * a1[2]]];
}

export function rk4Step(t: number, r: V3, v: V3, h: number, acc: Accel): [V3, V3] {
  const hh = h / 2;
  const k1r = v;
  const k1v = acc(t, r);
  const r2: V3 = [r[0] + hh * k1r[0], r[1] + hh * k1r[1], r[2] + hh * k1r[2]];
  const k2r: V3 = [v[0] + hh * k1v[0], v[1] + hh * k1v[1], v[2] + hh * k1v[2]];
  const k2v = acc(t + hh, r2);
  const r3: V3 = [r[0] + hh * k2r[0], r[1] + hh * k2r[1], r[2] + hh * k2r[2]];
  const k3r: V3 = [v[0] + hh * k2v[0], v[1] + hh * k2v[1], v[2] + hh * k2v[2]];
  const k3v = acc(t + hh, r3);
  const r4: V3 = [r[0] + h * k3r[0], r[1] + h * k3r[1], r[2] + h * k3r[2]];
  const k4r: V3 = [v[0] + h * k3v[0], v[1] + h * k3v[1], v[2] + h * k3v[2]];
  const k4v = acc(t + h, r4);
  const s = h / 6;
  return [
    [
      r[0] + s * (k1r[0] + 2 * k2r[0] + 2 * k3r[0] + k4r[0]),
      r[1] + s * (k1r[1] + 2 * k2r[1] + 2 * k3r[1] + k4r[1]),
      r[2] + s * (k1r[2] + 2 * k2r[2] + 2 * k3r[2] + k4r[2]),
    ],
    [
      v[0] + s * (k1v[0] + 2 * k2v[0] + 2 * k3v[0] + k4v[0]),
      v[1] + s * (k1v[1] + 2 * k2v[1] + 2 * k3v[1] + k4v[1]),
      v[2] + s * (k1v[2] + 2 * k2v[2] + 2 * k3v[2] + k4v[2]),
    ],
  ];
}

export const STEPPERS: Record<Integrator, typeof rk4Step> = {
  euler: eulerStep,
  verlet: verletStep,
  rk4: rk4Step,
};

/** Point-mass gravity of one body at the origin. */
export function centralAccel(mu: number): Accel {
  return (_t, r) => {
    const rn2 = r[0] * r[0] + r[1] * r[1] + r[2] * r[2];
    const k = -mu / (rn2 * Math.sqrt(rn2));
    return [k * r[0], k * r[1], k * r[2]];
  };
}

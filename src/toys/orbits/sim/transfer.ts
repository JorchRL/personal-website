// Transfers between circular, coplanar orbits about one body: the Hohmann
// transfer (two tangential burns, half an ellipse between), its time of
// flight, and the phase angle the target must lead by at departure. Plus
// vis-viva, which everything else here rests on:
//
//   v² = μ·(2/r − 1/a)

import { TAU, cross, dot, normalize, signedAngle, type V3 } from "./vec";

/** Speed at radius r on an orbit of semi-major axis a. */
export const visViva = (mu: number, r: number, a: number): number => Math.sqrt(mu * (2 / r - 1 / a));

/** Circular speed at radius r. */
export const circularSpeed = (mu: number, r: number): number => Math.sqrt(mu / r);

/** Escape speed at radius r. */
export const escapeSpeed = (mu: number, r: number): number => Math.sqrt((2 * mu) / r);

export type Hohmann = {
  /** First burn, at r1 (m/s). Positive is prograde. */
  dv1: number;
  /** Second burn, at r2. */
  dv2: number;
  total: number;
  /** Semi-major axis of the transfer ellipse. */
  aT: number;
  /** Time of flight, half the transfer orbit's period (s). */
  tof: number;
  /** The angle the target must lead the craft by at the first burn (rad), in [0, 2π). */
  phase: number;
};

export function hohmann(mu: number, r1: number, r2: number): Hohmann {
  const aT = (r1 + r2) / 2;
  const dv1 = visViva(mu, r1, aT) - circularSpeed(mu, r1);
  const dv2 = circularSpeed(mu, r2) - visViva(mu, r2, aT);
  const tof = Math.PI * Math.sqrt((aT * aT * aT) / mu);
  const n2 = Math.sqrt(mu / (r2 * r2 * r2));
  let phase = Math.PI - n2 * tof;
  phase = ((phase % TAU) + TAU) % TAU;
  return { dv1, dv2: r2 > r1 ? dv2 : -Math.abs(dv2), total: Math.abs(dv1) + Math.abs(dv2), aT, tof, phase };
}

/**
 * The phase angle from the craft to a target about the same body: the angle,
 * in the direction the craft orbits, from the craft's position to the target's
 * projected into the craft's orbital plane. In [0, 2π).
 */
export function phaseAngle(rCraft: V3, vCraft: V3, rTarget: V3): number {
  const n = normalize(cross(rCraft, vCraft));
  const tp: V3 = [
    rTarget[0] - n[0] * dot(rTarget, n),
    rTarget[1] - n[1] * dot(rTarget, n),
    rTarget[2] - n[2] * dot(rTarget, n),
  ];
  const a = signedAngle(rCraft, tp, n);
  return a < 0 ? a + TAU : a;
}

/** Synodic period of two circular orbits (s): how often a given phase angle comes round. */
export function synodicPeriod(mu: number, r1: number, r2: number): number {
  const n1 = Math.sqrt(mu / r1 ** 3);
  const n2 = Math.sqrt(mu / r2 ** 3);
  return TAU / Math.abs(n1 - n2);
}

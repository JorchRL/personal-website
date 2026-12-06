// The craft's attitude: an orientation quaternion and an angular velocity,
// turned by reaction wheels of limited torque. The pilot commands angular
// acceleration on three body axes (pitch, yaw, roll); with no command the
// wheels damp the rotation away (stability assist). A hold mode points the
// nose along a direction and keeps it there: it asks for the angular
// velocity that would stop exactly on the target at full wheel torque
// (ω = √(2·α·θ), slowed a little to avoid overshoot), and the wheels chase it.
//
// Body axes: +x is the nose (the thrust axis), +z the top, +y the left side.

import { cross, dot, norm, normalize, type V3 } from "./vec";

/** [w, x, y, z], unit length. */
export type Quat = [number, number, number, number];

export const NOSE: V3 = [1, 0, 0];
export const TOP: V3 = [0, 0, 1];

/** Rotates v by q. */
export function rotate(q: Quat, v: V3): V3 {
  const [w, x, y, z] = q;
  // t = 2·(q.xyz × v); v' = v + w·t + q.xyz × t
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

export function quatNormalize(q: Quat): Quat {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

/** The rotation taking unit vector a onto unit vector b, by the shortest arc. */
export function quatFromTo(a: V3, b: V3): Quat {
  const d = dot(a, b);
  if (d < -0.999999) {
    // Opposite: turn half a revolution about any axis perpendicular to a.
    const axis = normalize(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]));
    return [0, axis[0], axis[1], axis[2]];
  }
  const c = cross(a, b);
  return quatNormalize([1 + d, c[0], c[1], c[2]]);
}

/** Integrates q̇ = ½·ω⊗q over h, with ω in the world frame (exact for a constant ω over the step). */
export function quatIntegrate(q: Quat, w: V3, h: number): Quat {
  const wn = norm(w);
  if (wn < 1e-12) return q;
  const half = (wn * h) / 2;
  const s = Math.sin(half) / wn;
  const dq: Quat = [Math.cos(half), w[0] * s, w[1] * s, w[2] * s];
  // dq ⊗ q
  return quatNormalize([
    dq[0] * q[0] - dq[1] * q[1] - dq[2] * q[2] - dq[3] * q[3],
    dq[0] * q[1] + dq[1] * q[0] + dq[2] * q[3] - dq[3] * q[2],
    dq[0] * q[2] - dq[1] * q[3] + dq[2] * q[0] + dq[3] * q[1],
    dq[0] * q[3] + dq[1] * q[2] - dq[2] * q[1] + dq[3] * q[0],
  ]);
}

export type Attitude = { q: Quat; w: V3 };

/** Wheel authority: the angular acceleration (rad/s²) full torque gives this craft, and a rate limit. */
export const WHEELS = { alpha: 0.9, maxRate: 1.2 };

/**
 * One attitude step of h seconds. `input` is the pilot's command per body
 * axis (pitch about +y, yaw about +z, roll about +x), each in [−1, 1]; `hold`
 * a world direction to point the nose at, or null.
 */
export function stepAttitude(att: Attitude, input: V3, hold: V3 | null, h: number): Attitude {
  const { alpha, maxRate } = WHEELS;
  const manual = input[0] !== 0 || input[1] !== 0 || input[2] !== 0;
  let wanted: V3;
  if (manual) {
    // Body-axis command → world angular acceleration, applied directly.
    const bodyAcc: V3 = [input[2] * alpha, input[0] * alpha, input[1] * alpha];
    const acc = rotate(att.q, bodyAcc);
    let w: V3 = [att.w[0] + acc[0] * h, att.w[1] + acc[1] * h, att.w[2] + acc[2] * h];
    const n = norm(w);
    if (n > maxRate) w = [(w[0] * maxRate) / n, (w[1] * maxRate) / n, (w[2] * maxRate) / n];
    return { q: quatIntegrate(att.q, w, h), w };
  }
  if (hold) {
    const nose = rotate(att.q, NOSE);
    const axisRaw = cross(nose, hold);
    const sin = norm(axisRaw);
    const theta = Math.atan2(sin, dot(nose, hold));
    let axis: V3 = sin > 1e-9 ? [axisRaw[0] / sin, axisRaw[1] / sin, axisRaw[2] / sin] : [0, 0, 0];
    if (sin <= 1e-9 && theta > 3) axis = normalize(rotate(att.q, TOP));
    const rate = Math.min(maxRate, 0.85 * Math.sqrt(2 * alpha * theta), 4 * theta);
    wanted = [axis[0] * rate, axis[1] * rate, axis[2] * rate];
  } else {
    wanted = [0, 0, 0];
  }
  // Chase the wanted rate at no more than the wheels' acceleration.
  const dw: V3 = [wanted[0] - att.w[0], wanted[1] - att.w[1], wanted[2] - att.w[2]];
  const dn = norm(dw);
  const maxStep = alpha * h;
  const k = dn > maxStep ? maxStep / dn : 1;
  const w: V3 = [att.w[0] + dw[0] * k, att.w[1] + dw[1] * k, att.w[2] + dw[2] * k];
  return { q: quatIntegrate(att.q, w, h), w };
}

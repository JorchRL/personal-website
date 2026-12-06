// The small vector maths the simulation needs: 3D vectors as plain objects,
// a body's rotation as a 3x3 matrix built from yaw, pitch and roll, and a few
// scalar helpers. No three.js here: the simulation runs (and is tested) without
// a renderer. Axes: y is up; a body faces +x in its own frame, +z is its right.

export type V3 = { x: number; y: number; z: number };
export type V2 = { x: number; y: number };

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const addScaled = (a: V3, b: V3, s: number): V3 => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const distXZ = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
export const lerp3 = (a: V3, b: V3, t: number): V3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});
export function norm(a: V3): V3 {
  const l = len(a);
  return l > 1e-12 ? scale(a, 1 / l) : v3(0, 1, 0);
}

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** The fractional part, always in [0, 1). */
export const fract = (x: number) => x - Math.floor(x);
/** An angle wrapped to (−π, π]. */
export function wrapAngle(a: number) {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

/** A rotation as three columns: the body's forward (x), up (y) and right (z) axes in the world. */
export type Basis = { fwd: V3; up: V3; right: V3 };

/**
 * The body's orientation: yaw about the world's up, then pitch about the
 * body's right axis (nose up is positive), then roll about its forward axis
 * (right side down is positive).
 */
export function basisFromEuler(yaw: number, pitch: number, roll: number): Basis {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  // R = Ry(yaw) · Rz(pitch) · Rx(roll), with x forward, y up, z right.
  // Rz(pitch): x → (cp, sp, 0), y → (−sp, cp, 0); Rx(roll): y → (0, cr, sr), z → (0, −sr, cr).
  const fwdL = v3(cp, sp, 0);
  const upL = v3(-sp * cr, cp * cr, sr);
  const rightL = v3(sp * sr, -cp * sr, cr);
  const ry = (a: V3): V3 => v3(cy * a.x + sy * a.z, a.y, -sy * a.x + cy * a.z);
  return { fwd: ry(fwdL), up: ry(upL), right: ry(rightL) };
}

/** A point given in a body's frame (x forward, y up, z right), in the world. */
export function toWorld(origin: V3, b: Basis, local: V3): V3 {
  return {
    x: origin.x + b.fwd.x * local.x + b.up.x * local.y + b.right.x * local.z,
    y: origin.y + b.fwd.y * local.x + b.up.y * local.y + b.right.y * local.z,
    z: origin.z + b.fwd.z * local.x + b.up.z * local.y + b.right.z * local.z,
  };
}

/** A world point in a body's frame. */
export function toLocal(origin: V3, b: Basis, world: V3): V3 {
  const d = sub(world, origin);
  return v3(dot(d, b.fwd), dot(d, b.up), dot(d, b.right));
}

/**
 * One step of a critically damped spring toward a target, by semi-implicit
 * Euler (stable while ω·dt is well under 1; the simulation's step is 1/120 s).
 * Returns the new [value, velocity].
 */
export function spring(value: number, velocity: number, target: number, omega: number, dt: number): [number, number] {
  const accel = omega * omega * (target - value) - 2 * omega * velocity;
  const v = velocity + accel * dt;
  return [value + v * dt, v];
}

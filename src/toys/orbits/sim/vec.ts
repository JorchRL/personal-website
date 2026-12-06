// Three-vectors in double precision, as plain [x, y, z] arrays. Every position
// and velocity in the simulation is one of these, in metres and metres per
// second; nothing here is ever a Float32Array, so planetary distances keep
// their precision until the renderer subtracts the camera's position.
//
// The simulation's frame is z-up: the reference plane, the system's mean
// orbital plane, is the xy plane. (Ondra's equator and ring are tilted 14°
// to it; inclinations are measured from the reference plane.)

export type V3 = [number, number, number];

export const v3 = (x = 0, y = 0, z = 0): V3 => [x, y, z];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
/** a + b·s */
export const addScaled = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: V3): V3 => {
  const n = norm(a);
  return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0];
};
export const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const lerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The angle between two vectors, in [0, π], without acos's loss of precision near 0 and π. */
export const angle = (a: V3, b: V3): number => Math.atan2(norm(cross(a, b)), dot(a, b));

/** The angle from a to b about the axis n (right-handed), in (−π, π]. */
export const signedAngle = (a: V3, b: V3, n: V3): number => Math.atan2(dot(cross(a, b), normalize(n)), dot(a, b));

export const TAU = Math.PI * 2;

/** An angle wrapped into [0, 2π). */
export const wrap2pi = (x: number): number => {
  const y = x % TAU;
  return y < 0 ? y + TAU : y;
};

/** An angle wrapped into (−π, π]. */
export const wrapPi = (x: number): number => {
  const y = wrap2pi(x);
  return y > Math.PI ? y - TAU : y;
};

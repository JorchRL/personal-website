// Three-component vectors as plain tuples, and the few operations the scene
// code, the BVH builder and the CPU picking need. No classes: a Vec3 packs
// straight into a Float32Array.

export type Vec3 = [number, number, number];

export const v3 = (x = 0, y = 0, z = 0): Vec3 => [x, y, z];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const mulv = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => {
  const l = length(a);
  return l > 0 ? mul(a, 1 / l) : [0, 0, 0];
};
export const min3 = (a: Vec3, b: Vec3): Vec3 => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
export const max3 = (a: Vec3, b: Vec3): Vec3 => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, mul(sub(b, a), t));

/** A rotation as its three column axes: what local x, y and z become in the world. */
export type Basis = [Vec3, Vec3, Vec3];

/**
 * Yaw about world y, then pitch about the yawed x axis, then roll about the
 * resulting z: the orientation every object in a scene is given in.
 */
export function basisFromEuler(yaw: number, pitch = 0, roll = 0): Basis {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  // R = Ry(yaw) · Rx(pitch) · Rz(roll), columns.
  const x: Vec3 = [cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr];
  const y: Vec3 = [-cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr];
  const z: Vec3 = [sy * cp, -sp, cy * cp];
  return [x, y, z];
}

/** Local → world: basis · p. */
export function rotate(b: Basis, p: Vec3): Vec3 {
  return [
    b[0][0] * p[0] + b[1][0] * p[1] + b[2][0] * p[2],
    b[0][1] * p[0] + b[1][1] * p[1] + b[2][1] * p[2],
    b[0][2] * p[0] + b[1][2] * p[1] + b[2][2] * p[2],
  ];
}

/** sRGB-encoded hex ("#c8a46e") → linear RGB, the colour space the renderer works in. */
export function hexToLinear(hex: string): Vec3 {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Vec3;
}

/** Linear RGB → sRGB-encoded hex, for the inspector's colour fields. */
export function linearToHex(c: Vec3): string {
  return (
    "#" +
    c
      .map((v) => {
        const x = Math.min(1, Math.max(0, v));
        const s = x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
        return Math.round(s * 255)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

export const luminance = (c: Vec3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// The camera: where it is (parsecs from the Sun, in doubles), which way it
// faces (a rotation whose rows are its right, up and back axes in the J2000
// frame), and how wide it sees. Also the two ways it is aimed: on the ground,
// by azimuth and altitude in the observer's horizon frame; in flight, freely,
// turning about its own axes. And camera-relative rendering: a position in
// doubles is split into a float "high" part and the float remainder, so the
// GPU subtracts the camera's position in two steps and keeps the precision a
// single float would lose far from the Sun.

import { mulMat, mulVec, transpose, type Mat3, type Vec3 } from "../sky/spherical";
import { horizonVec } from "../sky/frames";

export type Camera = {
  pos: Vec3;
  /** Rows: right, up, back (the camera looks along −back), in J2000 coordinates. */
  rot: Mat3;
  /** Field of view across the screen's shorter side, degrees. */
  fov: number;
};

/** Pixels per unit of tan(angle) for a viewport, the field spanning its shorter side. */
export function focalPx(fovDeg: number, width: number, height: number): number {
  return Math.min(width, height) / 2 / Math.tan((fovDeg * Math.PI) / 360);
}

/** The rotation that looks toward (alt, az) in the horizon frame, upright, as J2000 rows given J2000→horizon. */
export function skyRotation(altDeg: number, azDeg: number, j2000ToHorizon: Mat3): Mat3 {
  const f = horizonVec(altDeg, azDeg);
  const az = (azDeg * Math.PI) / 180;
  const r: Vec3 = [Math.cos(az), -Math.sin(az), 0];
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  // Rows in the horizon frame, carried to J2000: row · H.
  const inHorizon: Mat3 = [...r, ...u, -f[0], -f[1], -f[2]] as Mat3;
  return mulMat(inHorizon, j2000ToHorizon);
}

/** Forward (the direction the camera looks), J2000. */
export function forward(rot: Mat3): Vec3 {
  return [-rot[6], -rot[7], -rot[8]];
}

/** Turns the camera about its own axes: yaw about up, pitch about right, roll about forward (radians). */
export function turn(rot: Mat3, yaw: number, pitch: number, roll: number): Mat3 {
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  // Rotations in camera space (x right, y up, z back), applied to the rows.
  const Y: Mat3 = [cy, 0, -sy, 0, 1, 0, sy, 0, cy];
  const P: Mat3 = [1, 0, 0, 0, cp, sp, 0, -sp, cp];
  const R: Mat3 = [cr, sr, 0, -sr, cr, 0, 0, 0, 1];
  return orthonormalise(mulMat(R, mulMat(P, mulMat(Y, rot))));
}

/** Re-orthonormalises a rotation's rows (Gram–Schmidt), so rounding does not shear it over many turns. */
export function orthonormalise(m: Mat3): Mat3 {
  const norm = (v: Vec3): Vec3 => {
    const n = Math.hypot(...v);
    return [v[0] / n, v[1] / n, v[2] / n];
  };
  const b = norm([m[6], m[7], m[8]]);
  let r: Vec3 = [m[0], m[1], m[2]];
  const d = r[0] * b[0] + r[1] * b[1] + r[2] * b[2];
  r = norm([r[0] - d * b[0], r[1] - d * b[1], r[2] - d * b[2]]);
  const u: Vec3 = [b[1] * r[2] - b[2] * r[1], b[2] * r[0] - b[0] * r[2], b[0] * r[1] - b[1] * r[0]];
  return [...r, ...u, ...b] as Mat3;
}

/** A rotation that looks along `dir` with its up as close to `upHint` as it can be. */
export function lookAlong(dir: Vec3, upHint: Vec3): Mat3 {
  const n = Math.hypot(...dir);
  const b: Vec3 = [-dir[0] / n, -dir[1] / n, -dir[2] / n];
  let r: Vec3 = [upHint[1] * b[2] - upHint[2] * b[1], upHint[2] * b[0] - upHint[0] * b[2], upHint[0] * b[1] - upHint[1] * b[0]];
  if (Math.hypot(...r) < 1e-6) r = Math.abs(b[2]) < 0.9 ? [b[1], -b[0], 0] : [1, 0, 0];
  return orthonormalise([...r, 0, 0, 0, ...b] as Mat3);
}

// ---- quaternions, for turning smoothly from one rotation to another ----

type Quat = [number, number, number, number];

function toQuat(m: Mat3): Quat {
  // The rotation's matrix is the transpose of the rows (camera → world).
  const [a, b, c, d, e, f, g, h, i] = transpose(m);
  const tr = a + e + i;
  let q: Quat;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [0.25 * s, (h - f) / s, (c - g) / s, (d - b) / s];
  } else if (a > e && a > i) {
    const s = Math.sqrt(1 + a - e - i) * 2;
    q = [(h - f) / s, 0.25 * s, (b + d) / s, (c + g) / s];
  } else if (e > i) {
    const s = Math.sqrt(1 + e - a - i) * 2;
    q = [(c - g) / s, (b + d) / s, 0.25 * s, (f + h) / s];
  } else {
    const s = Math.sqrt(1 + i - a - e) * 2;
    q = [(d - b) / s, (c + g) / s, (f + h) / s, 0.25 * s];
  }
  return q;
}

function fromQuat([w, x, y, z]: Quat): Mat3 {
  const m: Mat3 = [
    1 - 2 * (y * y + z * z),
    2 * (x * y - w * z),
    2 * (x * z + w * y),
    2 * (x * y + w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z - w * x),
    2 * (x * z - w * y),
    2 * (y * z + w * x),
    1 - 2 * (x * x + y * y),
  ];
  return transpose(m);
}

/** Spherical interpolation between two rotations, t in [0, 1]. */
export function slerpRotation(a: Mat3, b: Mat3, t: number): Mat3 {
  const qa = toQuat(a);
  let qb = toQuat(b);
  let dot = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3];
  if (dot < 0) {
    qb = qb.map((v) => -v) as Quat;
    dot = -dot;
  }
  let q: Quat;
  if (dot > 0.9995) q = qa.map((v, k) => v + (qb[k] - v) * t) as Quat;
  else {
    const th = Math.acos(dot);
    const s = Math.sin(th);
    const wa = Math.sin((1 - t) * th) / s;
    const wb = Math.sin(t * th) / s;
    q = qa.map((v, k) => wa * v + wb * qb[k]) as Quat;
  }
  const n = Math.hypot(...q);
  return orthonormalise(fromQuat(q.map((v) => v / n) as Quat));
}

/** The angle between two rotations' forward axes, radians. */
export function forwardAngle(a: Mat3, b: Mat3): number {
  const d = a[6] * b[6] + a[7] * b[7] + a[8] * b[8];
  return Math.acos(Math.max(-1, Math.min(1, d)));
}

// ---- camera-relative positions ----

/** Splits a double into the float nearest it and the float of what is left: high + low carries ~48 bits. */
export function splitDouble(x: number): [number, number] {
  const high = Math.fround(x);
  return [high, Math.fround(x - high)];
}

/** Projects a point (J2000, parsecs) to the screen: pixels from the top left, or null behind the camera. */
export function project(cam: Camera, p: Vec3, width: number, height: number, infinite = false): [number, number] | null {
  const rel: Vec3 = infinite ? p : [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
  const v = mulVec(cam.rot, rel);
  if (v[2] >= -1e-9 * Math.hypot(...v)) return null;
  const f = focalPx(cam.fov, width, height);
  return [width / 2 + (f * v[0]) / -v[2], height / 2 - (f * v[1]) / -v[2]];
}

/** The J2000 direction under a screen point (pixels from the top left). */
export function unproject(cam: Camera, x: number, y: number, width: number, height: number): Vec3 {
  const f = focalPx(cam.fov, width, height);
  const v: Vec3 = [(x - width / 2) / f, -(y - height / 2) / f, -1];
  const w = mulVec(transpose(cam.rot), v);
  const n = Math.hypot(...w);
  return [w[0] / n, w[1] / n, w[2] / n];
}

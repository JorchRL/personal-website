// Small linear algebra for the editor: 3-vectors, 3×3 matrices (row-major),
// Euler angles in degrees (XYZ: X is applied first, R = Rz·Ry·Rx), affine
// transforms (a linear part and a translation), rays and the pinhole camera's
// projection. Plain arrays and pure functions, so the scene model, the
// compiler, picking and the gizmos share them and the tests can check them.

export type Vec3 = [number, number, number];
/** Row-major 3×3: [m00, m01, m02, m10, …]. */
export type Mat3 = number[];
export type Affine = { m: Mat3; t: Vec3 };
export type Ray = { o: Vec3; d: Vec3 };

export const DEG = Math.PI / 180;

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const mul = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const madd = (o: Vec3, d: Vec3, t: number): Vec3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  const r = new Array<number>(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}

export function mat3Vec(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

export function transpose(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

export function invert3(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return [...IDENTITY];
  const k = 1 / det;
  return [
    A * k,
    -(b * i - c * h) * k,
    (b * f - c * e) * k,
    B * k,
    (a * i - c * g) * k,
    -(a * f - c * d) * k,
    C * k,
    -(a * h - b * g) * k,
    (a * e - b * d) * k,
  ];
}

/** A rotation of `angle` radians about a unit axis (Rodrigues). */
export function axisAngle(axis: Vec3, angle: number): Mat3 {
  const [x, y, z] = normalize(axis);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * x * y + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * x * z - s * y,
    t * y * z + s * x,
    t * z * z + c,
  ];
}

/** Euler XYZ in degrees to a rotation matrix: R = Rz·Ry·Rx. */
export function eulerToMat3(e: Vec3): Mat3 {
  const [x, y, z] = [e[0] * DEG, e[1] * DEG, e[2] * DEG];
  const cx = Math.cos(x);
  const sx = Math.sin(x);
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const cz = Math.cos(z);
  const sz = Math.sin(z);
  return [
    cy * cz,
    cz * sx * sy - cx * sz,
    cx * cz * sy + sx * sz,
    cy * sz,
    cx * cz + sx * sy * sz,
    cx * sy * sz - cz * sx,
    -sy,
    cy * sx,
    cx * cy,
  ];
}

/** A rotation matrix back to Euler XYZ degrees (the inverse of eulerToMat3, away from gimbal lock). */
export function mat3ToEuler(m: Mat3): Vec3 {
  const sy = clamp(-m[6], -1, 1);
  const y = Math.asin(sy);
  let x: number;
  let z: number;
  if (Math.abs(sy) < 0.99999) {
    x = Math.atan2(m[7], m[8]);
    z = Math.atan2(m[3], m[0]);
  } else {
    // Gimbal lock: only x − z (or x + z) is defined; put it all in x.
    z = 0;
    x = Math.atan2(-m[5], m[4]);
  }
  const r = (v: number) => {
    const d = v / DEG;
    const rounded = Math.round(d * 1e4) / 1e4;
    return Object.is(rounded, -0) ? 0 : rounded;
  };
  return [r(x), r(y), r(z)];
}

/** Translation · rotation · scale, as an affine transform. */
export function compose(position: Vec3, rotation: Vec3, scl: Vec3): Affine {
  const r = eulerToMat3(rotation);
  const m = [
    r[0] * scl[0],
    r[1] * scl[1],
    r[2] * scl[2],
    r[3] * scl[0],
    r[4] * scl[1],
    r[5] * scl[2],
    r[6] * scl[0],
    r[7] * scl[1],
    r[8] * scl[2],
  ];
  return { m, t: [...position] as Vec3 };
}

export function affineMul(a: Affine, b: Affine): Affine {
  return { m: mat3Mul(a.m, b.m), t: add(mat3Vec(a.m, b.t), a.t) };
}

export function affinePoint(a: Affine, p: Vec3): Vec3 {
  return add(mat3Vec(a.m, p), a.t);
}

export function affineInverse(a: Affine): Affine {
  const mi = invert3(a.m);
  return { m: mi, t: scale(mat3Vec(mi, a.t), -1) };
}

export const AFFINE_IDENTITY: Affine = { m: [...IDENTITY], t: [0, 0, 0] };

/** The columns of a matrix: a transform's local axes in its parent's space. */
export function column(m: Mat3, i: number): Vec3 {
  return [m[i], m[3 + i], m[6 + i]];
}

/** Splits an affine transform into position, Euler rotation and (positive) scale. */
export function decompose(a: Affine): { position: Vec3; rotation: Vec3; scale: Vec3 } {
  const sx = length(column(a.m, 0));
  const sy = length(column(a.m, 1));
  const sz = length(column(a.m, 2));
  const r = [
    a.m[0] / sx,
    a.m[1] / sy,
    a.m[2] / sz,
    a.m[3] / sx,
    a.m[4] / sy,
    a.m[5] / sz,
    a.m[6] / sx,
    a.m[7] / sy,
    a.m[8] / sz,
  ];
  return { position: [...a.t] as Vec3, rotation: mat3ToEuler(r), scale: [sx, sy, sz] };
}

// ---------- the camera ----------

/** A pinhole camera: eye, the point it looks at, vertical field of view in degrees. */
export type View = { eye: Vec3; target: Vec3; fov: number };

/** The camera's basis: right, up and forward unit vectors. World up is +Y. */
export function viewBasis(v: View): { right: Vec3; up: Vec3; forward: Vec3 } {
  const forward = normalize(sub(v.target, v.eye));
  let right = cross(forward, [0, 1, 0]);
  if (length(right) < 1e-6) right = [1, 0, 0];
  right = normalize(right);
  const up = cross(right, forward);
  return { right, up, forward };
}

/** The focal length the shader uses: 1 / tan(fov / 2), in units of half the viewport's height. */
export function focal(fov: number): number {
  return 1 / Math.tan((fov * DEG) / 2);
}

/**
 * The ray through a pixel. x and y are in CSS pixels from the top left of a
 * viewport w × h. The shader builds the same ray from gl_FragCoord.
 */
export function pixelRay(v: View, x: number, y: number, w: number, h: number): Ray {
  const { right, up, forward } = viewBasis(v);
  const u = (2 * x - w) / h;
  const vv = (h - 2 * y) / h;
  const d = normalize(add(add(scale(right, u), scale(up, vv)), scale(forward, focal(v.fov))));
  return { o: [...v.eye] as Vec3, d };
}

/** A world point to CSS pixels in a w × h viewport; z is the distance along the view axis (≤ 0: behind). */
export function project(v: View, p: Vec3, w: number, h: number): { x: number; y: number; z: number } {
  const { right, up, forward } = viewBasis(v);
  const q = sub(p, v.eye);
  const z = dot(q, forward);
  const f = focal(v.fov);
  const u = (dot(q, right) * f) / Math.max(z, 1e-6);
  const vv = (dot(q, up) * f) / Math.max(z, 1e-6);
  return { x: (u * h + w) / 2, y: (h - vv * h) / 2, z };
}

/** World units per CSS pixel at a point, for gizmos that keep their size on screen. */
export function worldPerPixel(v: View, p: Vec3, h: number): number {
  const { forward } = viewBasis(v);
  const z = Math.max(dot(sub(p, v.eye), forward), 1e-3);
  return (2 * z) / (focal(v.fov) * h);
}

// ---------- rays against simple shapes ----------

/** Where a ray meets a plane (point, normal); null when parallel or behind. */
export function rayPlane(r: Ray, p: Vec3, n: Vec3): number | null {
  const den = dot(r.d, n);
  if (Math.abs(den) < 1e-9) return null;
  const t = dot(sub(p, r.o), n) / den;
  return t >= 0 ? t : null;
}

/**
 * The parameter s of the point on the line (p + s·a) closest to the ray: what
 * a translate handle follows. Null when the ray runs along the line.
 */
export function closestOnLine(r: Ray, p: Vec3, a: Vec3): number | null {
  const w = sub(p, r.o);
  const b = dot(a, r.d);
  const aa = dot(a, a);
  const dd = dot(r.d, r.d);
  const den = aa * dd - b * b;
  if (Math.abs(den) < 1e-9) return null;
  return (b * dot(w, r.d) - dd * dot(w, a)) / den;
}

/** Distance from a point to a 2D segment, in the same units. */
export function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy;
  const t = l2 ? clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

export function hexToRgb(hex: string): Vec3 {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** sRGB hex to linear RGB, the shader's working space. */
export function hexToLinear(hex: string): Vec3 {
  return hexToRgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Vec3;
}

export function round(v: number, digits = 4): number {
  const k = 10 ** digits;
  const r = Math.round(v * k) / k;
  return Object.is(r, -0) ? 0 : r;
}

// The vectors and 4 × 4 matrices this toy needs, and no more. A vector is three numbers.
// A matrix is sixteen in a Float32Array, column after column, as WebGL reads them: the
// number in column c, row r is m[c * 4 + r].

export type Vec3 = [number, number, number];
export type Mat4 = Float32Array;

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
/** How much of a lies along b, times b's length: 0 when they are square to each other. */
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** A vector square to both a and b. Its way round is the right hand's: x cross y is z. */
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** The same direction, one unit long. */
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/**
 * The view matrix: takes a point in the world to the camera's own space, where the
 * camera sits at the origin, x is its right, y its up, and it looks down −z.
 */
export function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  // the camera's three axes, written in world coordinates
  const back = normalize(sub(eye, target)); // from what it looks at, towards the camera
  const right = normalize(cross(up, back));
  const above = cross(back, right);
  // each row measures a world point along one axis, from the eye
  const m = new Float32Array(16);
  [right, above, back].forEach((axis, row) => {
    m[row] = axis[0];
    m[4 + row] = axis[1];
    m[8 + row] = axis[2];
    m[12 + row] = -dot(axis, eye);
  });
  m[15] = 1;
  return m;
}

/**
 * A perspective projection: takes camera space to clip space, where what the camera
 * sees fills a cube from −1 to 1 after the GPU divides by w. `fovY` is the full angle
 * the view covers from bottom to top, in radians.
 */
export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1; // w becomes the distance in front of the camera: the divide makes far things small
  m[14] = (2 * far * near) / (near - far);
  return m;
}

/**
 * An orthographic projection: a box in camera space to the clip cube, with no narrowing
 * with distance. A far lamp sees the scene this way, because its rays are parallel.
 */
export function ortho(left: number, right: number, bottom: number, top: number, near: number, far: number): Mat4 {
  const m = new Float32Array(16);
  m[0] = 2 / (right - left);
  m[5] = 2 / (top - bottom);
  m[10] = -2 / (far - near);
  m[12] = -(right + left) / (right - left);
  m[13] = -(top + bottom) / (top - bottom);
  m[14] = -(far + near) / (far - near);
  m[15] = 1;
  return m;
}

/** a × b: the matrix that does b first, then a. */
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) m[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    }
  }
  return m;
}

/** A point through a matrix, with the divide by w that the GPU does after it. */
export function transform(m: Mat4, p: Vec3): Vec3 {
  const at = (r: number) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
  const w = at(3);
  return [at(0) / w, at(1) / w, at(2) / w];
}

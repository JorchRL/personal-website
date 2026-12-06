// Spherical astronomy with no dependencies: unit vectors, 3×3 rotations, the
// precession of the equator between two epochs (Lieske's IAU 1976 angles, as
// in Meeus, Astronomical Algorithms, ch. 21), and the IAU constellation
// boundaries, which are arcs of constant right ascension or declination in
// the equator of B1875.0. A leaf module (it imports nothing), so the build
// script in ../data runs it under Node as well as the page.

export type Vec3 = [number, number, number];
/** Row-major 3×3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const DEG = Math.PI / 180;
/** Julian date of the epoch J2000.0 (2000 January 1, 12h TT). */
export const J2000 = 2451545.0;
/** Julian date of the Besselian epoch B1875.0, the equator of the IAU boundaries. */
export const B1875 = 2405889.258550475;

/** Right ascension and declination (degrees) to a unit vector: x toward RA 0, z toward the pole. */
export function radecToVec(raDeg: number, decDeg: number): Vec3 {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** A vector's right ascension in [0, 360) and declination in degrees. */
export function vecToRadec(v: Vec3): [number, number] {
  const r = Math.hypot(v[0], v[1], v[2]);
  let ra = Math.atan2(v[1], v[0]) / DEG;
  if (ra < 0) ra += 360;
  return [ra, Math.asin(Math.max(-1, Math.min(1, v[2] / r))) / DEG];
}

export function mulVec(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

export function mulMat(a: Mat3, b: Mat3): Mat3 {
  const out = new Array(9).fill(0) as Mat3;
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return out;
}

export function transpose(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

/** Rotation of the frame about z by `a` radians (a vector's longitude drops by `a`). */
export function rotZ(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, s, 0, -s, c, 0, 0, 0, 1];
}

/** Rotation of the frame about y by `a` radians. */
export function rotY(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
}

/** Rotation of the frame about x by `a` radians (the ecliptic: rotX(obliquity) takes equatorial to ecliptic). */
export function rotX(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, c, s, 0, -s, c];
}

/**
 * The matrix that takes a direction referred to the mean equator and equinox
 * of `fromJd` to those of `toJd` (Meeus 21.2–21.4: the angles ζ, z, θ of
 * Lieske et al. 1977). Good to well under an arcsecond for a few centuries
 * either side of J2000; nutation is left out (it moves the true equator by up
 * to 17″ from the mean one).
 */
export function precessionMatrix(fromJd: number, toJd: number): Mat3 {
  const T = (fromJd - J2000) / 36525;
  const t = (toJd - fromJd) / 36525;
  const as = DEG / 3600;
  const k = 2306.2181 + 1.39656 * T - 0.000139 * T * T;
  const zeta = (k * t + (0.30188 - 0.000344 * T) * t * t + 0.017998 * t ** 3) * as;
  const z = (k * t + (1.09468 + 0.000066 * T) * t * t + 0.018203 * t ** 3) * as;
  const theta =
    ((2004.3109 - 0.8533 * T - 0.000217 * T * T) * t - (0.42665 + 0.000217 * T) * t * t - 0.041833 * t ** 3) * as;
  // Rotate by −ζ about the pole, tilt by θ, rotate by −z: R3(−z)·R2(θ)·R3(−ζ).
  return mulMat(rotZ(-z), mulMat(rotY(theta), rotZ(-zeta)));
}

/** The longitude step from `a` to `b`, in degrees, taken the short way: (−180, 180]. */
export function wrapDelta(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/**
 * A constellation's boundary in the B1875 equator: a closed ring of vertices
 * [ra, dec] in degrees. Its edges run along a meridian (constant RA) or a
 * parallel (constant Dec), which is what makes the two tests below exact.
 */
export type Ring1875 = [number, number][];

/** The total right ascension a ring winds through: 0, or ±360 for a ring around a pole. */
export function ringWinding(ring: Ring1875): number {
  let w = 0;
  for (let i = 0; i < ring.length; i++) w += wrapDelta(ring[i][0], ring[(i + 1) % ring.length][0]);
  return w;
}

/**
 * Whether (ra, dec), referred to B1875, lies inside `ring`. A ray from the
 * point runs north along its meridian and counts the parallel edges it
 * crosses (a meridian edge runs alongside it and is never crossed); an odd
 * count is inside. The ray ends at the north pole, so for the one ring that
 * contains the pole (Ursa Minor) the answer flips.
 */
export function ringContains(ring: Ring1875, ra: number, dec: number): boolean {
  let inside = false;
  for (let i = 0; i < ring.length; i++) {
    const [a1, d1] = ring[i];
    const [a2, d2] = ring[(i + 1) % ring.length];
    if (Math.abs(d1 - d2) > 1e-6) continue; // a meridian edge
    if (d1 <= dec) continue; // a parallel south of the point
    const span = wrapDelta(a1, a2);
    const from = wrapDelta(a1, ra);
    // The point's meridian lies within the edge's span (half-open, so a shared vertex counts once).
    const hit = span > 0 ? from >= 0 && from < span : from <= 0 && from > span;
    if (hit) inside = !inside;
  }
  const w = ringWinding(ring);
  const meanDec = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  if (Math.abs(w) > 180 && meanDec > 0) inside = !inside;
  return inside;
}

/**
 * The solid angle a ring encloses, in square degrees. The area between a
 * curve and the north pole is ∮(1 − sin δ) dα; along a meridian dα = 0 and
 * along a parallel sin δ is constant, so the integral is a sum over the
 * parallel edges. A ring that does not wind round a pole encloses |∮ sin δ dα|.
 */
export function ringArea(ring: Ring1875): number {
  let w = 0;
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [a1, d1] = ring[i];
    const [a2, d2] = ring[(i + 1) % ring.length];
    const da = wrapDelta(a1, a2) * DEG;
    w += da;
    // Exact for parallels; for a sloping edge (there are none in the IAU set) the mean is close.
    s += Math.sin(((d1 + d2) / 2) * DEG) * da;
  }
  let sr: number;
  if (Math.abs(w) < Math.PI) sr = Math.abs(s);
  else {
    const meanDec = ring.reduce((t, p) => t + p[1], 0) / ring.length;
    sr = meanDec > 0 ? Math.abs(w - s) : Math.abs(w + s);
  }
  return sr / (DEG * DEG);
}

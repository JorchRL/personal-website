// What the GPU draws, as flat arrays: one record per star (camera-relative
// position split in two floats, colour, absolute magnitude, a random seed for
// its twinkle) and one record per line segment (two endpoints, each split,
// and a style: its constellation and its own alpha). Grids are built as
// polylines on the unit sphere in their own frame (the shader turns them into
// J2000), every 2°, so their straight segments follow the great and small
// circles closely.

import { boundaryRings } from "../sky/boundaries";
import type { Catalogue } from "../sky/catalogue";
import { bvToColour } from "../sky/colour";
import { radecToVec, type Vec3 } from "../sky/spherical";
import { splitDouble } from "./camera";

/** Floats per star record: high xyz, low xyz, rgb, absolute magnitude, seed. */
export const STAR_FLOATS = 11;
/** Floats per segment record: A high, A low, B high, B low (xyz each), group, alpha. */
export const SEGMENT_FLOATS = 14;

/** The Sun's absolute visual magnitude and B−V. */
export const SUN_ABS_MAG = 4.83;
export const SUN_BV = 0.65;

export function writeStar(out: Float32Array, k: number, pos: Vec3, colour: Vec3, absMag: number, seed: number) {
  const o = k * STAR_FLOATS;
  for (let a = 0; a < 3; a++) {
    const [h, l] = splitDouble(pos[a]);
    out[o + a] = h;
    out[o + 3 + a] = l;
  }
  out.set(colour, o + 6);
  out[o + 9] = absMag;
  out[o + 10] = seed;
}

/** Every catalogue star at its distance, then the Sun at the origin (record `count`). */
export function starRecords(cat: Catalogue): Float32Array {
  const out = new Float32Array((cat.count + 1) * STAR_FLOATS);
  for (let i = 0; i < cat.count; i++) {
    const d = cat.dist[i];
    const pos: Vec3 = [cat.dir[i * 3] * d, cat.dir[i * 3 + 1] * d, cat.dir[i * 3 + 2] * d];
    writeStar(out, i, pos, bvToColour(cat.bv[i]), cat.absMag[i], (i * 0.618034) % 1);
  }
  writeStar(out, cat.count, [0, 0, 0], bvToColour(SUN_BV), SUN_ABS_MAG, 0.5);
  return out;
}

export function starPosition(cat: Catalogue, i: number): Vec3 {
  const d = cat.dist[i];
  return [cat.dir[i * 3] * d, cat.dir[i * 3 + 1] * d, cat.dir[i * 3 + 2] * d];
}

function pushSegment(list: number[], a: Vec3, b: Vec3, group: number, alpha: number) {
  for (const p of [a, b]) {
    const s = p.map(splitDouble);
    list.push(s[0][0], s[1][0], s[2][0], s[0][1], s[1][1], s[2][1]);
  }
  list.push(group, alpha);
}

/** Records for a polyline (consecutive points joined); `closed` joins the last to the first. */
export function polyline(list: number[], points: Vec3[], group: number, alpha: number, closed = false) {
  for (let i = 0; i + 1 < points.length; i++) pushSegment(list, points[i], points[i + 1], group, alpha);
  if (closed && points.length > 2) pushSegment(list, points[points.length - 1], points[0], group, alpha);
}

/** The stick figures between the stars' 3D positions; group = constellation index. */
export function figureSegments(cat: Catalogue): Float32Array {
  const list: number[] = [];
  cat.constellations.forEach((c, k) => {
    for (let j = 0; j < c.lines.length; j += 2) pushSegment(list, starPosition(cat, c.lines[j]), starPosition(cat, c.lines[j + 1]), k, 1);
  });
  return new Float32Array(list);
}

/** The boundaries, as J2000 directions; group = constellation index. */
export function boundarySegments(cat: Catalogue): Float32Array {
  const list: number[] = [];
  cat.constellations.forEach((_, k) => {
    for (const ring of boundaryRings(cat, k, 1)) polyline(list, ring, k, 1, true);
  });
  return new Float32Array(list);
}

/** A longitude–latitude grid on the unit sphere, in its own frame (x toward longitude 0, z the pole). */
export function sphereGrid(lonStep: number, latStep: number, maxLat = 80, emphasise: number | null = 0): Float32Array {
  const list: number[] = [];
  for (let lat = -maxLat; lat <= maxLat + 1e-9; lat += latStep) {
    const pts: Vec3[] = [];
    for (let lon = 0; lon < 360; lon += 2) pts.push(radecToVec(lon, lat));
    polyline(list, pts, -1, emphasise !== null && Math.abs(lat - emphasise) < 1e-9 ? 2.2 : 1, true);
  }
  for (let lon = 0; lon < 360; lon += lonStep) {
    const pts: Vec3[] = [];
    for (let lat = -maxLat; lat <= maxLat + 1e-9; lat += 2) pts.push(radecToVec(lon, lat));
    polyline(list, pts, -1, 1);
  }
  return new Float32Array(list);
}

/** A single circle at latitude `lat` in its frame (the horizon, the ecliptic). */
export function circle(lat = 0): Float32Array {
  const list: number[] = [];
  const pts: Vec3[] = [];
  for (let lon = 0; lon < 360; lon += 1) pts.push(radecToVec(lon, lat));
  polyline(list, pts, -1, 1, true);
  return new Float32Array(list);
}

/** The horizon frame's grid: altitude circles every 10° and azimuth lines every 15°, from the horizon up. */
export function horizonGrid(): Float32Array {
  const list: number[] = [];
  // In the horizon frame (east, north, up), "longitude" runs from east toward north; azimuth lines are the same set.
  for (let alt = 10; alt <= 80; alt += 10) {
    const pts: Vec3[] = [];
    for (let lon = 0; lon < 360; lon += 2) pts.push(radecToVec(lon, alt));
    polyline(list, pts, -1, 1, true);
  }
  for (let lon = 0; lon < 360; lon += 15) {
    const pts: Vec3[] = [];
    for (let alt = 0; alt <= 86; alt += 2) pts.push(radecToVec(lon, alt));
    polyline(list, pts, -1, 1);
  }
  return new Float32Array(list);
}

// The five letters, drawn by hand as strokes: the path a fat marker would follow, made
// of straight lines and arcs of circles. x runs right, y up, and each letter is centred
// on the origin with a cap height of 2.2 (y from −1.1 to 1.1).
//
// One rule, for the tubes of Part B: no arc tighter than about 1.4 tube radii, or the
// inside of the bend would fold through itself. The tube is 0.24, the tightest arc 0.35.

/** A point in a letter's own plane. */
export type Point = [number, number];
export type LetterShape = { name: string; strokes: Point[][] };

/**
 * Points along an arc of a circle, centre (cx, cy), radius r, from angle a0 to a1 in
 * degrees, anticlockwise for a1 > a0. A point about every 10 degrees.
 */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): Point[] {
  const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 10));
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return points;
}

export const LETTERS: LetterShape[] = [
  { name: "J", strokes: [[[0.45, 1.1], ...arc(-0.05, -0.6, 0.5, 0, -180), [-0.55, -0.4]]] },
  {
    name: "R",
    strokes: [
      // the stem, the bowl and the leg: three strokes, welded where they meet
      [[-0.5, -1.1], [-0.5, 1.1]],
      [[-0.5, 1.1], ...arc(0.1, 0.55, 0.55, 90, -90), [-0.5, 0.0]],
      [[-0.05, 0.0], [0.6, -1.1]],
    ],
  },
  { name: "L", strokes: [[[-0.45, 1.1], ...arc(0.0, -0.65, 0.45, 180, 270), [0.6, -1.1]]] },
  {
    name: "G",
    strokes: [[...arc(0.0, 0.5, 0.6, 35, 180), ...arc(0.0, -0.5, 0.6, 180, 360), ...arc(0.25, -0.42, 0.35, 0, 90), [-0.02, -0.07]]],
  },
  { name: "S", strokes: [[...arc(0.0, 0.55, 0.55, 35, 270), ...arc(0.0, -0.55, 0.55, 90, -145)]] },
];

/**
 * Walks a polyline and drops a point every `spacing` along it, both ends included. The
 * count is rounded so the points come out exactly even, a little nearer or further
 * apart than asked.
 */
export function resample(points: Point[], spacing: number): Point[] {
  // each segment's length, and the whole path's
  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    lengths.push(Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]));
    total += lengths[i];
  }
  const count = Math.max(2, Math.round(total / spacing) + 1);
  const out: Point[] = [];
  let segment = 0;
  let before = 0; // the path's length up to the start of `segment`
  for (let k = 0; k < count; k++) {
    const at = (total * k) / (count - 1);
    while (segment < lengths.length - 1 && before + lengths[segment] < at) before += lengths[segment++];
    // how far along this segment, 0 to 1
    const t = lengths[segment] > 0 ? Math.min(1, (at - before) / lengths[segment]) : 0;
    const [a, b] = [points[segment], points[segment + 1]];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

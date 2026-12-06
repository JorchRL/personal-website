// The support polygon: the convex hull of the feet on the ground, seen from
// above, and how far inside it the body's centre lies (negative: outside, so
// the stance alone would not hold the body up statically).

export type P2 = { x: number; z: number };

/** Convex hull, counter-clockwise in the (x, z) plane, by Andrew's monotone chain. */
export function convexHull(points: P2[]): P2[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  if (p.length < 3) return p;
  // Positive when o → a → b turns counter-clockwise in (x, z).
  const cross = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lower: P2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: P2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/**
 * Signed distance from `c` to the hull's boundary: positive inside, negative
 * outside. A hull of fewer than three points has no inside.
 */
export function stabilityMargin(hull: P2[], c: P2): number {
  if (hull.length < 3) {
    if (hull.length === 0) return -Infinity;
    // Distance to the segment (or point), as a negative margin.
    const a = hull[0];
    const b = hull[hull.length - 1];
    return -distToSegment(c, a, b);
  }
  let inside = true;
  let nearest = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const side = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    if (side < 0) inside = false;
    nearest = Math.min(nearest, distToSegment(c, a, b));
  }
  return inside ? nearest : -nearest;
}

function distToSegment(c: P2, a: P2, b: P2) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / l2)) : 0;
  return Math.hypot(c.x - (a.x + t * dx), c.z - (a.z + t * dz));
}

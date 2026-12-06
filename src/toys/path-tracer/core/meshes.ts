// The triangle meshes, made by code rather than loaded: a lathed vase, a
// faceted gem and a torus knot. Each is a list of triangles with a normal per
// corner (smooth where the surface is smooth, the face normal where it is a
// facet), in a local frame with its base at y = 0. All are closed solids, so
// glass made of them has an inside.

import { add, cross, dot, mul, normalize, sub, type Vec3 } from "./vec";

export type Mesh = {
  /** Triangle corners: 9 floats per triangle. */
  positions: Float32Array;
  /** A normal per corner: 9 floats per triangle. */
  normals: Float32Array;
};

class MeshBuilder {
  private p: number[] = [];
  private n: number[] = [];
  tri(a: Vec3, b: Vec3, c: Vec3, na?: Vec3, nb?: Vec3, nc?: Vec3) {
    const face = normalize(cross(sub(b, a), sub(c, a)));
    if (!Number.isFinite(face[0]) || (face[0] === 0 && face[1] === 0 && face[2] === 0)) return; // degenerate
    this.p.push(...a, ...b, ...c);
    this.n.push(...(na ?? face), ...(nb ?? face), ...(nc ?? face));
  }
  build(): Mesh {
    return { positions: new Float32Array(this.p), normals: new Float32Array(this.n) };
  }
}

/**
 * Turns a profile (radius, height) about the y axis. The profile is walked
 * in order; a corner sharper than `crease` radians splits its normal, so a
 * rim stays crisp while a belly stays smooth. Profiles start and end on the
 * axis, so the solid is closed.
 */
export function lathe(profile: [number, number][], segments: number, crease = 0.6): Mesh {
  const m = new MeshBuilder();
  const segNormal = (i: number): [number, number] => {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1;
    return [(y1 - y0) / l, -(r1 - r0) / l];
  };
  const angle = (a: [number, number], b: [number, number]) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1])));
  for (let i = 0; i < profile.length - 1; i++) {
    const n = segNormal(i);
    // Normal at each end of this segment: averaged with the neighbour unless the corner is a crease.
    const endNormal = (j: number): [number, number] => {
      if (j < 0 || j >= profile.length - 1) return n;
      const o = segNormal(j);
      if (angle(n, o) > crease) return n;
      const s = [n[0] + o[0], n[1] + o[1]];
      const l = Math.hypot(s[0], s[1]) || 1;
      return [s[0] / l, s[1] / l];
    };
    const n0 = endNormal(i - 1);
    const n1 = endNormal(i + 1);
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    for (let s = 0; s < segments; s++) {
      const a0 = (s / segments) * Math.PI * 2;
      const a1 = ((s + 1) / segments) * Math.PI * 2;
      const at = (r: number, y: number, a: number): Vec3 => [r * Math.cos(a), y, -r * Math.sin(a)];
      const nAt = (nn: [number, number], a: number): Vec3 => [nn[0] * Math.cos(a), nn[1], -nn[0] * Math.sin(a)];
      const p00 = at(r0, y0, a0);
      const p01 = at(r0, y0, a1);
      const p10 = at(r1, y1, a0);
      const p11 = at(r1, y1, a1);
      // Wound so the face normal points along the profile's normal.
      m.tri(p00, p11, p10, nAt(n0, a0), nAt(n1, a1), nAt(n1, a0));
      m.tri(p00, p01, p11, nAt(n0, a0), nAt(n0, a1), nAt(n1, a1));
    }
  }
  return m.build();
}

/** A round gem: a table, a crown of kite facets, a girdle and a pavilion to a point. Flat facets. */
export function gem(sides = 10): Mesh {
  const m = new MeshBuilder();
  const girdleR = 1;
  const tableR = 0.56;
  const crownY = 0.34;
  const girdleTop = 0.04;
  const pavilionY = -0.86;
  const ring = (r: number, y: number, k: number, offset: number): Vec3 => {
    const a = ((k + offset) / sides) * Math.PI * 2;
    return [r * Math.cos(a), y, -r * Math.sin(a)];
  };
  const top: Vec3 = [0, crownY, 0];
  const culet: Vec3 = [0, pavilionY, 0];
  for (let k = 0; k < sides; k++) {
    const t0 = ring(tableR, crownY, k, 0.5);
    const t1 = ring(tableR, crownY, k + 1, 0.5);
    const g0 = ring(girdleR, girdleTop, k, 0);
    const g1 = ring(girdleR, girdleTop, k + 1, 0);
    const b0 = ring(girdleR, -girdleTop, k, 0);
    const b1 = ring(girdleR, -girdleTop, k + 1, 0);
    // Table: a fan.
    m.tri(top, t0, t1);
    // Crown: a star facet from the girdle up to the table edge, and a bezel between.
    m.tri(t0, g1, t1);
    m.tri(t0, g0, g1);
    // Girdle band.
    m.tri(g0, b0, b1);
    m.tri(g0, b1, g1);
    // Pavilion: to the culet.
    m.tri(b0, culet, b1);
  }
  return orientConvex(m.build());
}

/** Winds every facet of a convex mesh around the origin outward, and gives it its face normal. */
function orientConvex(mesh: Mesh): Mesh {
  const { positions: p, normals: n } = mesh;
  for (let t = 0; t < p.length; t += 9) {
    const a: Vec3 = [p[t], p[t + 1], p[t + 2]];
    const b: Vec3 = [p[t + 3], p[t + 4], p[t + 5]];
    const c: Vec3 = [p[t + 6], p[t + 7], p[t + 8]];
    let face = normalize(cross(sub(b, a), sub(c, a)));
    const centroid = mul(add(add(a, b), c), 1 / 3);
    if (dot(face, centroid) < 0) {
      for (let k = 0; k < 3; k++) [p[t + 3 + k], p[t + 6 + k]] = [p[t + 6 + k], p[t + 3 + k]];
      face = mul(face, -1);
    }
    for (let k = 0; k < 3; k++) n.set(face, t + k * 3);
  }
  return mesh;
}

/** A (p, q) torus knot as a tube with exact normals. */
export function torusKnot(p = 2, q = 3, tube = 0.28, segments = 220, sides = 14): Mesh {
  const m = new MeshBuilder();
  const curve = (t: number): Vec3 => {
    const r = 2 + Math.cos(q * t);
    return [r * Math.cos(p * t), -Math.sin(q * t), r * Math.sin(p * t)];
  };
  // Parallel-transported frames along the closed curve, so the tube does not twist.
  const pts: Vec3[] = [];
  const tangents: Vec3[] = [];
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    pts.push(curve(t));
    tangents.push(normalize(sub(curve(t + 1e-4), curve(t - 1e-4))));
  }
  const normals: Vec3[] = [];
  let n: Vec3 = normalize(cross(tangents[0], [0, 1, 0]));
  for (let i = 0; i < segments; i++) {
    const t = tangents[i];
    n = normalize(sub(n, mul(t, dot(n, t))));
    normals.push(n);
  }
  // Close the loop: spread the leftover twist evenly.
  const endN = normals[segments - 1];
  const startN = normals[0];
  const b0 = cross(tangents[0], startN);
  const twist = Math.atan2(dot(endN, b0), dot(endN, startN));
  const ring = (i: number, j: number): [Vec3, Vec3] => {
    const k = i % segments;
    const t = tangents[k];
    const nn = normals[k];
    const bb = cross(t, nn);
    const a = (j / sides) * Math.PI * 2 - (twist * k) / segments;
    const dir = add(mul(nn, Math.cos(a)), mul(bb, Math.sin(a)));
    return [add(pts[k], mul(dir, tube)), dir];
  };
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < sides; j++) {
      const [p00, n00] = ring(i, j);
      const [p01, n01] = ring(i, j + 1);
      const [p10, n10] = ring(i + 1, j);
      const [p11, n11] = ring(i + 1, j + 1);
      m.tri(p00, p10, p11, n00, n10, n11);
      m.tri(p00, p11, p01, n00, n11, n01);
    }
  }
  return fixWinding(m.build());
}

/** Rewinds any triangle whose face normal disagrees with its corner normals (the tube's orientation is not known in advance). */
function fixWinding(mesh: Mesh): Mesh {
  const { positions: p, normals: n } = mesh;
  for (let t = 0; t < p.length; t += 9) {
    const a: Vec3 = [p[t], p[t + 1], p[t + 2]];
    const b: Vec3 = [p[t + 3], p[t + 4], p[t + 5]];
    const c: Vec3 = [p[t + 6], p[t + 7], p[t + 8]];
    const face = cross(sub(b, a), sub(c, a));
    const avg: Vec3 = [n[t] + n[t + 3] + n[t + 6], n[t + 1] + n[t + 4] + n[t + 7], n[t + 2] + n[t + 5] + n[t + 8]];
    if (dot(face, avg) < 0) {
      for (let k = 0; k < 3; k++) {
        [p[t + 3 + k], p[t + 6 + k]] = [p[t + 6 + k], p[t + 3 + k]];
        [n[t + 3 + k], n[t + 6 + k]] = [n[t + 6 + k], n[t + 3 + k]];
      }
    }
  }
  return mesh;
}

/** A vase: a foot, a round belly, a narrow neck and a flared lip, with walls 2.5% of its height thick. */
const VASE_PROFILE: [number, number][] = (() => {
  const outer: [number, number][] = [
    [0, 0],
    [0.2, 0],
    [0.22, 0.02],
    [0.2, 0.05],
  ];
  // Belly to neck: a smooth curve.
  for (let i = 1; i <= 16; i++) {
    const t = i / 16;
    const y = 0.05 + t * 0.62;
    const r = 0.2 + 0.2 * Math.sin(Math.PI * Math.min(1, t * 1.25)) * (1 - t * 0.35) - t * 0.08;
    outer.push([r, y]);
  }
  const neckY = 0.67;
  const neckR = outer[outer.length - 1][0];
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    outer.push([neckR + 0.06 * t * t, neckY + t * 0.14]);
  }
  const [lipR, lipY] = outer[outer.length - 1];
  const wall = 0.022;
  const inner: [number, number][] = [
    [lipR - wall * 0.6, lipY + 0.006],
    [lipR - wall, lipY - 0.005],
  ];
  // Inside: follow the outside inward by the wall, down to a floor.
  for (let i = outer.length - 2; i >= 4; i--) {
    const [r, y] = outer[i];
    if (y < 0.08) break;
    inner.push([Math.max(0.02, r - wall), y]);
  }
  inner.push([0.0, 0.08]);
  return [...outer, ...inner];
})();

/** Every mesh a scene can name, built once on first use. */
const MAKERS: Record<string, () => Mesh> = {
  vase: () => lathe(VASE_PROFILE, 48),
  gem: () => gem(12),
  knot: () => torusKnot(2, 3, 0.36, 200, 12),
  bowl: () =>
    lathe(
      [
        [0, 0],
        [0.3, 0],
        [0.42, 0.06],
        [0.5, 0.2],
        [0.52, 0.24],
        [0.49, 0.24],
        [0.47, 0.2],
        [0.39, 0.08],
        [0, 0.03],
      ],
      48,
    ),
};

const cache = new Map<string, Mesh>();

export function getMesh(name: string): Mesh {
  let mesh = cache.get(name);
  if (!mesh) {
    const make = MAKERS[name];
    if (!make) throw new Error(`No mesh named "${name}"`);
    mesh = make();
    cache.set(name, mesh);
  }
  return mesh;
}

export const MESH_NAMES = Object.keys(MAKERS);

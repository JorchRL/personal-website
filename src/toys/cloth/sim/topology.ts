// The constraints, derived from the mesh. Everything here is a function of the
// triangles, the tetrahedra, the rest positions and the pins, so after tearing
// changes the triangles, `rebuild` makes the constraints again from scratch
// and they cannot disagree with the mesh:
//
// - a distance constraint on every edge: "stretch" along the weave (an edge
//   that runs along u or v at rest), "shear" across it (a cell's diagonal, and
//   the other diagonal, between the two corners opposite it);
// - a dihedral bending constraint on every edge two triangles share;
// - long-range attachments ("tethers", Kim, Chentanez and Müller 2012): a
//   cloth particle may not move farther from its nearest pin than the
//   shortest path to it through the mesh at rest. Measured through the mesh,
//   not straight, so a piece torn free has no path and no tether;
// - each particle's mass, lumped from the rest area (or volume) around it.
//
// It also mends "bowties": a particle whose triangles fall into groups that
// touch only at that particle (left by a tear) becomes one particle per group.

import { World } from "./world";

export const STRETCH = 0;
export const SHEAR = 1;
export const SOFT = 2;

export type Constraints = {
  /** Distance constraints: ends, rest length, kind (STRETCH, SHEAR, SOFT). */
  nd: number;
  da: Int32Array;
  db: Int32Array;
  dRest: Float64Array;
  dKind: Uint8Array;
  /** Bending: (o1, o2, e0, e1), the corners opposite the shared edge e0–e1; rest angle; stiffness weight. */
  nb: number;
  bq: Int32Array;
  bRest: Float64Array;
  bK: Float64Array;
  /** Tethers: particle, the pin it hangs from, the farthest it may be. */
  ntt: number;
  tI: Int32Array;
  tP: Int32Array;
  tL: Float64Array;
  /** Each particle's triangles: vtList[vtStart[i] .. vtStart[i + 1]). */
  vtStart: Int32Array;
  vtList: Int32Array;
};

const KEY = 1 << 21;

/** Each particle's triangles, as compressed rows. */
export function adjacency(world: World): { vtStart: Int32Array; vtList: Int32Array } {
  const { n, nt, tris } = world;
  const vtStart = new Int32Array(n + 1);
  for (let k = 0; k < nt * 3; k++) vtStart[tris[k] + 1]++;
  for (let i = 0; i < n; i++) vtStart[i + 1] += vtStart[i];
  const fill = vtStart.slice(0, n);
  const vtList = new Int32Array(nt * 3);
  for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) vtList[fill[tris[t * 3 + c]]++] = t;
  return { vtStart, vtList };
}

/** Splits every particle whose triangles touch only at it into one particle per group. Returns how many it added. */
function mendBowties(world: World): number {
  const { vtStart, vtList } = adjacency(world);
  const n = world.n;
  let added = 0;
  for (let i = 0; i < n; i++) {
    if (world.bodies[world.body[i]].kind !== "cloth") continue;
    const fan = vtList.subarray(vtStart[i], vtStart[i + 1]);
    if (fan.length < 2) continue;
    // Group the fan: two triangles join when they share an edge from i.
    const group = new Int32Array(fan.length).map((_, k) => k);
    const find = (k: number): number => (group[k] === k ? k : (group[k] = find(group[k])));
    const others = (t: number) => {
      const o: number[] = [];
      for (let c = 0; c < 3; c++) if (world.tris[t * 3 + c] !== i) o.push(world.tris[t * 3 + c]);
      return o;
    };
    for (let a = 0; a < fan.length; a++) {
      const oa = others(fan[a]);
      for (let b = a + 1; b < fan.length; b++) {
        const ob = others(fan[b]);
        if (oa.some((v) => ob.includes(v))) group[find(a)] = find(b);
      }
    }
    const roots = new Map<number, number[]>();
    for (let k = 0; k < fan.length; k++) {
      const r = find(k);
      if (!roots.has(r)) roots.set(r, []);
      roots.get(r)!.push(fan[k]);
    }
    if (roots.size < 2) continue;
    let firstGroup = true;
    for (const list of roots.values()) {
      if (firstGroup) {
        firstGroup = false;
        continue;
      }
      const j = world.cloneParticle(i);
      added++;
      for (const t of list) for (let c = 0; c < 3; c++) if (world.tris[t * 3 + c] === i) world.tris[t * 3 + c] = j;
    }
  }
  return added;
}

/**
 * Lumps each particle's mass: a jelly's from a quarter of each tetrahedron's
 * rest volume; a skin's from its mixed Voronoi area (Meyer et al. 2003), the
 * part of each triangle nearer that corner than the others. On the sheet's
 * grid of right triangles that gives every particle the same mass, where a
 * third of each triangle's area would give neighbours masses in a ratio of 2:1.
 */
export function updateMasses(world: World, massScale = 1) {
  const { r, tris } = world;
  world.m.fill(0, 0, world.n);
  const share = [0, 0, 0];
  for (const body of world.bodies) {
    const rho = body.density * massScale;
    if (body.kind === "jelly") {
      for (let t = body.tetStart; t < body.tetEnd; t++) {
        const q = (world.tetRest[t] * rho) / 4;
        for (let c = 0; c < 4; c++) world.m[world.tets[t * 4 + c]] += q;
      }
      continue;
    }
    for (let t = body.triStart; t < body.triEnd; t++) {
      voronoiShares(r, tris[t * 3], tris[t * 3 + 1], tris[t * 3 + 2], share);
      for (let c = 0; c < 3; c++) world.m[tris[t * 3 + c]] += share[c] * rho;
    }
  }
  for (let i = 0; i < world.n; i++) world.w[i] = world.pinned[i] || world.m[i] <= 0 ? 0 : 1 / world.m[i];
}

/** The mixed Voronoi area of each corner of triangle (a, b, c), into `out`; they sum to its area. */
export function voronoiShares(x: Float64Array, a: number, b: number, c: number, out: number[]) {
  const P = [a * 3, b * 3, c * 3];
  const d2 = (i: number, j: number) =>
    (x[P[i]] - x[P[j]]) ** 2 + (x[P[i] + 1] - x[P[j] + 1]) ** 2 + (x[P[i] + 2] - x[P[j] + 2]) ** 2;
  /** (P_i − P_o) · (P_j − P_o): the dot product at corner o. */
  const dot = (o: number, i: number, j: number) =>
    (x[P[i]] - x[P[o]]) * (x[P[j]] - x[P[o]]) +
    (x[P[i] + 1] - x[P[o] + 1]) * (x[P[j] + 1] - x[P[o] + 1]) +
    (x[P[i] + 2] - x[P[o] + 2]) * (x[P[j] + 2] - x[P[o] + 2]);
  const ux = x[P[1]] - x[P[0]], uy = x[P[1] + 1] - x[P[0] + 1], uz = x[P[1] + 2] - x[P[0] + 2];
  const vx = x[P[2]] - x[P[0]], vy = x[P[2] + 1] - x[P[0] + 1], vz = x[P[2] + 2] - x[P[0] + 2];
  const twice = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  const area = twice / 2;
  if (twice < 1e-18) {
    out[0] = out[1] = out[2] = 0;
    return;
  }
  const dots = [dot(0, 1, 2), dot(1, 2, 0), dot(2, 0, 1)];
  const obtuse = dots.findIndex((d) => d < 0);
  if (obtuse >= 0) {
    for (let k = 0; k < 3; k++) out[k] = k === obtuse ? area / 2 : area / 4;
    return;
  }
  // Corner k: ⅛ (|k j|² cot∠i + |k i|² cot∠j), with cot = dot / |cross|.
  for (let k = 0; k < 3; k++) {
    const i = (k + 1) % 3, j = (k + 2) % 3;
    out[k] = (d2(k, j) * (dots[i] / twice) + d2(k, i) * (dots[j] / twice)) / 8;
  }
}

/** The dihedral angle at edge e0–e1 between triangles (o1, e0, e1) and (o2, e1, e0), in (−π, π]; 0 when flat. */
export function dihedral(x: Float64Array, o1: number, o2: number, e0: number, e1: number): number {
  const a = o1 * 3, b = o2 * 3, c = e0 * 3, d = e1 * 3;
  const ex = x[d] - x[c], ey = x[d + 1] - x[c + 1], ez = x[d + 2] - x[c + 2];
  // n1 = (o1 − e0) × (o1 − e1), n2 = (o2 − e1) × (o2 − e0)
  const p1x = x[a] - x[c], p1y = x[a + 1] - x[c + 1], p1z = x[a + 2] - x[c + 2];
  const q1x = x[a] - x[d], q1y = x[a + 1] - x[d + 1], q1z = x[a + 2] - x[d + 2];
  const n1x = p1y * q1z - p1z * q1y, n1y = p1z * q1x - p1x * q1z, n1z = p1x * q1y - p1y * q1x;
  const p2x = x[b] - x[d], p2y = x[b + 1] - x[d + 1], p2z = x[b + 2] - x[d + 2];
  const q2x = x[b] - x[c], q2y = x[b + 1] - x[c + 1], q2z = x[b + 2] - x[c + 2];
  const n2x = p2y * q2z - p2z * q2y, n2y = p2z * q2x - p2x * q2z, n2z = p2x * q2y - p2y * q2x;
  const le = Math.sqrt(ex * ex + ey * ey + ez * ez);
  if (le < 1e-20) return 0;
  const cos = n1x * n2x + n1y * n2y + n1z * n2z;
  const cx = n1y * n2z - n1z * n2y, cy = n1z * n2x - n1x * n2z, cz = n1x * n2y - n1y * n2x;
  // atan2(|n1||n2| sin θ, |n1||n2| cos θ): the lengths cancel.
  return Math.atan2((cx * ex + cy * ey + cz * ez) / le, cos);
}

/** Twice the area of triangle (a, b, c). */
function twiceArea(x: Float64Array, a: number, b: number, c: number): number {
  const ux = x[b * 3] - x[a * 3], uy = x[b * 3 + 1] - x[a * 3 + 1], uz = x[b * 3 + 2] - x[a * 3 + 2];
  const vx = x[c * 3] - x[a * 3], vy = x[c * 3 + 1] - x[a * 3 + 1], vz = x[c * 3 + 2] - x[a * 3 + 2];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}

/**
 * Multi-source shortest paths through the cloth's distance constraints at
 * rest, from every pinned particle (Dijkstra): each particle's nearest pin
 * and how far it is through the cloth.
 */
function tethers(world: World, da: number[], db: number[], rest: number[]) {
  const n = world.n;
  const start = new Int32Array(n + 1);
  for (let k = 0; k < da.length; k++) {
    start[da[k] + 1]++;
    start[db[k] + 1]++;
  }
  for (let i = 0; i < n; i++) start[i + 1] += start[i];
  const fill = start.slice(0, n);
  const nb = new Int32Array(da.length * 2);
  const len = new Float64Array(da.length * 2);
  for (let k = 0; k < da.length; k++) {
    nb[fill[da[k]]] = db[k];
    len[fill[da[k]]++] = rest[k];
    nb[fill[db[k]]] = da[k];
    len[fill[db[k]]++] = rest[k];
  }
  const dist = new Float64Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const heap = new MinHeap();
  for (let i = 0; i < n; i++) {
    if (world.pinned[i] && world.bodies[world.body[i]].kind === "cloth") {
      dist[i] = 0;
      from[i] = i;
      heap.push(0, i);
    }
  }
  while (heap.size) {
    const d = heap.topKey();
    const i = heap.pop();
    if (d > dist[i]) continue;
    for (let e = start[i]; e < start[i + 1]; e++) {
      const j = nb[e];
      const nd = d + len[e];
      if (nd < dist[j]) {
        dist[j] = nd;
        from[j] = from[i];
        heap.push(nd, j);
      }
    }
  }
  const tI: number[] = [];
  const tP: number[] = [];
  const tL: number[] = [];
  for (let i = 0; i < n; i++) {
    if (world.pinned[i] || from[i] < 0) continue;
    tI.push(i);
    tP.push(from[i]);
    tL.push(dist[i]);
  }
  return { ntt: tI.length, tI: Int32Array.from(tI), tP: Int32Array.from(tP), tL: Float64Array.from(tL) };
}

/** A binary heap of (key, value), smallest key first; ties keep insertion order irrelevant (keys are distances). */
class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size() {
    return this.keys.length;
  }
  topKey() {
    return this.keys[0];
  }
  push(k: number, v: number) {
    const { keys, vals } = this;
    let c = keys.length;
    keys.push(k);
    vals.push(v);
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (keys[p] < keys[c] || (keys[p] === keys[c] && vals[p] <= vals[c])) break;
      [keys[p], keys[c]] = [keys[c], keys[p]];
      [vals[p], vals[c]] = [vals[c], vals[p]];
      c = p;
    }
  }
  pop(): number {
    const { keys, vals } = this;
    const top = vals[0];
    const lk = keys.pop()!;
    const lv = vals.pop()!;
    if (keys.length) {
      keys[0] = lk;
      vals[0] = lv;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1;
        let m = c;
        const less = (a: number, b: number) => keys[a] < keys[b] || (keys[a] === keys[b] && vals[a] < vals[b]);
        if (l < keys.length && less(l, m)) m = l;
        if (r < keys.length && less(r, m)) m = r;
        if (m === c) break;
        [keys[m], keys[c]] = [keys[c], keys[m]];
        [vals[m], vals[c]] = [vals[c], vals[m]];
        c = m;
      }
    }
    return top;
  }
}

/** Rebuilds every constraint from the mesh and the pins (after a tear, a cut, a new pin, or at the start). */
export function rebuild(world: World, massScale = 1): Constraints {
  mendBowties(world);
  updateMasses(world, massScale);
  const { r, tris } = world;
  const da: number[] = [];
  const db: number[] = [];
  const dRest: number[] = [];
  const dKind: number[] = [];
  const bq: number[] = [];
  const bRest: number[] = [];
  const bK: number[] = [];
  const dist = (a: number, b: number) => Math.hypot(r[a * 3] - r[b * 3], r[a * 3 + 1] - r[b * 3 + 1], r[a * 3 + 2] - r[b * 3 + 2]);
  const addDistance = (a: number, b: number, kind: number) => {
    const l = dist(a, b);
    if (l < 1e-9) return;
    da.push(a);
    db.push(b);
    dRest.push(l);
    dKind.push(kind);
  };

  for (const body of world.bodies) {
    if (body.kind === "jelly") {
      const seen = new Set<number>();
      for (let t = body.tetStart; t < body.tetEnd; t++) {
        for (let p = 0; p < 4; p++)
          for (let q = p + 1; q < 4; q++) {
            const a = world.tets[t * 4 + p];
            const b = world.tets[t * 4 + q];
            const key = Math.min(a, b) * KEY + Math.max(a, b);
            if (seen.has(key)) continue;
            seen.add(key);
            addDistance(Math.min(a, b), Math.max(a, b), SOFT);
          }
      }
      continue;
    }
    // Edges of the skin: each with the corners opposite it, one per triangle.
    const edges = new Map<number, number[]>();
    const order: number[] = [];
    for (let t = body.triStart; t < body.triEnd; t++) {
      for (let c = 0; c < 3; c++) {
        const a = tris[t * 3 + c];
        const b = tris[t * 3 + ((c + 1) % 3)];
        const o = tris[t * 3 + ((c + 2) % 3)];
        const key = Math.min(a, b) * KEY + Math.max(a, b);
        const e = edges.get(key);
        if (e) e.push(o);
        else {
          edges.set(key, [a, b, o]);
          order.push(key);
        }
      }
    }
    for (const key of order) {
      const [a, b, o1, o2] = edges.get(key)!;
      const diagonal =
        body.kind === "cloth" && Math.abs(r[a * 3] - r[b * 3]) > 1e-9 && Math.abs(r[a * 3 + 1] - r[b * 3 + 1]) > 1e-9;
      addDistance(a, b, body.kind === "cloth" ? (diagonal ? SHEAR : STRETCH) : SOFT);
      if (o2 === undefined) continue;
      // The other diagonal of the cell, across the shared edge.
      if (diagonal) addDistance(o1, o2, SHEAR);
      // Bending: rest angle, and a weight 3|e|² / (A1 + A2) that makes the
      // energy of a curvature the same at any mesh resolution.
      const areas = 0.5 * (twiceArea(r, o1, a, b) + twiceArea(r, o2, b, a));
      if (areas < 1e-12) continue;
      bq.push(o1, o2, a, b);
      bRest.push(dihedral(r, o1, o2, a, b));
      bK.push((3 * dist(a, b) ** 2) / areas);
    }
  }

  const graph: number[][] = [[], [], []];
  for (let k = 0; k < da.length; k++) {
    if (dKind[k] === SOFT) continue;
    graph[0].push(da[k]);
    graph[1].push(db[k]);
    graph[2].push(dRest[k]);
  }
  const { vtStart, vtList } = adjacency(world);
  return {
    nd: da.length,
    da: Int32Array.from(da),
    db: Int32Array.from(db),
    dRest: Float64Array.from(dRest),
    dKind: Uint8Array.from(dKind),
    nb: bRest.length,
    bq: Int32Array.from(bq),
    bRest: Float64Array.from(bRest),
    bK: Float64Array.from(bK),
    ...tethers(world, graph[0], graph[1], graph[2]),
    vtStart,
    vtList,
  };
}

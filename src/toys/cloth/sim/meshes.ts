// The bodies' meshes, built into a World: a rectangular sheet of cloth (a grid
// of triangles), an inflated ball (a subdivided icosahedron, a closed skin),
// and a jelly block (a grid of cubes, each cut into six tetrahedra, with its
// outer faces as the skin to draw).

import type { Body, BodyKind } from "./world";
import { World } from "./world";

type Vec3 = [number, number, number];

function newBody(world: World, kind: BodyKind, density: number, look: string): number {
  const body: Body = {
    kind,
    triStart: world.nt,
    triEnd: world.nt,
    tetStart: world.ntet,
    tetEnd: world.ntet,
    pStart: world.n,
    pEnd: world.n,
    density,
    restVolume: 0,
    look,
  };
  world.bodies.push(body);
  return world.bodies.length - 1;
}

export type SheetSpec = {
  /** Particles along the sheet's width and height. */
  nx: number;
  ny: number;
  width: number;
  height: number;
  /** World position of the corner (0, 0), and the directions of its width and height (unit vectors). */
  origin: Vec3;
  uAxis: Vec3;
  vAxis: Vec3;
  /** kg/m². */
  density: number;
  look: string;
  /** Wind the triangles the other way, so the front faces −(u × v). */
  flip?: boolean;
};

/**
 * A grid of nx × ny particles, its cells cut into two triangles along
 * alternating diagonals (so it bends the same way in both directions). Its
 * rest shape is flat, in its own (u, v, 0) coordinates. Returns the body's
 * index and the particle at grid cell (i, j).
 */
export function addSheet(world: World, s: SheetSpec) {
  const b = newBody(world, "cloth", s.density, s.look);
  const first = world.n;
  const dx = s.width / (s.nx - 1);
  const dy = s.height / (s.ny - 1);
  const pos: Vec3 = [0, 0, 0];
  for (let j = 0; j < s.ny; j++) {
    for (let i = 0; i < s.nx; i++) {
      const u = i * dx;
      const v = j * dy;
      for (let k = 0; k < 3; k++) pos[k] = s.origin[k] + s.uAxis[k] * u + s.vAxis[k] * v;
      world.addParticle(pos, [u, v, 0], u, v, b);
    }
  }
  const at = (i: number, j: number) => first + j * s.nx + i;
  const tris: number[] = [];
  for (let j = 0; j < s.ny - 1; j++) {
    for (let i = 0; i < s.nx - 1; i++) {
      const a = at(i, j);
      const bb = at(i + 1, j);
      const c = at(i + 1, j + 1);
      const d = at(i, j + 1);
      const cell = (i + j) % 2 === 0 ? [a, bb, c, a, c, d] : [a, bb, d, bb, c, d];
      if (s.flip) [cell[1], cell[2], cell[4], cell[5]] = [cell[2], cell[1], cell[5], cell[4]];
      tris.push(...cell);
    }
  }
  world.addTriangles(tris);
  world.bodies[b].triEnd = world.nt;
  world.bodies[b].pEnd = world.n;
  return { body: b, at };
}

/** An icosahedron subdivided `levels` times onto a sphere of `radius` at `centre`: a closed skin, faces outward. */
export function addBalloon(world: World, centre: Vec3, radius: number, levels: number, density: number, look: string) {
  const b = newBody(world, "balloon", density, look);
  const t = (1 + Math.sqrt(5)) / 2;
  let verts: Vec3[] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  let faces = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  const unit = (p: Vec3): Vec3 => {
    const l = Math.hypot(p[0], p[1], p[2]);
    return [p[0] / l, p[1] / l, p[2] / l];
  };
  verts = verts.map(unit);
  for (let l = 0; l < levels; l++) {
    const mid = new Map<number, number>();
    const half = (a: number, c: number) => {
      const key = Math.min(a, c) * 100000 + Math.max(a, c);
      let m = mid.get(key);
      if (m === undefined) {
        const pa = verts[a];
        const pc = verts[c];
        m = verts.length;
        verts.push(unit([(pa[0] + pc[0]) / 2, (pa[1] + pc[1]) / 2, (pa[2] + pc[2]) / 2]));
        mid.set(key, m);
      }
      return m;
    };
    const next: number[] = [];
    for (let f = 0; f < faces.length; f += 3) {
      const [a, bb, c] = [faces[f], faces[f + 1], faces[f + 2]];
      const ab = half(a, bb);
      const bc = half(bb, c);
      const ca = half(c, a);
      next.push(a, ab, ca, bb, bc, ab, c, ca, bc, ab, bc, ca);
    }
    faces = next;
  }
  const first = world.n;
  for (const q of verts) {
    const rest: Vec3 = [q[0] * radius, q[1] * radius, q[2] * radius];
    world.addParticle([centre[0] + rest[0], centre[1] + rest[1], centre[2] + rest[2]], rest, 0, 0, b);
  }
  world.addTriangles(faces.map((f) => f + first));
  const body = world.bodies[b];
  body.triEnd = world.nt;
  body.pEnd = world.n;
  body.restVolume = enclosedVolume(world.r, world.tris, body.triStart, body.triEnd);
  return b;
}

/**
 * A block of nx × ny × nz cubes of side `size` (its lowest corner at `corner`),
 * each cut into six tetrahedra around its main diagonal (Kuhn's split, which
 * matches across neighbouring cubes). The block's outer faces are its skin.
 */
export function addJelly(world: World, corner: Vec3, n: [number, number, number], size: number, density: number, look: string) {
  const b = newBody(world, "jelly", density, look);
  const [nx, ny, nz] = n;
  const first = world.n;
  const at = (i: number, j: number, k: number) => first + (k * (ny + 1) + j) * (nx + 1) + i;
  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const rest: Vec3 = [i * size, j * size, k * size];
        world.addParticle([corner[0] + rest[0], corner[1] + rest[1], corner[2] + rest[2]], rest, i / nx, j / ny, b);
      }
  // Kuhn: the six monotone paths from corner 000 to corner 111.
  const perms = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  const tets: number[] = [];
  const rests: number[] = [];
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        for (const perm of perms) {
          const c = [i, j, k];
          const ids = [at(c[0], c[1], c[2])];
          for (const axis of perm) {
            c[axis]++;
            ids.push(at(c[0], c[1], c[2]));
          }
          let vol = tetVolume(world.r, ids[0], ids[1], ids[2], ids[3]);
          if (vol < 0) {
            [ids[2], ids[3]] = [ids[3], ids[2]];
            vol = -vol;
          }
          tets.push(...ids);
          rests.push(vol);
        }
      }
  world.addTets(tets, rests);
  world.addTriangles(boundaryFaces(world.r, tets));
  const body = world.bodies[b];
  body.tetEnd = world.ntet;
  body.triEnd = world.nt;
  body.pEnd = world.n;
  return b;
}

/** Signed volume of the tetrahedron (a, b, c, d), from positions in `x`. */
export function tetVolume(x: Float64Array, a: number, b: number, c: number, d: number): number {
  const ax = x[a * 3], ay = x[a * 3 + 1], az = x[a * 3 + 2];
  const ux = x[b * 3] - ax, uy = x[b * 3 + 1] - ay, uz = x[b * 3 + 2] - az;
  const vx = x[c * 3] - ax, vy = x[c * 3 + 1] - ay, vz = x[c * 3 + 2] - az;
  const wx = x[d * 3] - ax, wy = x[d * 3 + 1] - ay, wz = x[d * 3 + 2] - az;
  return (ux * (vy * wz - vz * wy) + uy * (vz * wx - vx * wz) + uz * (vx * wy - vy * wx)) / 6;
}

/** The volume a closed, outward-facing skin of triangles [start, end) encloses (the divergence theorem). */
export function enclosedVolume(x: Float64Array, tris: Int32Array, start: number, end: number): number {
  let v = 0;
  for (let t = start; t < end; t++) {
    const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
    v +=
      x[a] * (x[b + 1] * x[c + 2] - x[b + 2] * x[c + 1]) +
      x[a + 1] * (x[b + 2] * x[c] - x[b] * x[c + 2]) +
      x[a + 2] * (x[b] * x[c + 1] - x[b + 1] * x[c]);
  }
  return v / 6;
}

/** The faces that belong to one tetrahedron only, wound to face away from it. */
function boundaryFaces(rest: Float64Array, tets: number[]): number[] {
  const count = new Map<string, { n: number; face: number[] }>();
  for (let t = 0; t < tets.length; t += 4) {
    const q = tets.slice(t, t + 4);
    for (let f = 0; f < 4; f++) {
      const face = q.filter((_, i) => i !== f);
      const opposite = q[f];
      // Wind (a, b, c) so its normal points away from the opposite corner.
      if (tetVolume(rest, face[0], face[1], face[2], opposite) > 0) [face[1], face[2]] = [face[2], face[1]];
      const key = [...face].sort((a, b) => a - b).join(",");
      const seen = count.get(key);
      if (seen) seen.n++;
      else count.set(key, { n: 1, face });
    }
  }
  const out: number[] = [];
  for (const { n, face } of count.values()) if (n === 1) out.push(...face);
  return out;
}

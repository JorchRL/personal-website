// Level of detail for the terrain mesh: continuous distance-dependent LOD
// (CDLOD, Strugar 2009). The world is a quadtree. Level 0 is the finest
// (the smallest nodes); each level up doubles a node's size. Every node is
// drawn with the same patch of GRID × GRID quads, so a bigger node has
// coarser vertices. Each level has a range, doubling per level: a node is
// split into its four children while its bounding box comes within the
// children's range of the camera. A child out of its range is drawn by its
// parent's level over just that quarter (a half-size patch).
//
// No cracks, no popping: near the end of a level's range each vertex slides
// ("morphs") toward the positions of the next coarser grid: odd vertices
// move onto their even neighbours. By the range's end a fine patch has the
// coarse grid's shape exactly, so where it meets a coarser neighbour their
// edges have the same vertices. The morph depends only on a vertex's distance
// to the camera, so it changes smoothly as the camera moves.
//
// This module is pure: the renderer's vertex shader runs the same morph
// (render/terrainShader.ts), and the tests check the edges here.

export type LodConfig = {
  /** The world's side, metres; the root node covers it. */
  world: number;
  /** Quadtree levels (the root is level `levels - 1`). */
  levels: number;
  /** Quads along a patch's side. */
  grid: number;
  /** Level 0's range, metres; level L's is this × 2^L. */
  range0: number;
  /** Where morphing starts, as a share of the way from the level below's range to this one's. */
  morphStart: number;
};

/** A patch to draw: its corner, its side (a node's, or half of it for a quarter), and its level. */
export type Patch = { x: number; z: number; size: number; level: number };

export type Bounds = (x: number, z: number, size: number) => [min: number, max: number];
export type Visible = (x: number, z: number, size: number, min: number, max: number) => boolean;

export class Lod {
  readonly ranges: number[];
  readonly morphStarts: number[];
  readonly morphEnds: number[];
  constructor(readonly cfg: LodConfig) {
    this.ranges = [];
    this.morphStarts = [];
    this.morphEnds = [];
    let prev = 0;
    for (let l = 0; l < cfg.levels; l++) {
      const r = l === cfg.levels - 1 ? Infinity : cfg.range0 * 2 ** l;
      this.ranges.push(r);
      this.morphEnds.push(r);
      this.morphStarts.push(prev + (r - prev) * cfg.morphStart);
      prev = r;
    }
  }

  /** A level's node side, metres. */
  nodeSize(level: number): number {
    return this.cfg.world / 2 ** (this.cfg.levels - 1 - level);
  }

  /** A level's vertex spacing, metres. */
  spacing(level: number): number {
    return this.nodeSize(level) / this.cfg.grid;
  }

  /** The patches to draw for a camera at (cx, cy, cz). */
  select(cx: number, cy: number, cz: number, bounds: Bounds, visible?: Visible): Patch[] {
    const out: Patch[] = [];
    const inRange = (x: number, z: number, size: number, range: number, min: number, max: number) => {
      const dx = Math.max(x - cx, 0, cx - (x + size));
      const dz = Math.max(z - cz, 0, cz - (z + size));
      const dy = Math.max(min - cy, 0, cy - max);
      return dx * dx + dy * dy + dz * dz <= range * range;
    };
    const visit = (x: number, z: number, level: number): boolean => {
      const size = this.nodeSize(level);
      const [min, max] = bounds(x, z, size);
      if (!inRange(x, z, size, this.ranges[level], min, max)) return false;
      if (visible && !visible(x, z, size, min, max)) return true; // handled: nothing to draw
      if (level === 0 || !inRange(x, z, size, this.ranges[level - 1], min, max)) {
        out.push({ x, z, size, level });
        return true;
      }
      const half = size / 2;
      for (const [ox, oz] of [
        [0, 0],
        [half, 0],
        [0, half],
        [half, half],
      ]) {
        if (!visit(x + ox, z + oz, level - 1)) out.push({ x: x + ox, z: z + oz, size: half, level });
      }
      return true;
    };
    visit(0, 0, this.cfg.levels - 1);
    return out;
  }

  /** How far a vertex at `distance` metres has morphed toward the next level's grid (0–1). */
  morph(level: number, distance: number): number {
    const a = this.morphStarts[level];
    const b = this.morphEnds[level];
    if (!Number.isFinite(b)) return 0;
    return Math.min(1, Math.max(0, (distance - a) / (b - a)));
  }

  /**
   * Where vertex (i, j) of a patch ends up in x and z, given the height at
   * its grid position (for its distance) and the camera. The shader does the same.
   */
  vertex(
    patch: Patch,
    i: number,
    j: number,
    heightAt: (x: number, z: number) => number,
    camera: [number, number, number],
  ): [number, number] {
    const s = this.spacing(patch.level);
    const x = patch.x + i * s;
    const z = patch.z + j * s;
    const y = heightAt(x, z);
    const d = Math.hypot(x - camera[0], y - camera[1], z - camera[2]);
    const k = this.morph(patch.level, d);
    return [x - (i % 2) * s * k, z - (j % 2) * s * k];
  }
}

/**
 * Min and max height over square blocks of the heightfield (a min-max
 * pyramid), for the selection's bounding boxes. `pad` widens every range
 * (the shader's detail noise moves heights by up to that much).
 */
export function heightBounds(h: Float32Array, n: number, cell: number, pad: number): Bounds {
  const mins: Float32Array[] = [];
  const maxs: Float32Array[] = [];
  // Level 0: each cell with its +x, +z neighbours, since a cell's surface spans them.
  let size = n;
  let lo = new Float32Array(n * n);
  let hi = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let a = Infinity;
      let b = -Infinity;
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const v = h[Math.min(n - 1, y + dy) * n + Math.min(n - 1, x + dx)];
          a = Math.min(a, v);
          b = Math.max(b, v);
        }
      }
      lo[y * n + x] = a;
      hi[y * n + x] = b;
    }
  }
  mins.push(lo);
  maxs.push(hi);
  while (size > 1) {
    const next = size / 2;
    const l2 = new Float32Array(next * next);
    const h2 = new Float32Array(next * next);
    for (let y = 0; y < next; y++) {
      for (let x = 0; x < next; x++) {
        const i = 2 * y * size + 2 * x;
        l2[y * next + x] = Math.min(lo[i], lo[i + 1], lo[i + size], lo[i + size + 1]);
        h2[y * next + x] = Math.max(hi[i], hi[i + 1], hi[i + size], hi[i + size + 1]);
      }
    }
    lo = l2;
    hi = h2;
    mins.push(lo);
    maxs.push(hi);
    size = next;
  }
  return (x, z, side) => {
    const cells = Math.max(1, side / cell);
    const level = Math.min(mins.length - 1, Math.max(0, Math.round(Math.log2(cells))));
    const dim = n >> level;
    const bx = Math.floor(x / cell / (1 << level));
    const bz = Math.floor(z / cell / (1 << level));
    if (bx < 0 || bz < 0 || bx >= dim || bz >= dim) return [-pad, pad];
    const i = bz * dim + bx;
    return [mins[level][i] - pad, maxs[level][i] + pad];
  };
}

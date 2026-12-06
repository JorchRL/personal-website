// Tiles and their sockets. A tile set is authored as a few prototypes, each
// drawn as a 3 × 3 grid of terrain letters seen from above (corners, edge
// middles, centre). Its four edge sockets are read off that grid clockwise,
// and its rotations and reflections are generated from a declared symmetry,
// so a handful of drawings become every variant the solver places.
//
// Sides are numbered N 0, E 1, S 2, W 3. A socket is the edge's three letters
// read clockwise around the tile: N west→east, E north→south, S east→west,
// W south→north. Two tiles fit across an edge when one's socket is the other's
// read backwards, because the shared edge is walked in opposite directions.

export const N = 0;
export const E = 1;
export const S = 2;
export const W = 3;
export const SIDES = ["N", "E", "S", "W"] as const;
/** Grid offsets of the neighbour on each side (y grows southward). */
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const opposite = (d: number) => (d + 2) & 3;

/**
 * Which of the eight square symmetries a prototype's model has, as in the
 * original WFC's tile sets: X (all), I (two rotations), L and T (four
 * rotations), D (a diagonal: two rotations), F (none: four rotations and
 * their mirror images).
 */
export type Symmetry = "X" | "I" | "L" | "T" | "D" | "F";

export type Prototype = {
  id: string;
  name: string;
  /** Three rows of three letters, north row first. */
  grid: [string, string, string];
  symmetry: Symmetry;
  /** Relative frequency, shared among its variants. */
  weight: number;
  /** The model the renderer builds for it (render/models.ts). */
  model: string;
};

/** A placement: mirror left–right first (flip), then turn clockwise `rot` quarter turns. */
export type Transform = { rot: number; flip: boolean };

export const TRANSFORMS: Record<Symmetry, Transform[]> = {
  X: [{ rot: 0, flip: false }],
  I: [0, 1].map((rot) => ({ rot, flip: false })),
  D: [0, 1].map((rot) => ({ rot, flip: false })),
  L: [0, 1, 2, 3].map((rot) => ({ rot, flip: false })),
  T: [0, 1, 2, 3].map((rot) => ({ rot, flip: false })),
  F: [false, true].flatMap((flip) => [0, 1, 2, 3].map((rot) => ({ rot, flip }))),
};

export const reverse = (s: string) => s.split("").reverse().join("");

export type Sockets = [string, string, string, string];

/** The four sockets read off a 3 × 3 grid, clockwise. */
export function socketsOf(grid: readonly string[]): Sockets {
  return [
    grid[0],
    grid[0][2] + grid[1][2] + grid[2][2],
    reverse(grid[2]),
    grid[2][0] + grid[1][0] + grid[0][0],
  ];
}

/**
 * The sockets of a transformed tile, by socket algebra alone: a mirror swaps
 * E and W and reverses every socket (clockwise becomes anticlockwise); a
 * clockwise quarter turn moves each socket to the next side.
 */
export function transformSockets(s: Sockets, t: Transform): Sockets {
  let out: Sockets = t.flip ? [reverse(s[0]), reverse(s[3]), reverse(s[2]), reverse(s[1])] : [...s];
  for (let r = 0; r < t.rot; r++) out = [out[3], out[0], out[1], out[2]];
  return out;
}

/** The grid of a transformed tile (for drawing it, and to check the socket algebra in tests). */
export function transformGrid(g: readonly string[], t: Transform): [string, string, string] {
  let rows = g.map((row) => (t.flip ? reverse(row) : row));
  for (let r = 0; r < t.rot; r++) {
    // Clockwise: the new row i is the old column i read bottom to top.
    rows = [0, 1, 2].map((i) => rows[2][i] + rows[1][i] + rows[0][i]);
  }
  return rows as [string, string, string];
}

/** Do tile a (on side d of b's neighbour) and tile b fit? a's socket on d against b's on the opposite side. */
export function fits(a: Sockets, b: Sockets, d: number): boolean {
  return a[d] === reverse(b[opposite(d)]);
}

export type Variant = {
  index: number;
  proto: number;
  transform: Transform;
  sockets: Sockets;
  grid: [string, string, string];
  weight: number;
};

/** Every variant of every prototype, in a fixed order (the tile's index is its bit in a domain). */
export function expand(protos: readonly Prototype[]): Variant[] {
  const out: Variant[] = [];
  protos.forEach((p, proto) => {
    const base = socketsOf(p.grid);
    const ts = TRANSFORMS[p.symmetry];
    for (const transform of ts) {
      out.push({
        index: out.length,
        proto,
        transform,
        sockets: transformSockets(base, transform),
        grid: transformGrid(p.grid, transform),
        weight: p.weight / ts.length,
      });
    }
  });
  return out;
}

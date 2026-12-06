// The adjacency table, derived from the sockets: for every tile t and side d,
// the set of tiles that may sit on that side of t. It is the only thing the
// solver knows about the tiles, so a new tile set is new data, never new code.
// Also here: the walkable tiles and edges, for the connectivity constraint.

import { wordsFor, set } from "./bitset";
import { expand, fits, type Prototype, type Variant } from "./tiles";

export type Theme = {
  id: string;
  name: string;
  /** One line on what it is. */
  blurb: string;
  protos: Prototype[];
  /** Letters a walker can stand on (roads, floors, paths). */
  walk: string;
  /** The socket every outward edge of the border shows when "Fix the border" is on. */
  border: string;
  /** The border is fixed by default. */
  borderDefault: boolean;
  /** The letters' colours on the plan, as hex. */
  colors: Record<string, string>;
  /** Names of the letters, for the sockets diagram. */
  letters: Record<string, string>;
};

export type Rules = {
  theme: Theme;
  variants: Variant[];
  /** Number of tiles (variants). */
  n: number;
  /** Words per domain. */
  words: number;
  /** compat[((d * n) + t) * words ...]: the tiles allowed on side d of tile t. */
  compat: Uint32Array;
  weights: Float64Array;
  /** w·ln w per tile, for the entropy. */
  wlogw: Float64Array;
  /** Every tile with a weight above zero: a cell's domain before any constraint. */
  all: Uint32Array;
  /** Tiles whose centre is walkable. */
  walkable: Uint32Array;
  /** walkToward[d]: walkable tiles whose edge on side d is walkable too. */
  walkToward: Uint32Array[];
};

/** Tile weights from the prototypes' weights, which the visitor's sliders may override. */
export function buildRules(theme: Theme, protoWeights?: readonly number[]): Rules {
  const protos = theme.protos.map((p, i) => ({ ...p, weight: protoWeights?.[i] ?? p.weight }));
  const variants = expand(protos);
  const n = variants.length;
  const words = wordsFor(n);
  const compat = new Uint32Array(4 * n * words);
  for (let d = 0; d < 4; d++) {
    for (const a of variants) {
      const off = (d * n + a.index) * words;
      for (const b of variants) if (fits(a.sockets, b.sockets, d)) set(compat, off, b.index);
    }
  }
  const weights = new Float64Array(n);
  const wlogw = new Float64Array(n);
  const all = new Uint32Array(words);
  const walkable = new Uint32Array(words);
  const walkToward = [0, 1, 2, 3].map(() => new Uint32Array(words));
  const walks = (ch: string) => theme.walk.includes(ch);
  for (const v of variants) {
    weights[v.index] = v.weight;
    wlogw[v.index] = v.weight > 0 ? v.weight * Math.log(v.weight) : 0;
    if (v.weight > 0) set(all, 0, v.index);
    if (walks(v.grid[1][1])) {
      set(walkable, 0, v.index);
      for (let d = 0; d < 4; d++) if (walks(v.sockets[d][1])) set(walkToward[d], 0, v.index);
    }
  }
  return { theme, variants, n, words, compat, weights, wlogw, all, walkable, walkToward };
}

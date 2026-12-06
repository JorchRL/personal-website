// The connectivity constraint: a global rule ("every walkable cell can reach
// every other", or "these two cells are joined by a walk") that no pair of
// neighbours can check alone. It is propagated, not repaired afterwards:
//
// - The possible graph: a node for every cell that may still be walkable, an
//   edge between neighbours that may still both open a walkable edge toward
//   each other. Required cells: those that must be walkable (every tile left
//   is walkable), and the path's two ends.
// - Required cells in different components of the possible graph can never be
//   joined: a contradiction.
// - A cell whose removal would cut required cells apart (an articulation
//   point of the possible graph, found with Tarjan's low-link) must be walkable.
// - An edge whose removal would cut required cells apart (a bridge) must be
//   used: both of its cells must open a walkable edge toward each other.
// - With "all walkable connected", a cell outside the required cells' component
//   can never join it, so it must not be walkable.
//
// These are necessary conditions, so they prune early but cannot see every
// dead end; the first test is exact once the grid is decided (every possible
// edge is then a real one), so a solved grid always satisfies the constraint.

import { intersects, subset } from "./bitset";
import type { Rules } from "./rules";
import { DX, DY, opposite } from "./tiles";

export type ConnectMode = { all: boolean; path: [number, number] | null };

export type ConnectResult = {
  /** A required cell cut off from the others, or -1. */
  contradiction: number;
  /** Cells that must become walkable. */
  mustWalk: number[];
  /** Cells that must not be walkable. */
  mustNotWalk: number[];
  /** [cell, side]: a bridge of the possible graph between required cells, so this edge must open. */
  mustOpen: [number, number][];
};

export function checkConnectivity(
  domains: Uint32Array,
  width: number,
  height: number,
  rules: Rules,
  mode: ConnectMode,
): ConnectResult {
  const cells = width * height;
  const w = rules.words;
  const result: ConnectResult = { contradiction: -1, mustWalk: [], mustNotWalk: [], mustOpen: [] };
  const node = new Uint8Array(cells);
  const required = new Uint8Array(cells);
  let requiredCount = 0;
  for (let c = 0; c < cells; c++) {
    if (!intersects(domains, c * w, rules.walkable, 0, w)) continue;
    node[c] = 1;
    if (mode.all && subset(domains, c * w, rules.walkable, 0, w)) required[c] = 1;
  }
  if (mode.path) for (const c of mode.path) if (node[c]) required[c] = 1;
  if (mode.path) {
    for (const c of mode.path) {
      if (!node[c]) {
        result.contradiction = c;
        return result;
      }
    }
  }
  for (let c = 0; c < cells; c++) requiredCount += required[c];
  if (!requiredCount) return result;

  /** Neighbour of c on side d along a possible walkable edge, or -1. */
  const step = (c: number, d: number): number => {
    const x = (c % width) + DX[d];
    const y = ((c / width) | 0) + DY[d];
    if (x < 0 || y < 0 || x >= width || y >= height) return -1;
    const n = y * width + x;
    if (!node[n]) return -1;
    if (!intersects(domains, c * w, rules.walkToward[d], 0, w)) return -1;
    if (!intersects(domains, n * w, rules.walkToward[opposite(d)], 0, w)) return -1;
    return n;
  };

  const dirTo = (a: number, b: number) => (b === a - width ? 0 : b === a + 1 ? 1 : b === a + width ? 2 : 3);

  // Components that hold required cells.
  const comp = new Int32Array(cells).fill(-1);
  const compRequired: number[] = [];
  const queue = new Int32Array(cells);
  for (let s = 0; s < cells; s++) {
    if (!required[s] || comp[s] >= 0) continue;
    const id = compRequired.length;
    let head = 0;
    let tail = 0;
    queue[tail++] = s;
    comp[s] = id;
    let req = 0;
    while (head < tail) {
      const c = queue[head++];
      req += required[c];
      for (let d = 0; d < 4; d++) {
        const n = step(c, d);
        if (n >= 0 && comp[n] < 0) {
          comp[n] = id;
          queue[tail++] = n;
        }
      }
    }
    compRequired.push(req);
  }
  if (compRequired.length > 1) {
    // Blame the smallest group of required cells: that is where a local fix starts.
    let smallest = 0;
    for (let i = 1; i < compRequired.length; i++) if (compRequired[i] < compRequired[smallest]) smallest = i;
    for (let c = 0; c < cells; c++) {
      if (required[c] && comp[c] === smallest) {
        result.contradiction = c;
        return result;
      }
    }
  }

  if (mode.all) for (let c = 0; c < cells; c++) if (node[c] && comp[c] !== 0) result.mustNotWalk.push(c);

  // Articulation points between required cells: an iterative depth-first
  // search from a required cell, keeping discovery time, low-link and how many
  // required cells each subtree holds.
  let root = -1;
  for (let c = 0; c < cells && root < 0; c++) if (required[c]) root = c;
  const disc = new Int32Array(cells).fill(-1);
  const low = new Int32Array(cells);
  const sub = new Int32Array(cells);
  const parent = new Int32Array(cells).fill(-1);
  const nextDir = new Uint8Array(cells);
  const must = new Uint8Array(cells);
  const stack = new Int32Array(cells);
  let sp = 0;
  let time = 0;
  stack[sp++] = root;
  disc[root] = low[root] = time++;
  sub[root] = required[root];
  while (sp) {
    const v = stack[sp - 1];
    if (nextDir[v] < 4) {
      const n = step(v, nextDir[v]++);
      if (n < 0) continue;
      if (disc[n] < 0) {
        parent[n] = v;
        disc[n] = low[n] = time++;
        sub[n] = required[n];
        stack[sp++] = n;
      } else if (n !== parent[v]) {
        low[v] = Math.min(low[v], disc[n]);
      }
      continue;
    }
    sp--;
    const p = parent[v];
    if (p < 0) continue;
    low[p] = Math.min(low[p], low[v]);
    sub[p] += sub[v];
    // p separates v's subtree from the rest: if required cells lie on both sides, p must be walkable.
    const split = sub[v] > 0 && requiredCount - sub[v] > 0;
    if (low[v] >= disc[p] && split && requiredCount - sub[v] - required[p] > 0 && !required[p]) must[p] = 1;
    // A bridge with required cells on both sides: the walk has to cross it, so both ends open toward each other.
    if (low[v] > disc[p] && split) {
      const d = dirTo(p, v);
      result.mustOpen.push([p, d], [v, opposite(d)]);
    }
  }
  for (let c = 0; c < cells; c++) if (must[c]) result.mustWalk.push(c);
  return result;
}

/** On a decided grid: are the walkable cells (or the path's ends) joined? For tests and the final check. */
export function connectedOnGrid(
  tiles: Int32Array,
  width: number,
  height: number,
  rules: Rules,
  mode: ConnectMode,
): boolean {
  const cells = width * height;
  const walk = (t: number) => (rules.walkable[t >>> 5] & (1 << (t & 31))) !== 0;
  const toward = (t: number, d: number) => (rules.walkToward[d][t >>> 5] & (1 << (t & 31))) !== 0;
  const seen = new Uint8Array(cells);
  let start = -1;
  if (mode.path) start = mode.path[0];
  else for (let c = 0; c < cells && start < 0; c++) if (walk(tiles[c])) start = c;
  if (start < 0) return true;
  if (!walk(tiles[start])) return false;
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const c = queue.pop()!;
    const x = c % width;
    const y = (c / width) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const n = ny * width + nx;
      if (seen[n] || !toward(tiles[c], d) || !toward(tiles[n], opposite(d))) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  if (mode.path) return seen[mode.path[1]] === 1;
  for (let c = 0; c < cells; c++) if (walk(tiles[c]) && !seen[c]) return false;
  return true;
}

// The collapse toy's solver (src/widgets/collapse/core): sockets and their
// symmetries, the adjacency table, propagation, solved grids, determinism,
// backtracking, the connectivity constraint and the replayable history.

import { describe, expect, it, vi } from "vitest";

// Solving many grids takes a few seconds on a busy machine.
vi.setConfig({ testTimeout: 60_000 });
import { bits, has, subset, wordsFor } from "@/toys/collapse/core/bitset";
import { connectedOnGrid } from "@/toys/collapse/core/connect";
import { explainCell } from "@/toys/collapse/core/explain";
import { Player, Reason } from "@/toys/collapse/core/history";
import { buildRules, type Rules } from "@/toys/collapse/core/rules";
import { decode, defaults, encode, resize } from "@/toys/collapse/core/settings";
import { Solver, type Constraints, type OnContradiction } from "@/toys/collapse/core/solver";
import { THEMES } from "@/toys/collapse/core/themes";
import {
  DX,
  DY,
  TRANSFORMS,
  expand,
  opposite,
  socketsOf,
  transformGrid,
  transformSockets,
} from "@/toys/collapse/core/tiles";

const ALL_TRANSFORMS = TRANSFORMS.F;
const none: Constraints = { paint: [], forbid: [], border: false, connect: false, path: null };

/** Do tiles with grids a and b fit when b is on side d of a? Compared cell by cell along the shared edge, top to bottom or left to right. */
function gridsFit(a: readonly string[], b: readonly string[], d: number): boolean {
  const col = (g: readonly string[], i: number) => g[0][i] + g[1][i] + g[2][i];
  if (d === 0) return a[0] === b[2];
  if (d === 1) return col(a, 2) === col(b, 0);
  if (d === 2) return a[2] === b[0];
  return col(a, 0) === col(b, 2);
}

/** Every adjacent pair of a decided grid fits, checked against the tiles' drawings. */
function violations(rules: Rules, tiles: Int32Array, n: number): string[] {
  const bad: string[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const t = tiles[y * n + x];
      if (t < 0) {
        bad.push(`undecided ${x},${y}`);
        continue;
      }
      for (const d of [1, 2]) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx >= n || ny >= n) continue;
        const u = tiles[ny * n + nx];
        if (!gridsFit(rules.variants[t].grid, rules.variants[u].grid, d)) bad.push(`${x},${y} side ${d}`);
      }
    }
  }
  return bad;
}

function solve(
  rules: Rules,
  n: number,
  seed: number,
  constraints: Constraints = none,
  mode: OnContradiction = "backtrack",
) {
  const s = new Solver(rules, { width: n, height: n, seed, onContradiction: mode }, constraints);
  s.run();
  return s;
}

describe("tiles and sockets", () => {
  it("transforms sockets by algebra exactly as turning and mirroring the drawing does", () => {
    for (const theme of THEMES) {
      for (const p of theme.protos) {
        for (const t of ALL_TRANSFORMS) {
          expect(transformSockets(socketsOf(p.grid), t), `${p.id} ${JSON.stringify(t)}`).toEqual(
            socketsOf(transformGrid(p.grid, t)),
          );
        }
      }
    }
  });

  it("declares no symmetry a prototype's drawing lacks: every turn and mirror is one of its variants", () => {
    for (const theme of THEMES) {
      const variants = expand(theme.protos);
      theme.protos.forEach((p, i) => {
        const grids = variants.filter((v) => v.proto === i).map((v) => v.grid.join("/"));
        for (const t of ALL_TRANSFORMS) expect(grids, `${p.id}`).toContain(transformGrid(p.grid, t).join("/"));
      });
    }
  });

  it("generates each variant once", () => {
    for (const theme of THEMES) {
      const variants = expand(theme.protos);
      theme.protos.forEach((p, i) => {
        const grids = variants.filter((v) => v.proto === i).map((v) => v.grid.join("/"));
        expect(new Set(grids).size, p.id).toBe(grids.length);
      });
    }
  });
});

describe("adjacency table", () => {
  for (const theme of THEMES) {
    const rules = buildRules(theme);
    const { n, words: w, compat } = rules;

    it(`is symmetric (${theme.id}): b may sit on side d of a exactly when a may sit on the opposite side of b`, () => {
      for (let d = 0; d < 4; d++) {
        for (let a = 0; a < n; a++) {
          for (let b = 0; b < n; b++) {
            expect(has(compat, (d * n + a) * w, b)).toBe(has(compat, (opposite(d) * n + b) * w, a));
          }
        }
      }
    });

    it(`matches the drawings' shared edges under every rotation and reflection (${theme.id})`, () => {
      for (let d = 0; d < 4; d++) {
        for (const a of rules.variants) {
          for (const b of rules.variants) {
            expect(has(compat, (d * n + a.index) * w, b.index), `${a.index} ${b.index} ${d}`).toBe(
              gridsFit(a.grid, b.grid, d),
            );
          }
        }
      }
    });

    it(`leaves no tile without a partner on some side (${theme.id})`, () => {
      for (let d = 0; d < 4; d++) {
        for (let a = 0; a < n; a++) expect(bits(compat, (d * n + a) * w, w).length).toBeGreaterThan(0);
      }
    });
  }
});

describe("propagation", () => {
  it("reaches a fixed point: every remaining tile has a fitting partner on every side", () => {
    for (const theme of THEMES) {
      const rules = buildRules(theme);
      const { n, words: w } = rules;
      const N = 12;
      for (const seed of [1, 2, 3]) {
        const s = new Solver(rules, { width: N, height: N, seed, onContradiction: "backtrack" }, none);
        for (let k = 0; k < 40 && s.status === "running"; k++) {
          s.step();
          const last = s.rec.steps.at(-1)!;
          if (last.contradiction >= 0) continue;
          const support = new Uint32Array(w);
          const unsupported: string[] = [];
          for (let c = 0; c < N * N; c++) {
            const x = c % N;
            const y = Math.floor(c / N);
            for (let d = 0; d < 4; d++) {
              const nx = x + DX[d];
              const ny = y + DY[d];
              if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
              support.fill(0);
              for (const t of bits(s.domains, c * w, w)) {
                for (let i = 0; i < w; i++) support[i] |= rules.compat[(d * n + t) * w + i];
              }
              if (!subset(s.domains, (ny * N + nx) * w, support, 0, w)) unsupported.push(`${theme.id} ${seed} ${k} ${c} ${d}`);
            }
          }
          expect(unsupported).toEqual([]);
        }
      }
    }
  });
});

describe("solved grids", () => {
  it("never violate adjacency, on many seeds, every theme, with and without the border", () => {
    for (const theme of THEMES) {
      const rules = buildRules(theme);
      for (let seed = 1; seed <= 30; seed++) {
        const border = seed % 2 === 0;
        const s = solve(rules, 12, seed, { ...none, border });
        expect(s.status, `${theme.id} ${seed}`).toBe("done");
        expect(violations(rules, s.tiles(), 12), `${theme.id} ${seed}`).toEqual([]);
        if (border) {
          const tiles = s.tiles();
          for (let i = 0; i < 12; i++) {
            expect(rules.variants[tiles[i]].sockets[0]).toBe(theme.border);
            expect(rules.variants[tiles[11 * 12 + i]].sockets[2]).toBe(theme.border);
            expect(rules.variants[tiles[i * 12]].sockets[3]).toBe(theme.border);
            expect(rules.variants[tiles[i * 12 + 11]].sockets[1]).toBe(theme.border);
          }
        }
      }
    }
  });

  it("keep painted tiles and leave out forbidden ones", () => {
    const theme = THEMES[0];
    const rules = buildRules(theme);
    const paint: [number, number][] = [
      [5 * 12 + 5, 6],
      [2 * 12 + 9, 10],
      [8 * 12 + 3, 19],
    ];
    const forbid: [number, number][] = [
      [0, 0],
      [1, 0],
      [12, 0],
    ];
    for (let seed = 1; seed <= 10; seed++) {
      const s = solve(rules, 12, seed, { ...none, paint, forbid });
      expect(s.status).toBe("done");
      const tiles = s.tiles();
      for (const [c, p] of paint) expect(rules.variants[tiles[c]].proto).toBe(p);
      for (const [c, p] of forbid) expect(rules.variants[tiles[c]].proto).not.toBe(p);
      expect(violations(rules, tiles, 12)).toEqual([]);
    }
  });

  it("solve with local re-collapse too, and stay valid", () => {
    for (const theme of THEMES) {
      const rules = buildRules(theme);
      for (let seed = 1; seed <= 10; seed++) {
        const s = solve(rules, 14, seed, { ...none, connect: true }, "recollapse");
        expect(s.status, `${theme.id} ${seed}`).toBe("done");
        expect(violations(rules, s.tiles(), 14)).toEqual([]);
        expect(connectedOnGrid(s.tiles(), 14, 14, rules, { all: true, path: null })).toBe(true);
      }
    }
  });
});

describe("determinism", () => {
  it("gives the same world, and the same history, for the same seed and constraints", () => {
    for (const theme of THEMES) {
      const rules = buildRules(theme);
      const k: Constraints = { ...none, connect: true, paint: [[20, 2]] };
      const a = solve(rules, 14, 99, k);
      const b = solve(buildRules(theme), 14, 99, k);
      expect(Array.from(a.tiles())).toEqual(Array.from(b.tiles()));
      expect(a.rec.length).toBe(b.rec.length);
      expect(a.rec.steps.map((s) => s.cell)).toEqual(b.rec.steps.map((s) => s.cell));
      const c = solve(rules, 14, 100, k);
      expect(Array.from(c.tiles())).not.toEqual(Array.from(a.tiles()));
    }
  });
});

describe("backtracking", () => {
  // Four tiles found by a search for an instance where arc consistency is not
  // enough: on a 3 × 3 grid, seed 1's choices run into a contradiction.
  const EAST = [[1], [1, 2], [0, 1, 2, 3], [0]];
  const SOUTH = [[3], [0, 1], [1, 2, 3], [3]];
  function crafted(): Rules {
    const n = 4;
    const words = wordsFor(n);
    const compat = new Uint32Array(4 * n * words);
    const put = (d: number, a: number, b: number) => (compat[(d * n + a) * words] |= 1 << b);
    EAST.forEach((list, a) => list.forEach((b) => (put(1, a, b), put(3, b, a))));
    SOUTH.forEach((list, a) => list.forEach((b) => (put(2, a, b), put(0, b, a))));
    const base = buildRules(THEMES[0]);
    return {
      ...base,
      variants: base.variants.slice(0, n),
      n,
      words,
      compat,
      weights: new Float64Array(n).fill(1),
      wlogw: new Float64Array(n),
      all: new Uint32Array([0b1111]),
      walkable: new Uint32Array(1),
      walkToward: [0, 1, 2, 3].map(() => new Uint32Array(1)),
    };
  }

  function solutions(): number {
    let found = 0;
    const g = new Array(9).fill(0);
    const ok = () => {
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 3; x++) {
          const t = g[y * 3 + x];
          if (x < 2 && !EAST[t].includes(g[y * 3 + x + 1])) return false;
          if (y < 2 && !SOUTH[t].includes(g[(y + 1) * 3 + x])) return false;
        }
      }
      return true;
    };
    for (let i = 0; i < 4 ** 9; i++) {
      for (let k = 0, v = i; k < 9; k++, v >>= 2) g[k] = v & 3;
      if (ok()) found++;
    }
    return found;
  }

  it("has a solution (by brute force), which plain WFC misses on seed 1 and backtracking finds", () => {
    expect(solutions()).toBeGreaterThan(0);
    const rules = crafted();
    const plain = new Solver(rules, { width: 3, height: 3, seed: 1, onContradiction: "stop" });
    plain.run();
    expect(plain.status).toBe("failed");
    const bt = new Solver(rules, { width: 3, height: 3, seed: 1, onContradiction: "backtrack", restartAfter: Infinity });
    bt.run();
    expect(bt.status).toBe("done");
    expect(bt.rec.steps.at(-1)!.backtracks).toBeGreaterThan(0);
    const t = bt.tiles();
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        if (x < 2) expect(EAST[t[y * 3 + x]]).toContain(t[y * 3 + x + 1]);
        if (y < 2) expect(SOUTH[t[y * 3 + x]]).toContain(t[(y + 1) * 3 + x]);
      }
    }
  });

  it("reports an unsolvable instance as failed, not as solved", () => {
    const rules = buildRules(THEMES[0]);
    // A pond (river end) painted with grass on both sides of its only opening cannot be satisfied.
    const s = solve(rules, 6, 1, { ...none, paint: [[2 * 6 + 2, 9], [3 * 6 + 2, 0], [1 * 6 + 2, 0], [2 * 6 + 1, 0], [2 * 6 + 3, 0]] });
    expect(s.status).toBe("failed");
  });
});

describe("connectivity", () => {
  it("holds on every solved grid: the walkable cells form one walk", () => {
    for (const theme of THEMES) {
      const rules = buildRules(theme);
      for (let seed = 1; seed <= 20; seed++) {
        const s = solve(rules, 14, seed, { ...none, connect: true, border: theme.borderDefault });
        expect(s.status, `${theme.id} ${seed}`).toBe("done");
        expect(connectedOnGrid(s.tiles(), 14, 14, rules, { all: true, path: null }), `${theme.id} ${seed}`).toBe(true);
        expect(violations(rules, s.tiles(), 14)).toEqual([]);
      }
    }
  });

  it("is not satisfied by chance: without the constraint, some grids are split", () => {
    const rules = buildRules(THEMES[0]);
    let split = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = solve(rules, 14, seed);
      if (!connectedOnGrid(s.tiles(), 14, 14, rules, { all: true, path: null })) split++;
    }
    expect(split).toBeGreaterThan(5);
  });

  it("joins the two ends of a required path", () => {
    for (const theme of THEMES) {
      const rules = buildRules(theme);
      const path: [number, number] = [3 * 14 + 3, 10 * 14 + 10];
      for (let seed = 1; seed <= 10; seed++) {
        const s = solve(rules, 14, seed, { ...none, path, border: theme.borderDefault });
        expect(s.status, `${theme.id} ${seed} ${s.failure}`).toBe("done");
        expect(connectedOnGrid(s.tiles(), 14, 14, rules, { all: false, path }), `${theme.id} ${seed}`).toBe(true);
      }
    }
  });
});

describe("history", () => {
  it("replays forwards to the solved grid and backwards to the start, backtracks included", () => {
    const rules = buildRules(THEMES[0]);
    let sawBacktrack = false;
    for (let seed = 1; seed <= 12; seed++) {
      const s = solve(rules, 16, seed, { ...none, connect: true });
      sawBacktrack ||= s.rec.steps.some((st) => st.kind === "backtrack");
      const p = new Player(s.rec, rules.all, 16 * 16);
      p.seek(s.rec.length);
      expect(Array.from(p.domains)).toEqual(Array.from(s.domains));
      p.seek(Math.floor(s.rec.length / 2));
      p.seek(0);
      for (let c = 0; c < 256; c++) expect(bits(p.domains, c * rules.words, rules.words)).toEqual(bits(rules.all, 0, rules.words));
    }
    expect(sawBacktrack).toBe(true);
  });

  it("explains each propagated removal: the removed tiles' sockets were not on offer", () => {
    const rules = buildRules(THEMES[0]);
    const s = solve(rules, 12, 5, { ...none, connect: true });
    const p = new Player(s.rec, rules.all, 144);
    let checked = 0;
    for (let c = 0; c < 144; c++) {
      for (const change of explainCell(s.rec, rules, 12, c, s.rec.length, (i) => p.stepAt(i))) {
        if (change.reason !== Reason.Propagate) continue;
        for (const need of change.needed) expect(change.offered).not.toContain(need);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe("settings in the URL hash", () => {
  it("round-trips", () => {
    const s = {
      ...defaults("island"),
      seed: 4021,
      size: 20,
      mode: "recollapse" as const,
      path: [3, 250] as [number, number],
      paint: [[44, 3]] as [number, number][],
      forbid: [[45, 1]] as [number, number][],
      weights: THEMES[2].protos.map((p) => p.weight),
    };
    expect(decode(encode(s))).toEqual(s);
  });

  it("falls back to the defaults on nonsense, and keeps cells that fit a smaller grid", () => {
    expect(decode("#t=nope&s=-4&n=900&m=zz")).toEqual(defaults("town"));
    const s = { ...defaults(), size: 16, paint: [[16 * 2 + 3, 1] as [number, number], [16 * 15 + 15, 2] as [number, number]] };
    expect(resize(s, 8).paint).toEqual([[8 * 2 + 3, 1]]);
  });
});

// Wave function collapse, tiled model. The wave is every cell's domain (the
// tiles it may still become). Each step observes the cell of lowest entropy
// (ties broken by seeded noise), collapses it to one tile picked by weight,
// and propagates: arc consistency (AC-3 over bitsets) removes from each
// neighbour every tile that no longer has a fitting partner, until nothing
// changes. A global connectivity rule is checked at that fixed point and may
// prune more. A cell left with no tile is a contradiction, handled by one of:
//
// - backtrack: chronological backtracking. Every change since the last
//   decision is on a trail; undo them, ban the tile that was tried there, and
//   propagate again, going further back if that fails too. Complete: it finds
//   a solution if one exists (given time).
// - recollapse: reset the cells around the contradiction to their initial
//   domains and propagate again, widening the region if it fails. Cheap and
//   local, but not complete, and it can wander.
// - stop: give up, to show what a contradiction looks like.
//
// Every change goes into a Recording (history.ts) so it can be replayed.

import { bits, count, equal, forEach, set, wordsFor } from "./bitset";
import { checkConnectivity, type ConnectMode } from "./connect";
import { Reason, Recording, type Step, type StepKind } from "./history";
import { mulberry32, type Rng } from "./rng";
import type { Rules } from "./rules";
import { DX, DY } from "./tiles";

export type OnContradiction = "backtrack" | "recollapse" | "stop";

export type Constraints = {
  /** Cells painted with a prototype: only its variants are allowed there. */
  paint: [cell: number, proto: number][];
  /** Prototypes forbidden in a cell. */
  forbid: [cell: number, proto: number][];
  /** Every outward edge of the border shows the theme's border socket. */
  border: boolean;
  /** Every walkable cell reaches every other. */
  connect: boolean;
  /** These two cells must be joined by a walk. */
  path: [number, number] | null;
};

export const NO_CONSTRAINTS: Constraints = { paint: [], forbid: [], border: false, connect: false, path: null };

export type SolverOptions = {
  width: number;
  height: number;
  seed: number;
  onContradiction: OnContradiction;
  /** Give up after this many backtracks or re-collapses. */
  maxRepairs?: number;
  /** Backtracking starts again from the constraints after this many backtracks (Infinity: never). */
  restartAfter?: number;
};

export type Status = "running" | "done" | "failed";

export class Solver {
  readonly rules: Rules;
  readonly width: number;
  readonly height: number;
  readonly cells: number;
  readonly words: number;
  readonly rec: Recording;
  readonly mode: OnContradiction;
  /** Every cell's domain, now. */
  readonly domains: Uint32Array;
  /** Every cell's domain after the visitor's constraints, before any collapse (re-collapse resets to it). */
  readonly initial: Uint32Array;
  status: Status = "running";
  failure = "";
  /** Main-thread milliseconds spent solving. */
  solveMs = 0;

  private rng: Rng;
  private noise: Float64Array;
  private counts: Int32Array;
  private entropy: Float64Array;
  private decided = 0;
  private propagations = 0;
  private repairs = 0;
  private contradictions = 0;
  private maxRepairs: number;
  private connectMode: ConnectMode | null;
  // Propagation queue.
  private queue: Int32Array;
  private queued: Uint8Array;
  private qHead = 0;
  private qLen = 0;
  private support: Uint32Array;
  private scratch: Uint32Array;
  // Backtracking: the trail of (cell, old domain) and the decisions made.
  private trailCell: number[] = [];
  private trailOld: number[] = [];
  private decisions: { cell: number; tile: number; mark: number }[] = [];
  /** A contradiction found by the last step, to be handled by the next. */
  private pending = -1;
  /** The last contradiction came from connectivity (the walk was cut), not from an empty cell. */
  private cut = false;
  private stepStart = 0;
  private resetRadius = 1;
  private sinceRestart = 0;
  private restartAfter: number;
  /** Times backtracking gave up on its decisions and started again. */
  restarts = 0;
  private calmSteps = 0;

  constructor(rules: Rules, options: SolverOptions, constraints: Constraints = NO_CONSTRAINTS) {
    this.rules = rules;
    this.width = options.width;
    this.height = options.height;
    this.cells = this.width * this.height;
    this.words = rules.words;
    this.mode = options.onContradiction;
    this.maxRepairs = options.maxRepairs ?? 4000;
    this.restartAfter = options.restartAfter ?? 100;
    this.rec = new Recording(this.words, Math.max(4096, this.cells * 8));
    this.rng = mulberry32(options.seed);
    const w = this.words;
    this.domains = new Uint32Array(this.cells * w);
    for (let c = 0; c < this.cells; c++) this.domains.set(rules.all, c * w);
    this.counts = new Int32Array(this.cells);
    this.entropy = new Float64Array(this.cells);
    for (let c = 0; c < this.cells; c++) this.updateStats(c);
    this.noise = new Float64Array(this.cells);
    for (let c = 0; c < this.cells; c++) this.noise[c] = this.rng() * 1e-6;
    this.queue = new Int32Array(this.cells);
    this.queued = new Uint8Array(this.cells);
    this.support = new Uint32Array(w);
    this.scratch = new Uint32Array(w);
    this.connectMode =
      constraints.connect || constraints.path ? { all: constraints.connect, path: constraints.path } : null;
    this.initialize(constraints);
    this.initial = this.domains.slice();
  }

  // ---------------------------------------------------------------- state

  private updateStats(c: number) {
    const { rules, words: w } = this;
    let n = 0;
    let sum = 0;
    let sumLog = 0;
    forEach(this.domains, c * w, w, (t) => {
      n++;
      sum += rules.weights[t];
      sumLog += rules.wlogw[t];
    });
    const was = this.counts[c];
    this.counts[c] = n;
    if (was === 1) this.decided--;
    if (n === 1) this.decided++;
    this.entropy[c] = n > 1 && sum > 0 ? Math.log(sum) - sumLog / sum : 0;
  }

  /** Sets a cell's domain from src[off ..], recording why. Returns false if nothing changed. */
  private setDomain(c: number, src: Uint32Array, off: number, reason: Reason, cause: number): boolean {
    const w = this.words;
    if (equal(this.domains, c * w, src, off, w)) return false;
    if (this.mode === "backtrack") {
      this.trailCell.push(c);
      for (let k = 0; k < w; k++) this.trailOld.push(this.domains[c * w + k]);
    }
    this.rec.push(c, reason, cause, this.domains, c * w, src, off);
    for (let k = 0; k < w; k++) this.domains[c * w + k] = src[off + k];
    if (reason === Reason.Propagate) this.propagations++;
    this.updateStats(c);
    return true;
  }

  /** Domain of c intersected with mask (or with its complement), written back with a reason. */
  private restrict(c: number, mask: Uint32Array, keep: boolean, reason: Reason, cause = -1): boolean {
    const w = this.words;
    for (let k = 0; k < w; k++) {
      const d = this.domains[c * w + k];
      this.scratch[k] = keep ? d & mask[k] : d & ~mask[k];
    }
    return this.setDomain(c, this.scratch, 0, reason, cause);
  }

  private enqueue(c: number) {
    if (this.queued[c]) return;
    this.queued[c] = 1;
    this.queue[(this.qHead + this.qLen++) % this.cells] = c;
  }

  private clearQueue() {
    while (this.qLen) {
      this.queued[this.queue[this.qHead]] = 0;
      this.qHead = (this.qHead + 1) % this.cells;
      this.qLen--;
    }
  }

  /** The decided tile of every cell, or -1. */
  tiles(): Int32Array {
    const out = new Int32Array(this.cells).fill(-1);
    for (let c = 0; c < this.cells; c++) {
      if (this.counts[c] === 1) out[c] = bits(this.domains, c * this.words, this.words)[0];
    }
    return out;
  }

  // ---------------------------------------------------------------- propagation

  /**
   * AC-3 over the queue: for each cell taken off it, the union of what its
   * remaining tiles allow on each side is intersected into that neighbour.
   * Returns the cell left empty, or -1 at the fixed point.
   */
  propagate(): number {
    const { rules, words: w, width, height, domains, support } = this;
    const n = rules.n;
    while (this.qLen) {
      const a = this.queue[this.qHead];
      this.qHead = (this.qHead + 1) % this.cells;
      this.qLen--;
      this.queued[a] = 0;
      const ax = a % width;
      const ay = (a / width) | 0;
      for (let d = 0; d < 4; d++) {
        const bx = ax + DX[d];
        const by = ay + DY[d];
        if (bx < 0 || by < 0 || bx >= width || by >= height) continue;
        const b = by * width + bx;
        support.fill(0);
        forEach(domains, a * w, w, (t) => {
          const off = (d * n + t) * w;
          for (let k = 0; k < w; k++) support[k] |= rules.compat[off + k];
        });
        if (this.restrict(b, support, true, Reason.Propagate, a)) {
          if (this.counts[b] === 0) {
            this.clearQueue();
            return b;
          }
          this.enqueue(b);
        }
      }
    }
    return -1;
  }

  /** Propagates, then applies the connectivity rule, until neither changes anything. Returns a contradiction cell or -1. */
  private settle(): number {
    this.cut = false;
    for (;;) {
      const c = this.propagate();
      if (c >= 0) return c;
      if (!this.connectMode) return -1;
      const r = checkConnectivity(this.domains, this.width, this.height, this.rules, this.connectMode);
      if (r.contradiction >= 0) {
        this.cut = true;
        return r.contradiction;
      }
      let changed = false;
      for (const [list, keep] of [
        [r.mustWalk, true],
        [r.mustNotWalk, false],
      ] as const) {
        for (const cell of list) {
          if (this.restrict(cell, this.rules.walkable, keep, Reason.Connect)) {
            if (this.counts[cell] === 0) {
              this.clearQueue();
              return cell;
            }
            this.enqueue(cell);
            changed = true;
          }
        }
      }
      for (const [cell, side] of r.mustOpen) {
        if (this.restrict(cell, this.rules.walkToward[side], true, Reason.Connect)) {
          if (this.counts[cell] === 0) {
            this.clearQueue();
            return cell;
          }
          this.enqueue(cell);
          changed = true;
        }
      }
      if (!changed) return -1;
    }
  }

  // ---------------------------------------------------------------- steps

  private endStep(kind: StepKind, cell: number, tile: number, contradiction = -1, note?: string) {
    const step: Step = {
      kind,
      cell,
      tile,
      d0: this.stepStart,
      d1: this.rec.length,
      contradiction,
      collapsed: this.decided,
      propagations: this.propagations,
      backtracks: this.repairs,
      contradictions: this.contradictions,
      note,
    };
    this.rec.steps.push(step);
    this.stepStart = this.rec.length;
    return step;
  }

  private fail(message: string, cell = -1) {
    this.status = "failed";
    this.failure = message;
    this.endStep("failed", cell, -1, -1, message);
  }

  private initialize(k: Constraints) {
    const { rules, words: w, width, height } = this;
    const protoMask = (p: number) => {
      const m = new Uint32Array(w);
      for (const v of rules.variants) if (v.proto === p) set(m, 0, v.index);
      return m;
    };
    for (const [c, p] of k.paint) if (c >= 0 && c < this.cells) this.restrict(c, protoMask(p), true, Reason.Paint);
    for (const [c, p] of k.forbid) if (c >= 0 && c < this.cells) this.restrict(c, protoMask(p), false, Reason.Forbid);
    if (k.border) {
      const sides = [0, 1, 2, 3].map((d) => {
        const m = new Uint32Array(w);
        for (const v of rules.variants) if (v.sockets[d] === rules.theme.border) set(m, 0, v.index);
        return m;
      });
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const c = y * width + x;
          if (y === 0) this.restrict(c, sides[0], true, Reason.Border);
          if (x === width - 1) this.restrict(c, sides[1], true, Reason.Border);
          if (y === height - 1) this.restrict(c, sides[2], true, Reason.Border);
          if (x === 0) this.restrict(c, sides[3], true, Reason.Border);
        }
      }
    }
    if (k.path) for (const c of k.path) this.restrict(c, rules.walkable, true, Reason.Path);
    // Arc consistency from the start: every cell is checked once.
    for (let c = 0; c < this.cells; c++) this.enqueue(c);
    let bad = -1;
    for (let c = 0; c < this.cells; c++) if (this.counts[c] === 0) bad = c;
    if (bad < 0) bad = this.settle();
    this.endStep("init", -1, -1, bad);
    // The constraints alone contradict each other: nothing to undo.
    if (bad >= 0) {
      this.contradictions++;
      this.fail("The constraints contradict each other: no tile fits this cell.", bad);
    }
  }

  /** The undecided cell of lowest entropy (seeded noise breaks ties), or -1 when all are decided. */
  private observeCell(): number {
    let best = -1;
    let min = Infinity;
    for (let c = 0; c < this.cells; c++) {
      if (this.counts[c] <= 1) continue;
      const e = this.entropy[c] + this.noise[c];
      if (e < min) {
        min = e;
        best = c;
      }
    }
    return best;
  }

  /** A tile of cell c, picked at random by weight. */
  private pickTile(c: number): number {
    const { rules, words: w } = this;
    let total = 0;
    forEach(this.domains, c * w, w, (t) => (total += rules.weights[t]));
    let r = this.rng() * total;
    let chosen = -1;
    forEach(this.domains, c * w, w, (t) => {
      if (chosen >= 0) return;
      r -= rules.weights[t];
      if (r <= 0) chosen = t;
    });
    // Rounding can leave r a hair above zero after the last tile.
    if (chosen < 0) chosen = bits(this.domains, c * w, w).pop()!;
    return chosen;
  }

  /** One step: a collapse with its propagation, or the repair of the last contradiction. */
  step(): Status {
    if (this.status !== "running") return this.status;
    const t0 = performance.now();
    if (this.pending >= 0) {
      const c = this.pending;
      this.pending = -1;
      if (this.mode === "backtrack") this.backtrack();
      else this.recollapse(c);
    } else {
      this.collapseStep();
    }
    this.solveMs += performance.now() - t0;
    return this.status;
  }

  private collapseStep() {
    const c = this.observeCell();
    if (c < 0) {
      this.status = "done";
      this.endStep("done", -1, -1);
      return;
    }
    const tile = this.pickTile(c);
    if (this.mode === "backtrack") this.decisions.push({ cell: c, tile, mark: this.trailCell.length });
    const one = new Uint32Array(this.words);
    set(one, 0, tile);
    this.setDomain(c, one, 0, Reason.Collapse, -1);
    this.enqueue(c);
    const bad = this.settle();
    this.endStep("collapse", c, tile, bad);
    if (bad < 0) {
      if (++this.calmSteps > 8) this.resetRadius = 1;
      return;
    }
    this.contradictions++;
    this.calmSteps = 0;
    if (this.mode === "stop") {
      this.fail(
        this.cut
          ? "A contradiction: the walkable cells can no longer all be joined. Stopped."
          : "A contradiction: this cell has no tile left. Stopped.",
        bad,
      );
    }
    else this.pending = bad;
  }

  /** Restores every domain changed since trail position `mark`, newest first; each restore is recorded too. */
  private unwind(mark: number) {
    const w = this.words;
    const old = new Uint32Array(w);
    while (this.trailCell.length > mark) {
      const c = this.trailCell.pop()!;
      for (let k = w - 1; k >= 0; k--) old[k] = this.trailOld.pop()!;
      this.rec.push(c, Reason.Undo, -1, this.domains, c * w, old, 0);
      for (let k = 0; k < w; k++) this.domains[c * w + k] = old[k];
      this.updateStats(c);
    }
  }

  /**
   * Undoes the trail back to the last decision, bans that choice, propagates;
   * goes further back if that fails too. Chronological backtracking has a heavy
   * tail: one bad early choice can cost exponentially many backtracks. So after
   * a budget of backtracks (growing by half each time) it unwinds every
   * decision and starts again from the constraints, the random stream going on.
   */
  private backtrack() {
    const w = this.words;
    for (;;) {
      if (this.repairs >= this.maxRepairs) {
        this.fail(`Gave up after ${this.maxRepairs} backtracks.`);
        return;
      }
      if (this.sinceRestart >= this.restartAfter && this.decisions.length) {
        this.unwind(this.decisions[0].mark);
        this.decisions.length = 0;
        this.sinceRestart = 0;
        this.restartAfter = Math.round(this.restartAfter * 1.5);
        this.restarts++;
        this.endStep("backtrack", -1, -1, -1, "restart");
        return;
      }
      const d = this.decisions.pop();
      if (!d) {
        this.fail("No solution: backtracking ran out of choices to undo.");
        return;
      }
      this.repairs++;
      this.sinceRestart++;
      this.unwind(d.mark);
      // The ban belongs to the parent decision's trail: undoing the parent undoes it too.
      const mask = new Uint32Array(w);
      set(mask, 0, d.tile);
      this.restrict(d.cell, mask, false, Reason.Ban);
      let bad = this.counts[d.cell] === 0 ? d.cell : -1;
      if (bad < 0) {
        this.enqueue(d.cell);
        bad = this.settle();
      }
      if (bad < 0) {
        this.endStep("backtrack", d.cell, d.tile);
        return;
      }
      this.contradictions++;
      this.endStep("backtrack", d.cell, d.tile, bad);
    }
  }

  /** Resets a square of cells around c to their initial domains and propagates, widening it while that fails. */
  private recollapse(c: number) {
    const { width, height, words: w } = this;
    const cx = c % width;
    const cy = (c / width) | 0;
    for (;;) {
      if (this.repairs >= this.maxRepairs) {
        this.fail(`Gave up after ${this.maxRepairs} re-collapses.`);
        return;
      }
      this.repairs++;
      const r = this.resetRadius;
      const x0 = Math.max(0, cx - r);
      const x1 = Math.min(width - 1, cx + r);
      const y0 = Math.max(0, cy - r);
      const y1 = Math.min(height - 1, cy + r);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const cell = y * width + x;
          this.setDomain(cell, this.initial, cell * w, Reason.Reset, c);
        }
      }
      // The region and its ring: the ring's domains narrow the reset cells again.
      for (let y = Math.max(0, y0 - 1); y <= Math.min(height - 1, y1 + 1); y++) {
        for (let x = Math.max(0, x0 - 1); x <= Math.min(width - 1, x1 + 1); x++) this.enqueue(y * width + x);
      }
      const bad = this.settle();
      this.resetRadius = Math.min(Math.max(width, height), r + 1);
      if (bad < 0) {
        this.endStep("recollapse", c, -1, -1, `reset radius ${r}`);
        return;
      }
      this.contradictions++;
      this.endStep("recollapse", c, -1, bad, `reset radius ${r}`);
    }
  }

  /** Steps until done, failed, or the time budget is spent. */
  run(budgetMs = Infinity): Status {
    const end = performance.now() + budgetMs;
    while (this.status === "running" && performance.now() < end) this.step();
    return this.status;
  }

  /** Remaining tile counts per cell (for tests and the plan). */
  countOf(c: number): number {
    return count(this.domains, c * this.words, this.words);
  }
}

/** Words per domain for a rule set (re-exported for callers that build buffers). */
export const domainWords = (n: number) => wordsFor(n);

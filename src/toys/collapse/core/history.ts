// The solver's history: every change to every cell's domain, in order, with
// its reason, grouped into steps. The solver writes it; the player reads it
// back at any speed, forwards or backwards, which is what the timeline
// scrubber, the step button and "why is this cell what it is" all stand on.
//
// A change (a delta) keeps the cell's domain before and after, so it can be
// applied or undone without replaying anything else.

/** Why a domain changed. */
export const Reason = {
  /** Arc consistency: a neighbour's remaining tiles leave no fitting edge. */
  Propagate: 0,
  /** The solver observed the cell: picked one tile by weight. */
  Collapse: 1,
  /** The visitor painted a tile here. */
  Paint: 2,
  /** The visitor forbade a tile here. */
  Forbid: 3,
  /** "Fix the border": the outward edge must show the border socket. */
  Border: 4,
  /** An end of the required path must be walkable. */
  Path: 5,
  /** Connectivity: this cell must be walkable or the walkable cells split. */
  Connect: 6,
  /** Backtracking undid an earlier change. */
  Undo: 7,
  /** Backtracking: the tile tried here led to a contradiction. */
  Ban: 8,
  /** Local re-collapse: the region around a contradiction was reset. */
  Reset: 9,
} as const;
export type Reason = (typeof Reason)[keyof typeof Reason];

export const REASON_NAMES = [
  "propagation",
  "collapse",
  "painted",
  "forbidden",
  "border",
  "path end",
  "connectivity",
  "undone",
  "banned",
  "reset",
] as const;

export type StepKind = "init" | "collapse" | "backtrack" | "recollapse" | "done" | "failed";

export type Step = {
  kind: StepKind;
  /** The cell it is about: the one collapsed, or the one where a contradiction appeared. */
  cell: number;
  /** The tile collapsed or banned, or -1. */
  tile: number;
  /** Its deltas: [d0, d1). */
  d0: number;
  d1: number;
  /** A contradiction appeared during this step, in this cell (or -1). */
  contradiction: number;
  /** Running totals at the end of the step. */
  collapsed: number;
  propagations: number;
  backtracks: number;
  contradictions: number;
  note?: string;
};

export class Recording {
  readonly words: number;
  length = 0;
  private cap: number;
  cell: Int32Array;
  cause: Int32Array;
  reason: Uint8Array;
  before: Uint32Array;
  after: Uint32Array;
  steps: Step[] = [];

  constructor(words: number, initialCap = 4096) {
    this.words = words;
    this.cap = initialCap;
    this.cell = new Int32Array(initialCap);
    this.cause = new Int32Array(initialCap);
    this.reason = new Uint8Array(initialCap);
    this.before = new Uint32Array(initialCap * words);
    this.after = new Uint32Array(initialCap * words);
  }

  private grow() {
    const cap = this.cap * 2;
    const g = <T extends Int32Array | Uint8Array | Uint32Array>(a: T, n: number): T => {
      const b = new (a.constructor as { new (n: number): T })(n);
      b.set(a);
      return b;
    };
    this.cell = g(this.cell, cap);
    this.cause = g(this.cause, cap);
    this.reason = g(this.reason, cap);
    this.before = g(this.before, cap * this.words);
    this.after = g(this.after, cap * this.words);
    this.cap = cap;
  }

  push(cell: number, reason: Reason, cause: number, before: Uint32Array, bo: number, after: Uint32Array, ao: number) {
    if (this.length === this.cap) this.grow();
    const i = this.length++;
    const w = this.words;
    this.cell[i] = cell;
    this.cause[i] = cause;
    this.reason[i] = reason;
    for (let k = 0; k < w; k++) {
      this.before[i * w + k] = before[bo + k];
      this.after[i * w + k] = after[ao + k];
    }
  }

  /** Bytes held by the deltas. */
  get bytes(): number {
    return this.length * (9 + 8 * this.words);
  }
}

/**
 * Plays a recording: holds every cell's domain at a position in the delta
 * list, and moves that position forwards (applying "after") or backwards
 * (restoring "before").
 */
export class Player {
  domains: Uint32Array;
  /** How many deltas are applied. */
  position = 0;

  constructor(
    private rec: Recording,
    base: Uint32Array,
    private cells: number,
  ) {
    const w = rec.words;
    this.domains = new Uint32Array(cells * w);
    for (let c = 0; c < cells; c++) this.domains.set(base.subarray(0, w), c * w);
  }

  /** Moves to delta position p; calls touched(cell) for every cell it changes. */
  seek(p: number, touched?: (cell: number) => void) {
    const { rec } = this;
    const w = rec.words;
    p = Math.max(0, Math.min(p, rec.length));
    while (this.position < p) {
      const i = this.position++;
      const c = rec.cell[i];
      for (let k = 0; k < w; k++) this.domains[c * w + k] = rec.after[i * w + k];
      touched?.(c);
    }
    while (this.position > p) {
      const i = --this.position;
      const c = rec.cell[i];
      for (let k = 0; k < w; k++) this.domains[c * w + k] = rec.before[i * w + k];
      touched?.(c);
    }
  }

  /** The step whose deltas include position p - 1 (the last applied), or -1 before any. */
  stepAt(p = this.position): number {
    const steps = this.rec.steps;
    if (p <= 0 || !steps.length) return -1;
    let lo = 0;
    let hi = steps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (steps[mid].d1 >= p) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }
}

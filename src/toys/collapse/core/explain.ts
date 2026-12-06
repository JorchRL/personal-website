// Why a cell is what it is: every change to its domain up to a point in the
// history, each with its reason. For a tile removed by propagation, it names
// the neighbour that caused it, the side, the sockets that neighbour still
// offered on the shared edge at that moment, and the sockets the removed tiles
// needed there. Read straight off the recording; nothing is re-solved.

import { bits } from "./bitset";
import { Reason, type Recording } from "./history";
import type { Rules } from "./rules";
import { opposite, reverse } from "./tiles";

export type Change = {
  /** Index of the delta, and of its step. */
  delta: number;
  step: number;
  reason: Reason;
  /** The neighbour that caused it (propagation), or -1. */
  cause: number;
  /** The side of this cell the cause is on, or -1. */
  side: number;
  removed: number[];
  added: number[];
  /** Propagation only: sockets the neighbour still showed on the shared edge, as this cell must read them. */
  offered: string[];
  /** What was left after the change, when it is four tiles or fewer (a collapse leaves one). */
  kept: number[];
  /** Propagation only: the sockets the removed tiles had on that edge. */
  needed: string[];
};

/** Direction from a to its neighbour b. */
function sideOf(a: number, b: number, width: number): number {
  if (b === a - width) return 0;
  if (b === a + 1) return 1;
  if (b === a + width) return 2;
  if (b === a - 1) return 3;
  return -1;
}

export function explainCell(
  rec: Recording,
  rules: Rules,
  width: number,
  cell: number,
  position: number,
  stepOf: (delta: number) => number,
): Change[] {
  const w = rec.words;
  const out: Change[] = [];
  const end = Math.min(position, rec.length);
  for (let i = 0; i < end; i++) {
    if (rec.cell[i] !== cell) continue;
    const before = rec.before.subarray(i * w, i * w + w);
    const after = rec.after.subarray(i * w, i * w + w);
    const removed: number[] = [];
    const added: number[] = [];
    for (const t of bits(before, 0, w)) if (!bits(after, 0, w).includes(t)) removed.push(t);
    for (const t of bits(after, 0, w)) if (!bits(before, 0, w).includes(t)) added.push(t);
    const reason = rec.reason[i] as Reason;
    const cause = rec.cause[i];
    let side = -1;
    let offered: string[] = [];
    let needed: string[] = [];
    if (reason === Reason.Propagate && cause >= 0) {
      side = sideOf(cell, cause, width);
      // The neighbour's domain just before this change: its latest change before i.
      let dom: Uint32Array = rules.all;
      for (let j = i - 1; j >= 0; j--) {
        if (rec.cell[j] === cause) {
          dom = rec.after.subarray(j * w, j * w + w);
          break;
        }
      }
      const facing = opposite(side);
      offered = [...new Set(bits(dom, 0, w).map((t) => reverse(rules.variants[t].sockets[facing])))].sort();
      needed = [...new Set(removed.map((t) => rules.variants[t].sockets[side]))].sort();
    }
    const left = bits(after, 0, w);
    const kept = left.length <= 4 ? left : [];
    out.push({ delta: i, step: stepOf(i + 1), reason, cause, side, removed, added, kept, offered, needed });
  }
  return out;
}

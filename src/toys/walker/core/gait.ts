// The gait scheduler: which feet may lift, and when.
//
// A gait clock φ runs from 0 to 1 once per stride. Each leg has an offset;
// its own phase is φ + offset, and it may swing only while that phase is in
// its swing window, the first 1 − β of the cycle (β, the duty factor, is the
// part of a cycle a foot spends on the ground). The offsets are a metachronal
// wave: each leg lifts 1 − β of a cycle after the leg behind it on the same
// side, and the two sides are half a cycle apart. With β = 1/2 that is the
// alternating tripod (two groups for six legs); with β = 1 − 1/n the wave gait
// (one foot at a time); ripple is between.
//
// The clock's rate follows the fastest foot: the body's speed plus its turn
// rate times the farthest foot's distance, over the stride length. Turning on
// the spot therefore still walks. Auto picks the pattern from that speed (with
// hysteresis), and switches only at a moment when every foot is down.
//
// The stability rule: a foot may lift only if no neighbour (the legs before
// and behind it on its side, and the one opposite) is in the air, and fewer
// than the pattern's limit are. A leg held up by the visitor counts as in the
// air. These rules hold even for an emergency step (a foot left too far
// behind, say after the body was dragged), so nothing the visitor does can
// lift two neighbours at once.

import { clamp, fract } from "./math";

export type Pattern = "auto" | "wave" | "ripple" | "tripod";
export type FixedPattern = Exclude<Pattern, "auto">;

export type GaitLeg = { side: -1 | 1; pair: number };

/** The duty factor β of a pattern for `pairs` pairs of legs. */
export function dutyFactor(pattern: FixedPattern, pairs: number): number {
  const n = pairs * 2;
  if (pattern === "wave") return 1 - 1 / n;
  if (pattern === "ripple") return 1 - 1 / pairs;
  return 0.5;
}

/** Each leg's phase offset: 1 − β per leg from the back on each side, the sides half a cycle apart. */
export function offsets(legs: GaitLeg[], pattern: FixedPattern, pairs: number): number[] {
  const lag = 1 - dutyFactor(pattern, pairs);
  return legs.map((leg) => fract((pairs - 1 - leg.pair) * lag + (leg.side > 0 ? 0.5 : 0)));
}

/** How many feet a pattern lets be in the air at once: n·(1 − β), at least one. */
export function maxLifted(pattern: FixedPattern, pairs: number): number {
  return Math.max(1, Math.round(pairs * 2 * (1 - dutyFactor(pattern, pairs))));
}

/** Each leg's neighbours: before and behind it on its side, and the leg opposite. */
export function neighbours(legs: GaitLeg[]): number[][] {
  return legs.map((a, i) =>
    legs.flatMap((b, j) => {
      if (i === j) return [];
      const sameSide = a.side === b.side && Math.abs(a.pair - b.pair) === 1;
      const opposite = a.side !== b.side && a.pair === b.pair;
      return sameSide || opposite ? [j] : [];
    }),
  );
}

export type GaitInput = {
  /** The fastest foot's speed relative to the body, m/s (see the header). */
  footSpeed: number;
  /** Per leg: how far its foot is from where it would land now, metres. */
  errors: number[];
  /** Per leg: held by the visitor. */
  held: boolean[];
};

export type GaitConfig = {
  pattern: Pattern;
  /** Metres the body travels per cycle. */
  stride: number;
  /** A foot closer than this to its target lets its turn pass (no step for nothing). */
  minStep: number;
  /** A foot farther than this steps now, window or not (still under the stability rule). */
  emergency: number;
};

/** The quickest swing allowed, seconds: it caps the clock's rate, and so the walking speed. */
export const MIN_SWING = 0.16;
/** While the body stands but a foot is off its mark, the clock still runs this fast (cycles a second). */
const SETTLE_RATE = 0.9;

/** A pattern's fastest clock (cycles a second): its swing window at the quickest swing. */
export function topRate(pattern: FixedPattern, pairs: number) {
  return (1 - dutyFactor(pattern, pairs)) / MIN_SWING;
}

export type GaitEvent = { kind: "lift" | "land"; leg: number; emergency?: boolean };

export class GaitScheduler {
  readonly legs: GaitLeg[];
  readonly pairs: number;
  readonly near: number[][];
  /** The gait clock, in cycles; it only ever grows. */
  clock = 0;
  /** The pattern in use (Auto resolves to one of the three). */
  pattern: FixedPattern = "wave";
  rate = 0;
  /** A change of pattern is waiting for every foot to be down. */
  switching = false;
  /** Per leg: swing progress 0–1, or −1 when the foot is down. */
  swing: number[];
  /** Per leg: its turn has come in this cycle and not yet been taken. */
  private due: boolean[];
  private lastPhase: number[];
  private offs: number[];

  constructor(legs: GaitLeg[], pattern: FixedPattern = "wave") {
    this.legs = legs;
    this.pairs = Math.max(...legs.map((l) => l.pair)) + 1;
    this.near = neighbours(legs);
    this.swing = legs.map(() => -1);
    this.due = legs.map(() => false);
    this.pattern = pattern;
    this.offs = offsets(legs, pattern, this.pairs);
    this.lastPhase = this.offs.map(() => 0);
    this.resetTurns();
  }

  /** After a reset or a switch: the leg whose phase is exactly zero has its turn now. */
  private resetTurns() {
    this.due.fill(false);
    for (let i = 0; i < this.legs.length; i++) {
      const p = this.phase(i);
      this.lastPhase[i] = p === 0 ? 1 : p;
    }
  }

  get duty() {
    return dutyFactor(this.pattern, this.pairs);
  }
  get limit() {
    return maxLifted(this.pattern, this.pairs);
  }
  get offsets() {
    return this.offs;
  }

  /** A leg's own phase, 0–1 (under 1 − β: its swing window). */
  phase(i: number) {
    return fract(this.clock + this.offs[i]);
  }

  airborne(held: boolean[]) {
    let n = 0;
    for (let i = 0; i < this.legs.length; i++) if (this.swing[i] >= 0 || held[i]) n++;
    return n;
  }

  /** Whether leg i may lift now under the stability rule. */
  mayLift(i: number, held: boolean[]) {
    if (this.swing[i] >= 0 || held[i]) return false;
    if (this.airborne(held) >= this.limit) return false;
    return this.near[i].every((j) => this.swing[j] < 0 && !held[j]);
  }

  /**
   * The pattern Auto wants for a clock rate `demand` (cycles a second): up to
   * the next faster pattern past 80% of the current one's top rate, down to
   * the slower one under 55% of that one's top rate, so it does not hunt.
   */
  static autoPattern(current: FixedPattern, demand: number, pairs: number): FixedPattern {
    const ladder: FixedPattern[] = ["wave", "ripple", "tripod"];
    const k = ladder.indexOf(current);
    if (k < 2 && demand > 0.8 * topRate(current, pairs)) return ladder[k + 1];
    if (k > 0 && demand < 0.55 * topRate(ladder[k - 1], pairs)) return ladder[k - 1];
    return current;
  }

  private setPattern(p: FixedPattern) {
    if (p === this.pattern) return;
    this.pattern = p;
    this.offs = offsets(this.legs, p, this.pairs);
    // Start the new pattern's cycle at its first leg, with no turn owed.
    this.clock = Math.ceil(this.clock);
    this.resetTurns();
  }

  /** Advances the clock and the swings by dt; returns what lifted and what landed. */
  update(dt: number, input: GaitInput, config: GaitConfig): GaitEvent[] {
    const events: GaitEvent[] = [];
    const n = this.legs.length;

    // Auto: choose, and switch only with every foot down.
    // A change of pattern waits until every foot is down; meanwhile no new
    // swing starts, so the feet in the air land and the change can happen.
    const want =
      config.pattern === "auto"
        ? GaitScheduler.autoPattern(this.pattern, input.footSpeed / config.stride, this.pairs)
        : config.pattern;
    this.switching = want !== this.pattern;
    if (this.switching && this.swing.every((s) => s < 0)) {
      this.setPattern(want);
      this.switching = false;
    }

    const window = 1 - this.duty;
    let rate = clamp(input.footSpeed / config.stride, 0, topRate(this.pattern, this.pairs));
    const unsettled = input.errors.some((e, i) => !input.held[i] && e > config.minStep);
    if (unsettled) rate = Math.max(rate, SETTLE_RATE);
    this.rate = rate;
    this.clock += rate * dt;

    // Swings advance with the clock (so a swing fills its window), but never
    // slower than the settle rate (so a foot never hangs when the body stops).
    for (let i = 0; i < n; i++) {
      if (this.swing[i] < 0) continue;
      this.swing[i] += (Math.max(rate, SETTLE_RATE) * dt) / window;
      if (this.swing[i] >= 1) {
        this.swing[i] = -1;
        events.push({ kind: "land", leg: i });
      }
    }

    // A leg's turn comes when its phase wraps past zero; it lapses when its window closes.
    for (let i = 0; i < n; i++) {
      const p = this.phase(i);
      if (p < this.lastPhase[i]) this.due[i] = true;
      if (p >= window) this.due[i] = false;
      this.lastPhase[i] = p;
    }

    // Lifts: a foot left far behind first, then in the order the turns came
    // (the leg furthest into its window first).
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => this.phase(b) - this.phase(a));
    for (const i of order) {
      if (this.switching || input.held[i] || this.swing[i] >= 0) continue;
      const emergency = input.errors[i] > config.emergency;
      if (!this.due[i] && !emergency) continue;
      if (!emergency && input.errors[i] < config.minStep) {
        // Nothing to step for: let this turn pass.
        this.due[i] = false;
        continue;
      }
      if (!this.mayLift(i, input.held)) continue;
      // A swing on its turn starts as far into the swing as the clock is into
      // the window (up to a quarter): steps stay locked to the clock, and a
      // tick's delay here and there cannot add up over the cycle.
      const into = this.phase(i) / window;
      this.swing[i] = this.due[i] && into < 1 ? Math.min(into, 0.25) : 0;
      this.due[i] = false;
      events.push({ kind: "lift", leg: i, emergency: emergency && into >= 1 });
    }
    return events;
  }

  /** Lets a held leg go: it swings from where it was put down to its target. */
  release(i: number) {
    this.swing[i] = 0;
  }
}

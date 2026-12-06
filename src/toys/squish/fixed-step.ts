// A fixed-step clock. The simulation advances in steps of exactly `dt` seconds, however
// long the frames are, and the draw is told how far it is into the next step, so it can
// place things between the last two steps. Written in the data dungeon (DD4); the walker
// and the tyre telemetry reuse it (the netcode lab keeps its own integer clock).
//
//   const clock = new FixedStep(1 / 60);
//   frame(now) { const n = clock.due(now); for (let i = 0; i < n; i++) step(); draw(clock.alpha); }

/** Rounding slack: a frame exactly one step long gives one step, not zero. */
const SLACK = 1e-9;

export class FixedStep {
  /** The step, in seconds. */
  readonly dt: number;
  /** The most steps one frame may run; past it the backlog is dropped. */
  readonly maxSteps: number;
  /** Simulated time owed, in seconds: under one step after `due`. */
  private debt = 0;
  private last = 0;

  constructor(dt: number, maxSteps = 8) {
    this.dt = dt;
    this.maxSteps = maxSteps;
  }

  /**
   * The steps due at a frame drawn at `now` (ms, as requestAnimationFrame gives it). A
   * frame gap counts at most 0.25 s, and at most `maxSteps` steps run: past that the
   * simulation slows down rather than spend every frame catching up.
   */
  due(now: number): number {
    const gap = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    return this.dueAfter(gap);
  }

  /**
   * The steps due after a frame `seconds` long, for a caller that measures its frames
   * itself (a test, a recorded run). The same rules as `due`.
   */
  dueAfter(seconds: number): number {
    this.debt += Math.min(0.25, seconds);
    const n = Math.min(this.maxSteps, Math.floor(this.debt / this.dt + SLACK));
    this.debt = n === this.maxSteps ? 0 : this.debt - n * this.dt;
    return n;
  }

  /** How far the present is between the last step and the next, 0 to 1: the draw's blend. */
  get alpha(): number {
    return Math.max(0, this.debt / this.dt);
  }

  /** The loop stopped (off screen, a hidden tab): the next frame starts afresh. */
  pause() {
    this.last = 0;
    this.debt = 0;
  }
}

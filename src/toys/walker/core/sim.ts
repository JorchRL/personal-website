// The simulation's clock: a fixed step of 1/120 s, decoupled from the frame
// rate. Each frame hands over the real time that passed; whole steps are run
// from the accumulated time (at most a few per frame, so a stalled tab does
// not spiral), and the remainder waits for the next frame. Input is read once
// per step, so a recorded sequence of inputs replays the same walk whatever
// the frame rate was.

import { Steering, type Manual } from "./steering";
import { Walker, type Grab, type WalkerSettings } from "./walker";
import type { Terrain } from "./terrain";

export const STEP = 1 / 120;
/** Most steps per frame: past this the simulation slows down rather than freezing the page. */
const MAX_STEPS = 6;

export type Input = { manual: Manual | null; grab: Grab };

export const NO_INPUT: Input = { manual: null, grab: null };

export class Sim {
  walker: Walker;
  steering: Steering;
  /** Steps run since the start. */
  tick = 0;
  private acc = 0;

  constructor(
    readonly terrain: Terrain,
    settings: WalkerSettings,
    readonly seed: number,
    start = { x: 0, z: 0, yaw: 0.6 },
  ) {
    this.walker = new Walker(terrain, settings, start);
    this.steering = new Steering(seed);
  }

  /** One fixed step. */
  step(input: Input) {
    const cmd = input.grab?.kind === "body" ? { speed: 0, turn: 0 } : this.steering.command(this.walker, input.manual, STEP);
    this.walker.step(STEP, cmd, input.grab);
    this.tick++;
  }

  /** Runs the steps a frame of `seconds` owes; returns how many ran. `after` runs after each step. */
  advance(seconds: number, input: Input, after?: () => void) {
    this.acc += Math.min(seconds, 0.25);
    let n = 0;
    while (this.acc >= STEP && n < MAX_STEPS) {
      this.step(input);
      after?.();
      this.acc -= STEP;
      n++;
    }
    if (n === MAX_STEPS) this.acc = Math.min(this.acc, STEP);
    return n;
  }

  /** How far into the next step the clock is (0–1), for drawing between steps. */
  get alpha() {
    return this.acc / STEP;
  }
}

/** A fingerprint of the walker's state: equal fingerprints, equal walks (to float precision). */
export function fingerprint(w: Walker): string {
  const b = w.body;
  const nums = [b.pos.x, b.pos.y, b.pos.z, b.yaw, b.pitch, b.roll, w.gait.clock];
  for (const f of w.feet) nums.push(f.pos.x, f.pos.y, f.pos.z, f.contact ? 1 : 0, ...f.pose.angles);
  for (const p of w.tail.points) nums.push(p.x, p.y, p.z);
  return nums.map((n) => n.toPrecision(12)).join(",");
}

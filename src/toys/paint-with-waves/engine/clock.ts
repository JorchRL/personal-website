// Copied from the toys project (src/toys/paint-with-waves/clock.ts) by its tools/sync-site.mjs: change it there.
// The simulation's own clock: it turns the time between frames into a whole
// number of steps, at a fixed rate whatever the frame rate. A screen at 120
// frames a second and one at 60 show the waves at the same speed. A fraction
// of a step left over is carried to the next frame; a backlog past `cap` (a
// long stall, a tab coming back) is dropped, so the toy never tries to catch
// up all at once.

export interface Clock {
  readonly rate: number; // steps a second
  readonly cap: number; // most steps in one frame
  owed: number; // steps due and not yet run, a fraction carried
}

export function createClock(rate: number, cap: number): Clock {
  return { rate, cap, owed: 0 };
}

/** The steps to run for a frame `seconds` after the last one. */
export function tick(clock: Clock, seconds: number): number {
  clock.owed += Math.max(0, seconds) * clock.rate;
  const steps = Math.min(Math.floor(clock.owed), clock.cap);
  clock.owed -= steps;
  if (clock.owed >= 1) clock.owed %= 1; // past the cap: drop the backlog
  return steps;
}

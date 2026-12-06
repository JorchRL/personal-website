import { describe, expect, it } from "vitest";
import { FixedStep } from "@/toys/squish/fixed-step";

/** Steps run over one second of frames at `hz`, after a first frame that only starts the clock. */
function stepsInASecond(hz: number) {
  const clock = new FixedStep(1 / 60, 8);
  clock.due(1000);
  let steps = 0;
  for (let f = 1; f <= hz; f++) steps += clock.due(1000 + (f * 1000) / hz);
  return steps;
}

describe("a fixed step", () => {
  it("runs 60 steps a second at any frame rate", () => {
    for (const hz of [30, 60, 75, 120, 144]) expect(stepsInASecond(hz)).toBe(60);
  });

  it("gives exactly one step to every frame of a 60 Hz screen", () => {
    const clock = new FixedStep(1 / 60, 8);
    clock.due(1000);
    for (let f = 1; f <= 600; f++) expect(clock.due(1000 + (f * 1000) / 60)).toBe(1);
  });

  it("keeps the blend between 0 and 1", () => {
    const clock = new FixedStep(1 / 60, 8);
    clock.due(1000);
    for (let f = 1; f <= 500; f++) {
      clock.due(1000 + f * 7.3);
      expect(clock.alpha).toBeGreaterThanOrEqual(0);
      expect(clock.alpha).toBeLessThan(1);
    }
  });

  it("drops the backlog after a long frame, past its most steps", () => {
    const clock = new FixedStep(1 / 60, 6);
    clock.due(1000);
    // 200 ms owes 12 steps: six run, the rest is forgotten
    expect(clock.due(1200)).toBe(6);
    expect(clock.alpha).toBe(0);
    expect(clock.due(1200 + 1000 / 60)).toBe(1);
  });
});

describe("a fixed step fed frame lengths", () => {
  it("counts the same steps from frame lengths as from timestamps", () => {
    const byTime = new FixedStep(1 / 120, 6);
    const byLength = new FixedStep(1 / 120, 6);
    byTime.due(1000);
    let now = 1000;
    for (let f = 1; f <= 500; f++) {
      const gap = 4 + ((f * 37) % 41);
      now += gap;
      expect(byLength.dueAfter(gap / 1000)).toBe(byTime.due(now));
    }
  });
});

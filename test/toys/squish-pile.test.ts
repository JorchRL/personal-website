import { describe, expect, it } from "vitest";
import { resample, type Point } from "@/toys/squish/letters";
import { Pile } from "@/toys/squish/pile";
import { SHAPE, STRETCH, type Params } from "@/toys/squish/sim";

describe("letters as chains", () => {
  it("resamples a path at even gaps, both ends included", () => {
    // an L of two sides, 1 and 2 long: seven points, half a unit apart along the path
    const path: Point[] = [[0, 0], [1, 0], [1, 2]];
    const points = resample(path, 0.5);
    expect(points).toHaveLength(7);
    expect(points[0]).toEqual([0, 0]);
    expect(points[2]).toEqual([1, 0]);
    expect(points[3]).toEqual([1, 0.5]);
    expect(points[6]).toEqual([1, 2]);
  });

  it("builds five letters from seven strokes", () => {
    const { world, strokes } = new Pile();
    expect(world.ranges).toHaveLength(5);
    expect(strokes).toHaveLength(7);
    expect(strokes.reduce((sum, s) => sum + s.count, 0)).toBe(164);
  });

  it("spaces neighbours on a stroke close to 0.6 radii apart", () => {
    const { world, strokes } = new Pile();
    const gap = world.p.radius * world.p.spacing;
    for (const s of strokes) {
      for (let k = 0; k + 1 < s.count; k++) {
        // a chord across an arc is a little shorter than the arc
        expect(world.distance(s.start + k, s.start + k + 1)).toBeGreaterThan(gap * 0.9);
        expect(world.distance(s.start + k, s.start + k + 1)).toBeLessThan(gap * 1.1);
      }
    }
  });

  it("links each chain, and welds the R's three strokes together", () => {
    const { world } = new Pile();
    const stretch = world.linkKind.filter((kind) => kind === STRETCH).length;
    // 164 particles in 7 chains are 157 links, and the R's stroke ends add 4 welds
    expect(stretch).toBe(157 + 4);
  });
});

/** A pile with only the S in play: the other four parked high up, where nothing can move them. */
function onlyS(params: Partial<Params>, at: { roll: number; tip: number }) {
  const pile = new Pile(params), world = pile.world;
  for (let li = 0; li < 4; li++) {
    pile.place(li, { roll: 0, tip: 0, yaw: 0, x: 0, y: 100 + li * 10, z: 0 });
    for (let i = world.ranges[li][0]; i < world.ranges[li][1]; i++) world.w[i] = 0;
  }
  pile.place(4, { ...at, yaw: 0, x: 0, y: 3, z: 0 });
  return pile;
}

/** The S, upright, hung from its highest particle and left for five seconds. */
function hungS(params: Partial<Params> = {}) {
  const world = onlyS(params, { roll: 0.5, tip: 0 }).world;
  const [first, end] = world.ranges[4];
  let top = first;
  for (let i = first; i < end; i++) if (world.pos[i * 3 + 1] > world.pos[top * 3 + 1]) top = i;
  world.w[top] = 0;
  for (let frame = 0; frame < 300; frame++) world.step();
  return world;
}

/**
 * The S on its back, held by one end for half a second, as gravity bends it. Returns
 * how far its particles leave the plane through its two ends and its middle, in radii.
 */
function droop(params: Partial<Params>): number {
  const pile = onlyS(params, { roll: 0, tip: -Math.PI / 2 }), world = pile.world;
  const s = pile.strokes.find((stroke) => stroke.letter === 4)!;
  const a = s.start, m = s.start + (s.count >> 1), b = s.start + s.count - 1;
  world.w[a] = 0;
  const at = (i: number) => [world.pos[i * 3], world.pos[i * 3 + 1], world.pos[i * 3 + 2]];
  let worst = 0;
  for (let frame = 0; frame < 30; frame++) {
    world.step();
    const A = at(a), u = at(m).map((v, k) => v - A[k]), v = at(b).map((x, k) => x - A[k]);
    // the plane's normal: square to both of the vectors from one end to the other two
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(n[0], n[1], n[2]);
    for (let i = s.start; i < s.start + s.count; i++) {
      const q = at(i);
      worst = Math.max(worst, Math.abs((q[0] - A[0]) * n[0] + (q[1] - A[1]) * n[1] + (q[2] - A[2]) * n[2]) / length);
    }
  }
  return worst / world.p.radius;
}

describe("a letter that keeps its shape", () => {
  it("links every pair of a letter's particles, one way or another", () => {
    const { world } = new Pile();
    let pairs = 0;
    for (const [first, end] of world.ranges) pairs += ((end - first) * (end - first - 1)) / 2;
    // every pair once, and the four welds on top of their pairs' shape links
    expect(world.linkI.length).toBe(pairs + 4);
  });

  it("hangs from one particle within a few percent of its rest shape", () => {
    expect(hungS().strain(SHAPE)).toBeLessThan(0.03);
  });

  it("is a rope without its shape links", () => {
    expect(hungS({ shapeCompliance: 1e3, helpers: false }).strain(SHAPE)).toBeGreaterThan(1);
  });

  it("bends out of its plane less with the two helpers", () => {
    const withHelpers = droop({}), without = droop({ helpers: false });
    console.log(`out of plane: ${withHelpers.toFixed(2)} radii with helpers, ${without.toFixed(2)} without`);
    expect(withHelpers).toBeLessThan(without * 0.7);
  });
});

describe("the drop", () => {
  it("starts the same pile from the same seed, and another from another", () => {
    const a = new Pile(), b = new Pile(), c = new Pile();
    a.drop(7);
    b.drop(7);
    c.drop(8);
    expect(b.world.pos).toEqual(a.world.pos);
    expect(c.world.pos).not.toEqual(a.world.pos);
  });

  it("lays the line-up flat, in reading order", () => {
    const pile = new Pile(), world = pile.world;
    pile.drop(1, true);
    const middle = (li: number) => {
      const [first, end] = world.ranges[li];
      let x = 0;
      for (let i = first; i < end; i++) x += world.pos[i * 3] / (end - first);
      return x;
    };
    for (let li = 0; li + 1 < 5; li++) expect(middle(li)).toBeLessThan(middle(li + 1));
    // flat: every stroke particle at the same height
    for (const s of pile.strokes) expect(world.pos[s.start * 3 + 1]).toBeCloseTo(0.5, 9);
  });

  it("lands every letter on the floor, no deeper than its skin", () => {
    const pile = new Pile(), world = pile.world;
    pile.drop(1);
    let lowest = Infinity;
    for (let frame = 0; frame < 600; frame++) {
      world.step();
      for (const s of pile.strokes) {
        for (let i = s.start; i < s.start + s.count; i++) lowest = Math.min(lowest, world.pos[i * 3 + 1]);
      }
    }
    expect(lowest).toBeGreaterThan(world.p.radius * (1 - world.p.skin) - 1e-6);
    expect(lowest).toBeLessThan(world.p.radius);
  });
});

/** A pile dropped and run for `seconds`. Returns it with the worst overlap seen on the way. */
function settled(seed: number, seconds = 20, params: Partial<Params> = {}) {
  const pile = new Pile(params), world = pile.world;
  pile.drop(seed);
  let worst = 0, asleepAt = Infinity;
  for (let frame = 0; frame < seconds * 60; frame++) {
    world.step();
    if (frame % 20 === 0) worst = Math.max(worst, world.overlap());
    if (world.resting) asleepAt = Math.min(asleepAt, frame / 60);
  }
  return { pile, world, worst, asleepAt };
}

describe("the pile", () => {
  it("keeps two letters from passing through each other", () => {
    const { world, worst } = settled(1);
    // the soft skin may be squeezed flat for a moment, and a little more, but no deeper
    expect(worst).toBeLessThan(world.p.skin + 0.08);
    // at rest, letters sit a little way into each other's skin
    expect(world.overlap()).toBeGreaterThan(0.02);
    expect(world.overlap()).toBeLessThan(world.p.skin);
  }, 20_000);

  it("comes to rest, every letter asleep, within 20 seconds", () => {
    for (const seed of [1, 2, 3, 4]) {
      const { world, asleepAt } = settled(seed);
      expect(world.resting).toBe(true);
      expect(world.kinetic()).toBe(0);
      expect(asleepAt).toBeLessThan(20);
    }
  }, 30_000);

  it("gives the same pile for the same seed, to the last digit", () => {
    const a = settled(5, 10).world, b = settled(5, 10).world, c = settled(6, 10).world;
    expect(b.checksum()).toBe(a.checksum());
    expect(c.checksum()).not.toBe(a.checksum());
  }, 20_000);

  it("wakes a sleeping letter when a moving one lands on it", () => {
    const { pile, world } = settled(1);
    // lift the J and let it fall back on the pile
    pile.place(0, { roll: 0, tip: -Math.PI / 2, yaw: 0, x: 0, y: 4, z: 0 });
    expect(world.asleep[0]).toBe(false);
    let woken = 0;
    for (let frame = 0; frame < 120; frame++) {
      world.step();
      woken = Math.max(woken, world.asleep.filter((asleep) => !asleep).length);
    }
    expect(woken).toBeGreaterThan(1);
  }, 20_000);

  // VITE_LONG=1 pnpm test squish-pile: forty piles, about half a minute
  it.skipIf(!process.env.VITE_LONG)("settles forty different piles", () => {
    const late: string[] = [];
    let slowest = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { world, worst, asleepAt } = settled(seed);
      if (!world.resting || worst > 0.4) late.push(`seed ${seed}: overlap ${worst.toFixed(2)}, asleep ${world.resting}`);
      slowest = Math.max(slowest, asleepAt);
    }
    console.log(`forty piles: the slowest was asleep after ${slowest.toFixed(1)} s`);
    expect(late).toEqual([]);
  }, 120_000);
});

describe("the grab", () => {
  it("picks the first particle a ray meets", () => {
    const pile = new Pile(), world = pile.world;
    pile.drop(1, true);
    // straight down on particle 10 of the line-up: nothing else is under the ray
    const [x, y, z] = [world.pos[30], world.pos[31], world.pos[32]];
    expect(world.pick([x, y + 50, z], [0, -1, 0], world.p.radius)).toBe(10);
    // and a ray that points away from everything hits nothing
    expect(world.pick([x, y + 50, z], [0, 1, 0], world.p.radius)).toBe(-1);
  });

  it("holds a letter in the air by one particle", () => {
    const { pile, world } = settled(1, 10);
    const i = pile.strokes[0].start;
    world.grab(i, 0, 3, 0);
    for (let frame = 0; frame < 240; frame++) world.step();
    // the particle hangs a little under the target, and the letter never falls asleep
    expect(world.pos[i * 3 + 1]).toBeGreaterThan(2.5);
    expect(world.pos[i * 3 + 1]).toBeLessThan(3);
    expect(world.asleep[0]).toBe(false);
  }, 20_000);

  it("survives a violent yank, and the letter comes back to its shape", () => {
    const { pile, world } = settled(1, 10);
    const victim = pile.strokes[1].start + 3;
    world.grab(victim, 0, 2, 0);
    let fastest = 0, worst = 0;
    // three seconds of whipping the R about, far faster than a hand would
    for (let frame = 0; frame < 180; frame++) {
      const t = frame / 60;
      world.moveGrab(3 * Math.sin(t * 9), 2.5 + 2.4 * Math.sin(t * 13), 3 * Math.cos(t * 7));
      world.step();
      for (const v of world.vel) fastest = Math.max(fastest, Math.abs(v));
      worst = Math.max(worst, world.overlap());
    }
    world.release();
    for (let frame = 0; frame < 720; frame++) world.step();
    console.log(
      `yank: top speed ${fastest.toFixed(0)}, worst overlap ${(worst * 100).toFixed(0)} %, ` +
        `shape strain twelve seconds after ${(world.strain(SHAPE) * 100).toFixed(1)} %`,
    );
    expect(world.pos.every(Number.isFinite)).toBe(true);
    expect(fastest).toBeLessThan(200);
    expect(worst).toBeLessThan(0.6);
    expect(world.resting).toBe(true);
    expect(world.strain(SHAPE)).toBeLessThan(0.15);
  }, 30_000);
});


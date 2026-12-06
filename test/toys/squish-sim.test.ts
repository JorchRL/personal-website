import { describe, expect, it } from "vitest";
import { World } from "@/toys/squish/sim";

/**
 * A weight of mass `m` on one link of compliance `alpha`, under a particle nothing can
 * move, run for ten seconds with the air thick enough to still it. Returns the stretch.
 */
function hang(m: number, alpha: number, substeps = 8): number {
  const world = new World({ substeps, damping: 8 });
  const top = world.addParticle(0, 6, 0, 0);
  const weight = world.addParticle(0, 5, 0, 1 / m);
  world.addLink(top, weight, alpha);
  for (let frame = 0; frame < 600; frame++) world.step();
  return world.distance(top, weight) - 1;
}

describe("one link", () => {
  it("splits a rigid link's error in half between equal masses", () => {
    const world = new World({ gravity: 0, substeps: 1, damping: 0 });
    const a = world.addParticle(0, 5, 0), b = world.addParticle(1, 5, 0);
    world.addLink(a, b, 0);
    world.pos[b * 3] = 1.5; // pull b half a unit too far
    world.step();
    expect(world.pos[a * 3]).toBeCloseTo(0.25, 12);
    expect(world.pos[b * 3]).toBeCloseTo(1.25, 12);
  });

  it("moves the lighter particle further, by the ratio of the inverse masses", () => {
    const world = new World({ gravity: 0, substeps: 1, damping: 0 });
    const heavy = world.addParticle(0, 5, 0, 1), light = world.addParticle(1, 5, 0, 3);
    world.addLink(heavy, light, 0);
    world.pos[light * 3] = 1.4;
    world.step();
    expect(world.pos[heavy * 3]).toBeCloseTo(0.1, 12);
    expect(world.pos[light * 3]).toBeCloseTo(1.1, 12);
  });

  it("turns what a particle moved into its velocity", () => {
    const world = new World({ gravity: 0, substeps: 1, damping: 0 });
    const a = world.addParticle(0, 5, 0), b = world.addParticle(1, 5, 0);
    world.addLink(a, b, 0);
    world.pos[b * 3] = 1.5;
    world.step();
    // a moved 0.25 in one step of 1/60 s
    expect(world.vel[a * 3]).toBeCloseTo(0.25 * 60, 9);
  });

  it("holds a weight on a rigid link without stretching", () => {
    expect(Math.abs(hang(2, 0))).toBeLessThan(1e-9);
  });

  it("stretches by m g α under a hanging weight: the table worked by hand", () => {
    // g is 14. Rows: mass, compliance, stretch
    for (const [m, alpha, stretch] of [
      [1, 1e-3, 0.014],
      [2, 1e-3, 0.028],
      [5, 1e-3, 0.07],
      [2, 1e-2, 0.28],
    ]) {
      expect(hang(m, alpha)).toBeCloseTo(stretch, 6);
    }
  });

  it("stretches the same whatever the size of the step", () => {
    for (const substeps of [1, 2, 8, 32]) expect(hang(2, 1e-3, substeps)).toBeCloseTo(0.028, 6);
  });
});

/**
 * A chain of 30 particles on rigid links, 0.144 apart, hung from its first and left to
 * come to rest. Returns the top link's stretch as a share of its length.
 */
function hungChain(substeps: number): number {
  const world = new World({ substeps, damping: 6 });
  for (let i = 0; i < 30; i++) {
    world.addParticle(0, 9 - i * 0.144, 0, i === 0 ? 0 : 1);
    if (i > 0) world.addLink(i - 1, i, 0);
  }
  for (let frame = 0; frame < 1200; frame++) world.step();
  return world.distance(0, 1) / 0.144 - 1;
}

describe("many small steps", () => {
  it("stretches a hanging chain's top link by about 29 g h²: the table worked by hand", () => {
    const rows: Record<string, string>[] = [];
    for (const substeps of [1, 2, 4, 8, 16]) {
      const h = 1 / 60 / substeps;
      const predicted = (29 * 14 * h * h) / 0.144;
      const measured = hungChain(substeps);
      rows.push({ substeps: String(substeps), predicted: `${(predicted * 100).toFixed(2)} %`, measured: `${(measured * 100).toFixed(2)} %` });
      // one pass is not the exact answer, so allow a tenth either way
      expect(measured / predicted).toBeGreaterThan(0.9);
      expect(measured / predicted).toBeLessThan(1.1);
    }
    console.table(rows);
  });

  it("quarters the error when the step is halved", () => {
    expect(hungChain(4) / hungChain(8)).toBeCloseTo(4, 1);
  });
});

/** One free particle on the floor, placed at the height where the floor holds it still. */
function resting() {
  const world = new World();
  world.addParticle(0, world.p.radius - world.p.gravity * world.p.floorCompliance, 0);
  return world;
}

describe("the floor", () => {
  it("holds a dropped particle up inside its soft skin, sunk by g α", () => {
    const world = new World({ damping: 8 });
    world.addParticle(0, 0.5, 0);
    for (let frame = 0; frame < 180; frame++) world.step();
    expect(world.p.radius - world.pos[1]).toBeCloseTo(world.p.gravity * world.p.floorCompliance, 5);
    expect(world.kinetic()).toBeLessThan(1e-9);
  });

  it("stops a slide after about v² / (2 μ g)", () => {
    const world = resting();
    world.vel[0] = 2;
    for (let frame = 0; frame < 120; frame++) world.step();
    const expected = (2 * 2) / (2 * world.p.friction * world.p.gravity);
    expect(world.vel[0]).toBe(0);
    expect(world.pos[0] / expected).toBeGreaterThan(0.9);
    expect(world.pos[0] / expected).toBeLessThan(1.05);
  });

  it("does not let a nudge inside the static cone move it at all", () => {
    const world = resting();
    // one substep's lift is about g h², so the cone is staticFriction × g × h wide in speed
    const h = world.p.dt / world.p.substeps;
    world.vel[0] = 0.8 * world.p.staticFriction * world.p.gravity * h;
    world.step();
    expect(world.pos[0]).toBe(0);
  });

  it("keeps everything inside the wall", () => {
    const world = resting();
    world.vel[0] = 400;
    for (let frame = 0; frame < 60; frame++) world.step();
    expect(Math.hypot(world.pos[0], world.pos[2])).toBeLessThanOrEqual(world.p.wallRadius - world.p.radius + 1e-9);
  });
});


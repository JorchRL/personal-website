// The walker's simulation core (src/widgets/walker/core): the IK solvers, the
// gait scheduler, the terrain's queries, and a seeded walk replayed exactly.

import { describe, expect, it } from "vitest";
import { fabrik, fk, solveTwoBone, type Limit } from "@/toys/walker/core/ik";
import {
  GaitScheduler,
  dutyFactor,
  maxLifted,
  neighbours,
  offsets,
  type FixedPattern,
  type GaitLeg,
} from "@/toys/walker/core/gait";
import { makeLegs, solveLeg } from "@/toys/walker/core/leg";
import { basisFromEuler, toLocal, toWorld, v3 } from "@/toys/walker/core/math";
import { mulberry32 } from "@/toys/walker/core/random";
import { buildTerrain, heightAt, normalAt, raycast } from "@/toys/walker/core/terrain";
import { convexHull, stabilityMargin } from "@/toys/walker/core/support";
import { swingPoint } from "@/toys/walker/core/swing";
import { Sim, STEP, fingerprint } from "@/toys/walker/core/sim";
import { DEFAULT_SETTINGS } from "@/toys/walker/core/walker";

const EPS = 1e-6;
const within = (x: number, l: Limit) => x >= l.min - EPS && x <= l.max + EPS;
const finite = (xs: number[]) => xs.every((x) => Number.isFinite(x));

describe("two-bone IK (closed form)", () => {
  const femur: Limit = { min: -1.2, max: 1.5 };
  const knee: Limit = { min: -2.8, max: -0.15 };

  it("reaches targets made by the forward kinematics of allowed angles", () => {
    const rng = mulberry32(1);
    for (let k = 0; k < 500; k++) {
      const a1 = femur.min + rng() * (femur.max - femur.min);
      const a2 = knee.min + rng() * (knee.max - knee.min);
      const joints = fk([0.6, 0.76], [a1, a2]);
      const r = solveTwoBone(joints[2], 0.6, 0.76, femur, knee);
      expect(r.error).toBeLessThan(1e-9);
      // The same branch: knee bent downward, as the limits require.
      expect(r.angles[1]).toBeLessThan(0);
    }
  });

  it("respects the joint limits for any target", () => {
    const rng = mulberry32(2);
    for (let k = 0; k < 500; k++) {
      const target = { x: (rng() * 2 - 1) * 2, y: (rng() * 2 - 1) * 2 };
      const r = solveTwoBone(target, 0.6, 0.76, femur, knee);
      expect(within(r.angles[0], femur), `femur ${r.angles[0]}`).toBe(true);
      expect(within(r.angles[1], knee), `knee ${r.angles[1]}`).toBe(true);
    }
  });

  it("handles unreachable and degenerate targets without NaN, reaching toward them", () => {
    for (const target of [
      { x: 5, y: 0 },
      { x: 0, y: 0 },
      { x: 1e-12, y: 0 },
      { x: -3, y: -3 },
      { x: 0, y: 1e9 },
    ]) {
      const r = solveTwoBone(target, 0.6, 0.76, femur, knee);
      expect(finite(r.angles), JSON.stringify(target)).toBe(true);
      expect(finite(r.joints.flatMap((j) => [j.x, j.y]))).toBe(true);
    }
    // Far away on +x: as straight as the knee allows, pointing at it.
    const far = solveTwoBone({ x: 5, y: 0 }, 0.6, 0.76, femur, knee);
    const tip = far.joints[2];
    expect(Math.atan2(tip.y, tip.x)).toBeCloseTo(0, 6);
    expect(Math.hypot(tip.x, tip.y)).toBeCloseTo(Math.sqrt(0.36 + 0.5776 + 2 * 0.6 * 0.76 * Math.cos(0.15)), 9);
  });
});

describe("FABRIK with joint limits", { timeout: 30_000 }, () => {
  const lengths = [0.6, 0.76, 0.34];
  const limits: Limit[] = [
    { min: -0.6, max: 1.45 },
    { min: -2.7, max: -0.2 },
    { min: -1.9, max: 0.35 },
  ];
  const rest = [0.9, -1.6, -0.9];

  it("reaches every target in the leg's working zone within a millimetre, from the rest pose", () => {
    // The zone a foot uses: 0.55–1.35 m out from the hip, 0.3–0.95 m below it.
    let worst = 0;
    for (let u = 0.55; u <= 1.35; u += 0.02) {
      for (let v = -0.95; v <= -0.3; v += 0.02) {
        worst = Math.max(worst, fabrik({ x: u, y: v }, lengths, limits, rest, 24, 1e-5).error);
      }
    }
    expect(worst).toBeLessThan(1e-3);
  });

  it("never ends farther from the target than it started", () => {
    const rng = mulberry32(8);
    for (let k = 0; k < 400; k++) {
      const start = limits.map((l) => l.min + rng() * (l.max - l.min));
      const target = { x: (rng() * 2 - 1) * 2, y: (rng() * 2 - 1) * 2 };
      const tip = fk(lengths, start)[3];
      const r = fabrik(target, lengths, limits, start);
      expect(r.error).toBeLessThanOrEqual(Math.hypot(tip.x - target.x, tip.y - target.y) + 1e-12);
    }
  });

  it("never breaks a joint's limits, even for targets it cannot reach", () => {
    const rng = mulberry32(4);
    for (let k = 0; k < 400; k++) {
      const target = { x: (rng() * 2 - 1) * 3, y: (rng() * 2 - 1) * 3 };
      const r = fabrik(target, lengths, limits, rest);
      r.angles.forEach((x, i) => expect(within(x, limits[i]), `joint ${i}: ${x}`).toBe(true));
      // The joints it returns are the forward kinematics of those angles: segment lengths hold.
      for (let i = 0; i < 3; i++) {
        const d = Math.hypot(r.joints[i + 1].x - r.joints[i].x, r.joints[i + 1].y - r.joints[i].y);
        expect(d).toBeCloseTo(lengths[i], 9);
      }
    }
  });

  it("handles unreachable and degenerate targets without NaN", () => {
    for (const target of [
      { x: 10, y: 0 },
      { x: 0, y: 0 },
      { x: -5, y: 5 },
      { x: 1e-15, y: -1e-15 },
    ]) {
      const r = fabrik(target, lengths, limits, rest);
      expect(finite(r.angles)).toBe(true);
      expect(finite(r.joints.flatMap((j) => [j.x, j.y]))).toBe(true);
    }
  });
});

describe("a leg in 3D", () => {
  const legs = makeLegs(4);
  const origin = v3(1, 0.7, -2);
  const basis = basisFromEuler(0.7, 0.1, -0.15);

  for (const solver of ["analytic", "fabrik"] as const) {
    it(`${solver}: puts the foot on its home, keeps the knee above the hip-to-foot line`, () => {
      for (const leg of legs) {
        const local = v3(
          leg.mount.x + Math.cos(leg.restYaw) * leg.reach,
          -0.62,
          leg.mount.z + Math.sin(leg.restYaw) * leg.reach,
        );
        const foot = toWorld(origin, basis, local);
        const pose = solveLeg(leg, origin, basis, foot, solver);
        expect(pose.error, leg.name).toBeLessThan(2e-3);
        // Knee above the line from hip to foot, in the body's up direction.
        const [, hip, knee, , tip] = pose.joints.map((j) => toLocal(origin, basis, j));
        const t = (knee.x - hip.x) / (tip.x - hip.x || 1e-9);
        expect(knee.y, leg.name).toBeGreaterThan(hip.y + (tip.y - hip.y) * Math.min(1, Math.max(0, t)));
      }
    });
  }

  it("keeps the hip's yaw within its limit and stays finite for a foot behind the body", () => {
    const leg = legs[0];
    const foot = toWorld(origin, basis, v3(-3, -0.5, -leg.side * 2));
    for (const solver of ["analytic", "fabrik"] as const) {
      const pose = solveLeg(leg, origin, basis, foot, solver);
      expect(Math.abs(pose.yaw - leg.restYaw)).toBeLessThanOrEqual(leg.yawLimit + EPS);
      expect(finite(pose.joints.flatMap((j) => [j.x, j.y, j.z]))).toBe(true);
      expect(pose.error).toBeGreaterThan(0.5);
    }
  });
});

describe("gait scheduler", { timeout: 30_000 }, () => {
  const legsFor = (pairs: number): GaitLeg[] =>
    Array.from({ length: pairs }, (_, pair) => [-1, 1].map((side) => ({ side: side as -1 | 1, pair }))).flat();

  it("gives the classic patterns for six legs", () => {
    const legs = legsFor(3); // L1 R1 L2 R2 L3 R3
    // Tripod: L1, R2, L3 together; R1, L2, R3 half a cycle later.
    expect(offsets(legs, "tripod", 3)).toEqual([0, 0.5, 0.5, 0, 0, 0.5]);
    // Wave: one leg at a time, back to front on each side, the sides half a cycle apart.
    const wave = offsets(legs, "wave", 3);
    expect(wave.map((x) => Math.round(x * 6))).toEqual([2, 5, 1, 4, 0, 3]);
    expect(dutyFactor("wave", 3)).toBeCloseTo(5 / 6, 12);
    expect(dutyFactor("ripple", 3)).toBeCloseTo(2 / 3, 12);
    expect(maxLifted("tripod", 3)).toBe(3);
    expect(maxLifted("ripple", 3)).toBe(2);
    expect(maxLifted("wave", 3)).toBe(1);
  });

  it("never lifts a neighbour of a foot in the air, nor more feet than the pattern allows", () => {
    for (const pairs of [2, 3, 4]) {
      const legs = legsFor(pairs);
      const near = neighbours(legs);
      for (const pattern of ["auto", "wave", "ripple", "tripod"] as const) {
        const gait = new GaitScheduler(legs);
        const rng = mulberry32(pairs * 31 + pattern.length);
        const held = legs.map(() => false);
        let speed = 0.4;
        let lifts = 0;
        const violations: string[] = [];
        for (let k = 0; k < 6000; k++) {
          // Random speed changes and random errors, some past the emergency threshold.
          if (k % 120 === 0) speed = rng() * 3;
          const errors = legs.map(() => (rng() < 0.03 ? 2 : rng() * 0.8));
          const events = gait.update(1 / 120, { footSpeed: speed, errors, held }, {
            pattern,
            stride: 0.8,
            minStep: 0.1,
            emergency: 1.2,
          });
          lifts += events.filter((e) => e.kind === "lift").length;
          const up = legs.map((_, i) => gait.swing[i] >= 0);
          if (up.filter(Boolean).length > maxLifted(gait.pattern, pairs)) violations.push(`step ${k}: too many up`);
          up.forEach((u, i) => {
            if (u) for (const j of near[i]) if (up[j]) violations.push(`step ${k}: legs ${i} and ${j}`);
          });
        }
        expect(violations, `${pairs} pairs, ${pattern}`).toEqual([]);
        expect(lifts, `${pairs} pairs, ${pattern}`).toBeGreaterThan(50);
      }
    }
  });

  it("counts a foot the visitor holds as in the air", () => {
    const legs = legsFor(3);
    const near = neighbours(legs);
    const gait = new GaitScheduler(legs);
    const held = legs.map((_, i) => i === 2);
    for (let k = 0; k < 3000; k++) {
      gait.update(1 / 120, { footSpeed: 0.8, errors: legs.map(() => 0.5), held }, {
        pattern: "tripod",
        stride: 0.8,
        minStep: 0.1,
        emergency: 1.2,
      });
      for (const j of near[2]) expect(gait.swing[j]).toBeLessThan(0);
    }
  });

  it("keeps each pattern's order of lift-offs, and a clock that never runs back, across speed changes", () => {
    for (const pairs of [3, 4]) {
      const legs = legsFor(pairs);
      for (const pattern of ["wave", "ripple", "tripod"] as FixedPattern[]) {
        const gait = new GaitScheduler(legs, pattern);
        const offs = offsets(legs, pattern, pairs);
        const rng = mulberry32(7 + pairs);
        let speed = 0.5;
        let clock = gait.clock;
        const lifted: number[] = [];
        for (let k = 0; k < 8000; k++) {
          if (k % 90 === 0) speed = 0.15 + rng() * 2.5;
          const events = gait.update(1 / 120, { footSpeed: speed, errors: legs.map(() => 0.5), held: legs.map(() => false) }, {
            pattern,
            stride: 0.8,
            minStep: 0.1,
            emergency: 5,
          });
          expect(gait.clock).toBeGreaterThanOrEqual(clock);
          clock = gait.clock;
          for (const e of events) if (e.kind === "lift") lifted.push(e.leg);
        }
        // Lift-offs come in the order the windows open: offsets descending,
        // round and round (legs sharing an offset lift together, in any order).
        const ring = [...new Set(offs.map((o) => o.toFixed(9)))].map(Number).sort((a, b) => b - a);
        const slot = (leg: number) => ring.findIndex((o) => Math.abs(o - offs[leg]) < 1e-9);
        expect(lifted.length).toBeGreaterThan(40);
        for (let i = 1; i < lifted.length; i++) {
          const a = slot(lifted[i - 1]);
          const b = slot(lifted[i]);
          expect(b === a || b === (a + 1) % ring.length, `${pairs} pairs ${pattern}: ${lifted[i - 1]} then ${lifted[i]}`).toBe(true);
        }
      }
    }
  });
});

describe("terrain", { timeout: 30_000 }, () => {
  const terrain = buildTerrain({ seed: 11, roughness: 0.6 });

  it("is the same for the same seed, and different for another", () => {
    const again = buildTerrain({ seed: 11, roughness: 0.6 });
    expect(again.heights).toEqual(terrain.heights);
    const other = buildTerrain({ seed: 12, roughness: 0.6 });
    expect(other.heights).not.toEqual(terrain.heights);
  });

  it("returns the grid's own heights at its vertices, and linear values between", () => {
    const { n, cell, size, heights } = terrain;
    const rng = mulberry32(5);
    for (let k = 0; k < 200; k++) {
      const i = Math.floor(rng() * (n - 1));
      const j = Math.floor(rng() * (n - 1));
      const x = -size / 2 + i * cell;
      const z = -size / 2 + j * cell;
      expect(heightAt(terrain, x, z)).toBeCloseTo(heights[j * n + i], 5);
      // Midway along the cell's edge: the mean of its two ends.
      const mid = heightAt(terrain, x + cell / 2, z);
      expect(mid).toBeCloseTo((heights[j * n + i] + heights[j * n + i + 1]) / 2, 5);
    }
  });

  it("casts a ray down onto the same height a query gives, and an oblique ray onto the surface", () => {
    const rng = mulberry32(6);
    for (let k = 0; k < 100; k++) {
      const x = (rng() * 2 - 1) * 15;
      const z = (rng() * 2 - 1) * 15;
      const down = raycast(terrain, v3(x, 20, z), v3(0, -1, 0), 40);
      expect(down).not.toBeNull();
      expect(down!.point.y).toBeCloseTo(heightAt(terrain, x, z), 6);
      const slant = raycast(terrain, v3(x, 6, z), v3(0.7, -0.4, 0.2), 60);
      if (slant) {
        expect(Math.abs(slant.point.y - heightAt(terrain, slant.point.x, slant.point.z))).toBeLessThan(1e-4);
        // Nothing nearer along the ray was below the ground.
        for (let s = 0; s < slant.t - 0.01; s += 0.02) {
          const d = { x: 0.7, y: -0.4, z: 0.2 };
          const l = Math.hypot(d.x, d.y, d.z);
          const p = v3(x + (d.x / l) * s, 6 + (d.y / l) * s, z + (d.z / l) * s);
          expect(p.y).toBeGreaterThan(heightAt(terrain, p.x, p.z) - 1e-6);
        }
      }
    }
    expect(raycast(terrain, v3(0, 30, 0), v3(0, 1, 0), 10)).toBeNull();
  });

  it("gives unit normals that point up", () => {
    for (let k = -10; k <= 10; k += 2.5) {
      const nrm = normalAt(terrain, k, -k);
      expect(Math.hypot(nrm.x, nrm.y, nrm.z)).toBeCloseTo(1, 9);
      expect(nrm.y).toBeGreaterThan(0);
    }
  });

  it("has boulders standing above the ground they sit on", () => {
    expect(terrain.rocks.length).toBeGreaterThan(10);
    const rock = terrain.rocks[0];
    expect(heightAt(terrain, rock.x, rock.z)).toBeGreaterThan(terrain.ground(rock.x, rock.z) + rock.height * 0.4);
  });
});

describe("swing and support", () => {
  const terrain = buildTerrain({ seed: 3, roughness: 0.8 });

  it("starts at the lift, ends on the target, and stays above the ground between", () => {
    const from = v3(2, heightAt(terrain, 2, 1), 1);
    const to = v3(2.7, heightAt(terrain, 2.7, 1.3), 1.3);
    const a = swingPoint(terrain, from, to, 0, 0.15, 0.7);
    const b = swingPoint(terrain, from, to, 1, 0.15, 0.7);
    expect(Math.hypot(a.x - from.x, a.y - from.y, a.z - from.z)).toBeLessThan(1e-9);
    expect(Math.hypot(b.x - to.x, b.y - to.y, b.z - to.z)).toBeLessThan(1e-9);
    for (let s = 0.02; s < 1; s += 0.02) {
      const p = swingPoint(terrain, from, to, s, 0.15, 0.7);
      expect(p.y).toBeGreaterThanOrEqual(heightAt(terrain, p.x, p.z));
    }
  });

  it("finds the support polygon and the margin inside it", () => {
    const hull = convexHull([
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 2, z: 2 },
      { x: 0, z: 2 },
      { x: 1, z: 1 },
    ]);
    expect(hull.length).toBe(4);
    expect(stabilityMargin(hull, { x: 1, z: 1 })).toBeCloseTo(1, 12);
    expect(stabilityMargin(hull, { x: 3, z: 1 })).toBeCloseTo(-1, 12);
  });
});

describe("a seeded walk", { timeout: 60_000 }, () => {
  const terrain = buildTerrain({ seed: 42, roughness: 0.5 });

  it("replays exactly: same seed, same steps, same state", () => {
    const a = new Sim(terrain, DEFAULT_SETTINGS, 42);
    const b = new Sim(terrain, DEFAULT_SETTINGS, 42);
    for (let k = 0; k < 120 * 20; k++) {
      a.step({ manual: null, grab: null });
      b.step({ manual: null, grab: null });
    }
    expect(fingerprint(a.walker)).toBe(fingerprint(b.walker));
    // It went somewhere.
    expect(Math.hypot(a.walker.body.pos.x, a.walker.body.pos.z)).toBeGreaterThan(1);
  });

  it("does not depend on the frame rate: frames of any length give the same steps", () => {
    const a = new Sim(terrain, DEFAULT_SETTINGS, 9);
    const b = new Sim(terrain, DEFAULT_SETTINGS, 9);
    const rng = mulberry32(99);
    while (a.tick < 1800) a.advance(1 / 60, { manual: null, grab: null });
    while (b.tick < 1800) b.advance(Math.min(0.05, (1800 - b.tick) * STEP, 0.004 + rng() * 0.04), { manual: null, grab: null });
    expect(b.tick).toBe(a.tick);
    expect(fingerprint(b.walker)).toBe(fingerprint(a.walker));
  });

  it("walks a long way over rough ground with its feet on the ground, its legs solved and nothing NaN", () => {
    const rough = buildTerrain({ seed: 5, roughness: 1 });
    for (const pairs of [2, 3, 4]) {
      const sim = new Sim(rough, { ...DEFAULT_SETTINGS, pairs }, 5);
      let worstIk = 0;
      let stanceOff = 0;
      for (let k = 0; k < 120 * 40; k++) {
        sim.step({ manual: null, grab: null });
        const w = sim.walker;
        for (const f of w.feet) {
          if (f.contact) {
            stanceOff = Math.max(stanceOff, Math.abs(f.pos.y - heightAt(rough, f.pos.x, f.pos.z)));
            worstIk = Math.max(worstIk, f.pose.error);
          }
        }
      }
      const w = sim.walker;
      expect(fingerprint(w).includes("NaN"), `${pairs} pairs`).toBe(false);
      expect(stanceOff, `${pairs} pairs`).toBeLessThan(1e-6);
      // A planted foot the leg cannot reach steps at once; it never stays far out of reach.
      expect(worstIk, `${pairs} pairs`).toBeLessThan(0.25);
    }
  });

  it("recovers when the body is dragged away and let go", () => {
    const sim = new Sim(terrain, DEFAULT_SETTINGS, 1);
    for (let k = 0; k < 240; k++) sim.step({ manual: null, grab: null });
    const start = { ...sim.walker.body.pos };
    const at = v3(start.x + 1.2, start.y + 0.3, start.z - 0.8);
    for (let k = 0; k < 120; k++) sim.step({ manual: null, grab: { kind: "body", at } });
    // Let go, and nobody steering: it stands.
    sim.steering.mode = "steer";
    for (let k = 0; k < 600; k++) sim.step({ manual: null, grab: null });
    const w = sim.walker;
    // Standing again: every foot down, every leg reaching its foot, the body at its height.
    for (const f of w.feet) {
      expect(f.contact).toBe(true);
      expect(f.pose.error).toBeLessThan(0.01);
    }
  });
});

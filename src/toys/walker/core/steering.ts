// What the creature wants to do: the visitor's keys or stick, a path of
// clicked points to follow, or, when nobody has steered for a while, its own
// wandering. Each turns into the same command for the body: a forward speed
// and a turn rate. Wandering picks seeded points ahead (not on boulders, not
// on steep ground, inside the moor), walks to them, and sometimes stops a
// while; steering toward a point slows on a sharp turn and on arrival.

import { clamp, v3, wrapAngle, type V3 } from "./math";
import { mulberry32, type Rng } from "./random";
import { heightAt, inside, normalAt, type Terrain } from "./terrain";
import type { Command, Walker } from "./walker";

export type Mode = "wander" | "steer" | "path";

/** Seconds without input before the creature wanders off by itself. */
export const IDLE_TO_WANDER = 8;

export type Manual = { forward: number; turn: number };

export class Steering {
  mode: Mode = "wander";
  /** The path being followed (path mode) or the wander target (wander mode). */
  path: V3[] = [];
  private rng: Rng;
  private rest = 0;
  private idle = 0;

  constructor(seed: number) {
    this.rng = mulberry32(seed ^ 0x5bd1e995);
  }

  /** Follow these points in order. */
  follow(points: V3[]) {
    this.mode = "path";
    this.path = points.map((p) => ({ ...p }));
    this.idle = 0;
  }

  /** Add a point to the end of the path. */
  append(point: V3) {
    if (this.mode !== "path") this.path = [];
    this.mode = "path";
    this.path.push({ ...point });
    this.idle = 0;
  }

  wander() {
    this.mode = "wander";
    this.path = [];
    this.rest = 0;
  }

  /**
   * The command for this step. `manual` is the visitor's axes (each −1 to 1),
   * or null when no key or stick is held.
   */
  command(walker: Walker, manual: Manual | null, dt: number): Command {
    const cruise = Math.min(walker.settings.speed, walker.topSpeed());
    if (manual && (manual.forward !== 0 || manual.turn !== 0)) {
      this.mode = "steer";
      this.path = [];
      this.idle = 0;
      return { speed: manual.forward * cruise, turn: manual.turn * 1.1 };
    }
    if (this.mode === "steer" || (this.mode === "path" && this.path.length === 0)) {
      this.idle += dt;
      if (this.idle > IDLE_TO_WANDER) this.wander();
      return { speed: 0, turn: 0 };
    }
    if (this.mode === "path") return this.seek(walker, this.path[0], cruise, true);

    // Wander.
    if (this.rest > 0) {
      this.rest -= dt;
      return { speed: 0, turn: 0 };
    }
    if (this.path.length === 0) this.path = [this.pickWanderTarget(walker)];
    return this.seek(walker, this.path[0], cruise * 0.75, false, 0.6);
  }

  private seek(walker: Walker, target: V3, cruise: number, arrive: boolean, maxTurn = 1.1): Command {
    const b = walker.body;
    const dx = target.x - b.pos.x;
    const dz = target.z - b.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) {
      this.path.shift();
      if (this.mode === "wander" && this.rng() < 0.45) this.rest = 1.5 + this.rng() * 3;
      return { speed: 0, turn: 0 };
    }
    // Heading toward the target, in the body's yaw convention (forward is (cos, −sin)).
    const angle = wrapAngle(Math.atan2(-dz, dx) - b.yaw);
    const turn = clamp(angle * 2.2, -1, 1) * maxTurn;
    const facing = clamp(Math.cos(angle), 0.1, 1);
    const slow = arrive && this.path.length === 1 ? clamp(d / 1.6, 0.25, 1) : 1;
    return { speed: cruise * facing * facing * slow, turn };
  }

  private pickWanderTarget(walker: Walker): V3 {
    const t = walker.terrain;
    const b = walker.body;
    for (let tries = 0; tries < 16; tries++) {
      const a = b.yaw + (this.rng() * 2 - 1) * 1.3;
      const r = 4 + this.rng() * 7;
      const x = b.pos.x + Math.cos(a) * r;
      const z = b.pos.z - Math.sin(a) * r;
      if (!inside(t, x, z, 5)) continue;
      if (normalAt(t, x, z, 0.4).y < 0.85) continue;
      if (onRock(t, x, z)) continue;
      return v3(x, heightAt(t, x, z), z);
    }
    // Nothing found ahead: head back toward the middle.
    return v3(b.pos.x * 0.3, 0, b.pos.z * 0.3);
  }
}

function onRock(t: Terrain, x: number, z: number) {
  const i = Math.round((x + t.size / 2) / t.cell);
  const j = Math.round((z + t.size / 2) / t.cell);
  if (i < 0 || j < 0 || i >= t.n || j >= t.n) return false;
  return t.rock[j * t.n + i] === 1;
}

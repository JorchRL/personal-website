// The creature: a body on legs, stepped at a fixed rate. Each step:
//   1. moves the body by the command (or toward the visitor's hand),
//   2. plans every foot's landing spot (planner.ts),
//   3. asks the gait scheduler which feet lift and land (gait.ts),
//   4. moves the swinging feet along their arcs (swing.ts),
//   5. sets the body's height, pitch and roll from where the feet are, on springs,
//   6. solves every leg's IK to its foot (leg.ts, ik.ts),
//   7. lets the tail and antennae follow on their springs (chain.ts).
// Nothing in it is animated by hand, and nothing reads the clock: the same
// commands from the same state give the same walk.

import { SpringChain } from "./chain";
import { GaitScheduler, topRate, type Pattern } from "./gait";
import { makeLegs, maxReach, solveLeg, type LegDef, type LegPose, type Solver } from "./leg";
import {
  basisFromEuler,
  clamp,
  dist,
  distXZ,
  spring,
  toWorld,
  v3,
  wrapAngle,
  type Basis,
  type V3,
} from "./math";
import { planFoot, planHorizon, type FootPlan } from "./planner";
import { convexHull, stabilityMargin, type P2 } from "./support";
import { swingPoint } from "./swing";
import { heightAt, inside, type Terrain } from "./terrain";

export type WalkerSettings = {
  /** Pairs of legs: 2, 3 or 4 (four, six or eight legs). */
  pairs: number;
  /** Metres the body travels per gait cycle. */
  stride: number;
  /** How high a foot lifts above the ground under its path, metres. */
  stepHeight: number;
  /** Cruising speed, m/s (the gait may cap it). */
  speed: number;
  /** The body's height above the ground its feet stand on, metres. */
  bodyHeight: number;
  pattern: Pattern;
  solver: Solver;
};

export const DEFAULT_SETTINGS: WalkerSettings = {
  pairs: 4,
  stride: 0.8,
  stepHeight: 0.16,
  speed: 0.6,
  bodyHeight: 0.62,
  pattern: "auto",
  solver: "analytic",
};

/** What steers the body this step: forward speed (m/s) and turn rate (rad/s, positive turns left). */
export type Command = { speed: number; turn: number };

/** The visitor's hand: the body dragged to a point, or one foot held at a point. */
export type Grab = { kind: "body"; at: V3 } | { kind: "foot"; leg: number; at: V3 } | null;

export type Foot = {
  pos: V3;
  /** Where the current swing started. */
  from: V3;
  contact: boolean;
  held: boolean;
  /** In the air from an emergency step (lifted outside its turn). */
  outOfTurn: boolean;
  plan: FootPlan;
  pose: LegPose;
};

export type Body = {
  pos: V3;
  yaw: number;
  pitch: number;
  roll: number;
  /** Forward speed and turn rate actually reached (the command is approached at limited rates). */
  speed: number;
  yawRate: number;
  vel: V3;
  basis: Basis;
  /** The head's yaw relative to the body: it leads a turn. */
  headYaw: number;
  /** A small sideways shift toward the feet on the ground (weight shift), in the body's right axis. */
  sway: number;
  grabbed: boolean;
};

const MAX_TURN = 1.3; // rad/s
const ACCEL = 1.4; // m/s²
const TURN_ACCEL = 4; // rad/s²
/** The body tilts this much of the feet's plane (a little more level than the ground). */
const TILT_FOLLOW = 0.8;
/** The tail's rest shape (body frame): up from the rear, arching forward over the back, its tip (the lamp) ahead of the head. */
const TAIL_REST = [
  v3(-0.28, 0.05, 0),
  v3(-0.4, 0.2, 0),
  v3(-0.42, 0.4, 0),
  v3(-0.32, 0.58, 0),
  v3(-0.14, 0.7, 0),
  v3(0.08, 0.73, 0),
  v3(0.28, 0.68, 0),
  v3(0.44, 0.57, 0),
  v3(0.54, 0.44, 0),
];

function antennaRest(side: -1 | 1) {
  return [0, 1, 2, 3, 4, 5].map((k) => v3(0.1 + k * 0.13, 0.04 + k * 0.07 - k * k * 0.006, side * (0.04 + k * 0.05)));
}

export class Walker {
  readonly terrain: Terrain;
  settings: WalkerSettings;
  legs: LegDef[];
  gait: GaitScheduler;
  feet: Foot[] = [];
  body: Body;
  tail: SpringChain;
  antennae: [SpringChain, SpringChain];
  /** Support polygon of the feet on the ground, and the body centre's margin inside it. */
  support: { hull: P2[]; margin: number } = { hull: [], margin: 0 };
  /** Where the antennae start (the head), for drawing. */
  antennaeOrigin: V3 = v3();
  private vy = 0;
  private vPitch = 0;
  private vRoll = 0;
  private vHead = 0;
  private vSway = 0;

  constructor(terrain: Terrain, settings: WalkerSettings, start: { x: number; z: number; yaw: number }) {
    this.terrain = terrain;
    this.settings = { ...settings };
    this.legs = makeLegs(settings.pairs);
    this.gait = new GaitScheduler(this.legs);
    const y = heightAt(terrain, start.x, start.z) + settings.bodyHeight;
    this.body = {
      pos: v3(start.x, y, start.z),
      yaw: start.yaw,
      pitch: 0,
      roll: 0,
      speed: 0,
      yawRate: 0,
      vel: v3(),
      basis: basisFromEuler(start.yaw, 0, 0),
      headYaw: 0,
      sway: 0,
      grabbed: false,
    };
    this.tail = new SpringChain(TAIL_REST, [160, 40], 0.08, 1.2);
    this.antennae = [new SpringChain(antennaRest(-1), [260, 70], 0.04, 0.6), new SpringChain(antennaRest(1), [260, 70], 0.04, 0.6)];
    this.placeFeet();
  }

  /** Stands every foot on its planned spot, the body settled above them. */
  placeFeet() {
    const b = this.body;
    this.feet = this.legs.map((leg) => {
      const plan = planFoot(this.terrain, leg, { pos: b.pos, yaw: b.yaw, vel: v3(), yawRate: 0 }, 0, 1, 1);
      const pose = solveLeg(leg, b.pos, b.basis, plan.target, this.settings.solver);
      return { pos: { ...plan.target }, from: { ...plan.target }, contact: true, held: false, outOfTurn: false, plan, pose };
    });
    this.gait = new GaitScheduler(this.legs, this.gait?.pattern ?? "wave");
    this.fitBody(1, true);
    this.solveLegs();
    this.tail.place(b.pos, b.basis);
    this.antennaeOrigin = toWorld(b.pos, b.basis, v3(0.3, 0.02, 0));
    for (const a of this.antennae) a.place(this.antennaeOrigin, this.headBasis());
    this.measureSupport();
  }

  /** Changes the number of legs: a new set, standing where the body is. */
  setPairs(pairs: number) {
    this.settings.pairs = pairs;
    this.legs = makeLegs(pairs);
    this.gait = new GaitScheduler(this.legs);
    this.placeFeet();
  }

  /** The fastest the body may go with the current pattern (Auto: tripod's), m/s. */
  topSpeed() {
    const p = this.settings.pattern === "auto" ? "tripod" : this.settings.pattern;
    return 0.9 * topRate(p, this.gait.pairs) * this.settings.stride;
  }

  /** The farthest any home is from the body's centre: turning moves that foot fastest. */
  private reachRadius() {
    return Math.max(...this.legs.map((l) => Math.hypot(l.mount.x + Math.cos(l.restYaw) * l.reach, l.mount.z + Math.sin(l.restYaw) * l.reach)));
  }

  headBasis(): Basis {
    const b = this.body;
    return basisFromEuler(b.yaw + b.headYaw, b.pitch * 0.6, b.roll * 0.6);
  }

  step(dt: number, command: Command, grab: Grab) {
    const s = this.settings;
    const b = this.body;
    const t = this.terrain;

    // 1. The body's motion.
    if (grab?.kind === "body") {
      if (!b.grabbed) {
        b.grabbed = true;
        b.speed = 0;
        b.yawRate = 0;
      }
      const before = { ...b.pos };
      const k = 1 - Math.exp(-dt * 10);
      b.pos.x += (grab.at.x - b.pos.x) * k;
      b.pos.z += (grab.at.z - b.pos.z) * k;
      b.pos.y += (grab.at.y - b.pos.y) * k;
      const m = t.size / 2 - 2.5;
      b.pos.x = clamp(b.pos.x, -m, m);
      b.pos.z = clamp(b.pos.z, -m, m);
      b.pos.y = Math.max(b.pos.y, heightAt(t, b.pos.x, b.pos.z) + 0.12);
      b.vel = v3((b.pos.x - before.x) / dt, 0, (b.pos.z - before.z) / dt);
    } else {
      b.grabbed = false;
      const cap = this.topSpeed();
      const want = clamp(command.speed, -0.4 * cap, cap);
      b.speed += clamp(want - b.speed, -ACCEL * dt, ACCEL * dt);
      const turn = clamp(command.turn, -MAX_TURN, MAX_TURN);
      b.yawRate += clamp(turn - b.yawRate, -TURN_ACCEL * dt, TURN_ACCEL * dt);
      b.yaw = wrapAngle(b.yaw + b.yawRate * dt);
      b.vel = v3(Math.cos(b.yaw) * b.speed, 0, -Math.sin(b.yaw) * b.speed);
      b.pos.x += b.vel.x * dt;
      b.pos.z += b.vel.z * dt;
      // The edge of the world: the body stops at it.
      const m = t.size / 2 - 2.5;
      if (!inside(t, b.pos.x, b.pos.z, 2.5)) {
        b.pos.x = clamp(b.pos.x, -m, m);
        b.pos.z = clamp(b.pos.z, -m, m);
        b.speed *= 0.5;
      }
    }

    // 2. Plans: where each foot would land if it stepped now, and how far it is from there.
    const motion = { pos: b.pos, yaw: b.yaw, vel: b.vel, yawRate: b.yawRate };
    const zone = 0.8 * s.stride + 0.06;
    const errors: number[] = [];
    for (let i = 0; i < this.legs.length; i++) {
      const foot = this.feet[i];
      const swing = this.gait.swing[i];
      const horizon = planHorizon(this.gait.rate, this.gait.duty, swing >= 0 ? 1 - swing : 1);
      foot.plan = planFoot(t, this.legs[i], motion, horizon, zone, 0.55);
      let error = foot.contact ? distXZ(foot.pos, foot.plan.target) : 0;
      // A planted foot the leg can no longer reach must step, whatever the clock says.
      if (foot.contact && foot.pose.error > 0.05) error = Math.max(error, 10);
      errors.push(error);
    }

    // 3. The gait: which feet lift and land.
    const held = this.feet.map((f) => f.held);
    const footSpeed = Math.abs(b.speed) + Math.abs(b.yawRate) * this.reachRadius() + (b.grabbed ? Math.hypot(b.vel.x, b.vel.z) : 0);
    const events = this.gait.update(
      dt,
      { footSpeed, errors, held },
      { pattern: s.pattern, stride: s.stride, minStep: 0.1, emergency: 1.4 * s.stride + 0.1 },
    );
    for (const e of events) {
      const foot = this.feet[e.leg];
      if (e.kind === "lift") {
        foot.contact = false;
        foot.outOfTurn = !!e.emergency;
        foot.from = { ...foot.pos };
      } else {
        foot.contact = true;
        foot.outOfTurn = false;
        foot.pos = { ...foot.plan.target };
      }
    }

    // 4. Swinging and held feet.
    for (let i = 0; i < this.legs.length; i++) {
      const foot = this.feet[i];
      const swing = this.gait.swing[i];
      if (grab?.kind === "foot" && grab.leg === i) {
        if (!foot.held) {
          foot.held = true;
          if (swing >= 0) this.gait.swing[i] = -1;
          foot.contact = false;
        }
        const k = 1 - Math.exp(-dt * 14);
        foot.pos = v3(
          foot.pos.x + (grab.at.x - foot.pos.x) * k,
          Math.max(foot.pos.y + (grab.at.y - foot.pos.y) * k, heightAt(t, foot.pos.x, foot.pos.z) + 0.02),
          foot.pos.z + (grab.at.z - foot.pos.z) * k,
        );
        continue;
      }
      if (foot.held) {
        // Let go: it swings from where it was held to its target.
        foot.held = false;
        foot.from = { ...foot.pos };
        this.gait.release(i);
        continue;
      }
      if (swing >= 0) foot.pos = swingPoint(t, foot.from, foot.plan.target, swing, s.stepHeight, 0.7);
    }

    // 5. The body's pose from its feet.
    this.fitBody(dt, false, command);

    // 6. The legs.
    this.solveLegs();

    // 7. Secondary motion.
    this.tail.update(dt, b.pos, b.basis);
    const hb = this.headBasis();
    const headPos = toWorld(b.pos, b.basis, v3(0.3, 0.02, 0));
    for (const a of this.antennae) a.update(dt, headPos, hb);
    this.antennaeOrigin = headPos;

    this.measureSupport();
  }

  private solveLegs() {
    const b = this.body;
    const origin = toWorld(b.pos, b.basis, v3(0, 0, b.sway));
    for (let i = 0; i < this.legs.length; i++) {
      const foot = this.feet[i];
      foot.pose = solveLeg(this.legs[i], origin, b.basis, foot.pos, this.settings.solver);
    }
  }

  /**
   * Height, pitch and roll from a plane fitted to the feet (least squares, in
   * the body's heading frame; feet in the air count a third, at their target's
   * height, so the body starts to rise before a step up lands). Each is
   * approached on a critically damped spring.
   */
  private fitBody(dt: number, snap: boolean, command?: Command) {
    const b = this.body;
    const s = this.settings;
    const cy = Math.cos(b.yaw);
    const sy = Math.sin(b.yaw);
    // Weighted sums for y = a·u + c·w + d (u forward, w right, from the body's centre).
    let Suu = 0, Suw = 0, Su = 0, Sww = 0, Sw = 0, S1 = 0, Suy = 0, Swy = 0, Sy = 0;
    let side = 0, down = 0;
    for (const foot of this.feet) {
      const p = foot.contact ? foot.pos : foot.plan.target;
      const wgt = foot.contact ? 1 : 0.33;
      const dx = p.x - b.pos.x;
      const dz = p.z - b.pos.z;
      const u = dx * cy - dz * sy;
      const w = dx * sy + dz * cy;
      Suu += wgt * u * u; Suw += wgt * u * w; Su += wgt * u;
      Sww += wgt * w * w; Sw += wgt * w; S1 += wgt;
      Suy += wgt * u * p.y; Swy += wgt * w * p.y; Sy += wgt * p.y;
      if (foot.contact) {
        side += w;
        down++;
      }
    }
    // Solve the 3×3 normal equations by Cramer's rule (a little ridge keeps it defined).
    const r = 1e-3;
    const m = [Suu + r, Suw, Su, Suw, Sww + r, Sw, Su, Sw, S1 + r];
    const v = [Suy, Swy, Sy];
    const det3 = (q: number[]) =>
      q[0] * (q[4] * q[8] - q[5] * q[7]) - q[1] * (q[3] * q[8] - q[5] * q[6]) + q[2] * (q[3] * q[7] - q[4] * q[6]);
    const D = det3(m);
    const col = (k: number) => m.map((x, idx) => (idx % 3 === k ? v[Math.floor(idx / 3)] : x));
    const slopeU = det3(col(0)) / D;
    const slopeW = det3(col(1)) / D;
    const ground = det3(col(2)) / D;
    let pitch = clamp(Math.atan(slopeU) * TILT_FOLLOW, -0.5, 0.5);
    let roll = clamp(-Math.atan(slopeW) * TILT_FOLLOW, -0.5, 0.5);
    // Lean into a turn, as a runner does.
    roll += clamp(-0.18 * b.speed * b.yawRate, -0.12, 0.12);
    let targetY = ground + s.bodyHeight;
    // Never so high that a planted foot is out of reach.
    const basis = basisFromEuler(b.yaw, pitch, roll);
    let over = 0;
    for (let i = 0; i < this.legs.length; i++) {
      const foot = this.feet[i];
      if (!foot.contact) continue;
      const mount = toWorld(v3(b.pos.x, targetY, b.pos.z), basis, this.legs[i].mount);
      over = Math.max(over, dist(mount, foot.pos) - 0.95 * maxReach(this.legs[i]));
    }
    targetY -= over;
    // Weight shift: a little toward the side with more feet down.
    const swayT = down ? clamp((side / down) * 0.25, -0.05, 0.05) : 0;
    // Anticipation: the head turns toward the asked-for turn before the body has.
    const headT = clamp(b.yawRate * 0.35 + ((command?.turn ?? 0) - b.yawRate) * 0.3, -0.6, 0.6);
    if (snap) {
      b.pos.y = targetY;
      b.pitch = pitch;
      b.roll = roll;
      b.sway = swayT;
      b.headYaw = headT;
    } else {
      if (!b.grabbed) [b.pos.y, this.vy] = spring(b.pos.y, this.vy, targetY, 9, dt);
      else this.vy = 0;
      [pitch, this.vPitch] = spring(b.pitch, this.vPitch, pitch, 7, dt);
      [roll, this.vRoll] = spring(b.roll, this.vRoll, roll, 7, dt);
      b.pitch = pitch;
      b.roll = roll;
      [b.sway, this.vSway] = spring(b.sway, this.vSway, swayT, 6, dt);
      [b.headYaw, this.vHead] = spring(b.headYaw, this.vHead, headT, 8, dt);
    }
    b.basis = basisFromEuler(b.yaw, b.pitch, b.roll);
  }

  private measureSupport() {
    const down = this.feet.filter((f) => f.contact).map((f) => ({ x: f.pos.x, z: f.pos.z }));
    const hull = convexHull(down);
    const c = toWorld(this.body.pos, this.body.basis, v3(0, 0, this.body.sway));
    this.support = { hull, margin: stabilityMargin(hull, { x: c.x, z: c.z }) };
  }
}

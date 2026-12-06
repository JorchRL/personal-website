// The flight: the craft's state and how it moves forward in time.
//
// Time moves in fixed steps of h = 0.02 s (50 Hz), whatever the frame rate.
// Each step turns the craft (attitude.ts), then integrates its position and
// velocity under gravity (gravity.ts) and the engine's thrust with the chosen
// integrator, burns propellant (rocket.ts), and checks for a sphere change or
// an impact. The frame loop runs as many steps as the time warp asks for, up
// to a budget per frame.
//
// At high warp with the engine off (and the patched model), the craft goes
// on rails: it is carried along its conic exactly (propagate.ts), in chunks
// that stop at every sphere change, impact and planned burn, so a warp of
// 100,000× is as exact as 1×.
//
// The execute-node autopilot turns to the node's burn vector, waits for the
// burn's start (half its Δv before the node), then burns until the Δv left
// along the original vector reaches zero, easing the throttle at the end.

import { NOSE, quatFromTo, quatIntegrate, rotate, stepAttitude, type Attitude } from "./attitude";
import { stateToElements, specificEnergy } from "./elements";
import { timeToRadius } from "./conic";
import { soiTransition, toParent, toChild, type FrameState } from "./frames";
import { gravityAccel, type GravityModel } from "./gravity";
import { STEPPERS, type Accel, type Integrator } from "./integrators";
import { burnVector, findEncounter, predictPlan, type ManeuverNode, type Plan } from "./predict";
import { propagateKepler } from "./propagate";
import { burnTime, dvRemaining, halfDvLead, type Engine } from "./rocket";
import type { System } from "./system";
import { targetStateIn, type Target } from "./targets";
import { cross, dot, norm, normalize, sub, type V3 } from "./vec";

export const STEP = 0.02;

export type Hold =
  | "free"
  | "stability"
  | "prograde"
  | "retrograde"
  | "normal"
  | "antinormal"
  | "radialOut"
  | "radialIn"
  | "target"
  | "antiTarget"
  | "relRetrograde"
  | "node";

export const HOLDS: { id: Hold; label: string; short: string; key: string }[] = [
  { id: "stability", label: "Stability", short: "Hold", key: "T" },
  { id: "prograde", label: "Prograde", short: "Pro", key: "1" },
  { id: "retrograde", label: "Retrograde", short: "Retro", key: "2" },
  { id: "normal", label: "Normal", short: "Norm", key: "3" },
  { id: "antinormal", label: "Anti-normal", short: "Anti", key: "4" },
  { id: "radialOut", label: "Radial out", short: "Rad +", key: "5" },
  { id: "radialIn", label: "Radial in", short: "Rad −", key: "6" },
  { id: "target", label: "Target", short: "Tgt", key: "7" },
  { id: "relRetrograde", label: "Kill relative velocity", short: "Kill v", key: "8" },
  { id: "node", label: "Manoeuvre", short: "Node", key: "9" },
];

export type Autopilot = {
  nodeId: number;
  phase: "align" | "wait" | "burn";
  tStart: number;
  /** The burn left, as a vector in the frame body's frame (m/s). */
  left: V3;
  /** The original burn direction: the burn ends when nothing is left along it. */
  dir: V3;
};

export type FlightLog = { t: number; text: string };

export type FlightInit = {
  sys: System;
  engine: Engine;
  t: number;
  state: FrameState;
  mass?: number;
  attitude?: Attitude;
  target?: Target | null;
};

export class Flight {
  sys: System;
  engine: Engine;
  t: number;
  s: FrameState;
  mass: number;
  att: Attitude;
  throttle = 0;
  hold: Hold = "stability";
  /** Pilot commands: pitch, yaw, roll in [−1, 1]. */
  input: V3 = [0, 0, 0];
  integrator: Integrator = "verlet";
  model: GravityModel = "patched";
  /** On rails while coasting at high warp (patched model only). */
  rails = true;
  target: Target | null;
  nodes: ManeuverNode[] = [];
  autopilot: Autopilot | null = null;
  crashed = false;
  dvUsed = 0;
  log: FlightLog[] = [];
  /** True when the last advance ran on rails. */
  onRails = false;
  /** Steps integrated so far (for the lab and the readouts). */
  steps = 0;
  private nextId = 1;
  private accel: Accel;
  private accelKey = "";
  private carry = 0;
  private planCache: { key: string; plan: Plan } | null = null;
  private planVersion = 0;

  constructor(init: FlightInit) {
    this.sys = init.sys;
    this.engine = init.engine;
    this.t = init.t;
    this.s = init.state;
    this.mass = init.mass ?? init.engine.dry + init.engine.fuel;
    this.target = init.target ?? null;
    this.att = init.attitude ?? { q: quatFromTo(NOSE, normalize(init.state.v)), w: [0, 0, 0] };
    this.accel = gravityAccel(this.sys, this.s.body, this.model);
  }

  /**
   * The sandbox changed the bodies. The craft keeps its state about its frame
   * body, then its sphere is checked again (a moved moon may now hold it).
   */
  setSystem(sys: System) {
    this.sys = sys;
    this.accelKey = "";
    this.planVersion++;
    const moved = soiTransition(sys, this.s, this.t);
    if (moved) this.s = moved;
  }

  // ---- what the readouts need ----

  get mu(): number {
    return this.sys.bodies[this.s.body].mu;
  }
  get body() {
    return this.sys.bodies[this.s.body];
  }
  get fuel(): number {
    return Math.max(0, this.mass - this.engine.dry);
  }
  get dvLeft(): number {
    return dvRemaining(this.mass, this.engine);
  }
  get nose(): V3 {
    return rotate(this.att.q, NOSE);
  }
  get altitude(): number {
    return norm(this.s.r) - this.body.radius;
  }
  elements() {
    return stateToElements(this.s.r, this.s.v, this.mu);
  }
  energy(): number {
    return specificEnergy(this.s.r, this.s.v, this.mu);
  }

  say(text: string) {
    this.log.push({ t: this.t, text });
    if (this.log.length > 60) this.log.shift();
  }

  // ---- the plan (trajectory with nodes), cached until something changes ----

  /**
   * The trajectory with its nodes. Recomputed only when asked (`refresh`) and
   * something changed since: a burn, a sphere change, a node, the target or
   * the model; otherwise the last one is returned, so a hold mode can ask for
   * it every step for free.
   */
  plan(refresh = false): Plan {
    const key = `${this.planVersion}|${this.nodes.map((n) => `${n.id}@${n.t}:${n.dv.join()}`).join(";")}`;
    if (this.planCache && (!refresh || this.planCache.key === key)) return this.planCache.plan;
    const plan = predictPlan(this.sys, this.s, this.t, this.nodes, { target: this.target });
    this.planCache = { key, plan };
    return plan;
  }

  /** Marks the plan out of date (the next plan(true) recomputes it). */
  invalidatePlan() {
    this.planVersion++;
  }

  addNode(t: number, dv: V3 = [0, 0, 0]): ManeuverNode {
    const node = { id: this.nextId++, t, dv };
    this.nodes.push(node);
    this.nodes.sort((a, b) => a.t - b.t);
    return node;
  }

  removeNode(id: number) {
    this.nodes = this.nodes.filter((n) => n.id !== id);
    if (this.autopilot?.nodeId === id) this.autopilot = null;
  }

  /** A node's burn vector in the frame it will be in (null if it is not on the path). */
  nodeBurn(id: number): { vec: V3; state: FrameState } | null {
    const plan = this.plan();
    const sorted = [...this.nodes].sort((a, b) => a.t - b.t);
    const i = sorted.findIndex((n) => n.id === id);
    const s = plan.atNode[i];
    if (!s) return null;
    return { vec: burnVector(s.r, s.v, sorted[i].dv), state: s };
  }

  /** Burn time and its start for a node, at full thrust from the current mass. */
  nodeTiming(node: ManeuverNode): { dv: number; duration: number; start: number } {
    const dv = norm(node.dv);
    return {
      dv,
      duration: burnTime(this.mass, dv, this.engine),
      start: node.t - halfDvLead(this.mass, dv, this.engine),
    };
  }

  engageAutopilot(): boolean {
    const node = this.nodes[0];
    if (!node) return false;
    const burn = this.nodeBurn(node.id);
    if (!burn || norm(node.dv) < 0.01) return false;
    // The node may be in another sphere; burns are planned in the frame they happen in.
    const dir = normalize(burn.vec);
    this.autopilot = { nodeId: node.id, phase: "align", tStart: this.nodeTiming(node).start, left: burn.vec, dir };
    this.hold = "node";
    this.say(`Autopilot: executing a ${norm(node.dv).toFixed(1)} m/s burn.`);
    return true;
  }

  // ---- directions for the hold modes ----

  holdDirection(): V3 | null {
    const { r, v } = this.s;
    switch (this.hold) {
      case "free":
      case "stability":
        return null;
      case "prograde":
        return normalize(v);
      case "retrograde":
        return normalize([-v[0], -v[1], -v[2]]);
      case "normal":
        return normalize(cross(r, v));
      case "antinormal":
        return normalize(cross(v, r));
      case "radialOut":
        return normalize(cross(v, cross(r, v)));
      case "radialIn":
        return normalize(cross(cross(r, v), v));
      case "target":
      case "antiTarget":
      case "relRetrograde": {
        if (!this.target) return null;
        const ts = targetStateIn(this.sys, this.target, this.s.body, this.t);
        if (this.hold === "relRetrograde") {
          const rel = sub(v, ts.v);
          return norm(rel) > 1e-3 ? normalize([-rel[0], -rel[1], -rel[2]]) : null;
        }
        const d = normalize(sub(ts.r, r));
        return this.hold === "target" ? d : [-d[0], -d[1], -d[2]];
      }
      case "node": {
        // Steer along what is left of the burn, until the last metre per second: then hold the original line.
        if (this.autopilot) return norm(this.autopilot.left) > 1 ? normalize(this.autopilot.left) : this.autopilot.dir;
        const n = this.nodes[0];
        if (!n) return null;
        const b = this.nodeBurn(n.id);
        return b && norm(b.vec) > 1e-6 ? normalize(b.vec) : null;
      }
    }
  }

  // ---- one fixed step ----

  private gravity(): Accel {
    const key = `${this.s.body}|${this.model}`;
    if (key !== this.accelKey) {
      this.accel = gravityAccel(this.sys, this.s.body, this.model);
      this.accelKey = key;
    }
    return this.accel;
  }

  /** One step of h seconds: attitude, thrust, gravity, propellant, sphere changes. */
  step(h = STEP) {
    if (this.crashed) return;
    this.runAutopilot();
    const idle = this.input.every((x) => x === 0);
    if (this.hold === "free" && idle) {
      // Free: no wheel torque; it keeps whatever spin it has.
      this.att = { q: quatIntegrate(this.att.q, this.att.w, h), w: this.att.w };
    } else {
      this.att = stepAttitude(this.att, this.input, this.hold === "free" ? null : this.holdDirection(), h);
    }

    const g = this.gravity();
    const t0 = this.t;
    const m0 = this.mass;
    const F = this.throttle * this.engine.thrust;
    const mdot = F / this.engine.ve;
    const fuel = this.fuel;
    const tb = F > 0 && fuel > 0 ? Math.min(h, fuel / mdot) : 0;
    let acc: Accel = g;
    if (tb > 0) {
      const n = this.nose;
      acc = (tt, r) => {
        const a = g(tt, r);
        const tau = tt - t0;
        if (tau > tb + 1e-12) return a;
        const k = F / (m0 - mdot * tau);
        return [a[0] + k * n[0], a[1] + k * n[1], a[2] + k * n[2]];
      };
    }
    const [r, v] = STEPPERS[this.integrator](t0, this.s.r, this.s.v, h, acc);
    this.t = t0 + h;
    this.s = { body: this.s.body, r, v };
    this.steps++;
    if (tb > 0) {
      this.planVersion++;
      this.mass = m0 - mdot * tb;
      const delivered = this.engine.ve * Math.log(m0 / this.mass);
      this.dvUsed += delivered;
      if (this.autopilot?.phase === "burn") {
        const n = this.nose;
        this.autopilot.left = [
          this.autopilot.left[0] - n[0] * delivered,
          this.autopilot.left[1] - n[1] * delivered,
          this.autopilot.left[2] - n[2] * delivered,
        ];
      }
      if (this.fuel <= 0) {
        this.throttle = 0;
        this.say("Propellant exhausted.");
      }
    }
    this.afterMove();
  }

  /** Sphere changes and impact, after any move. */
  private afterMove() {
    if (norm(this.s.r) < this.body.radius) {
      this.crashed = true;
      this.throttle = 0;
      this.autopilot = null;
      this.say(`Impact on ${this.body.name}.`);
      return;
    }
    const moved = soiTransition(this.sys, this.s, this.t);
    if (moved) {
      const from = this.body.name;
      this.s = moved;
      this.planVersion++;
      // The autopilot's burn vector needs no change: every frame shares its axes.
      this.say(`Sphere of influence: ${from} → ${this.body.name}.`);
    }
  }

  private runAutopilot() {
    const ap = this.autopilot;
    if (!ap) return;
    const node = this.nodes.find((n) => n.id === ap.nodeId);
    if (!node) {
      this.autopilot = null;
      return;
    }
    this.hold = "node";
    const want = this.holdDirection() ?? ap.dir;
    const aligned = dot(this.nose, want) > Math.cos((4 * Math.PI) / 180);
    if (ap.phase === "align" && aligned) ap.phase = "wait";
    if (ap.phase !== "burn" && this.t >= ap.tStart) ap.phase = "burn";
    if (ap.phase === "burn") {
      const along = dot(ap.left, ap.dir);
      const left = norm(ap.left);
      if (along <= 0.01 || this.fuel <= 0) {
        this.throttle = 0;
        this.autopilot = null;
        this.hold = "stability";
        this.nodes = this.nodes.filter((n) => n.id !== node.id);
        this.say(`Burn complete: ${left.toFixed(2)} m/s left over.`);
        return;
      }
      if (!aligned && dot(this.nose, want) < Math.cos((10 * Math.PI) / 180)) {
        this.throttle = 0;
        return;
      }
      const amax = this.engine.thrust / this.mass;
      // Ease off over the last second and a half of burning.
      this.throttle = Math.min(1, Math.max(0.05, along / (amax * 1.5)));
    } else {
      this.throttle = 0;
    }
  }

  // ---- moving time forward ----

  /** Time of the next event that must stop a warp: the autopilot's burn start. */
  nextStop(): number | null {
    if (this.autopilot && this.autopilot.phase !== "burn") return this.autopilot.tStart;
    return null;
  }

  /** Whether the craft can coast on rails now. */
  canRail(): boolean {
    return (
      this.rails &&
      this.model === "patched" &&
      this.throttle === 0 &&
      this.input.every((x) => x === 0) &&
      !this.crashed &&
      (!this.autopilot || this.autopilot.phase !== "burn")
    );
  }

  /**
   * Moves time forward by dt seconds: integrated in fixed steps (at most
   * maxSteps; the rest is dropped and reported), or on rails if `rail` and
   * the craft can coast. Returns the simulated seconds and whether a stop
   * (a burn's start) was reached, so the caller can drop the warp.
   */
  advance(dt: number, rail: boolean, maxSteps: number): { simulated: number; stopped: boolean; limited: boolean } {
    if (this.crashed) return { simulated: 0, stopped: false, limited: false };
    const stop = this.nextStop();
    let stopped = false;
    if (stop !== null && this.t < stop && this.t + dt >= stop) {
      dt = Math.max(0, stop - this.t);
      stopped = true;
    }
    if (rail && this.canRail()) {
      this.onRails = true;
      this.carry = 0;
      this.railAdvance(dt);
      return { simulated: dt, stopped, limited: false };
    }
    this.onRails = false;
    this.carry += dt;
    let n = Math.floor(this.carry / STEP + 1e-9);
    let limited = false;
    if (n > maxSteps) {
      n = maxSteps;
      limited = true;
      this.carry = 0;
    } else this.carry -= n * STEP;
    for (let i = 0; i < n && !this.crashed; i++) this.step();
    return { simulated: n * STEP, stopped, limited };
  }

  /** Coasts dt seconds along the conic, stopping at sphere changes and impact. */
  railAdvance(dt: number) {
    let left = dt;
    for (let guard = 0; guard < 16 && left > 1e-9 && !this.crashed; guard++) {
      const mu = this.mu;
      const el = stateToElements(this.s.r, this.s.v, mu);
      let chunk = left;
      let event: "exit" | "impact" | "enter" | null = null;
      let child = -1;
      const tExit = this.body.parent !== null ? timeToRadius(el, this.body.soi, true) : null;
      if (tExit !== null && tExit <= chunk) {
        chunk = tExit;
        event = "exit";
      }
      const tImp = timeToRadius(el, this.body.radius, false);
      if (tImp !== null && tImp <= chunk) {
        chunk = tImp;
        event = "impact";
      }
      const enc = findEncounter(this.sys, this.s.body, this.s.r, this.s.v, this.t, el, chunk);
      if (enc && enc.dt <= chunk) {
        chunk = enc.dt;
        event = "enter";
        child = enc.child;
      }
      const p = propagateKepler(this.s.r, this.s.v, mu, chunk);
      this.t += chunk;
      left -= chunk;
      this.s = { body: this.s.body, r: p.r, v: p.v };
      if (event) this.planVersion++;
      if (event === "exit") {
        const from = this.body.name;
        this.s = toParent(this.sys, this.s, this.t);
        this.say(`Sphere of influence: ${from} → ${this.body.name}.`);
      } else if (event === "enter") {
        const from = this.body.name;
        this.s = toChild(this.sys, this.s, child, this.t);
        this.say(`Sphere of influence: ${from} → ${this.body.name}.`);
      } else if (event === "impact") {
        this.crashed = true;
        this.say(`Impact on ${this.body.name}.`);
      }
    }
    // Hold modes keep pointing on rails: the craft is turned to the direction at once.
    const d = this.holdDirection();
    if (d) this.att = { q: quatFromTo(NOSE, d), w: [0, 0, 0] };
    else this.att = { q: this.att.q, w: [0, 0, 0] };
  }

  /** The craft's state relative to its target, in its frame. */
  relativeToTarget(): { r: V3; v: V3 } | null {
    if (!this.target) return null;
    const ts = targetStateIn(this.sys, this.target, this.s.body, this.t);
    return { r: sub(this.s.r, ts.r), v: sub(this.s.v, ts.v) };
  }
}

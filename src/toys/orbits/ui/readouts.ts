// What the instruments show, computed from the flight alone: the same
// function feeds the live panels (from the engine, a few times a second) and
// the static face (on the server, from the scenario's first instant), so the
// page's numbers are real before any script runs.

import { apoapsis, periapsis, period, stateToElements } from "../sim/elements";
import type { Flight, Hold } from "../sim/flight";
import type { GravityModel } from "../sim/gravity";
import type { Integrator } from "../sim/integrators";
import { halfDvLead, massAfter } from "../sim/rocket";
import type { Scenario } from "../sim/scenarios";
import { ONDRA, PELL, type SystemParams } from "../sim/system";
import { targetName, targetParent, targetStateIn } from "../sim/targets";
import { hohmann, phaseAngle, visViva } from "../sim/transfer";
import { norm, sub, type V3 } from "../sim/vec";
import type { Quality, Techniques } from "./settings";

export const WARPS = [1, 2, 5, 10, 50, 100, 1_000, 10_000, 100_000];

export type Snapshot = {
  ready: boolean;
  t: number;
  paused: boolean;
  view: "flight" | "map";
  scenario: { id: string; title: string; goal: string; hint: string; status: string; done: boolean };
  warpIndex: number;
  warpActual: number;
  limited: boolean;
  onRails: boolean;
  body: string;
  altitude: number;
  speed: number;
  el: { a: number; e: number; i: number; pe: number; ap: number; T: number; raan: number; argp: number; nu: number; r: number; mu: number };
  energy: number;
  drift: number;
  throttle: number;
  hold: Hold;
  autopilot: string | null;
  dvLeft: number;
  dvUsed: number;
  fuel: number;
  mass: number;
  crashed: boolean;
  nodes: { id: number; t: number; dv: V3; dvMag: number; duration: number; start: number; onPath: boolean }[];
  selected: number | null;
  target: { name: string; dist: number; relV: number; phase: number | null; closest: { d: number; t: number } | null } | null;
  maths: {
    vis: { mu: number; r: number; a: number; v: number };
    period: number;
    hohmann: { r1: number; r2: number; dv1: number; dv2: number; tof: number; phase: number; name: string } | null;
    rocket: { ve: number; m0: number; dry: number; dv: number };
    burn: { dv: number; m0: number; m1: number; F: number; duration: number; lead: number } | null;
  };
  integrator: Integrator;
  model: GravityModel;
  rails: boolean;
  compare: boolean;
  compareResult: { km: number; after: number } | null;
  techniques: Techniques;
  quality: Quality;
  params: SystemParams;
  frameMs: number | null;
  cpuMs: number | null;
  gpuMs: number | null;
  scale: number;
  device: string;
  log: string[];
  lab: { running: boolean; perOrbit: number; result: { euler: number; verlet: number; rk4: number } | null };
  reduced: boolean;
};

/** What the engine knows that the flight does not. */
export type Context = Omit<
  Snapshot,
  | "t"
  | "body"
  | "altitude"
  | "speed"
  | "el"
  | "energy"
  | "throttle"
  | "hold"
  | "autopilot"
  | "dvLeft"
  | "dvUsed"
  | "fuel"
  | "mass"
  | "crashed"
  | "nodes"
  | "target"
  | "maths"
  | "integrator"
  | "model"
  | "rails"
  | "log"
  | "scenario"
> & { scenario: Scenario; status: { done: boolean; status: string }; doneAt: number | null };

export function readouts(f: Flight, ctx: Context): Snapshot {
  const el = stateToElements(f.s.r, f.s.v, f.mu);
  const R = f.body.radius;
  const plan = f.plan();
  const sorted = [...f.nodes].sort((a, b) => a.t - b.t);
  let target: Snapshot["target"] = null;
  if (f.target) {
    const ts = targetStateIn(f.sys, f.target, f.s.body, f.t);
    const lastLeg = [...plan.legs].reverse().find((l) => l) ?? plan.base;
    const closest = lastLeg.closest ?? plan.base.closest;
    const parent = targetParent(f.sys, f.target);
    target = {
      name: targetName(f.sys, f.target),
      dist: norm(sub(ts.r, f.s.r)),
      relV: norm(sub(ts.v, f.s.v)),
      phase: parent === f.s.body ? phaseAngle(f.s.r, f.s.v, ts.r) : null,
      closest: closest ? { d: closest.d, t: closest.t } : null,
    };
  }
  // The Hohmann numbers: to the target if it orbits the same body, else to Pell from Ondra.
  let hoh: Snapshot["maths"]["hohmann"] = null;
  const tgt =
    f.target && targetParent(f.sys, f.target) === f.s.body
      ? f.target
      : f.s.body === ONDRA
        ? ({ kind: "body", index: PELL } as const)
        : null;
  if (tgt && el.e < 1) {
    const ts = targetStateIn(f.sys, tgt, f.s.body, f.t);
    const r1 = el.a;
    const r2 = stateToElements(ts.r, ts.v, f.mu).a;
    const h = hohmann(f.mu, r1, r2);
    hoh = { r1, r2, dv1: h.dv1, dv2: h.dv2, tof: h.tof, phase: h.phase, name: targetName(f.sys, tgt) };
  }
  const node = sorted[0];
  let burn: Snapshot["maths"]["burn"] = null;
  if (node) {
    const dv = norm(node.dv);
    const m1 = massAfter(f.mass, dv, f.engine.ve);
    burn = {
      dv,
      m0: f.mass,
      m1,
      F: f.engine.thrust,
      duration: ((f.mass - m1) * f.engine.ve) / f.engine.thrust,
      lead: halfDvLead(f.mass, dv, f.engine),
    };
  }
  const r = norm(f.s.r);
  const { scenario, status, doneAt, ...rest } = ctx;
  return {
    ...rest,
    t: f.t,
    scenario: {
      id: scenario.id,
      title: scenario.title,
      goal: scenario.goal,
      hint: scenario.hint,
      status: status.status,
      done: doneAt !== null,
    },
    body: f.body.name,
    altitude: r - R,
    speed: norm(f.s.v),
    el: {
      a: el.a,
      e: el.e,
      i: el.i,
      pe: periapsis(el) - R,
      ap: el.e < 1 ? apoapsis(el) - R : Infinity,
      T: period(el),
      raan: el.raan,
      argp: el.argp,
      nu: el.nu,
      r,
      mu: f.mu,
    },
    energy: f.energy(),
    throttle: f.throttle,
    hold: f.hold,
    autopilot: f.autopilot ? f.autopilot.phase : null,
    dvLeft: f.dvLeft,
    dvUsed: f.dvUsed,
    fuel: f.fuel,
    mass: f.mass,
    crashed: f.crashed,
    nodes: sorted.map((n, i) => {
      const timing = f.nodeTiming(n);
      return { id: n.id, t: n.t, dv: n.dv, dvMag: timing.dv, duration: timing.duration, start: timing.start, onPath: !!plan.atNode[i] };
    }),
    target,
    maths: {
      vis: { mu: f.mu, r, a: el.a, v: visViva(f.mu, r, el.a) },
      period: period(el),
      hohmann: hoh,
      rocket: { ve: f.engine.ve, m0: f.mass, dry: f.engine.dry, dv: f.dvLeft },
      burn,
    },
    integrator: f.integrator,
    model: f.model,
    rails: f.rails,
    log: f.log.slice(-6).map((l) => l.text),
  };
}

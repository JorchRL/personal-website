// What the craft can target: a body, or a vessel on rails (the station in the
// rendezvous). A vessel has no gravity; it is a state about a body, carried
// along its conic exactly.

import { propagateKepler } from "./propagate";
import { bodyPositionIn, bodyStateRel, type System } from "./system";
import { reframe } from "./frames";
import type { V3 } from "./vec";

export type Vessel = { name: string; body: number; t0: number; r0: V3; v0: V3 };

export type Target = { kind: "body"; index: number } | { kind: "vessel"; vessel: Vessel };

export function targetName(sys: System, target: Target): string {
  return target.kind === "body" ? sys.bodies[target.index].name : target.vessel.name;
}

/** The vessel's state about its own body at time t. */
export function vesselState(vessel: Vessel, sys: System, t: number): { r: V3; v: V3 } {
  return propagateKepler(vessel.r0, vessel.v0, sys.bodies[vessel.body].mu, t - vessel.t0);
}

/** The body a target orbits (the frame its own orbit is described in). */
export function targetParent(sys: System, target: Target): number | null {
  return target.kind === "body" ? sys.bodies[target.index].parent : target.vessel.body;
}

/** The target's position and velocity in body `frame`'s frame at time t. */
export function targetStateIn(sys: System, target: Target, frame: number, t: number): { r: V3; v: V3 } {
  if (target.kind === "body") {
    if (target.index === frame) return { r: [0, 0, 0], v: [0, 0, 0] };
    const parent = sys.bodies[target.index].parent;
    if (parent === frame) return bodyStateRel(sys, target.index, t);
    const s = reframe(sys, { body: target.index, r: [0, 0, 0], v: [0, 0, 0] }, frame, t);
    return { r: s.r, v: s.v };
  }
  const s = vesselState(target.vessel, sys, t);
  if (target.vessel.body === frame) return s;
  const out = reframe(sys, { body: target.vessel.body, r: s.r, v: s.v }, frame, t);
  return { r: out.r, v: out.v };
}

/** The target's position in body `frame`'s frame (cheaper when only position is needed). */
export function targetPositionIn(sys: System, target: Target, frame: number, t: number): V3 {
  if (target.kind === "body") return bodyPositionIn(sys, target.index, frame, t);
  return targetStateIn(sys, target, frame, t).r;
}

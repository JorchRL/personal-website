// Patched conics: which body's sphere of influence the craft is in, and moving
// its state from one body's frame to another's.
//
// The craft's position and velocity are always kept relative to the body
// whose sphere it is in (its "frame body"), so the numbers near the craft stay
// small and precise. Crossing a sphere's edge changes the frame body: the
// state is re-expressed by adding or subtracting that body's own position and
// velocity at the same instant. The craft's inertial position and velocity do
// not change at a crossing; only the description does (a test checks both).

import { bodyStateRel, childrenOf, type System } from "./system";
import { add, norm, sub, type V3 } from "./vec";

export type FrameState = { body: number; r: V3; v: V3 };

/** The state re-expressed about the frame body's parent. */
export function toParent(sys: System, s: FrameState, t: number): FrameState {
  const parent = sys.bodies[s.body].parent;
  if (parent === null) return s;
  const b = bodyStateRel(sys, s.body, t);
  return { body: parent, r: add(s.r, b.r), v: add(s.v, b.v) };
}

/** The state re-expressed about a child of the frame body. */
export function toChild(sys: System, s: FrameState, child: number, t: number): FrameState {
  const b = bodyStateRel(sys, child, t);
  return { body: child, r: sub(s.r, b.r), v: sub(s.v, b.v) };
}

/**
 * The sphere the craft belongs in at time t, if it is not the one it is in:
 * outside its frame body's sphere, the parent's; inside a child's sphere, the
 * child's. Returns null when nothing changes.
 */
export function soiTransition(sys: System, s: FrameState, t: number): FrameState | null {
  const body = sys.bodies[s.body];
  if (body.parent !== null && norm(s.r) > body.soi) return toParent(sys, s, t);
  for (const c of childrenOf(sys, s.body)) {
    const p = bodyStateRel(sys, c, t).r;
    if (norm(sub(s.r, p)) < sys.bodies[c].soi) return toChild(sys, s, c, t);
  }
  return null;
}

/** Re-expresses a state in any body's frame (up to the star, then down). */
export function reframe(sys: System, s: FrameState, target: number, t: number): FrameState {
  let cur = s;
  const up: number[] = [];
  for (let i: number | null = target; i !== null; i = sys.bodies[i].parent) up.push(i);
  while (!up.includes(cur.body)) cur = toParent(sys, cur, t);
  const down = up.slice(0, up.indexOf(cur.body)).reverse();
  for (const c of down) cur = toChild(sys, cur, c, t);
  return cur;
}

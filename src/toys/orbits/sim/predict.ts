// The trajectory ahead under patched conics: a chain of conic segments, one
// per sphere of influence the craft will pass through, found without
// integrating anything.
//
// From a state, the segment is the conic about the frame body. It ends at the
// first of: leaving the sphere (a radius crossing, solved on the conic),
// hitting the surface (the same), entering a child's sphere (found by stepping
// along the conic in steps short enough that the craft cannot cross the
// sphere between two of them, then bisecting), or the horizon (a few
// revolutions). At a sphere change the state is re-expressed in the next body's
// frame and the next segment begins. Along the way it marks periapsis,
// apoapsis, the nodes, the sphere changes and the closest approach to a target.
//
// Manoeuvre nodes chain: each node's burn is applied to the trajectory
// before it, and a new trajectory is predicted from there.

import { apoapsis, periapsis, perifocalAxes, positionAt, stateToElements, type Elements } from "./elements";
import { arcPoints, timeToAnomaly, timeToRadius } from "./conic";
import { toParent, type FrameState } from "./frames";
import { propagateKepler } from "./propagate";
import { ancestry, bodyStateRel, childrenOf, type System } from "./system";
import { targetParent, targetPositionIn, type Target } from "./targets";
import { angle, cross, dot, norm, normalize, sub, type V3 } from "./vec";

export type MarkerKind = "Ap" | "Pe" | "AN" | "DN" | "exit" | "enter" | "impact" | "closest";

export type Marker = {
  kind: MarkerKind;
  t: number;
  /** Position in the segment's body frame. */
  r: V3;
  seg: number;
  /** Altitude (Ap, Pe), relative inclination (AN, DN, rad) or distance (closest). */
  value: number;
};

export type Segment = {
  body: number;
  t0: number;
  t1: number;
  r0: V3;
  v0: V3;
  el: Elements;
  end: "horizon" | "exit" | "enter" | "impact";
  /** The body whose sphere the segment ends by entering. */
  next?: number;
  /**
   * Where the body's position is taken to draw this segment: null to draw it
   * about the body wherever the body is now (the start body and its parents);
   * a time to draw it about where the body will be then (a moon at encounter).
   */
  anchorT: number | null;
  points: V3[];
  times: number[];
};

export type Closest = { t: number; d: number; seg: number; craft: V3; target: V3 };

export type Trajectory = { segments: Segment[]; markers: Marker[]; closest: Closest | null };

export type PredictOptions = {
  /** How many revolutions of a closed orbit to search for encounters. */
  revolutions?: number;
  maxSegments?: number;
  /** Longest look-ahead (s). */
  maxTime?: number;
  target?: Target | null;
  /** Points per segment. */
  resolution?: number;
};

const DEFAULTS = { revolutions: 3, maxSegments: 5, maxTime: 60 * 86400, resolution: 240 };

/** The state at time t + dt along a segment's conic. */
export function stateOnSegment(sys: System, seg: Segment, t: number): FrameState {
  const s = propagateKepler(seg.r0, seg.v0, sys.bodies[seg.body].mu, t - seg.t0);
  return { body: seg.body, r: s.r, v: s.v };
}

/** The craft's state at absolute time t on a trajectory, if t falls within it. */
export function stateAt(sys: System, traj: Trajectory, t: number): FrameState | null {
  for (const seg of traj.segments) if (t >= seg.t0 - 1e-6 && t <= seg.t1 + 1e-6) return stateOnSegment(sys, seg, t);
  return null;
}

/** The first time a child's sphere is entered within dtMax of t0, or null. */
export function findEncounter(
  sys: System,
  body: number,
  r0: V3,
  v0: V3,
  t0: number,
  el: Elements,
  dtMax: number,
): { dt: number; child: number } | null {
  const mu = sys.bodies[body].mu;
  const rp = periapsis(el);
  const ra = el.e < 1 ? apoapsis(el) : Infinity;
  const vmax = Math.sqrt(mu * (2 / rp - 1 / el.a));
  let best: { dt: number; child: number } | null = null;
  for (const c of childrenOf(sys, body)) {
    const cb = sys.bodies[c];
    const co = cb.orbit!;
    const lo = co.a * (1 - co.e) - cb.soi;
    const hi = co.a * (1 + co.e) + cb.soi;
    if (ra < lo || rp > hi) continue;
    const vc = Math.sqrt(mu * (2 / (co.a * (1 - co.e)) - 1 / co.a));
    const limit = best ? best.dt : dtMax;
    const step = Math.max(cb.soi / (2 * (vmax + vc)), limit / 6000);
    const gap = (tau: number) => {
      const s = propagateKepler(r0, v0, mu, tau);
      return norm(sub(s.r, bodyStateRel(sys, c, t0 + tau).r)) - cb.soi;
    };
    let prev = 0;
    for (let tau = step; prev < limit; tau += step) {
      const tt = Math.min(tau, limit);
      if (gap(tt) < 0) {
        let lo2 = prev;
        let hi2 = tt;
        for (let k = 0; k < 50 && hi2 - lo2 > 1e-4; k++) {
          const mid = (lo2 + hi2) / 2;
          if (gap(mid) < 0) hi2 = mid;
          else lo2 = mid;
        }
        if (!best || hi2 < best.dt) best = { dt: hi2, child: c };
        break;
      }
      prev = tt;
    }
  }
  return best;
}

/** The plane AN/DN are measured against: the target's orbit if it shares this frame, else the equator. */
function referenceNormal(sys: System, body: number, t: number, target: Target | null | undefined): V3 {
  if (target && targetParent(sys, target) === body) {
    if (target.kind === "body") {
      const s = bodyStateRel(sys, target.index, t);
      return normalize(cross(s.r, s.v));
    }
    return normalize(cross(target.vessel.r0, target.vessel.v0));
  }
  return [0, 0, 1];
}

function segmentMarkers(sys: System, seg: Segment, index: number, target: Target | null | undefined): Marker[] {
  const out: Marker[] = [];
  const R = sys.bodies[seg.body].radius;
  const el = seg.el;
  const dur = seg.t1 - seg.t0;
  const tPe = timeToAnomaly(el, 0);
  if (tPe !== null && tPe <= dur && el.e > 1e-6)
    out.push({ kind: "Pe", t: seg.t0 + tPe, r: positionAt(el, 0), seg: index, value: periapsis(el) - R });
  if (el.e < 1 && el.e > 1e-6) {
    const tAp = timeToAnomaly(el, Math.PI);
    if (tAp !== null && tAp <= dur)
      out.push({ kind: "Ap", t: seg.t0 + tAp, r: positionAt(el, Math.PI), seg: index, value: apoapsis(el) - R });
  }
  const href = referenceNormal(sys, seg.body, seg.t0, target);
  const h = cross(seg.r0, seg.v0);
  const rel = angle(href, h);
  if (rel > 1e-4 && rel < Math.PI - 1e-4) {
    const an = cross(href, h);
    const { P, Q } = perifocalAxes(el);
    const nuAN = Math.atan2(dot(an, Q), dot(an, P));
    for (const [kind, nu] of [
      ["AN", nuAN],
      ["DN", nuAN + Math.PI],
    ] as const) {
      const tN = timeToAnomaly(el, nu);
      if (tN !== null && tN <= dur) out.push({ kind, t: seg.t0 + tN, r: positionAt(el, nu), seg: index, value: rel });
    }
  }
  if (seg.end !== "horizon") {
    const end = stateOnSegment(sys, seg, seg.t1);
    out.push({
      kind: seg.end === "impact" ? "impact" : seg.end === "exit" ? "exit" : "enter",
      t: seg.t1,
      r: end.r,
      seg: index,
      value: 0,
    });
  }
  return out;
}

/** Closest approach to the target over segments that share a frame with it. */
function closestApproach(sys: System, segs: Segment[], target: Target): Closest | null {
  let best: Closest | null = null;
  segs.forEach((seg, index) => {
    const inTarget = target.kind === "body" && target.index === seg.body;
    if (!inTarget && targetParent(sys, target) !== seg.body) return;
    const dist = (t: number) => {
      const c = stateOnSegment(sys, seg, t).r;
      const p = inTarget ? ([0, 0, 0] as V3) : targetPositionIn(sys, target, seg.body, t);
      return norm(sub(c, p));
    };
    const N = 360;
    const dur = seg.t1 - seg.t0;
    let bi = 0;
    let bd = Infinity;
    for (let k = 0; k <= N; k++) {
      const d = dist(seg.t0 + (dur * k) / N);
      if (d < bd) {
        bd = d;
        bi = k;
      }
    }
    // Golden-section search between the neighbouring samples.
    let a = seg.t0 + (dur * Math.max(0, bi - 1)) / N;
    let b = seg.t0 + (dur * Math.min(N, bi + 1)) / N;
    const g = (Math.sqrt(5) - 1) / 2;
    let x1 = b - g * (b - a);
    let x2 = a + g * (b - a);
    let f1 = dist(x1);
    let f2 = dist(x2);
    for (let k = 0; k < 60 && b - a > 1e-3; k++) {
      if (f1 < f2) {
        b = x2;
        x2 = x1;
        f2 = f1;
        x1 = b - g * (b - a);
        f1 = dist(x1);
      } else {
        a = x1;
        x1 = x2;
        f1 = f2;
        x2 = a + g * (b - a);
        f2 = dist(x2);
      }
    }
    const t = (a + b) / 2;
    const d = Math.min(dist(t), bd);
    if (!best || d < best.d) {
      best = {
        t,
        d,
        seg: index,
        craft: stateOnSegment(sys, seg, t).r,
        target: inTarget ? [0, 0, 0] : targetPositionIn(sys, target, seg.body, t),
      };
    }
  });
  return best;
}

/** The patched-conic trajectory from a state at time t. */
export function predictPatched(sys: System, start: FrameState, t: number, options: PredictOptions = {}): Trajectory {
  const o = { ...DEFAULTS, ...options };
  const segments: Segment[] = [];
  const markers: Marker[] = [];
  const homeChain = ancestry(sys, start.body);
  let s = start;
  let now = t;
  const tLimit = t + o.maxTime;
  for (let k = 0; k < o.maxSegments && now < tLimit; k++) {
    const body = sys.bodies[s.body];
    const el = stateToElements(s.r, s.v, body.mu);
    const T = el.e < 1 ? 2 * Math.PI * Math.sqrt(el.a ** 3 / body.mu) : Infinity;
    let window = Math.min(el.e < 1 ? o.revolutions * T : Infinity, tLimit - now);
    let end: Segment["end"] = "horizon";
    let next: FrameState | null = null;

    const tExit = body.parent !== null ? timeToRadius(el, body.soi, true) : null;
    if (tExit !== null && tExit < window) {
      window = tExit;
      end = "exit";
    }
    const tImpact = timeToRadius(el, body.radius, false);
    if (tImpact !== null && tImpact < window) {
      window = tImpact;
      end = "impact";
    }
    if (!Number.isFinite(window)) window = Math.min(tLimit - now, 30 * 86400);
    const enc = findEncounter(sys, s.body, s.r, s.v, now, el, window);
    if (enc && enc.dt < window) {
      window = enc.dt;
      end = "enter";
    }
    const seg: Segment = {
      body: s.body,
      t0: now,
      t1: now + window,
      r0: s.r,
      v0: s.v,
      el,
      end,
      anchorT: homeChain.includes(s.body) ? null : now,
      points: [],
      times: [],
    };
    if (end === "enter") seg.next = enc!.child;
    const drawDt = el.e < 1 ? Math.min(window, T) : window;
    const arc = arcPoints(el, drawDt, o.resolution);
    seg.points = arc.points;
    seg.times = arc.times.map((x) => x + now);
    segments.push(seg);
    markers.push(...segmentMarkers(sys, seg, segments.length - 1, o.target));

    if (end === "horizon" || end === "impact") break;
    const at = stateOnSegment(sys, seg, seg.t1);
    if (end === "enter") {
      const b = bodyStateRel(sys, enc!.child, seg.t1);
      next = { body: enc!.child, r: sub(at.r, b.r), v: sub(at.v, b.v) };
    } else {
      next = toParent(sys, at, seg.t1);
    }
    if (!next) break;
    s = next;
    now = seg.t1;
  }
  const closest = o.target ? closestApproach(sys, segments, o.target) : null;
  if (closest) markers.push({ kind: "closest", t: closest.t, r: closest.craft, seg: closest.seg, value: closest.d });
  return { segments, markers, closest };
}

// ---- manoeuvre nodes ----

/** A planned burn at time t: Δv along prograde, normal and radial-out (m/s). */
export type ManeuverNode = { id: number; t: number; dv: V3 };

/** The node frame at a state: prograde (along v), normal (along r × v), radial out (prograde × normal: in the plane, away from the body). */
export function nodeBasis(r: V3, v: V3): { P: V3; N: V3; R: V3 } {
  const P = normalize(v);
  const N = normalize(cross(r, v));
  const R = cross(P, N);
  return { P, N, R };
}

/** A node's Δv as a vector in the frame body's frame. */
export function burnVector(r: V3, v: V3, dv: V3): V3 {
  const { P, N, R } = nodeBasis(r, v);
  return [
    P[0] * dv[0] + N[0] * dv[1] + R[0] * dv[2],
    P[1] * dv[0] + N[1] * dv[1] + R[1] * dv[2],
    P[2] * dv[0] + N[2] * dv[1] + R[2] * dv[2],
  ];
}

export type Plan = {
  base: Trajectory;
  /** One per node, in time order: the trajectory after that node's burn (null if the node is not on the path). */
  legs: (Trajectory | null)[];
  /** The state at each node, before its burn. */
  atNode: (FrameState | null)[];
};

export function predictPlan(
  sys: System,
  start: FrameState,
  t: number,
  nodes: ManeuverNode[],
  options: PredictOptions = {},
): Plan {
  const base = predictPatched(sys, start, t, options);
  const legs: (Trajectory | null)[] = [];
  const atNode: (FrameState | null)[] = [];
  let prev: Trajectory | null = base;
  for (const node of [...nodes].sort((a, b) => a.t - b.t)) {
    const s = prev && node.t >= t ? stateAt(sys, prev, node.t) : null;
    atNode.push(s);
    if (!s) {
      legs.push(null);
      prev = null;
      continue;
    }
    const dv = burnVector(s.r, s.v, node.dv);
    const after: FrameState = { body: s.body, r: s.r, v: [s.v[0] + dv[0], s.v[1] + dv[1], s.v[2] + dv[2]] };
    const leg = predictPatched(sys, after, node.t, options);
    legs.push(leg);
    prev = leg;
  }
  return { base, legs, atNode };
}

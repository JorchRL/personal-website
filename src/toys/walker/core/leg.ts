// A leg: where it hangs on the body, how long its segments are, how far each
// joint may turn, and the solve that poses it for a foot position in the
// world. The leg has four segments, like a harvestman's: a short coxa that
// yaws about the body's up axis, then femur, tibia and tarsus bending in the
// plane the coxa faces. So the 3D problem splits in two: the yaw (one atan2,
// clamped), then a planar chain (ik.ts).

import { fabrik, fk, solveTwoBone, type Limit } from "./ik";
import { add, clamp, dist, scale, sub, toLocal, toWorld, v3, wrapAngle, type Basis, type V3 } from "./math";

export type LegDef = {
  /** "L1" … "R4": side, then the pair's place from the front (1 is the front pair). */
  name: string;
  side: -1 | 1;
  /** 0 is the front pair. */
  pair: number;
  /** Where the leg hangs on the body, in the body's frame. */
  mount: V3;
  /** The leg's resting direction in the body's frame: radians from forward (+x) toward the right (+z). */
  restYaw: number;
  /** How far the coxa may turn either way from rest. */
  yawLimit: number;
  /** Coxa, femur, tibia, tarsus, metres. */
  lengths: [number, number, number, number];
  /** Femur elevation, knee bend, ankle bend (radians; see ik.ts for the sign). */
  limits: [Limit, Limit, Limit];
  /** The foot's resting reach from the mount, horizontally, metres. */
  reach: number;
};

export type Solver = "analytic" | "fabrik";

export type LegPose = {
  /** Mount, coxa's end (hip), knee, ankle, tip, in the world. */
  joints: [V3, V3, V3, V3, V3];
  /** Coxa yaw (body frame), then femur, knee, ankle. */
  yaw: number;
  angles: [number, number, number];
  /** Distance from the solved tip to the asked-for foot position. */
  error: number;
};

/** The tarsus points this far below the leg's outward direction in the analytic solve (−80°). */
const TARSUS_ANGLE = (-80 * Math.PI) / 180;
/** FABRIK's starting pose: femur raised, knee and ankle bent down. */
const FABRIK_REST = [0.9, -1.6, -0.9];

/** Legs for a body of `pairs` pairs, front to back, alternating left and right. */
export function makeLegs(pairs: number): LegDef[] {
  const legs: LegDef[] = [];
  const span = 0.42; // front mount to back mount, metres
  for (let pair = 0; pair < pairs; pair++) {
    const t = pairs === 1 ? 0.5 : pair / (pairs - 1);
    // Fanned: the front legs reach forward, the back legs back.
    const fan = ((38 + t * 104) * Math.PI) / 180;
    for (const side of [-1, 1] as const) {
      legs.push({
        name: `${side < 0 ? "L" : "R"}${pair + 1}`,
        side,
        pair,
        mount: v3(span / 2 - t * span, -0.02, side * (0.13 - 0.03 * Math.abs(t - 0.5))),
        restYaw: side * fan,
        yawLimit: 0.75,
        lengths: [0.08, 0.6, 0.76, 0.34],
        limits: [
          { min: -0.6, max: 1.45 },
          { min: -2.7, max: -0.2 },
          { min: -1.9, max: 0.35 },
        ],
        reach: 1.12 - 0.08 * Math.sin(t * Math.PI),
      });
    }
  }
  return legs;
}

/** Where a leg's foot rests, in the body's frame (on the body's own ground plane, height left to the planner). */
export function homeLocal(leg: LegDef): V3 {
  return v3(
    leg.mount.x + Math.cos(leg.restYaw) * leg.reach,
    0,
    leg.mount.z + Math.sin(leg.restYaw) * leg.reach,
  );
}

/**
 * Poses a leg for a foot position in the world. Never throws, never returns
 * NaN: an unreachable foot leaves the leg stretched toward it, and `error`
 * says by how much.
 */
export function solveLeg(leg: LegDef, origin: V3, basis: Basis, foot: V3, solver: Solver): LegPose {
  const [lc, lf, lt, ls] = leg.lengths;
  const local = toLocal(origin, basis, foot);
  const rel = sub(local, leg.mount);
  // The hip's yaw toward the foot, within its limits.
  const toward = Math.hypot(rel.x, rel.z) > 1e-6 ? Math.atan2(rel.z, rel.x) : leg.restYaw;
  const yaw = leg.restYaw + clamp(wrapAngle(toward - leg.restYaw), -leg.yawLimit, leg.yawLimit);
  const out = v3(Math.cos(yaw), 0, Math.sin(yaw));
  const hip = add(leg.mount, scale(out, lc));
  // The foot in the leg's plane: u outward, v up (the body's up).
  const d = sub(local, hip);
  const target = { x: d.x * out.x + d.z * out.z, y: d.y };
  const [femur, knee, ankle] = leg.limits;
  let angles: [number, number, number];
  if (solver === "analytic") {
    // The tarsus hangs at a fixed angle; two bones reach its top.
    const ankleAt = { x: target.x - ls * Math.cos(TARSUS_ANGLE), y: target.y - ls * Math.sin(TARSUS_ANGLE) };
    const two = solveTwoBone(ankleAt, lf, lt, femur, knee);
    const a3 = clamp(wrapAngle(TARSUS_ANGLE - two.angles[0] - two.angles[1]), ankle.min, ankle.max);
    angles = [two.angles[0], two.angles[1], a3];
  } else {
    // From the rest pose every time: the pose is then a function of the foot's
    // position alone, so it cannot drift toward a limit over many frames.
    const r = fabrik(target, [lf, lt, ls], leg.limits, FABRIK_REST, 24, 2e-4);
    angles = [r.angles[0], r.angles[1], r.angles[2]];
  }
  const plane = fk([lf, lt, ls], angles);
  const at = (p: { x: number; y: number }) =>
    toWorld(origin, basis, v3(hip.x + out.x * p.x, hip.y + p.y, hip.z + out.z * p.x));
  const joints: [V3, V3, V3, V3, V3] = [
    toWorld(origin, basis, leg.mount),
    toWorld(origin, basis, hip),
    at(plane[1]),
    at(plane[2]),
    at(plane[3]),
  ];
  return { joints, yaw, angles, error: dist(joints[4], foot) };
}

/** The farthest the leg reaches from its hip: every segment after the coxa straight. */
export function maxReach(leg: LegDef) {
  return leg.lengths[1] + leg.lengths[2] + leg.lengths[3];
}

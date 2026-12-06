// Inverse kinematics for a leg, in the leg's own plane. Once the hip has
// turned the leg toward its foot (a yaw about the body's up axis, solved in
// leg.ts), every joint after it bends about the same axis, so the rest is a
// planar problem: u is outward along the leg, v is up.
//
// Angles: the first is the femur's elevation from +u; each later one is
// relative to the segment before it. Negative bends downward, so a knee that
// only bends negative stays above the line from hip to foot: that sign is the
// pole, the side the knee points to.
//
// Two solvers:
//   solveTwoBone: the closed form (law of cosines) for two segments, with the
//     knee's limits turned into a range of reachable distances.
//   fabrik: Forward And Backward Reaching IK for any number of segments, with
//     the joints' limits applied in both passes.
// Both give back the angles they could reach, never NaN, whether or not the
// target was reachable.

import { clamp, wrapAngle, type V2 } from "./math";

export type Limit = { min: number; max: number };

export type IkResult = {
  angles: number[];
  /** Joint positions from the root (0, 0) to the tip. */
  joints: V2[];
  /** Distance from the tip to the target. */
  error: number;
};

/** Forward kinematics: the joints' positions for these angles, from the root at the origin. */
export function fk(lengths: number[], angles: number[]): V2[] {
  const joints: V2[] = [{ x: 0, y: 0 }];
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < lengths.length; i++) {
    a += angles[i];
    x += lengths[i] * Math.cos(a);
    y += lengths[i] * Math.sin(a);
    joints.push({ x, y });
  }
  return joints;
}

function result(lengths: number[], angles: number[], target: V2): IkResult {
  const joints = fk(lengths, angles);
  const tip = joints[joints.length - 1];
  return { angles, joints, error: Math.hypot(tip.x - target.x, tip.y - target.y) };
}

/**
 * Two segments, closed form. The knee's relative angle θ₂ sets the distance
 * from root to tip, d² = l₁² + l₂² + 2·l₁·l₂·cos θ₂, so its limits bound d:
 * a target nearer or farther than that is reached as near as the knee allows,
 * in the target's direction. Then the femur's elevation is the target's
 * direction plus the angle the bent knee adds; if that breaks the femur's
 * limits, the femur stops at its limit and the knee points the tibia at the
 * target as well as its own limits let it.
 */
export function solveTwoBone(target: V2, l1: number, l2: number, femur: Limit, knee: Limit): IkResult {
  const lengths = [l1, l2];
  // The distances the knee's limits allow (cos is even, so the limit nearer
  // zero gives the longest reach).
  const reachOf = (theta: number) => Math.sqrt(Math.max(0, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(theta)));
  const r1 = reachOf(knee.min);
  const r2 = reachOf(knee.max);
  const dMin = Math.min(r1, r2);
  const dMax = Math.max(r1, r2);
  const d = clamp(Math.hypot(target.x, target.y), dMin, dMax);
  const cos2 = clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1);
  // Knee bent downward (θ₂ ≤ 0) if its limits allow it; otherwise upward.
  const bendDown = knee.max <= 0 || (knee.min < 0 && -knee.min >= knee.max);
  let theta2 = clamp((bendDown ? -1 : 1) * Math.acos(cos2), knee.min, knee.max);
  const toTarget = Math.atan2(target.y, target.x);
  let theta1 = toTarget - Math.atan2(l2 * Math.sin(theta2), l1 + l2 * Math.cos(theta2));
  theta1 = wrapAngle(theta1);
  if (theta1 < femur.min || theta1 > femur.max) {
    theta1 = clamp(theta1, femur.min, femur.max);
    const kx = l1 * Math.cos(theta1);
    const ky = l1 * Math.sin(theta1);
    theta2 = clamp(wrapAngle(Math.atan2(target.y - ky, target.x - kx) - theta1), knee.min, knee.max);
  }
  return result(lengths, [theta1, theta2], target);
}


/**
 * FABRIK (Aristidou and Lasenby's Forward And Backward Reaching IK):
 * alternately drag the chain's tip onto the target (backward: each joint
 * pulled along the line to the one after it) and pin its root back (forward:
 * each joint placed from the one before it). Joint limits are applied in both
 * passes: the backward pass keeps each bend within the limits of the joint
 * after it, and the forward pass clamps every joint as it places it, so the
 * chain it returns always respects them.
 *
 * With hard limits FABRIK is not guaranteed to converge: near the edge of what
 * the limits allow it can wander off. So it keeps the best pose it has met
 * (starting with `initial`) and returns that one.
 */
export function fabrik(
  target: V2,
  lengths: number[],
  limits: Limit[],
  initial: number[],
  maxIterations = 24,
  tolerance = 1e-4,
): IkResult & { iterations: number } {
  const n = lengths.length;
  const angles = initial.map((a, i) => clamp(a, limits[i].min, limits[i].max));
  let joints = fk(lengths, angles);
  const errorOf = (js: V2[]) => Math.hypot(js[n].x - target.x, js[n].y - target.y);
  let best = { angles: angles.slice(), joints, error: errorOf(joints) };
  let iterations = 0;
  while (iterations < maxIterations && best.error >= tolerance) {
    iterations++;
    // Backward: the tip on the target, each joint dragged after its child,
    // the bend at the child's joint kept within that joint's limits.
    joints = joints.slice();
    joints[n] = { x: target.x, y: target.y };
    let after = NaN; // the absolute angle of segment i + 1
    for (let i = n - 1; i >= 0; i--) {
      let a = Math.atan2(joints[i + 1].y - joints[i].y, joints[i + 1].x - joints[i].x);
      if (!Number.isNaN(after)) {
        const lim = limits[i + 1];
        a = after - clamp(wrapAngle(after - a), lim.min, lim.max);
      }
      joints[i] = { x: joints[i + 1].x - Math.cos(a) * lengths[i], y: joints[i + 1].y - Math.sin(a) * lengths[i] };
      after = a;
    }
    // Forward: the root pinned, each segment pointed at where the backward
    // pass put its end, its angle clamped to the joint's limits.
    const next: V2[] = [{ x: 0, y: 0 }];
    let absolute = 0;
    for (let i = 0; i < n; i++) {
      const p = next[i];
      const want = Math.atan2(joints[i + 1].y - p.y, joints[i + 1].x - p.x);
      const rel = clamp(wrapAngle(want - absolute), limits[i].min, limits[i].max);
      angles[i] = rel;
      absolute += rel;
      next.push({ x: p.x + lengths[i] * Math.cos(absolute), y: p.y + lengths[i] * Math.sin(absolute) });
    }
    joints = next;
    const error = errorOf(joints);
    if (error < best.error) best = { angles: angles.slice(), joints, error };
  }
  return { ...best, iterations };
}

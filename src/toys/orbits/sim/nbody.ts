// The trajectory ahead under full n-body gravity, to set beside the patched
// conics: every body pulls on the craft all the time, and the path is found
// by integration (RK4), not by conics.
//
// The step adapts to the motion: h = k·√(r³/μ) for the distance r to the frame
// body (k = 1/300 of a radian of orbit, so about 1900 steps per revolution),
// so it is short at a close periapsis and long far out. The state stays in
// the frame body's frame and changes frame at sphere edges exactly as the
// craft does, only so the numbers stay small; the forces do not depend on it.
// The path is drawn by the same convention as the conics: about the frame
// body where it is now, or (for a moon) where it was at entry.

import { soiTransition, reframe, type FrameState } from "./frames";
import { gravityAccel } from "./gravity";
import { rk4Step } from "./integrators";
import { ancestry, type System } from "./system";
import { norm, sub, type V3 } from "./vec";

export type Polyline = { body: number; anchorT: number | null; points: V3[]; times: number[] };

export type NbodyPath = { lines: Polyline[]; end: FrameState; tEnd: number; impact: boolean };

const STEP_K = 1 / 300;

export function predictNbody(
  sys: System,
  start: FrameState,
  t0: number,
  duration: number,
  maxSteps = 4000,
  sampleEvery = 4,
): NbodyPath {
  const home = ancestry(sys, start.body);
  let s = start;
  let t = t0;
  let acc = gravityAccel(sys, s.body, "nbody");
  const lines: Polyline[] = [];
  let line: Polyline = { body: s.body, anchorT: null, points: [s.r], times: [t] };
  lines.push(line);
  let impact = false;
  const tEnd = t0 + duration;
  for (let step = 0; step < maxSteps && t < tEnd; step++) {
    const mu = sys.bodies[s.body].mu;
    const rn = norm(s.r);
    const h = Math.min(STEP_K * Math.sqrt((rn * rn * rn) / mu), tEnd - t);
    const [r, v] = rk4Step(t, s.r, s.v, h, acc);
    t += h;
    s = { body: s.body, r, v };
    if (norm(r) < sys.bodies[s.body].radius) {
      line.points.push(r);
      line.times.push(t);
      impact = true;
      break;
    }
    const moved = soiTransition(sys, s, t);
    if (moved) {
      line.points.push(r);
      line.times.push(t);
      s = moved;
      acc = gravityAccel(sys, s.body, "nbody");
      line = { body: s.body, anchorT: home.includes(s.body) ? null : t, points: [s.r], times: [t] };
      lines.push(line);
      continue;
    }
    if (step % sampleEvery === 0) {
      line.points.push(r);
      line.times.push(t);
    }
  }
  line.points.push(s.r);
  line.times.push(t);
  return { lines, end: s, tEnd: t, impact };
}

/** How far apart two predicted states are at the same time, measured in body `frame`'s frame (m). */
export function divergence(sys: System, a: FrameState, b: FrameState, frame: number, t: number): number {
  const ra = reframe(sys, a, frame, t).r;
  const rb = reframe(sys, b, frame, t).r;
  return norm(sub(ra, rb));
}

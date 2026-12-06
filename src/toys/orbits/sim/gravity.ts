// The craft's gravitational acceleration, in its frame body's frame, under
// either model:
//
//   patched   only the frame body pulls: a = −μ·r/|r|³. Inside a sphere of
//             influence every other body is ignored.
//   n-body    every body pulls, and since the frame body is itself
//             accelerating (on its rails), its own acceleration is taken
//             away: a = Σⱼ −μⱼ·(r − rⱼ)/|r − rⱼ|³ − a_frame. Near Ondra the
//             star's pull and Ondra's fall toward the star almost cancel;
//             what is left is the tide.

import { bodyAcceleration, bodyPositionIn, type System } from "./system";
import type { Accel } from "./integrators";
import type { V3 } from "./vec";

export type GravityModel = "patched" | "nbody";

export function gravityAccel(sys: System, frame: number, model: GravityModel): Accel {
  const mu0 = sys.bodies[frame].mu;
  if (model === "patched") {
    return (_t, r) => {
      const rn2 = r[0] * r[0] + r[1] * r[1] + r[2] * r[2];
      const k = -mu0 / (rn2 * Math.sqrt(rn2));
      return [k * r[0], k * r[1], k * r[2]];
    };
  }
  const n = sys.bodies.length;
  // One evaluation of the body positions per distinct time: RK4 asks twice at t + h/2.
  let cachedT = NaN;
  let cachedPos: V3[] = [];
  let cachedFrameAcc: V3 = [0, 0, 0];
  return (t, r) => {
    if (t !== cachedT) {
      cachedT = t;
      cachedPos = [];
      for (let j = 0; j < n; j++) cachedPos.push(bodyPositionIn(sys, j, frame, t));
      cachedFrameAcc = bodyAcceleration(sys, frame, t);
    }
    const out: V3 = [-cachedFrameAcc[0], -cachedFrameAcc[1], -cachedFrameAcc[2]];
    for (let j = 0; j < n; j++) {
      const p = cachedPos[j];
      const dx = r[0] - p[0];
      const dy = r[1] - p[1];
      const dz = r[2] - p[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      const k = -sys.bodies[j].mu / (d2 * Math.sqrt(d2));
      out[0] += k * dx;
      out[1] += k * dy;
      out[2] += k * dz;
    }
    return out;
  };
}

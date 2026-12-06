// The step planner: where a foot should land if it stepped now.
//
// Each leg has a home, its resting spot beside the body. A foot that lands on
// its home falls behind it as the body walks on, so the planner aims ahead:
// at where the home will be at the middle of the coming stance, predicting the
// body's motion from its velocity and turn rate. That target is kept inside
// the leg's zone (a circle around the current home), then a ray is cast down
// onto the ground from above it. If the ground there is too steep to stand on
// (a boulder's flank, a step's riser) or too high a step, the planner tries
// points on two rings around it and takes the nearest acceptable one.

import { homeLocal, type LegDef } from "./leg";
import { basisFromEuler, clamp, distXZ, toWorld, v3, type V3 } from "./math";
import { heightAt, raycast, type Terrain } from "./terrain";

export type BodyMotion = {
  /** The body's origin. */
  pos: V3;
  yaw: number;
  /** World velocity of the body, m/s (horizontal). */
  vel: V3;
  yawRate: number;
};

export type FootPlan = {
  /** The home, on the ground under the body's current pose. */
  home: V3;
  /** The zone's radius around the home: the planner keeps the target inside it. */
  zone: number;
  /** Where the downward ray started, and what it hit. */
  rayFrom: V3;
  target: V3;
  /** The ground's normal at the target. */
  normal: V3;
  /** Points tried because the first was too steep (empty when it was fine). */
  tried: V3[];
};

/** Steeper than this (normal's y under cos 40°) is no place for a foot. */
const MAX_SLOPE_COS = Math.cos((40 * Math.PI) / 180);

/** A level home in the world, for a body at (pos, yaw). */
function homeAt(leg: LegDef, pos: V3, yaw: number): V3 {
  return toWorld(pos, basisFromEuler(yaw, 0, 0), homeLocal(leg));
}

export function planFoot(
  terrain: Terrain,
  leg: LegDef,
  body: BodyMotion,
  /** Seconds ahead to aim: the rest of the swing plus half the stance. */
  horizon: number,
  zone: number,
  maxStepUp: number,
): FootPlan {
  const home = homeAt(leg, body.pos, body.yaw);
  home.y = heightAt(terrain, home.x, home.z);
  // Where the home will be: the body moved on by its velocity, and turned.
  const ahead = v3(body.pos.x + body.vel.x * horizon, body.pos.y, body.pos.z + body.vel.z * horizon);
  let aim = homeAt(leg, ahead, body.yaw + body.yawRate * horizon);
  // Kept inside the zone.
  const off = distXZ(aim, home);
  if (off > zone) {
    const k = zone / off;
    aim = v3(home.x + (aim.x - home.x) * k, 0, home.z + (aim.z - home.z) * k);
  }
  const rayFrom = v3(aim.x, body.pos.y + 1.2, aim.z);
  const down = v3(0, -1, 0);
  const hit = raycast(terrain, rayFrom, down, 6);
  const groundY = home.y;
  const ok = (y: number, ny: number) => ny >= MAX_SLOPE_COS && y - groundY <= maxStepUp;
  const tried: V3[] = [];
  let target = hit ? hit.point : v3(aim.x, heightAt(terrain, aim.x, aim.z), aim.z);
  let normal = hit ? hit.normal : v3(0, 1, 0);
  if (!ok(target.y, normal.y)) {
    let best: { p: V3; n: V3; cost: number } | null = null;
    for (const r of [0.12, 0.24]) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const from = v3(aim.x + Math.cos(a) * r, rayFrom.y, aim.z + Math.sin(a) * r);
        const h = raycast(terrain, from, down, 6);
        if (!h) continue;
        tried.push(h.point);
        if (!ok(h.point.y, h.normal.y)) continue;
        // Nearer the aim, and nearer the home, is better.
        const cost = r + 0.3 * distXZ(h.point, home);
        if (!best || cost < best.cost) best = { p: h.point, n: h.normal, cost };
      }
      if (best) break;
    }
    if (best) {
      target = best.p;
      normal = best.n;
    }
  }
  return { home, zone, rayFrom, target, normal, tried };
}

/** How far ahead to aim, seconds: the swing still to come plus half the stance, at the clock's rate. */
export function planHorizon(rate: number, duty: number, swingLeft: number) {
  const r = Math.max(rate, 0.5);
  return clamp(((1 - duty) * swingLeft + duty / 2) / r, 0, 0.9);
}

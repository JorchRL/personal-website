// A foot's path through the air, from where it lifted to where the planner
// now says it should land (the target can move during the swing; the path
// bends to follow it). Forward motion starts slowly (the foot lifts first),
// runs a little past the target and settles back onto it; the height is an
// arch whose peak clears the highest ground under the path by the step height.

import { clamp, lerp, v3, type V3 } from "./math";
import { heightAt, type Terrain } from "./terrain";

/** The horizontal progress at swing progress s: slow out, a slight overshoot, settled at 1. */
export function swingEase(s: number, overshoot: number) {
  const t = Math.pow(clamp(s, 0, 1), 1.35);
  // Ease-out-back: 1 + c3·(t−1)³ + c1·(t−1)², with c3 = c1 + 1. It peaks at
  // t = 1 − 2c1/(3c3), 4c1³/(27c3²) of the step past the end (1.8% at c1 = 0.7).
  const c1 = overshoot;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

/** The arch's shape at swing progress s: 0 at both ends, 1 at its peak, rising early. */
export function swingArch(s: number) {
  return Math.sin(Math.PI * Math.pow(clamp(s, 0, 1), 0.8));
}

/** The highest ground along the straight line between two points, sampled every 10 cm. */
export function groundUnder(terrain: Terrain, a: V3, b: V3) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(2, Math.ceil(d / 0.1));
  let top = -Infinity;
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    top = Math.max(top, heightAt(terrain, lerp(a.x, b.x, t), lerp(a.z, b.z, t)));
  }
  return top;
}

export function swingPoint(terrain: Terrain, from: V3, to: V3, s: number, lift: number, overshoot: number): V3 {
  const e = swingEase(s, overshoot);
  const x = lerp(from.x, to.x, e);
  const z = lerp(from.z, to.z, e);
  // Clear the highest ground under the path, not just the ends.
  const ends = Math.max(from.y, to.y);
  const peak = Math.max(ends, groundUnder(terrain, from, to)) + lift;
  const base = lerp(from.y, to.y, clamp(s * 1.15, 0, 1));
  let y = base + (peak - base) * swingArch(s);
  // Never through the ground on the way.
  if (s > 0 && s < 1) y = Math.max(y, heightAt(terrain, x, z) + 0.02 * swingArch(s));
  return v3(x, y, z);
}

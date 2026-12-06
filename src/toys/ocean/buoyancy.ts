// The boat as a rigid body floating on the displaced surface. The hull is
// cut into vertical columns, one per hull point; each column pushes up with
// the weight of the water it displaces, ρ g A d (d: how deep its bottom is
// under the local surface, capped at the deck), leaning with the surface's
// slope so the boat drifts down the faces of waves. Forces off the centre
// give torques: heave, pitch and roll all come from the same sum. Damping
// opposes the column's speed through the water; drag is weak along the hull
// and strong across it, as a keel makes it. A tow (the visitor's drag) and a
// small engine with a rudder push it around.
//
// It steps at a fixed 120 Hz (semi-implicit Euler, quaternion orientation),
// independent of the frame rate, and is deterministic: the same inputs give
// the same states.

import type { HullPoint } from "./boat";

export const RHO = 1025;
export const GRAVITY = 9.81;
export const STEP = 1 / 120;

type V3 = [number, number, number];
type Quat = [number, number, number, number];

export type Body = {
  mass: number;
  /** Principal moments in the body frame (roll about x, yaw about y, pitch about z). */
  inertia: V3;
  position: V3;
  velocity: V3;
  orientation: Quat;
  /** Angular velocity, world frame. */
  spin: V3;
  points: HullPoint[];
};

/** What the sea is doing at a hull point: the surface height, its normal, its vertical speed. */
export type Sample = { height: number; nx: number; ny: number; nz: number; vy: number };

export type Controls = {
  /** −1 … 1 */
  throttle: number;
  /** −1 (port) … 1 (starboard) */
  rudder: number;
  /** A world (x, z) the boat is towed toward, or null. */
  tow: [number, number] | null;
};

export const NO_CONTROLS: Controls = { throttle: 0, rudder: 0, tow: null };

export function createBody(points: HullPoint[], mass: number, size: V3, position: V3 = [0, 0, 0], yaw = 0): Body {
  const [lx, ly, lz] = size;
  return {
    mass,
    inertia: [(mass * (ly * ly + lz * lz)) / 12, (mass * (lx * lx + lz * lz)) / 12, (mass * (lx * lx + ly * ly)) / 12],
    position: [...position],
    velocity: [0, 0, 0],
    orientation: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
    spin: [0, 0, 0],
    points,
  };
}

/** The waterplane area of the hull points, m². */
export function waterplane(points: HullPoint[]): number {
  return points.reduce((a, p) => a + p.area, 0);
}

export function rotate(q: Quat, v: readonly number[]): V3 {
  const [x, y, z, w] = q;
  // v + 2 w (q×v) + 2 q×(q×v)
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  return [
    v[0] + 2 * (w * cx + y * cz - z * cy),
    v[1] + 2 * (w * cy + z * cx - x * cz),
    v[2] + 2 * (w * cz + x * cy - y * cx),
  ];
}

function conjugate(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

/** Where each hull point's column bottom is, in the world: [x, y, z] × n. */
export function pointsInWorld(body: Body, out: Float32Array = new Float32Array(body.points.length * 3)) {
  body.points.forEach((p, i) => {
    const w = rotate(body.orientation, [p.x, p.bottom, p.z]);
    out[3 * i] = body.position[0] + w[0];
    out[3 * i + 1] = body.position[1] + w[1];
    out[3 * i + 2] = body.position[2] + w[2];
  });
  return out;
}

/** Damping of a column's vertical speed through the water, N·s per m³ of column. */
const HEAVE_DAMPING = 950;
/** Linear drag per m² of submerged waterplane, N·s/m: along the hull, across it. */
const DRAG_ALONG = 60;
const DRAG_ACROSS = 900;
/** How much of the column's push leans with the surface's slope. */
const SLOPE_PUSH = 0.6;
const SPIN_DAMPING = 0.35;
const THRUST = 5200;
const RUDDER = 3800;

/** One fixed step. `samples[i]` is the sea at hull point i's world (x, z). */
export function step(body: Body, samples: Sample[], controls: Controls, dt = STEP) {
  const force: V3 = [0, -body.mass * GRAVITY, 0];
  const torque: V3 = [0, 0, 0];
  const q = body.orientation;
  const forward = rotate(q, [1, 0, 0]);
  const side = rotate(q, [0, 0, 1]);
  let wet = 0;

  const apply = (f: V3, at: V3) => {
    force[0] += f[0];
    force[1] += f[1];
    force[2] += f[2];
    const r = [at[0] - body.position[0], at[1] - body.position[1], at[2] - body.position[2]];
    torque[0] += r[1] * f[2] - r[2] * f[1];
    torque[1] += r[2] * f[0] - r[0] * f[2];
    torque[2] += r[0] * f[1] - r[1] * f[0];
  };

  body.points.forEach((p, i) => {
    const s = samples[i];
    const r = rotate(q, [p.x, p.bottom, p.z]);
    const at: V3 = [body.position[0] + r[0], body.position[1] + r[1], body.position[2] + r[2]];
    const depth = Math.min(Math.max(s.height - at[1], 0), p.top - p.bottom);
    if (depth <= 0) return;
    const fraction = depth / (p.top - p.bottom);
    wet += fraction / body.points.length;
    // The point's velocity: v + ω × r.
    const w = body.spin;
    const pv: V3 = [
      body.velocity[0] + w[1] * r[2] - w[2] * r[1],
      body.velocity[1] + w[2] * r[0] - w[0] * r[2],
      body.velocity[2] + w[0] * r[1] - w[1] * r[0],
    ];
    const lift = RHO * GRAVITY * p.area * depth;
    const ny = Math.max(s.ny, 0.2);
    const heave = -HEAVE_DAMPING * p.area * (pv[1] - s.vy) * Math.min(1, fraction * 3);
    const along = pv[0] * forward[0] + pv[2] * forward[2];
    const across = pv[0] * side[0] + pv[2] * side[2];
    const drag = Math.min(1, fraction * 2) * p.area;
    const fx = lift * SLOPE_PUSH * (s.nx / ny) - drag * (DRAG_ALONG * along * forward[0] + DRAG_ACROSS * across * side[0]);
    const fz = lift * SLOPE_PUSH * (s.nz / ny) - drag * (DRAG_ALONG * along * forward[2] + DRAG_ACROSS * across * side[2]);
    // The column's force acts at its centre of buoyancy, half its submerged depth up.
    apply([fx, lift + heave, fz], [at[0], at[1] + depth / 2, at[2]]);
  });

  // The engine and rudder work only while the stern is in the water.
  if (wet > 0.05) {
    const stern = rotate(q, [-3, -0.3, 0]);
    const sternAt: V3 = [body.position[0] + stern[0], body.position[1] + stern[1], body.position[2] + stern[2]];
    const thrust = THRUST * controls.throttle;
    apply([forward[0] * thrust, 0, forward[2] * thrust], sternAt);
    const speed = body.velocity[0] * forward[0] + body.velocity[2] * forward[2];
    torque[1] -= RUDDER * controls.rudder * (0.4 + Math.min(Math.abs(speed), 4) / 4) * Math.sign(speed || 1);
  }

  // The tow: a spring and damper toward the target, on the bow, so the boat swings to follow.
  if (controls.tow) {
    const bow = rotate(q, [2.6, 0.2, 0]);
    const at: V3 = [body.position[0] + bow[0], body.position[1] + bow[1], body.position[2] + bow[2]];
    const dx = controls.tow[0] - at[0];
    const dz = controls.tow[1] - at[2];
    const k = 900;
    const c = 1400;
    let fx = k * dx - c * body.velocity[0];
    let fz = k * dz - c * body.velocity[2];
    const f = Math.hypot(fx, fz);
    const cap = 9000;
    if (f > cap) {
      fx *= cap / f;
      fz *= cap / f;
    }
    apply([fx, 0, fz], at);
  }

  // Linear: semi-implicit Euler.
  for (let i = 0; i < 3; i++) {
    body.velocity[i] += (force[i] / body.mass) * dt;
    body.position[i] += body.velocity[i] * dt;
  }

  // Angular: torque and spin to the body frame, I⁻¹(τ − ω × Iω), back to the world.
  const inv = conjugate(q);
  const wb = rotate(inv, body.spin);
  const tb = rotate(inv, torque);
  const I = body.inertia;
  const Iw = [I[0] * wb[0], I[1] * wb[1], I[2] * wb[2]];
  const gyro = [wb[1] * Iw[2] - wb[2] * Iw[1], wb[2] * Iw[0] - wb[0] * Iw[2], wb[0] * Iw[1] - wb[1] * Iw[0]];
  const damp = Math.exp(-SPIN_DAMPING * dt * (0.3 + wet));
  for (let i = 0; i < 3; i++) wb[i] = (wb[i] + ((tb[i] - gyro[i]) / I[i]) * dt) * damp;
  body.spin = rotate(q, wb);

  // q ← q + ½ (ω, 0) q dt, normalised.
  const [x, y, z, w] = q;
  const [ox, oy, oz] = body.spin;
  const h = dt / 2;
  const next: Quat = [
    x + h * (ox * w + oy * z - oz * y),
    y + h * (oy * w + oz * x - ox * z),
    z + h * (oz * w + ox * y - oy * x),
    w + h * (-ox * x - oy * y - oz * z),
  ];
  const l = Math.hypot(...next);
  body.orientation = next.map((v) => v / l) as Quat;
}

/** Heave, roll and pitch of the body, for the readout: metres and radians. */
export function attitude(body: Body) {
  const up = rotate(body.orientation, [0, 1, 0]);
  const fwd = rotate(body.orientation, [1, 0, 0]);
  return {
    heave: body.position[1],
    pitch: Math.asin(Math.max(-1, Math.min(1, fwd[1]))),
    roll: Math.atan2(-rotate(body.orientation, [0, 0, 1])[1], up[1]),
    heading: Math.atan2(fwd[2], fwd[0]),
  };
}

// The car: a planar rigid body (x, y, heading; its velocity and yaw rate) on
// four wheels, each with its own spin, slip state and load. One call to
// `step` advances it by a fixed dt with symplectic Euler: wheel spins first,
// then the body's velocities, then its position from the new velocities.
//
// Slip is transient: the slip ratio κ and the lateral slip tan α are states
// that relax toward their steady values over a relaxation length σ,
//   σ·dκ/dt + |vx|·κ = ωR − vx,      σ·d(tan α)/dt + |vx|·tan α = −vy,
// solved exactly over a step for the velocities at its start. Without it,
// slip = (ωR − vx)/|vx| is stiff at low speed and blows up at any fixed step.
// Below 3 m/s the tyre adds damping on its slip velocity, as MF-Tyre does,
// so the carcass's spring does not ring when the car stands still.

import {
  axleDistances,
  coefficients,
  engineTorque,
  type CarParams,
  type Coefficients,
  type Flags,
  type Force,
  G,
  tyreForce,
  wheelLoads,
  yawInertia,
} from "./model";

/** What drives the car for one step: road-wheel angle (rad, + left), throttle and brake 0..1. */
export type Drive = { steer: number; throttle: number; brake: number };

export type WheelState = {
  /** Spin, rad/s. */
  omega: number;
  /** Transient slip ratio, and tan of the transient slip angle. */
  kappa: number;
  tanAlpha: number;
  /** This step's results, for telemetry. */
  Fz: number;
  Fx: number;
  Fy: number;
  alpha: number;
  rho: number;
  mu: number;
  /** Road-wheel angle, rad. */
  delta: number;
  /** Contact patch velocity in the wheel's axes, m/s. */
  vx: number;
  vy: number;
  /** Surface friction factor under the wheel (1 on the track). */
  surface: number;
  /** The contact patch in world coordinates. */
  wx: number;
  wy: number;
};

export type CarState = {
  x: number;
  y: number;
  heading: number;
  /** World-frame velocity, m/s. */
  vx: number;
  vy: number;
  yawRate: number;
  wheels: WheelState[];
  /** Lagged body accelerations that move the load, m/s². */
  axLoad: number;
  ayLoad: number;
  /** This step's body accelerations (x forward, y left), m/s². */
  ax: number;
  ay: number;
  gear: number;
  rpm: number;
  /** Steps since the last gear change. */
  shiftHold: number;
};

/** Where each wheel sits, in body axes: FL, FR, RL, RR. */
export function wheelPositions(p: CarParams): [number, number][] {
  const { a, b } = axleDistances(p);
  const h = p.track / 2;
  return [
    [a, h],
    [a, -h],
    [-b, h],
    [-b, -h],
  ];
}

export function makeCar(p: CarParams, x = 0, y = 0, heading = 0, speed = 0): CarState {
  const wheel = (): WheelState => ({
    omega: speed / p.wheelRadius,
    kappa: 0,
    tanAlpha: 0,
    Fz: 0,
    Fx: 0,
    Fy: 0,
    alpha: 0,
    rho: 0,
    mu: 0,
    delta: 0,
    vx: speed,
    vy: 0,
    surface: 1,
    wx: x,
    wy: y,
  });
  return {
    x,
    y,
    heading,
    vx: speed * Math.cos(heading),
    vy: speed * Math.sin(heading),
    yawRate: 0,
    wheels: [wheel(), wheel(), wheel(), wheel()],
    axLoad: 0,
    ayLoad: 0,
    ax: 0,
    ay: 0,
    gear: 1,
    rpm: 0,
    shiftHold: 0,
  };
}

/** Body-frame velocity (forward, left), m/s. */
export function bodyVelocity(s: CarState): [number, number] {
  const c = Math.cos(s.heading);
  const n = Math.sin(s.heading);
  return [c * s.vx + n * s.vy, -n * s.vx + c * s.vy];
}

/** Kinetic energy: the body's translation and yaw, and the four wheels' spin, J. */
export function kineticEnergy(p: CarParams, s: CarState): number {
  const I = [p.wheelInertiaFront, p.wheelInertiaFront, p.wheelInertiaRear, p.wheelInertiaRear];
  let e = 0.5 * p.mass * (s.vx * s.vx + s.vy * s.vy) + 0.5 * yawInertia(p) * s.yawRate * s.yawRate;
  for (let i = 0; i < 4; i++) e += 0.5 * I[i] * s.wheels[i].omega * s.wheels[i].omega;
  return e;
}

/** Road-wheel angles for a mean angle δ with Ackermann geometry: the inner wheel turns more. */
export function ackermann(p: CarParams, delta: number, out: [number, number] = [0, 0]): [number, number] {
  if (Math.abs(delta) < 1e-6) {
    out[0] = out[1] = delta;
    return out;
  }
  const L = p.wheelbase;
  const R = L / Math.tan(delta); // turn radius at the rear axle's centre, signed (+ left)
  out[0] = Math.atan(L / (R - p.track / 2)); // FL
  out[1] = Math.atan(L / (R + p.track / 2)); // FR
  return out;
}

/** A surface lookup: the friction factor and rolling resistance under a point. */
export type Surface = (x: number, y: number, wheel: number) => { grip: number; rolling: number };

const ON_TRACK = { grip: 1, rolling: 0 };
const flat: Surface = () => ON_TRACK;

/**
 * The car's integrator. It holds scratch objects so a step allocates nothing.
 */
export class Car {
  state: CarState;
  private loads = new Float64Array(4);
  private coeff: Coefficients[] = [0, 1, 2, 3].map(() => ({}) as Coefficients);
  private force: Force = { Fx: 0, Fy: 0, rho: 0 };
  private angles: [number, number] = [0, 0];
  private positions: [number, number][];
  /** Drive torque at the rear wheels this step, N·m (telemetry). */
  driveTorque = 0;

  params: CarParams;
  flags: Flags;

  constructor(params: CarParams, flags: Flags, state?: CarState) {
    this.params = params;
    this.flags = flags;
    this.state = state ?? makeCar(params);
    this.positions = wheelPositions(params);
  }

  /** Call after changing params (weight distribution moves the wheels relative to the CG). */
  refresh() {
    this.positions = wheelPositions(this.params);
  }

  step(drive: Drive, dt: number, surface: Surface = flat) {
    const p = this.params;
    const t = p.tyre;
    const s = this.state;
    const R = p.wheelRadius;
    const cosH = Math.cos(s.heading);
    const sinH = Math.sin(s.heading);
    // Body-frame velocity.
    const u = cosH * s.vx + sinH * s.vy;
    const v = -sinH * s.vx + cosH * s.vy;
    const r = s.yawRate;

    // ---- loads, from the lagged accelerations ----
    wheelLoads(p, s.axLoad, s.ayLoad, this.flags.loadTransfer, this.loads);

    // ---- drivetrain: engine, gearbox, viscous LSD ----
    const ratio = p.gears[s.gear - 1] * p.finalDrive;
    const rearOmega = (s.wheels[2].omega + s.wheels[3].omega) / 2;
    const rpm = (rearOmega * ratio * 60) / (2 * Math.PI);
    s.rpm = Math.max(p.engine.idle, Math.abs(rpm));
    const throttle = Math.max(0, Math.min(1, drive.throttle));
    let engine = 0;
    if (throttle > 0 && rpm < p.engine.redline) {
      // The clutch slips while the car pulls away: torque as at the launch speed.
      engine += throttle * engineTorque(p.engine, Math.max(rpm, p.engine.launch));
    }
    if (Math.abs(rpm) > p.engine.idle) {
      // Engine braking with the throttle closed, against the way the wheels turn.
      engine -= (1 - throttle) * Math.sign(rpm) * (p.engine.brakingA + p.engine.brakingB * Math.abs(rpm));
    }
    const axle = engine * ratio * p.driveEfficiency;
    this.driveTorque = axle;
    const lsd = Math.max(-p.lsdMax, Math.min(p.lsdMax, p.lsdRate * (s.wheels[3].omega - s.wheels[2].omega)));
    const drives = [0, 0, axle / 2 + lsd, axle / 2 - lsd];

    // ---- brakes ----
    const brake = Math.max(0, Math.min(1, drive.brake)) * p.brakeTorque;
    const brakes = [
      (brake * p.brakeBias) / 2,
      (brake * p.brakeBias) / 2,
      (brake * (1 - p.brakeBias)) / 2,
      (brake * (1 - p.brakeBias)) / 2,
    ];

    // ---- steering ----
    ackermann(p, Math.max(-p.steerLock, Math.min(p.steerLock, drive.steer)), this.angles);

    // ---- tyres ----
    let fxBody = 0;
    let fyBody = 0;
    let mz = 0;
    const lowSpeed = p.lowSpeed;
    for (let i = 0; i < 4; i++) {
      const w = s.wheels[i];
      const [px, py] = this.positions[i];
      const delta = i < 2 ? this.angles[i] : 0;
      w.delta = delta;
      const cd = Math.cos(delta);
      const sd = Math.sin(delta);
      // Contact patch velocity in body axes, then in the wheel's.
      const bx = u - r * py;
      const by = v + r * px;
      const wvx = cd * bx + sd * by;
      const wvy = -sd * bx + cd * by;
      w.vx = wvx;
      w.vy = wvy;
      w.wx = s.x + cosH * px - sinH * py;
      w.wy = s.y + sinH * px + cosH * py;
      const ground = surface(w.wx, w.wy, i);
      w.surface = ground.grip;

      // Transient slip, relaxed exactly over the step for this step's velocities.
      const speed = Math.abs(wvx);
      const slipVx = w.omega * R - wvx;
      const gx = speed > 1e-6 ? -Math.expm1((-speed * dt) / t.sigmaX) / speed : dt / t.sigmaX;
      const gy = speed > 1e-6 ? -Math.expm1((-speed * dt) / t.sigmaY) / speed : dt / t.sigmaY;
      w.kappa += (slipVx - speed * w.kappa) * gx;
      w.tanAlpha += (-wvy - speed * w.tanAlpha) * gy;
      // A slip ratio past −1 is a wheel turning backwards: hold it to the curve's range.
      w.kappa = Math.max(-1.5, Math.min(4, w.kappa));
      w.tanAlpha = Math.max(-20, Math.min(20, w.tanAlpha));
      const alpha = Math.atan(w.tanAlpha);
      w.alpha = alpha;

      const Fz = this.loads[i];
      w.Fz = Fz;
      const c = coefficients(t, Fz, this.flags.loadSensitivity, ground.grip, this.coeff[i]);
      w.mu = c.mu;
      tyreForce(t, c, w.kappa, alpha, this.flags.combinedSlip, this.force);
      let Fx = this.force.Fx;
      let Fy = this.force.Fy;
      w.rho = this.force.rho;
      if (speed < lowSpeed) {
        // Low-speed damping on the slip velocities, fading out by lowSpeed;
        // the total still within the friction limit.
        const fade = 0.5 * (1 + Math.cos((Math.PI * speed) / lowSpeed));
        Fx += 4000 * slipVx * fade;
        Fy -= 4000 * wvy * fade;
        const limit = c.mu * Fz;
        const mag = Math.hypot(Fx, Fy);
        if (mag > limit && mag > 0) {
          Fx *= limit / mag;
          Fy *= limit / mag;
        }
      }
      w.Fx = Fx;
      w.Fy = Fy;

      // Wheel spin: drive, the ground's reaction, rolling resistance, then the brake as friction.
      const I = i < 2 ? p.wheelInertiaFront : p.wheelInertiaRear;
      const rolling = (p.rollingResistance + ground.rolling) * Fz * R * Math.tanh(w.omega / 0.5);
      const free = w.omega + ((drives[i] - Fx * R - rolling) * dt) / I;
      const stop = (brakes[i] * dt) / I;
      w.omega = Math.abs(free) <= stop ? 0 : free - Math.sign(free) * stop;

      // Into body axes.
      const fx = cd * Fx - sd * Fy;
      const fy = sd * Fx + cd * Fy;
      fxBody += fx;
      fyBody += fy;
      mz += px * fy - py * fx;
    }

    // ---- aerodynamic drag, against the body's velocity ----
    const speed2 = u * u + v * v;
    const dragK = 0.5 * p.airDensity * p.CdA * Math.sqrt(speed2);
    fxBody -= dragK * u;
    fyBody -= dragK * v;

    // ---- the body ----
    const ax = fxBody / p.mass;
    const ay = fyBody / p.mass;
    s.ax = ax;
    s.ay = ay;
    s.vx += (cosH * ax - sinH * ay) * dt;
    s.vy += (sinH * ax + cosH * ay) * dt;
    s.yawRate += (mz / yawInertia(p)) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.heading += s.yawRate * dt;
    if (s.heading > Math.PI) s.heading -= 2 * Math.PI;
    else if (s.heading < -Math.PI) s.heading += 2 * Math.PI;

    // ---- the load follows the accelerations with a lag ----
    const k = -Math.expm1(-dt / p.loadLag);
    s.axLoad += (Math.max(-2 * G, Math.min(2 * G, ax)) - s.axLoad) * k;
    s.ayLoad += (Math.max(-2 * G, Math.min(2 * G, ay)) - s.ayLoad) * k;

    // ---- automatic gearbox ----
    s.shiftHold++;
    const holdSteps = Math.round(0.4 / dt);
    if (s.shiftHold > holdSteps) {
      if (rpm > 6900 && s.gear < p.gears.length) {
        s.gear++;
        s.shiftHold = 0;
      } else if (s.gear > 1) {
        const lower = (rearOmega * p.gears[s.gear - 2] * p.finalDrive * 60) / (2 * Math.PI);
        if (lower < 5600 && rpm < 3400) {
          s.gear--;
          s.shiftHold = 0;
        }
      }
    }
  }
}

// The tyre and the chassis loads: pure functions, no state, no DOM.
//
// Axes are ISO 8855: x forward, y left, z up; yaw positive anticlockwise seen
// from above. Wheels are indexed FL, FR, RL, RR.
//
// The tyre is Pacejka's Magic Formula in its four-coefficient form,
//   F(x) = D sin(C atan(Bx − E(Bx − atan Bx))),
// with the peak D = μ(Fz)·Fz and the slope at the origin B·C·D equal to the
// slip stiffness K(Fz). Load sensitivity follows the MF-Tyre forms: the
// friction coefficient falls linearly with load (pDy2) and the cornering
// stiffness saturates with load (pKy1, pKy2). The shape factors C are
// Pacejka's typical values (1.3 lateral, 1.65 longitudinal; Tyre and Vehicle
// Dynamics, ch. 4); B, E and the load terms are chosen by hand for a road
// sports tyre on a 1250 kg car, not fitted to a measured tyre.
//
// Combined slip uses the similarity method with normalised slip: each slip is
// divided by its own peak slip, the two make a vector of length ρ, the pure
// curves are read at ρ times their peak slip, and the force is split along
// the vector's direction. ρ = 1 is the peak in any direction, and the force
// can never leave the ellipse with semi-axes Dx and Dy (here a circle:
// μx = μy).

export const G = 9.81;

export type TyreParams = {
  /** Peak friction coefficient at the nominal load: the grip level. */
  mu: number;
  /** Nominal load, N. */
  Fz0: number;
  /** Load sensitivity of μ: μ(Fz) = mu·(1 + pDy2·dfz), dfz = (Fz − Fz0)/Fz0. */
  pDy2: number;
  /** Lateral shape and curvature factors. */
  Cy: number;
  Ey: number;
  /** Cornering stiffness K(Fz) = pKy1·Fz0·sin(2·atan(Fz/(pKy2·Fz0))), N/rad. */
  pKy1: number;
  pKy2: number;
  /** Longitudinal shape and curvature factors. */
  Cx: number;
  Ex: number;
  /** Longitudinal slip stiffness = pKx1·Fz, N per unit slip. */
  pKx1: number;
  /** Multiplies both slip stiffnesses (the "tyre stiffness" slider). */
  stiffness: number;
  /** Relaxation lengths, m: how far the tyre rolls before its slip settles. */
  sigmaX: number;
  sigmaY: number;
};

export type Flags = {
  combinedSlip: boolean;
  loadSensitivity: boolean;
  loadTransfer: boolean;
};

export const DEFAULT_FLAGS: Flags = { combinedSlip: true, loadSensitivity: true, loadTransfer: true };

export const DEFAULT_TYRE: TyreParams = {
  mu: 1.1,
  Fz0: 3000,
  pDy2: -0.1,
  Cy: 1.3,
  Ey: -1.0,
  pKy1: 25,
  pKy2: 2,
  Cx: 1.65,
  Ex: 0,
  pKx1: 22,
  stiffness: 1,
  sigmaX: 0.2,
  sigmaY: 0.45,
};

/** The grip levels: the peak friction coefficient on the racing surface. */
export const GRIP = { dry: 1.1, damp: 0.85, wet: 0.62 } as const;
export type Grip = keyof typeof GRIP;

/** y = D sin(C atan(Bx − E(Bx − atan Bx))). */
export function magic(x: number, B: number, C: number, D: number, E: number): number {
  const Bx = B * x;
  return D * Math.sin(C * Math.atan(Bx - E * (Bx - Math.atan(Bx))));
}

/**
 * Where the curve peaks, as u = B·x: the root of u − E(u − atan u) = tan(π/2C),
 * where the sine's argument reaches π/2. Needs C > 1 (a peak) and E < 1
 * (a curve that keeps rising to it).
 */
export function peakU(C: number, E: number): number {
  const target = Math.tan(Math.PI / (2 * C));
  let lo = 0;
  let hi = 1;
  const f = (u: number) => u - E * (u - Math.atan(u)) - target;
  while (f(hi) < 0) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** One tyre's curve coefficients at a load: what the force functions need. */
export type Coefficients = {
  Fz: number;
  mu: number;
  Dx: number;
  Dy: number;
  Bx: number;
  By: number;
  Kx: number;
  Ky: number;
  /** Slip ratio and slip angle (rad) at the pure-slip peaks. */
  kappaPeak: number;
  alphaPeak: number;
};

const peakCache = new Map<string, number>();
function cachedPeakU(C: number, E: number): number {
  const key = `${C}:${E}`;
  let u = peakCache.get(key);
  if (u === undefined) {
    u = peakU(C, E);
    peakCache.set(key, u);
  }
  return u;
}

/** Cornering stiffness at a load, N/rad. Without load sensitivity, proportional to load and equal at Fz0. */
export function corneringStiffness(t: TyreParams, Fz: number, loadSensitivity: boolean): number {
  const atNominal = t.pKy1 * Math.sin(2 * Math.atan(1 / t.pKy2));
  const K = loadSensitivity ? t.pKy1 * t.Fz0 * Math.sin(2 * Math.atan(Fz / (t.pKy2 * t.Fz0))) : atNominal * Fz;
  return K * t.stiffness;
}

/** Peak friction coefficient at a load. */
export function frictionAt(t: TyreParams, Fz: number, loadSensitivity: boolean): number {
  if (!loadSensitivity) return t.mu;
  const dfz = (Fz - t.Fz0) / t.Fz0;
  return t.mu * Math.max(0.2, 1 + t.pDy2 * dfz);
}

export function coefficients(
  t: TyreParams,
  Fz: number,
  loadSensitivity: boolean,
  surface = 1,
  out?: Coefficients,
): Coefficients {
  const c = out ?? ({} as Coefficients);
  const load = Math.max(Fz, 0);
  const mu = frictionAt(t, load, loadSensitivity) * surface;
  const Ky = corneringStiffness(t, load, loadSensitivity);
  const Kx = t.pKx1 * load * t.stiffness;
  const Dx = mu * load;
  const Dy = mu * load;
  c.Fz = load;
  c.mu = mu;
  c.Dx = Dx;
  c.Dy = Dy;
  c.Kx = Kx;
  c.Ky = Ky;
  // B from the slope at the origin: B·C·D = K. With no load there is no curve.
  c.Bx = Dx > 1e-6 ? Kx / (t.Cx * Dx) : 0;
  c.By = Dy > 1e-6 ? Ky / (t.Cy * Dy) : 0;
  c.kappaPeak = c.Bx > 0 ? cachedPeakU(t.Cx, t.Ex) / c.Bx : 0.1;
  c.alphaPeak = c.By > 0 ? cachedPeakU(t.Cy, t.Ey) / c.By : 0.1;
  return c;
}

/** The pure lateral curve: Fy for a slip angle α (rad). */
export function pureLateral(t: TyreParams, c: Coefficients, alpha: number): number {
  return c.Dy > 0 ? magic(alpha, c.By, t.Cy, c.Dy, t.Ey) : 0;
}

/** The pure longitudinal curve: Fx for a slip ratio κ. */
export function pureLongitudinal(t: TyreParams, c: Coefficients, kappa: number): number {
  return c.Dx > 0 ? magic(kappa, c.Bx, t.Cx, c.Dx, t.Ex) : 0;
}

export type Force = { Fx: number; Fy: number; /** Normalised combined slip: 1 is the peak. */ rho: number };

/**
 * The tyre's force in its own axes for a slip ratio κ and slip angle α (rad).
 * Combined: the similarity method (see the file's head). Not combined: each
 * pure curve on its own, so the two forces add as if the other were absent.
 */
export function tyreForce(
  t: TyreParams,
  c: Coefficients,
  kappa: number,
  alpha: number,
  combined: boolean,
  out?: Force,
): Force {
  const f = out ?? ({ Fx: 0, Fy: 0, rho: 0 } as Force);
  const sx = kappa / c.kappaPeak;
  const sy = alpha / c.alphaPeak;
  const rho = Math.hypot(sx, sy);
  f.rho = rho;
  if (c.Fz <= 0) {
    f.Fx = 0;
    f.Fy = 0;
    return f;
  }
  if (!combined) {
    f.Fx = pureLongitudinal(t, c, kappa);
    f.Fy = pureLateral(t, c, alpha);
    return f;
  }
  if (rho < 1e-9) {
    // The limit at zero slip: the linear stiffnesses.
    f.Fx = c.Kx * kappa;
    f.Fy = c.Ky * alpha;
    return f;
  }
  f.Fx = (pureLongitudinal(t, c, rho * c.kappaPeak) * sx) / rho;
  f.Fy = (pureLateral(t, c, rho * c.alphaPeak) * sy) / rho;
  return f;
}

// ---------------------------------------------------------------------------
// The car.

export type EngineParams = {
  /** Torque curve at full throttle: rpm and N·m, linear between points. */
  rpm: number[];
  torque: number[];
  idle: number;
  redline: number;
  /** Engine braking with the throttle closed: a + b·rpm, N·m. */
  brakingA: number;
  brakingB: number;
  /** The clutch slips to hold at least this speed while the car pulls away, rpm. */
  launch: number;
};

export type CarParams = {
  mass: number;
  wheelbase: number;
  /** Share of the weight on the front axle, 0..1. */
  frontWeight: number;
  track: number;
  cgHeight: number;
  wheelRadius: number;
  wheelInertiaFront: number;
  /** A rear wheel with its share of the driveline. */
  wheelInertiaRear: number;
  /** Yaw inertia as m·a·b times this (the dynamic index). */
  dynamicIndex: number;
  CdA: number;
  airDensity: number;
  rollingResistance: number;
  /** Both axles' brake torque at full pedal, N·m. */
  brakeTorque: number;
  /** Front share of the brake torque, 0..1. */
  brakeBias: number;
  /** The road wheels' largest angle, rad. */
  steerLock: number;
  /** Front share of the lateral load transfer is the front weight share plus this. */
  lltdOffset: number;
  /** Time constant of the lag on the accelerations that move the load, s. */
  loadLag: number;
  engine: EngineParams;
  gears: number[];
  finalDrive: number;
  driveEfficiency: number;
  /** Viscous limited-slip differential: N·m per rad/s of wheel speed difference, and its cap. */
  lsdRate: number;
  lsdMax: number;
  /** Below this speed (m/s) the tyre adds the low-speed damping, fading out by it. */
  lowSpeed: number;
  tyre: TyreParams;
};

export const DEFAULT_CAR: CarParams = {
  mass: 1250,
  wheelbase: 2.6,
  frontWeight: 0.52,
  track: 1.55,
  cgHeight: 0.48,
  wheelRadius: 0.31,
  wheelInertiaFront: 1.1,
  wheelInertiaRear: 1.6,
  dynamicIndex: 1,
  CdA: 0.68,
  airDensity: 1.2,
  rollingResistance: 0.012,
  brakeTorque: 5600,
  brakeBias: 0.66,
  steerLock: 0.5,
  lltdOffset: 0.15,
  loadLag: 0.06,
  engine: {
    rpm: [1000, 2500, 4500, 6000, 7000, 7400],
    torque: [220, 300, 340, 330, 300, 0],
    idle: 900,
    redline: 7200,
    brakingA: 12,
    brakingB: 0.004,
    launch: 2800,
  },
  gears: [3.3, 2.25, 1.68, 1.32, 1.07, 0.88],
  finalDrive: 3.7,
  driveEfficiency: 0.9,
  lsdRate: 300,
  lsdMax: 1000,
  lowSpeed: 3,
  tyre: DEFAULT_TYRE,
};

/** Distances from the centre of gravity to the axles: a front, b rear. */
export function axleDistances(p: CarParams): { a: number; b: number } {
  const b = p.frontWeight * p.wheelbase;
  return { a: p.wheelbase - b, b };
}

export function yawInertia(p: CarParams): number {
  const { a, b } = axleDistances(p);
  return p.mass * a * b * p.dynamicIndex;
}

/**
 * The four wheels' vertical loads (FL, FR, RL, RR), N, for body accelerations
 * ax (forward) and ay (left), m/s², from a rigid chassis in steady state:
 * longitudinal transfer m·ax·h/L between the axles, lateral transfer m·ay·h/t
 * across them, split front:rear by the lateral load transfer distribution.
 * When a wheel would go light past zero, it lifts and its axle's remaining
 * transfer moves to the other axle, so the four always sum to m·g.
 */
export function wheelLoads(p: CarParams, ax: number, ay: number, transfer: boolean, out = new Float64Array(4)) {
  const W = p.mass * G;
  const { a, b } = axleDistances(p);
  const L = p.wheelbase;
  let front = (W * b) / L;
  let rear = (W * a) / L;
  if (!transfer) {
    out[0] = out[1] = front / 2;
    out[2] = out[3] = rear / 2;
    return out;
  }
  // Longitudinal: braking (ax < 0) loads the front.
  const dLong = Math.max(-rear, Math.min(front, (p.mass * ax * p.cgHeight) / L));
  front -= dLong;
  rear += dLong;
  // Lateral: a left turn (ay > 0) loads the right-hand wheels.
  const total = (p.mass * ay * p.cgHeight) / p.track;
  const share = Math.max(0, Math.min(1, p.frontWeight + p.lltdOffset));
  let dFront = total * share;
  let dRear = total - dFront;
  const clampTo = (d: number, axle: number) => Math.max(-axle / 2, Math.min(axle / 2, d));
  // A lifted wheel: its axle can carry no more; the rest goes through the other axle.
  let spill = dFront - clampTo(dFront, front);
  dFront -= spill;
  dRear += spill;
  spill = dRear - clampTo(dRear, rear);
  dRear -= spill;
  dFront = clampTo(dFront + spill, front);
  out[0] = front / 2 - dFront;
  out[1] = front / 2 + dFront;
  out[2] = rear / 2 - dRear;
  out[3] = rear / 2 + dRear;
  return out;
}

/** Engine torque at full throttle for an engine speed, N·m. */
export function engineTorque(e: EngineParams, rpm: number): number {
  const r = e.rpm;
  if (rpm <= r[0]) return e.torque[0];
  for (let i = 1; i < r.length; i++) {
    if (rpm <= r[i]) {
      const f = (rpm - r[i - 1]) / (r[i] - r[i - 1]);
      return e.torque[i - 1] + f * (e.torque[i] - e.torque[i - 1]);
    }
  }
  return 0;
}

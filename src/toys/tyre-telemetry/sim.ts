// The whole simulation, without the DOM: the car on the circuit, what drives
// it (the visitor's smoothed input or the auto-driver), the lap timer, the
// ghost and the telemetry buffers. It advances only in fixed steps of
// 1/480 s, so the same commands step for step give the same run, bit for bit.

import { Car, bodyVelocity, makeCar, type Surface } from "./car";
import {
  axleDistances,
  coefficients,
  DEFAULT_CAR,
  DEFAULT_FLAGS,
  type CarParams,
  type Flags,
  G,
  GRIP,
  type Grip,
} from "./model";
import { GRASS, KERB, LapTimer, locate, makeTrack, TARMAC, type Track, type Where } from "./track";

export const HZ = 480;
export const DT = 1 / HZ;
/** Telemetry is sampled every this many steps (60 Hz). */
export const SAMPLE_EVERY = 8;
export const SAMPLE_HZ = HZ / SAMPLE_EVERY;
/** Seconds of traces kept. */
export const TRACE_SECONDS = 10;
const TRACE_N = TRACE_SECONDS * SAMPLE_HZ;
/** Force-vector trail per tyre, samples. */
export const TRAIL_N = 36;
/** g-g trail, samples. */
export const GG_N = 3 * SAMPLE_HZ;
/** Ghost samples a second. */
export const GHOST_HZ = 30;

/**
 * What the visitor (or the auto-driver) asks for. Steering is −1..1 (+ left);
 * digital input (keys, touch buttons) is smoothed toward its target, analog
 * input (a stick, a trigger) follows with only a rate limit.
 */
export type Command = { steer: number; throttle: number; brake: number; analog: boolean };
export const IDLE: Command = { steer: 0, throttle: 0, brake: 0, analog: false };

export type Settings = {
  grip: Grip;
  frontWeight: number;
  brakeBias: number;
  cgHeight: number;
  stiffness: number;
  flags: Flags;
};

export const DEFAULT_SETTINGS: Settings = {
  grip: "dry",
  frontWeight: DEFAULT_CAR.frontWeight,
  brakeBias: DEFAULT_CAR.brakeBias,
  cgHeight: DEFAULT_CAR.cgHeight,
  stiffness: 1,
  flags: DEFAULT_FLAGS,
};

/** A ring buffer of numbers. */
export class Ring {
  data: Float32Array;
  head = 0;
  count = 0;
  constructor(n: number) {
    this.data = new Float32Array(n);
  }
  push(v: number) {
    this.data[this.head] = v;
    this.head = (this.head + 1) % this.data.length;
    if (this.count < this.data.length) this.count++;
  }
  /** The k-th newest value (0 = newest). */
  back(k: number): number {
    const n = this.data.length;
    return this.data[(this.head - 1 - k + 2 * n) % n];
  }
  clear() {
    this.head = 0;
    this.count = 0;
  }
}

export type Pose = { x: number; y: number; heading: number };

export class Sim {
  params: CarParams;
  settings: Settings;
  track: Track;
  car: Car;
  timer: LapTimer;
  where: Where = { i: 0, s: 0, d: 0 };
  steps = 0;
  /** The pose before the last step, for interpolated drawing. */
  prev: Pose = { x: 0, y: 0, heading: 0 };
  /** Smoothed driver controls, −1..1 and 0..1. */
  steer = 0;
  throttle = 0;
  brake = 0;
  /** The road-wheel angle asked for, rad, and its limits this step. */
  delta = 0;
  steerHi = 0;
  steerLo = 0;
  driver: "auto" | "you" = "auto";
  private autoThrottle = 0;
  private autoBrake = 0;
  /** The auto-driver's target speed for each track sample, m/s. */
  profile: Float64Array;

  // Telemetry.
  speed = new Ring(TRACE_N);
  steering = new Ring(TRACE_N);
  throttleTrace = new Ring(TRACE_N);
  brakeTrace = new Ring(TRACE_N);
  yaw = new Ring(TRACE_N);
  /** Per tyre: force trails, N. */
  trailX = [0, 1, 2, 3].map(() => new Ring(TRAIL_N));
  trailY = [0, 1, 2, 3].map(() => new Ring(TRAIL_N));
  ggX = new Ring(GG_N);
  ggY = new Ring(GG_N);
  /** Front minus rear slip angle, signed so + is understeer, degrees; smoothed. Null on a straight. */
  balance: number | null = null;
  private balanceSmooth = 0;

  /** Tyre marks waiting to be drawn: x0, y0, x1, y1, strength, … */
  marks: number[] = [];
  private markFrom: (number | null)[][] = [null, null, null, null].map(() => [null, null]);

  /** The ghost: the best lap's poses at GHOST_HZ. */
  ghost: Float32Array | null = null;
  private recording: number[] = [];

  private wheelHints = [-1, -1, -1, -1];
  private wheelWhere: Where = { i: 0, s: 0, d: 0 };
  readonly surface: Surface;

  constructor(settings: Settings = DEFAULT_SETTINGS, track: Track = makeTrack()) {
    this.track = track;
    this.settings = { ...settings, flags: { ...settings.flags } };
    this.params = { ...DEFAULT_CAR, tyre: { ...DEFAULT_CAR.tyre } };
    this.car = new Car(this.params, this.settings.flags);
    this.timer = new LapTimer(track.length);
    this.profile = new Float64Array(track.n);
    this.surface = (x, y, wheel) => {
      const w = locate(this.track, x, y, this.wheelHints[wheel], 8, this.wheelWhere);
      this.wheelHints[wheel] = w.i;
      const edge = this.track.width / 2 + (this.track.kerb[w.i] ? KERB : 0.4);
      return Math.abs(w.d) <= edge ? TARMAC : GRASS;
    };
    this.apply(this.settings);
    this.reset();
  }

  /** Applies the settings (sliders and toggles) to the model. */
  apply(settings: Settings) {
    const changedGrip = settings.grip !== this.settings.grip || this.steps === 0;
    this.settings = { ...settings, flags: { ...settings.flags } };
    const p = this.params;
    p.frontWeight = settings.frontWeight;
    p.brakeBias = settings.brakeBias;
    p.cgHeight = settings.cgHeight;
    p.tyre.mu = GRIP[settings.grip];
    p.tyre.stiffness = settings.stiffness;
    this.car.flags = this.settings.flags;
    this.car.refresh();
    if (changedGrip) this.buildProfile();
  }

  /** Puts the car back a little before the start line, at rest, and clears everything. */
  reset() {
    const t = this.track;
    const i = t.n - Math.round(22 / t.ds);
    this.place(i);
    this.timer.reset();
    this.marks.length = 0;
    this.ghost = null;
    this.recording.length = 0;
    for (const r of [this.speed, this.steering, this.throttleTrace, this.brakeTrace, this.yaw, this.ggX, this.ggY])
      r.clear();
    for (let k = 0; k < 4; k++) {
      this.trailX[k].clear();
      this.trailY[k].clear();
    }
  }

  /** Puts the car on the centre line at a sample, pointing along the track, at rest. */
  place(i: number) {
    const t = this.track;
    const heading = Math.atan2(t.ty[i], t.tx[i]);
    this.car.state = makeCar(this.params, t.x[i], t.y[i], heading, 0);
    this.prev = { x: t.x[i], y: t.y[i], heading };
    this.where = locate(t, t.x[i], t.y[i]);
    this.wheelHints = [-1, -1, -1, -1];
    this.steer = this.throttle = this.brake = 0;
    this.autoThrottle = this.autoBrake = 0;
    this.markFrom = [null, null, null, null].map(() => [null, null]);
    this.balanceSmooth = 0;
    this.balance = null;
  }

  /** Back onto the track where the car is (the lap goes on, marked invalid). */
  rescue() {
    this.place(this.where.i);
    this.timer.valid = false;
  }

  /**
   * The auto-driver's speeds: the speed each bend allows at 78% of the grip,
   * then a backward pass so it brakes in time at 65% of it.
   */
  private buildProfile() {
    const t = this.track;
    const mu = GRIP[this.settings.grip];
    const v = this.profile;
    for (let i = 0; i < t.n; i++) v[i] = Math.min(52, Math.sqrt((0.78 * mu * G) / Math.max(1e-4, Math.abs(t.k[i]))));
    const a = 0.65 * mu * G;
    for (let pass = 0; pass < 2; pass++)
      for (let i = t.n - 1; i >= 0; i--) {
        const next = v[(i + 1) % t.n];
        v[i] = Math.min(v[i], Math.sqrt(next * next + 2 * a * t.ds));
      }
  }

  /**
   * The auto-driver: pure pursuit on the centre line, looking 6 m plus 0.45 s
   * ahead, and a speed controller on the profile that eases off the throttle
   * as a rear tyre nears its peak and off the brake as a front one does.
   */
  autoCommand(): Command {
    const s = this.car.state;
    const t = this.track;
    const [u] = bodyVelocity(s);
    const look = 6 + 0.45 * Math.max(0, u);
    const j = (this.where.i + Math.round(look / t.ds)) % t.n;
    const dx = t.x[j] - s.x;
    const dy = t.y[j] - s.y;
    const c = Math.cos(s.heading);
    const n = Math.sin(s.heading);
    const lx = c * dx + n * dy;
    const ly = -n * dx + c * dy;
    const ld2 = Math.max(1, lx * lx + ly * ly);
    const delta = Math.atan((2 * this.params.wheelbase * ly) / ld2);
    const steer = delta >= 0 ? delta / Math.max(1e-3, this.steerHi) : delta / Math.max(1e-3, this.steerLo);
    const target = this.profile[(this.where.i + 4) % t.n];
    const e = target - u;
    let throttle = 0;
    let brake = 0;
    if (e > 0) throttle = Math.min(1, 0.12 + 0.35 * e);
    else if (e < -0.6) brake = Math.min(1, 0.22 * -e);
    const w = s.wheels;
    // Traction and stability: ease off as either rear tyre nears its peak
    // (normalised combined slip ρ), or as the rear slips more than the front.
    const rearRho = Math.max(w[2].rho, w[3].rho);
    throttle *= Math.max(0, Math.min(1, 1 - (rearRho - 0.8) * 4));
    const oversteer = Math.abs(w[2].alpha + w[3].alpha) / 2 - Math.abs(w[0].alpha + w[1].alpha) / 2;
    throttle *= Math.max(0, Math.min(1, 1 - (oversteer - 0.02) * 25));
    // And it brakes like a careful driver: less as a front tyre nears its peak.
    const frontRho = Math.max(w[0].rho, w[1].rho);
    brake *= Math.max(0.15, Math.min(1, 1 - (frontRho - 0.85) * 3));
    // A driver's foot, not a controller's: the pedals follow over about 0.12 s.
    const k = -Math.expm1(-DT / 0.12);
    this.autoThrottle += (throttle - this.autoThrottle) * k;
    this.autoBrake += (brake - this.autoBrake) * k;
    throttle = this.autoThrottle;
    brake = this.autoBrake;
    return { steer: Math.max(-1, Math.min(1, steer)), throttle, brake, analog: true };
  }

  /**
   * The steering limit: full lock asks for about the front tyres' peak slip
   * angle plus the angle the bend itself needs at the grip limit (L·μg/v²),
   * never more than the rack's lock. Toward a countersteer the range is
   * widened to the front axle's direction of travel plus the peak slip, so a
   * slide can be caught.
   */
  private steerLimits() {
    const p = this.params;
    const s = this.car.state;
    const [u, v] = bodyVelocity(s);
    const { a } = axleDistances(p);
    const fz = (p.mass * G * p.frontWeight) / 2;
    const peak = coefficients(p.tyre, fz, this.settings.flags.loadSensitivity).alphaPeak * 1.15;
    const lock = p.steerLock;
    const lim = Math.min(lock, peak + (p.wheelbase * p.tyre.mu * G) / Math.max(1, u * u));
    const course = u > 2 ? Math.atan2(v + a * s.yawRate, u) : 0;
    this.steerHi = Math.min(lock, Math.max(lim, course + peak));
    this.steerLo = Math.min(lock, Math.max(lim, -course + peak));
  }

  /** One fixed step. */
  step(command: Command) {
    const s = this.car.state;
    this.prev.x = s.x;
    this.prev.y = s.y;
    this.prev.heading = s.heading;
    this.steerLimits();
    const cmd = this.driver === "auto" ? this.autoCommand() : command;
    this.smooth(cmd);
    this.delta = this.steer >= 0 ? this.steer * this.steerHi : this.steer * this.steerLo;
    this.car.step({ steer: this.delta, throttle: this.throttle, brake: this.brake }, DT, this.surface);
    this.steps++;
    this.where = locate(this.track, s.x, s.y, this.where.i, 12, this.where);
    const best = this.timer.update(DT, this.where.s, this.where.d, this.track.width, this.driver);
    this.record(best);
    if (this.steps % SAMPLE_EVERY === 0) this.sample();
    if (this.steps % 4 === 0) this.markTyres();
  }

  /** Moves the smoothed controls toward the command at fixed rates per second. */
  private smooth(c: Command) {
    const toward = (from: number, to: number, up: number, down: number) => {
      const rate = Math.abs(to) > Math.abs(from) && Math.sign(to) !== -Math.sign(from) ? up : down;
      const stepMax = rate * DT;
      return from + Math.max(-stepMax, Math.min(stepMax, to - from));
    };
    const steer = Math.max(-1, Math.min(1, c.steer));
    if (c.analog) {
      this.steer = toward(this.steer, steer, 6, 6);
      this.throttle = toward(this.throttle, c.throttle, 10, 10);
      this.brake = toward(this.brake, c.brake, 10, 10);
    } else {
      // Keys: about half a second to full lock, faster back to the centre.
      this.steer = toward(this.steer, steer, 2.2, 4.5);
      this.throttle = toward(this.throttle, c.throttle, 3, 6);
      this.brake = toward(this.brake, c.brake, 5, 8);
    }
  }

  private record(newBest: boolean) {
    const s = this.car.state;
    if (this.timer.current === 0 && this.steps > 1) {
      // A line crossing: the lap just finished becomes the ghost if it was the best.
      if (newBest) this.ghost = Float32Array.from(this.recording);
      this.recording.length = 0;
    }
    if (this.timer.current !== null && this.steps % (HZ / GHOST_HZ) === 0) this.recording.push(s.x, s.y, s.heading);
  }

  /** The ghost's pose at the current time into the lap, interpolated; null without one. */
  ghostPose(extra = 0): Pose | null {
    const g = this.ghost;
    if (!g || this.timer.current === null) return null;
    const f = (this.timer.current + extra) * GHOST_HZ;
    const i = Math.floor(f);
    if (i + 1 >= g.length / 3) return null;
    const k = f - i;
    const h0 = g[i * 3 + 2];
    let dh = g[i * 3 + 5] - h0;
    if (dh > Math.PI) dh -= 2 * Math.PI;
    else if (dh < -Math.PI) dh += 2 * Math.PI;
    return {
      x: g[i * 3] + (g[i * 3 + 3] - g[i * 3]) * k,
      y: g[i * 3 + 1] + (g[i * 3 + 4] - g[i * 3 + 1]) * k,
      heading: h0 + dh * k,
    };
  }

  private sample() {
    const s = this.car.state;
    const [u, v] = bodyVelocity(s);
    this.speed.push(Math.hypot(u, v) * 3.6);
    this.steering.push((this.delta * 180) / Math.PI);
    this.throttleTrace.push(this.throttle);
    this.brakeTrace.push(this.brake);
    this.yaw.push((s.yawRate * 180) / Math.PI);
    for (let k = 0; k < 4; k++) {
      this.trailX[k].push(s.wheels[k].Fx);
      this.trailY[k].push(s.wheels[k].Fy);
    }
    this.ggX.push(s.ax / G);
    this.ggY.push(s.ay / G);
    const w = s.wheels;
    const front = (w[0].alpha + w[1].alpha) / 2;
    const rear = (w[2].alpha + w[3].alpha) / 2;
    if (Math.abs(s.ay) > 0.15 * G && u > 3) {
      const b = (Math.sign(s.ay) * (front - rear) * 180) / Math.PI;
      this.balanceSmooth += (b - this.balanceSmooth) * 0.15;
      this.balance = this.balanceSmooth;
    } else {
      this.balanceSmooth *= 0.9;
      this.balance = null;
    }
  }

  /** Where a tyre slides (normalised slip past 0.9, or locked), a mark from its last place. */
  private markTyres() {
    const s = this.car.state;
    for (let k = 0; k < 4; k++) {
      const w = s.wheels[k];
      const locked = w.omega === 0 && Math.abs(w.vx) > 1;
      const strength = locked ? 1 : Math.max(0, Math.min(1, (w.rho - 0.9) / 0.9));
      const from = this.markFrom[k];
      if (strength > 0 && w.surface === 1) {
        if (from[0] !== null && from[1] !== null) this.marks.push(from[0], from[1], w.wx, w.wy, strength);
        from[0] = w.wx;
        from[1] = w.wy;
      } else {
        from[0] = from[1] = null;
      }
    }
    if (this.marks.length > 40000) this.marks.splice(0, this.marks.length - 40000);
  }
}

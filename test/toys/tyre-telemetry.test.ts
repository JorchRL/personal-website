// The tyre-telemetry toy's simulation, checked against what it claims: the
// Magic Formula's peak and shape from its coefficients, the friction limit
// under combined slip, the loads summing to the car's weight, steady-state
// cornering against the kinematics and the linear bicycle model, the
// cornering limit against μg, no energy from nowhere with the throttle
// closed, and determinism.

import { describe, expect, it } from "vitest";
import { Car, bodyVelocity, kineticEnergy, makeCar } from "@/toys/tyre-telemetry/car";
import {
  axleDistances,
  coefficients,
  corneringStiffness,
  DEFAULT_CAR,
  DEFAULT_TYRE,
  type CarParams,
  type Flags,
  G,
  magic,
  peakU,
  pureLateral,
  pureLongitudinal,
  tyreForce,
  wheelLoads,
} from "@/toys/tyre-telemetry/model";
import { DT, HZ, IDLE, Sim, type Command } from "@/toys/tyre-telemetry/sim";
import { locate, makeTrack } from "@/toys/tyre-telemetry/track";

const ALL: Flags = { combinedSlip: true, loadSensitivity: true, loadTransfer: true };
const LINEAR: Flags = { combinedSlip: true, loadSensitivity: false, loadTransfer: false };

/** A seeded generator, so the random checks are the same every run. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("Magic Formula", () => {
  const t = DEFAULT_TYRE;

  it("peaks at D where C·atan(…) reaches π/2, and only there", () => {
    for (const [B, C, D, E] of [
      [10, 1.3, 3000, -1],
      [12, 1.65, 4000, 0],
      [8, 1.9, 1000, 0.5],
    ]) {
      const u = peakU(C, E);
      // The defining condition of the peak.
      expect(u - E * (u - Math.atan(u))).toBeCloseTo(Math.tan(Math.PI / (2 * C)), 9);
      // A fine scan finds the same maximum, at the same place.
      let best = -Infinity;
      let at = 0;
      for (let x = 0; x < 1; x += 1e-5) {
        const y = magic(x, B, C, D, E);
        if (y > best) {
          best = y;
          at = x;
        }
      }
      expect(Math.abs(best - D) / D).toBeLessThan(1e-8);
      expect(at).toBeCloseTo(u / B, 4);
    }
  });

  it("has slope B·C·D at the origin, is odd, and tends to D·sin(Cπ/2)", () => {
    const [B, C, D, E] = [11, 1.3, 3300, -1];
    const h = 1e-7;
    expect((magic(h, B, C, D, E) - magic(-h, B, C, D, E)) / (2 * h)).toBeCloseTo(B * C * D, 1);
    for (const x of [0.01, 0.1, 0.3]) expect(magic(-x, B, C, D, E)).toBeCloseTo(-magic(x, B, C, D, E), 9);
    // With E < 1, Bx − E(Bx − atan Bx) grows without bound, so the argument tends to C·π/2.
    expect(magic(1e7, B, C, D, E)).toBeCloseTo(D * Math.sin((C * Math.PI) / 2), 3);
  });

  it("builds each curve from the tyre's coefficients: peak μ(Fz)·Fz at the peak slip, slope K(Fz)", () => {
    for (const Fz of [1500, 3000, 5000]) {
      const c = coefficients(t, Fz, true);
      const mu = t.mu * (1 + (t.pDy2 * (Fz - t.Fz0)) / t.Fz0);
      expect(c.Dy).toBeCloseTo(mu * Fz, 6);
      expect(pureLateral(t, c, c.alphaPeak)).toBeCloseTo(mu * Fz, 6);
      expect(pureLongitudinal(t, c, c.kappaPeak)).toBeCloseTo(mu * Fz, 6);
      const h = 1e-7;
      expect(pureLateral(t, c, h) / h).toBeCloseTo(corneringStiffness(t, Fz, true), -1);
      expect(pureLongitudinal(t, c, h) / h).toBeCloseTo(t.pKx1 * Fz, -1);
    }
    // The documented shape: the lateral peak near 7.5° at the nominal load.
    const nominal = coefficients(t, t.Fz0, true);
    expect((nominal.alphaPeak * 180) / Math.PI).toBeGreaterThan(6.5);
    expect((nominal.alphaPeak * 180) / Math.PI).toBeLessThan(8.5);
    expect(nominal.kappaPeak).toBeGreaterThan(0.09);
    expect(nominal.kappaPeak).toBeLessThan(0.14);
  });

  it("makes a heavier tyre less grippy per newton with load sensitivity, and not without", () => {
    const light = coefficients(t, 2000, true);
    const heavy = coefficients(t, 5000, true);
    expect(heavy.Dy / heavy.Fz).toBeLessThan(light.Dy / light.Fz);
    expect(heavy.Ky / heavy.Fz).toBeLessThan(light.Ky / light.Fz);
    const a = coefficients(t, 2000, false);
    const b = coefficients(t, 5000, false);
    expect(b.Dy / b.Fz).toBeCloseTo(a.Dy / a.Fz, 12);
    expect(b.Ky / b.Fz).toBeCloseTo(a.Ky / a.Fz, 9);
    // Both agree at the nominal load.
    expect(coefficients(t, t.Fz0, false).Ky).toBeCloseTo(coefficients(t, t.Fz0, true).Ky, 6);
  });
});

describe("combined slip", () => {
  const t = DEFAULT_TYRE;

  it("never leaves the friction circle μ(Fz)·Fz, for any slip ratio and slip angle", () => {
    const random = rng(1);
    let worst = 0;
    for (let n = 0; n < 20000; n++) {
      const Fz = 500 + random() * 6000;
      const c = coefficients(t, Fz, true);
      const kappa = (random() * 2 - 1) * 1.2;
      const alpha = (random() * 2 - 1) * 0.8;
      const f = tyreForce(t, c, kappa, alpha, true);
      worst = Math.max(worst, Math.hypot(f.Fx, f.Fy) / (c.mu * Fz));
    }
    expect(worst).toBeLessThanOrEqual(1 + 1e-12);
    // It reaches the circle: at ρ = 1 in any direction the force is the peak.
    const c = coefficients(t, 3000, true);
    for (const angle of [0, 0.4, 0.8, 1.2, Math.PI / 2]) {
      const f = tyreForce(t, c, Math.cos(angle) * c.kappaPeak, Math.sin(angle) * c.alphaPeak, true);
      expect(Math.hypot(f.Fx, f.Fy)).toBeCloseTo(c.mu * 3000, 6);
    }
  });

  it("reduces to the pure curves when the other slip is zero", () => {
    const c = coefficients(t, 3500, true);
    for (const kappa of [-0.5, -0.05, 0.02, 0.12, 0.6]) {
      expect(tyreForce(t, c, kappa, 0, true).Fx).toBeCloseTo(pureLongitudinal(t, c, kappa), 9);
    }
    for (const alpha of [-0.3, -0.02, 0.05, 0.2]) {
      expect(tyreForce(t, c, 0, alpha, true).Fy).toBeCloseTo(pureLateral(t, c, alpha), 9);
    }
  });

  it("exceeds the circle with combined slip switched off, which is what the toggle shows", () => {
    const c = coefficients(t, 3000, true);
    const f = tyreForce(t, c, c.kappaPeak, c.alphaPeak, false);
    expect(Math.hypot(f.Fx, f.Fy) / (c.mu * 3000)).toBeCloseTo(Math.SQRT2, 6);
  });
});

describe("load transfer", () => {
  it("always sums to the car's weight, never goes negative, and moves m·a·h/L and m·a·h/t", () => {
    const random = rng(2);
    const p: CarParams = { ...DEFAULT_CAR };
    const W = p.mass * G;
    for (let n = 0; n < 5000; n++) {
      p.frontWeight = 0.4 + random() * 0.2;
      p.cgHeight = 0.3 + random() * 0.4;
      const ax = (random() * 2 - 1) * 2 * G;
      const ay = (random() * 2 - 1) * 2 * G;
      const z = wheelLoads(p, ax, ay, true);
      expect(z[0] + z[1] + z[2] + z[3]).toBeCloseTo(W, 8);
      for (const f of z) expect(f).toBeGreaterThanOrEqual(-1e-9);
    }
    // Small accelerations: no wheel lifts, so the transfers are exact.
    p.frontWeight = 0.52;
    p.cgHeight = 0.48;
    const { a, b } = axleDistances(p);
    const [fl, fr, rl, rr] = wheelLoads(p, -3, 4, true);
    expect(fl + fr).toBeCloseTo((W * b) / p.wheelbase + (p.mass * 3 * p.cgHeight) / p.wheelbase, 8);
    expect(rl + rr).toBeCloseTo((W * a) / p.wheelbase - (p.mass * 3 * p.cgHeight) / p.wheelbase, 8);
    expect(fr - fl + (rr - rl)).toBeCloseTo((2 * p.mass * 4 * p.cgHeight) / p.track, 8);
    // The front share of the lateral transfer.
    expect((fr - fl) / (fr - fl + rr - rl)).toBeCloseTo(p.frontWeight + p.lltdOffset, 9);
  });

  it("leaves the static loads alone when switched off", () => {
    const z = wheelLoads(DEFAULT_CAR, 5, 8, false);
    expect(z[0]).toBeCloseTo((DEFAULT_CAR.mass * G * DEFAULT_CAR.frontWeight) / 2, 9);
    expect(z[2]).toBeCloseTo((DEFAULT_CAR.mass * G * (1 - DEFAULT_CAR.frontWeight)) / 2, 9);
  });
});

/**
 * Drives a bare car (no track) round a circle of radius R about (0, R) at a
 * target speed: steering from a feed-forward L/R plus a PID on the radius,
 * throttle from a PI on speed. Returns the last second's averages.
 */
function circle(params: CarParams, flags: Flags, R: number, speed: number | ((t: number) => number), seconds: number) {
  const car = new Car(params, flags, makeCar(params, 0, 0, 0, typeof speed === "number" ? speed : speed(0)));
  let iErr = 0;
  let iSpeed = 0;
  const avg = { ay: 0, kin: 0, delta: 0, u: 0, err: 0, n: 0 };
  let maxAy = 0;
  let lost = false;
  const window = HZ;
  const history: number[] = [];
  for (let n = 0; n < seconds * HZ; n++) {
    const s = car.state;
    const target = typeof speed === "number" ? speed : speed(n * DT);
    const dx = s.x;
    const dy = s.y - R;
    const dist = Math.hypot(dx, dy);
    const err = dist - R;
    const radial = (dx * s.vx + dy * s.vy) / dist;
    iErr += err * DT;
    const delta = params.wheelbase / R + 0.03 * err + 0.06 * radial + 0.01 * iErr;
    const [u] = bodyVelocity(s);
    const e = target - u;
    iSpeed += e * DT;
    const throttle = Math.max(0, Math.min(1, 0.3 * e + 0.2 * iSpeed));
    car.step({ steer: delta, throttle, brake: 0 }, DT);
    if (Math.abs(err) > 3) lost = true;
    if (n >= seconds * HZ - window) {
      avg.ay += s.ay;
      avg.kin += u * s.yawRate;
      avg.delta += delta;
      avg.u += u;
      avg.err += err;
      avg.n++;
    }
    history.push(s.ay);
    if (history.length > window) history.shift();
    if (!lost && history.length === window) maxAy = Math.max(maxAy, history.reduce((a, b) => a + b, 0) / window);
  }
  const k = 1 / avg.n;
  return { ay: avg.ay * k, kin: avg.kin * k, delta: avg.delta * k, u: avg.u * k, err: avg.err * k, maxAy, lost };
}

describe("steady-state cornering", () => {
  it("holds a 40 m circle at 12 m/s with the tyres' lateral acceleration equal to v²/R", () => {
    const r = circle(DEFAULT_CAR, ALL, 40, 12, 20);
    expect(Math.abs(r.err)).toBeLessThan(0.05);
    const R = 40 + r.err;
    // The tyres' force over the mass, against the kinematics of the circle.
    expect(r.ay).toBeCloseTo((r.u * r.u) / R, 2);
    expect(r.ay / r.kin).toBeCloseTo(1, 3);
  });

  it("steers L/R + K·ay, with K the linear bicycle model's understeer gradient", () => {
    // Nose-heavy with load sensitivity: the cornering stiffness saturates with
    // load, so the heavier front axle has less per newton: understeer. An open
    // differential, as the bicycle model assumes: the car's viscous LSD drives
    // the slower inner rear wheel and adds a yaw moment against the turn.
    const params: CarParams = { ...DEFAULT_CAR, frontWeight: 0.6, lsdRate: 0 };
    const flags: Flags = { combinedSlip: true, loadSensitivity: true, loadTransfer: false };
    const { a, b } = axleDistances(params);
    const L = params.wheelbase;
    const fzF = (params.mass * G * b) / L / 2;
    const fzR = (params.mass * G * a) / L / 2;
    const Cf = 2 * corneringStiffness(params.tyre, fzF, true);
    const Cr = 2 * corneringStiffness(params.tyre, fzR, true);
    const K = (params.mass / L) * (b / Cf - a / Cr);
    expect(K).toBeGreaterThan(0);
    for (const speed of [8, 11]) {
      const R = 60;
      const r = circle(params, flags, R, speed, 25);
      const predicted = L / (R + r.err) + K * r.ay;
      // Within 10% of the understeer term, which is itself a few tenths of a degree.
      expect(Math.abs(r.delta - predicted)).toBeLessThan(0.1 * K * r.ay);
    }
  });

  it("reaches about μg at the limit without load effects, and less with load transfer and load sensitivity", () => {
    const ramp = (t: number) => 10 + 0.15 * t;
    const plain = circle(DEFAULT_CAR, LINEAR, 40, ramp, 90);
    const mu = DEFAULT_CAR.tyre.mu;
    expect(plain.maxAy / (mu * G)).toBeGreaterThan(0.9);
    expect(plain.maxAy / (mu * G)).toBeLessThanOrEqual(1.0);
    const loaded = circle(DEFAULT_CAR, ALL, 40, ramp, 90);
    expect(loaded.maxAy).toBeLessThan(plain.maxAy * 0.98);
  });
});

describe("energy", () => {
  /** The car's kinetic energy every 0.1 s over a run with the throttle closed. */
  function coast(params: CarParams, steer: (t: number) => number, seconds: number, speed = 30) {
    const car = new Car(params, ALL, makeCar(params, 0, 0, 0, speed));
    const out: number[] = [];
    for (let n = 0; n <= seconds * HZ; n++) {
      if (n % (HZ / 10) === 0) out.push(kineticEnergy(params, car.state));
      car.step({ steer: steer(n * DT), throttle: 0, brake: 0 }, DT);
    }
    return out;
  }

  it("only ever loses energy with the throttle released, through slides, weaves and spins", () => {
    // A hard weave at speed: the car slides, the tyres store and give back a
    // little in their relaxation, the total still falls step after step.
    const weave = coast(DEFAULT_CAR, (t) => 0.12 * Math.sin(2 * Math.PI * 0.7 * t), 20);
    for (let i = 1; i < weave.length; i++) expect(weave[i]).toBeLessThanOrEqual(weave[i - 1] * (1 + 1e-6));
    expect(weave[weave.length - 1]).toBeLessThan(weave[0] * 0.5);
    // Full lock at speed: a spin.
    const spin = coast(DEFAULT_CAR, () => 0.5, 10);
    for (let i = 1; i < spin.length; i++) expect(spin[i]).toBeLessThanOrEqual(spin[i - 1] * (1 + 1e-6));
  });

  it("keeps its energy when nothing takes it: no drag, rolling resistance or engine braking, straight ahead", () => {
    const params: CarParams = {
      ...DEFAULT_CAR,
      CdA: 0,
      rollingResistance: 0,
      engine: { ...DEFAULT_CAR.engine, brakingA: 0, brakingB: 0 },
    };
    const e = coast(params, () => 0, 10, 25);
    for (const x of e) expect(x / e[0]).toBeCloseTo(1, 9);
  });
});

describe("the simulation", () => {
  function run(commands: (n: number) => Command, steps: number, sim = new Sim()) {
    sim.driver = "you";
    for (let n = 0; n < steps; n++) sim.step(commands(n));
    return sim;
  }
  const script = (n: number): Command => ({
    steer: Math.sin(n / 300),
    throttle: n % 2000 < 1400 ? 1 : 0,
    brake: n % 2000 > 1600 ? 0.8 : 0,
    analog: n % 3000 < 1500,
  });

  it("is deterministic: the same commands give the same run, bit for bit", () => {
    const a = run(script, HZ * 20);
    const b = run(script, HZ * 20);
    expect(b.car.state).toEqual(a.car.state);
    expect(Object.is(a.car.state.x, b.car.state.x)).toBe(true);
    expect(Object.is(a.car.state.yawRate, b.car.state.yawRate)).toBe(true);
    // And the auto-driver too.
    const c = new Sim();
    const d = new Sim();
    for (let n = 0; n < HZ * 30; n++) {
      c.step(IDLE);
      d.step(IDLE);
    }
    expect(d.car.state).toEqual(c.car.state);
  });

  it("drives itself round the circuit cleanly, timing its laps", () => {
    const sim = new Sim();
    for (let n = 0; n < HZ * 110 && sim.timer.lap < 3; n++) {
      sim.step(IDLE);
      expect(Math.abs(sim.where.d)).toBeLessThan(sim.track.width / 2 + 1);
    }
    expect(sim.timer.lap).toBeGreaterThanOrEqual(2);
    expect(sim.timer.best).not.toBeNull();
    expect(sim.timer.best!).toBeGreaterThan(30);
    expect(sim.timer.best!).toBeLessThan(70);
    expect(sim.ghost).not.toBeNull();
  });

  it("locates points on the circuit: on the centre line at offset 0, and to the left at +d", () => {
    const track = makeTrack();
    for (const i of [0, 100, 400, 700]) {
      const w = locate(track, track.x[i], track.y[i]);
      expect(w.i).toBe(i);
      expect(Math.abs(w.d)).toBeLessThan(1e-9);
      const left = locate(track, track.x[i] - track.ty[i] * 3, track.y[i] + track.tx[i] * 3, i);
      expect(left.d).toBeCloseTo(3, 6);
    }
  });
});

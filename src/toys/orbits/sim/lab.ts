// The integrator lab: the craft's current orbit, flown by all three
// integrators side by side, about the frame body alone, at a chosen number of
// steps per revolution, for a number of revolutions. It records each one's
// relative energy error |ε − ε₀| / |ε₀| as it goes, which is the clearest
// picture of how they differ: Euler's error climbs steadily, Verlet's
// oscillates under a ceiling, RK4's stays tiny but creeps upward.
//
// It runs in slices (advance) so the page never stalls; the graph fills in
// over a few frames.

import { specificEnergy } from "./elements";
import { STEPPERS, centralAccel, type Integrator } from "./integrators";
import type { V3 } from "./vec";

export type LabTrace = { id: Integrator; err: number[]; r: V3; v: V3; t: number; done: boolean };

export class Lab {
  readonly mu: number;
  readonly h: number;
  readonly steps: number;
  readonly e0: number;
  readonly samplesPerOrbit = 16;
  readonly traces: LabTrace[];
  private sampleEvery: number;
  private stepIndex = 0;

  constructor(
    r: V3,
    v: V3,
    mu: number,
    /** Steps per revolution. */
    readonly perOrbit: number,
    readonly orbits: number,
  ) {
    this.mu = mu;
    this.e0 = specificEnergy(r, v, mu);
    const a = -mu / (2 * this.e0);
    const T = 2 * Math.PI * Math.sqrt((a * a * a) / mu);
    this.h = T / perOrbit;
    this.steps = perOrbit * orbits;
    this.sampleEvery = Math.max(1, Math.round(perOrbit / this.samplesPerOrbit));
    this.traces = (["euler", "verlet", "rk4"] as Integrator[]).map((id) => ({
      id,
      err: [0],
      r: [...r],
      v: [...v],
      t: 0,
      done: false,
    }));
  }

  get done(): boolean {
    return this.stepIndex >= this.steps;
  }

  /** Runs up to `budget` steps of each integrator. */
  advance(budget: number) {
    const acc = centralAccel(this.mu);
    const end = Math.min(this.steps, this.stepIndex + budget);
    for (const tr of this.traces) {
      let { r, v, t } = tr;
      for (let k = this.stepIndex; k < end; k++) {
        [r, v] = STEPPERS[tr.id](t, r, v, this.h, acc);
        t += this.h;
        if ((k + 1) % this.sampleEvery === 0) {
          const e = specificEnergy(r, v, this.mu);
          // An orbit that escaped or fell in has lost all meaning: cap its error at 1.
          tr.err.push(Number.isFinite(e) ? Math.min(1, Math.abs((e - this.e0) / this.e0)) : 1);
        }
      }
      tr.r = r;
      tr.v = v;
      tr.t = t;
      tr.done = end >= this.steps;
    }
    this.stepIndex = end;
  }
}

/** Energy error of one integrator after n revolutions at a given step count (for the tests). */
export function energyDrift(id: Integrator, r: V3, v: V3, mu: number, perOrbit: number, orbits: number): { final: number; max: number } {
  const lab = new Lab(r, v, mu, perOrbit, orbits);
  lab.advance(lab.steps);
  const tr = lab.traces.find((x) => x.id === id)!;
  return { final: tr.err[tr.err.length - 1], max: Math.max(...tr.err) };
}

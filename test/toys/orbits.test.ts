// The orbits toy's simulation core (src/widgets/orbits/sim): Kepler's
// equation, elements and states, propagation, the integrators, patched
// conics, the rocket equation, the planner and the scenarios, checked against
// analytic results.

import { describe, expect, it } from "vitest";
import {
  meanFromTrue,
  solveKeplerElliptic,
  solveKeplerHyperbolic,
  trueFromMean,
} from "@/toys/orbits/sim/kepler";
import {
  apoapsis,
  elementsToState,
  makeElements,
  period,
  periapsis,
  specificEnergy,
  stateToElements,
  type Elements,
} from "@/toys/orbits/sim/elements";
import { propagateKepler } from "@/toys/orbits/sim/propagate";
import { centralAccel, rk4Step, STEPPERS } from "@/toys/orbits/sim/integrators";
import { energyDrift } from "@/toys/orbits/sim/lab";
import { hohmann, phaseAngle, visViva } from "@/toys/orbits/sim/transfer";
import { ONDRA, PELL, bodyStateGlobal, bodyStateRel, makeSystem } from "@/toys/orbits/sim/system";
import { reframe, soiTransition, toChild, toParent } from "@/toys/orbits/sim/frames";
import { Flight, STEP } from "@/toys/orbits/sim/flight";
import { WREN, burnTime, dvRemaining } from "@/toys/orbits/sim/rocket";
import { predictPatched, predictPlan, stateAt, nodeBasis } from "@/toys/orbits/sim/predict";
import { predictNbody } from "@/toys/orbits/sim/nbody";
import { ASSIST_GOAL, SCENARIOS, assistStart } from "@/toys/orbits/sim/scenarios";
import { timeToAnomaly, timeToRadius } from "@/toys/orbits/sim/conic";
import { add, dist, norm, type V3 } from "@/toys/orbits/sim/vec";

const MU_EARTH = 3.986004418e14;
const deg = Math.PI / 180;

describe("Kepler's equation", () => {
  it("solves M = E − e·sin E to 1e-12 for e from 0 to 0.999 and every M", () => {
    for (const e of [0, 0.001, 0.1, 0.3, 0.5, 0.7, 0.8, 0.9, 0.95, 0.99, 0.999]) {
      for (let k = -40; k <= 40; k++) {
        const M = (k / 40) * Math.PI * 1.7;
        const E = solveKeplerElliptic(M, e);
        expect(Math.abs(E - e * Math.sin(E) - M), `e=${e} M=${M}`).toBeLessThan(1e-12);
      }
    }
  });

  it("keeps the revolution: E for M + 2πk is E for M plus 2πk", () => {
    const E1 = solveKeplerElliptic(1.2, 0.6);
    const E2 = solveKeplerElliptic(1.2 + 6 * Math.PI, 0.6);
    expect(E2 - E1).toBeCloseTo(6 * Math.PI, 10);
  });

  it("solves M = e·sinh H − H for hyperbolas, e from 1.001 to 20", () => {
    for (const e of [1.001, 1.01, 1.1, 1.5, 2, 5, 20]) {
      for (const M of [-50, -5, -0.5, -0.01, 0, 0.01, 0.5, 5, 50, 500]) {
        const H = solveKeplerHyperbolic(M, e);
        expect(Math.abs(e * Math.sinh(H) - H - M) / Math.max(1, Math.abs(M)), `e=${e} M=${M}`).toBeLessThan(1e-12);
      }
    }
  });

  it("goes from true to mean anomaly and back", () => {
    for (const e of [0, 0.2, 0.9, 1.5, 3]) {
      for (const nu of [-2.5, -1, -0.1, 0, 0.3, 1.2, 2.0]) {
        if (e > 1 && Math.abs(nu) >= Math.acos(-1 / e)) continue;
        expect(trueFromMean(meanFromTrue(nu, e), e)).toBeCloseTo(nu, 11);
      }
    }
  });
});

/** Orbits for round trips: circular, equatorial, retrograde, polar, eccentric, hyperbolic. */
const CASES: Elements[] = [
  makeElements(MU_EARTH, 7_000e3, 0.01, 28 * deg, 40 * deg, 60 * deg, 1.0),
  makeElements(MU_EARTH, 7_000e3, 0, 51.6 * deg, 120 * deg, 0, 2.2), // circular, inclined
  makeElements(MU_EARTH, 7_000e3, 0.3, 0, 0, 75 * deg, 4.0), // equatorial
  makeElements(MU_EARTH, 42_164e3, 0, 0, 0, 0, 3.0), // circular and equatorial
  makeElements(MU_EARTH, 9_000e3, 0.5, 180 * deg, 0, 30 * deg, 0.5), // equatorial retrograde
  makeElements(MU_EARTH, 12_000e3, 0.7, 98 * deg, 300 * deg, 250 * deg, 5.5), // retrograde, eccentric
  makeElements(MU_EARTH, 26_600e3, 0.74, 63.4 * deg, 10 * deg, 270 * deg, 3.1), // Molniya, near apoapsis
  makeElements(MU_EARTH, -20_000e3, 1.4, 20 * deg, 80 * deg, 10 * deg, 1.2), // hyperbolic
  makeElements(MU_EARTH, -8_000e3, 3.0, 135 * deg, 200 * deg, 100 * deg, -1.0), // hyperbolic, retrograde
];

describe("orbital elements", () => {
  it("round-trips state → elements → state to a millimetre", () => {
    for (const el of CASES) {
      const s = elementsToState(el);
      const back = elementsToState(stateToElements(s.r, s.v, el.mu));
      expect(dist(s.r, back.r), JSON.stringify(el)).toBeLessThan(1e-3);
      expect(dist(s.v, back.v), JSON.stringify(el)).toBeLessThan(1e-6);
    }
  });

  it("round-trips elements → state → elements for well-defined angles", () => {
    for (const el of [CASES[0], CASES[5], CASES[6], CASES[7], CASES[8]]) {
      const s = elementsToState(el);
      const back = stateToElements(s.r, s.v, el.mu);
      expect(back.a / el.a).toBeCloseTo(1, 10);
      expect(back.e).toBeCloseTo(el.e, 10);
      expect(back.i).toBeCloseTo(el.i, 10);
      expect(Math.cos(back.raan - el.raan)).toBeCloseTo(1, 10);
      expect(Math.cos(back.argp - el.argp)).toBeCloseTo(1, 10);
      expect(Math.cos(back.nu - el.nu)).toBeCloseTo(1, 10);
    }
  });

  it("gives an equatorial orbit Ω = 0 and a circular one ω = 0, as documented", () => {
    const eq = elementsToState(CASES[2]);
    expect(stateToElements(eq.r, eq.v, MU_EARTH).raan).toBe(0);
    const circ = elementsToState(CASES[1]);
    expect(stateToElements(circ.r, circ.v, MU_EARTH).argp).toBe(0);
  });

  it("satisfies vis-viva at every anomaly", () => {
    for (const el of CASES) {
      for (const nu of [0, 0.5, 1.5, -1]) {
        if (el.e > 1 && Math.abs(nu) >= Math.acos(-1 / el.e)) continue;
        const s = elementsToState({ ...el, nu });
        expect(norm(s.v) / visViva(el.mu, norm(s.r), el.a)).toBeCloseTo(1, 12);
      }
    }
  });

  it("has the energy −μ/2a", () => {
    for (const el of CASES) {
      const s = elementsToState(el);
      expect(specificEnergy(s.r, s.v, el.mu) / (-el.mu / (2 * el.a))).toBeCloseTo(1, 11);
    }
  });
});

describe("propagation on rails", () => {
  it("returns a circular orbit to its start after one period, T = 2π√(a³/μ)", () => {
    const a = 6_778e3;
    const T = 2 * Math.PI * Math.sqrt(a ** 3 / MU_EARTH);
    expect(T).toBeCloseTo(5_553.6, 0); // a 400 km orbit about the Earth: 92.56 minutes
    const s = elementsToState(makeElements(MU_EARTH, a, 0, 0.3, 0.2, 0, 0.7));
    expect(period(stateToElements(s.r, s.v, MU_EARTH))).toBeCloseTo(T, 6);
    const half = propagateKepler(s.r, s.v, MU_EARTH, T / 2);
    expect(dist(half.r, [-s.r[0], -s.r[1], -s.r[2]])).toBeLessThan(1e-3);
    const back = propagateKepler(s.r, s.v, MU_EARTH, T);
    expect(dist(back.r, s.r)).toBeLessThan(1e-3);
  });

  it("matches a fine RK4 integration on ellipses and hyperbolas", () => {
    for (const el of [CASES[0], CASES[6], CASES[7]]) {
      const s = elementsToState(el);
      const dt = 3_000;
      const exact = propagateKepler(s.r, s.v, el.mu, dt);
      let r = s.r;
      let v = s.v;
      const n = 30_000;
      const acc = centralAccel(el.mu);
      for (let k = 0; k < n; k++) [r, v] = rk4Step(k * (dt / n), r, v, dt / n, acc);
      expect(dist(r, exact.r) / norm(exact.r)).toBeLessThan(1e-9);
    }
  });

  it("goes backward as well as forward", () => {
    const s = elementsToState(CASES[5]);
    const f = propagateKepler(s.r, s.v, MU_EARTH, 12_345);
    const b = propagateKepler(f.r, f.v, MU_EARTH, -12_345);
    expect(dist(b.r, s.r)).toBeLessThan(1e-3);
  });

  it("times anomalies and radii on the conic", () => {
    const el = makeElements(MU_EARTH, 10_000e3, 0.3, 0, 0, 0, 0);
    const T = period(el);
    expect(timeToAnomaly(el, Math.PI)).toBeCloseTo(T / 2, 6);
    const tR = timeToRadius(el, 11_000e3, true)!;
    expect(norm(propagateKepler(elementsToState(el).r, elementsToState(el).v, MU_EARTH, tR).r)).toBeCloseTo(11_000e3, 1);
  });
});

describe("integrators", () => {
  const s = elementsToState(makeElements(MU_EARTH, 7_000e3, 0.1, 0, 0, 0, 0));

  it("Euler's energy error grows steadily; Verlet's stays bounded; RK4's stays tiny", () => {
    const euler = energyDrift("euler", s.r, s.v, MU_EARTH, 500, 20);
    const verlet = energyDrift("verlet", s.r, s.v, MU_EARTH, 500, 20);
    const rk4 = energyDrift("rk4", s.r, s.v, MU_EARTH, 500, 20);
    expect(euler.final).toBeGreaterThan(0.1);
    expect(verlet.max).toBeLessThan(1e-3);
    expect(rk4.max).toBeLessThan(1e-6);
    // Verlet: no secular growth. Its worst error over 20 orbits is no worse than over 2.
    const short = energyDrift("verlet", s.r, s.v, MU_EARTH, 500, 2);
    expect(verlet.max).toBeLessThan(short.max * 1.5);
  });

  it("converges at its order: halving h divides the error by about 2, 4 and 16", () => {
    const err = (id: "euler" | "verlet" | "rk4", n: number) => energyDrift(id, s.r, s.v, MU_EARTH, n, 1).final;
    expect(err("euler", 2000) / err("euler", 4000)).toBeGreaterThan(1.8);
    expect(err("verlet", 400) / err("verlet", 800)).toBeGreaterThan(3.5);
    expect(err("rk4", 200) / err("rk4", 400)).toBeGreaterThan(14);
  });

  it("is deterministic", () => {
    for (const id of ["euler", "verlet", "rk4"] as const) {
      const a = STEPPERS[id](0, s.r, s.v, 10, centralAccel(MU_EARTH));
      const b = STEPPERS[id](0, s.r, s.v, 10, centralAccel(MU_EARTH));
      expect(a).toEqual(b);
    }
  });
});

describe("transfers", () => {
  it("gives the textbook Hohmann transfer from a 300 km orbit to geostationary", () => {
    const h = hohmann(MU_EARTH, 6_678e3, 42_164e3);
    // Curtis, Orbital Mechanics for Engineering Students, Example 6.1 style numbers.
    expect(h.dv1).toBeCloseTo(2_425.7, 0);
    expect(h.dv2).toBeCloseTo(1_466.6, 0);
    expect(h.tof / 3600).toBeCloseTo(5.275, 3);
  });

  it("agrees with flying it: burn, coast half an ellipse, arrive at r₂, burn, circular", () => {
    const r1 = 7_000e3;
    const r2 = 12_000e3;
    const h = hohmann(MU_EARTH, r1, r2);
    const c = elementsToState(makeElements(MU_EARTH, r1, 0, 0, 0, 0, 0));
    const v1: V3 = [c.v[0], c.v[1] + h.dv1, c.v[2]];
    const at = propagateKepler(c.r, v1, MU_EARTH, h.tof);
    expect(norm(at.r)).toBeCloseTo(r2, 0);
    const speed = norm(at.v) + h.dv2;
    expect(speed).toBeCloseTo(Math.sqrt(MU_EARTH / r2), 6);
  });

  it("measures the phase angle in the direction of motion", () => {
    expect(phaseAngle([1, 0, 0], [0, 1, 0], [0, 1, 0])).toBeCloseTo(Math.PI / 2, 12);
    expect(phaseAngle([1, 0, 0], [0, 1, 0], [0, -1, 0])).toBeCloseTo((3 * Math.PI) / 2, 12);
  });
});

describe("patched conics", () => {
  const sys = makeSystem();

  it("puts Ondra's and Pell's spheres where Laplace's formula says", () => {
    const pell = sys.bodies[PELL];
    expect(pell.soi).toBeCloseTo(9.0e6 * (5.18e10 / 3.24e12) ** 0.4, 0);
    expect(pell.soi / 1000).toBeGreaterThan(1_700);
    expect(pell.soi / 1000).toBeLessThan(1_750);
  });

  it("changes sphere without moving the craft: position and velocity continuous", () => {
    const t = 12_345;
    const p = bodyStateRel(sys, PELL, t);
    // Just outside Pell's sphere, heading in.
    const rRel: V3 = [sys.bodies[PELL].soi * 0.999, 0, 0];
    const s = { body: ONDRA, r: add(p.r, rRel), v: add(p.v, [-500, 30, 0] as V3) };
    const moved = soiTransition(sys, s, t)!;
    expect(moved.body).toBe(PELL);
    const before = reframe(sys, s, 0, t);
    const after = reframe(sys, moved, 0, t);
    expect(dist(before.r, after.r)).toBeLessThan(1e-4);
    expect(dist(before.v, after.v)).toBeLessThan(1e-9);
    const back = toParent(sys, moved, t);
    expect(dist(back.r, s.r)).toBeLessThan(1e-6);
    expect(toChild(sys, back, PELL, t).body).toBe(PELL);
  });

  it("keeps the craft's inertial path continuous through an encounter on rails", () => {
    const init = assistStart(sys);
    const f = new Flight(init);
    let prev = bodyGlobal(f);
    let maxJump = 0;
    let changes = 0;
    const dt = 20;
    for (let k = 0; k < 2_000 && f.t < 40_000; k++) {
      const body = f.s.body;
      f.advance(dt, true, 1);
      if (f.s.body !== body) changes++;
      const now = bodyGlobal(f);
      // Each 20 s step moves a few tens of km; a frame error would add Pell's or Ondra's distance.
      maxJump = Math.max(maxJump, dist(prev.r, now.r));
      prev = now;
    }
    expect(changes).toBeGreaterThanOrEqual(2);
    expect(maxJump).toBeLessThan(80_000);
  });

  it("predicts the same path the craft then flies on rails", () => {
    const init = assistStart(sys);
    const traj = predictPatched(sys, init.state, init.t, {});
    expect(traj.segments.map((s) => s.body)).toEqual([ONDRA, PELL, ONDRA]);
    const f = new Flight(init);
    const tCheck = traj.segments[1].t0 + 0.5 * (traj.segments[1].t1 - traj.segments[1].t0);
    f.advance(tCheck - f.t, true, 1);
    const want = stateAt(sys, traj, tCheck)!;
    expect(f.s.body).toBe(want.body);
    expect(dist(f.s.r, want.r)).toBeLessThan(1);
  });

  it("finds Ap, Pe and the encounter's closest approach", () => {
    const init = assistStart(sys);
    const traj = predictPatched(sys, init.state, init.t, { target: { kind: "body", index: PELL } });
    const kinds = traj.markers.map((m) => m.kind);
    expect(kinds).toContain("enter");
    expect(kinds).toContain("exit");
    expect(kinds).toContain("Pe");
    const pellSeg = traj.segments[1];
    expect(traj.closest!.d).toBeCloseTo(periapsis(pellSeg.el), -1);
  });
});

describe("n-body prediction", () => {
  it("agrees closely with patched conics in a low orbit, where Ondra dominates", () => {
    const sys = makeSystem();
    const s = elementsToState(makeElements(sys.bodies[ONDRA].mu, 700e3, 0, 0, 0, 0, 0));
    const start = { body: ONDRA, r: s.r, v: s.v };
    const T = 2 * Math.PI * Math.sqrt(700e3 ** 3 / sys.bodies[ONDRA].mu);
    const nb = predictNbody(sys, start, 0, T, 20_000);
    const kep = propagateKepler(s.r, s.v, sys.bodies[ONDRA].mu, nb.tEnd);
    // After one orbit the star's tide and Pell's pull move it by metres, not kilometres.
    expect(dist(nb.end.r, kep.r)).toBeLessThan(2_000);
    expect(dist(nb.end.r, kep.r)).toBeGreaterThan(0.01);
  });
});

describe("the rocket equation and the flight", () => {
  it("delivers exactly ve·ln(m₀/m_dry) when the tanks run dry", () => {
    const sys = makeSystem();
    const s = elementsToState(makeElements(sys.bodies[ONDRA].mu, 700e3, 0, 0, 0, 0, 0));
    const f = new Flight({ sys, engine: WREN, t: 0, state: { body: ONDRA, ...s } });
    const budget = f.dvLeft;
    expect(budget).toBeCloseTo(WREN.ve * Math.log((WREN.dry + WREN.fuel) / WREN.dry), 6);
    f.hold = "prograde";
    f.throttle = 1;
    const duration = burnTime(f.mass, budget, WREN);
    for (let k = 0; k < (duration + 5) / STEP && f.fuel > 0; k++) f.step();
    expect(f.fuel).toBe(0);
    expect(f.dvUsed).toBeCloseTo(budget, 6);
    expect(dvRemaining(f.mass, WREN)).toBeCloseTo(0, 9);
  });

  it("flies the same way twice: the flight is deterministic", () => {
    const run = () => {
      const f = new Flight(SCENARIOS[0].setup());
      f.integrator = "rk4";
      f.hold = "prograde";
      for (let k = 0; k < 3_000; k++) {
        if (k === 1_000) f.throttle = 1;
        if (k === 1_800) f.throttle = 0;
        if (k === 2_000) f.input = [0.5, -0.2, 0];
        f.step();
      }
      return [f.t, ...f.s.r, ...f.s.v, f.mass, ...f.att.q];
    };
    expect(run()).toEqual(run());
  });

  it("executes a Hohmann node with the autopilot and lands within a few km of the planned apoapsis", () => {
    const sys = makeSystem();
    const R = sys.bodies[ONDRA].radius;
    const s = elementsToState(makeElements(sys.bodies[ONDRA].mu, R + 100e3, 0, 0, 0, 0, 0));
    const f = new Flight({ sys, engine: WREN, t: 0, state: { body: ONDRA, ...s } });
    const h = hohmann(f.mu, R + 100e3, R + 2_400e3);
    f.addNode(600, [h.dv1, 0, 0]);
    const plan = predictPlan(sys, f.s, f.t, f.nodes);
    const planned = apoapsis(plan.legs[0]!.segments[0].el);
    f.plan(true);
    expect(f.engageAutopilot()).toBe(true);
    for (let k = 0; k < 2_000 / STEP && (f.autopilot || f.nodes.length); k++) f.advance(STEP, false, 1);
    expect(f.nodes.length).toBe(0);
    const ap = apoapsis(f.elements());
    expect(Math.abs(ap - planned)).toBeLessThan(15_000);
    expect(Math.abs(f.dvUsed - h.dv1)).toBeLessThan(3);
  });

  it("orients the node frame: prograde along v, normal along r × v, radial out of the orbit", () => {
    const { P, N, R } = nodeBasis([7e6, 0, 0], [0, 7.5e3, 0]);
    expect(P).toEqual([0, 1, 0]);
    expect(N).toEqual([0, 0, 1]);
    expect(R[0]).toBeCloseTo(1, 12);
  });
});

describe("scenarios", () => {
  const sys = makeSystem();

  it("starts the ascent suborbital, its apoapsis below the atmosphere's top or near it", () => {
    const f = new Flight(SCENARIOS[0].setup());
    expect(periapsis(f.elements())).toBeLessThan(sys.bodies[ONDRA].radius);
    expect(SCENARIOS[0].check(f).done).toBe(false);
  });

  it("can win the gravity assist with a small prograde nudge, and not without it", () => {
    const init = assistStart(sys);
    const after = (dv: number) => {
      const plan = predictPlan(sys, init.state, init.t, [{ id: 1, t: init.t + 60, dv: [dv, 0, 0] }]);
      const leg = plan.legs[0]!;
      const out = leg.segments[2];
      return { bodies: leg.segments.map((s) => s.body), ap: out ? apoapsis(out.el) : 0 };
    };
    const lazy = after(0);
    expect(lazy.bodies).toEqual([ONDRA, PELL, ONDRA]);
    expect(lazy.ap).toBeLessThan(ASSIST_GOAL);
    const won = [10, 11, 12, 13].map(after).some((x) => x.ap > ASSIST_GOAL);
    expect(won).toBe(true);
  });

  it("has a goal and a hint for every scenario", () => {
    for (const s of SCENARIOS) {
      expect(s.goal.length).toBeGreaterThan(10);
      expect(s.hint.length).toBeGreaterThan(10);
      const f = new Flight(s.setup());
      expect(f.crashed).toBe(false);
      expect(typeof s.check(f).status).toBe("string");
    }
  });
});

/** The craft's state about Ondra, whichever sphere it is in. */
function bodyGlobal(f: Flight) {
  return reframe(f.sys, f.s, ONDRA, f.t);
}

// The star-frame state, for completeness: Ondra itself moves 9.6 km/s about Anvar.
void bodyStateGlobal;

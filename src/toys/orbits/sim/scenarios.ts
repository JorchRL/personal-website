// The scenarios: each a starting state and a goal, checked every frame.
// Every one is built from the same system and the same craft; the starts are
// computed (not hand-typed numbers), so they stay right if the bodies change.

import { NOSE, quatFromTo } from "./attitude";
import { apoapsis, elementsToState, makeElements, periapsis } from "./elements";
import type { Flight, FlightInit } from "./flight";
import { propagateKepler } from "./propagate";
import { WREN } from "./rocket";
import { ONDRA, PELL, bodyStateRel, makeSystem, type System, type SystemParams } from "./system";
import { hohmann } from "./transfer";
import { add, normalize, norm, scale, type V3 } from "./vec";

/** The altitude above which an orbit counts as stable: the top of Ondra's drawn atmosphere. */
export const SAFE_ALT = 70_000;

export type Check = { done: boolean; status: string };

export type Scenario = {
  id: string;
  title: string;
  /** The goal, one sentence. */
  goal: string;
  /** How to go about it, one or two sentences. */
  hint: string;
  setup: (params?: SystemParams) => FlightInit;
  check: (f: Flight) => Check;
};

const km = (m: number) => `${(m / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1 })} km`;

/** A circular orbit about a body at an altitude, at an angle from +x, in the equatorial plane. */
function circular(sys: System, body: number, alt: number, angle: number): { r: V3; v: V3 } {
  const b = sys.bodies[body];
  return elementsToState(makeElements(b.mu, b.radius + alt, 0, 0, 0, 0, angle));
}

/** The nose along a direction. */
const pointing = (d: V3) => ({ q: quatFromTo(NOSE, normalize(d)), w: [0, 0, 0] as V3 });

const ondraEl = (f: Flight) => (f.s.body === ONDRA ? f.elements() : null);

/** The gravity assist's goal: apoapsis (from Ondra's centre, m) after the flyby, and the Δv allowed. */
export const ASSIST_GOAL = 12_000_000;
export const ASSIST_BUDGET = 100;
/** How much the assist's departure burn falls short of the exact Hohmann burn (m/s), so Pell is passed high. */
export const ASSIST_SHORT = 16;

export const SCENARIOS: Scenario[] = [
  {
    id: "ascent",
    title: "Make orbit",
    goal: `From a suborbital arc 40 km up, raise periapsis above ${SAFE_ALT / 1000} km.`,
    hint: "Hold prograde, coast up to apoapsis, then burn until periapsis clears the atmosphere.",
    setup: (params) => {
      const sys = makeSystem(params);
      const R = sys.bodies[ONDRA].radius;
      const r: V3 = [R + 40_000, 0, 0];
      const v: V3 = [420, 1_905, 0];
      return { sys, engine: WREN, t: 0, state: { body: ONDRA, r, v }, attitude: pointing(v), target: null };
    },
    check: (f) => {
      const el = ondraEl(f);
      if (!el) return { done: false, status: "Back to Ondra's sphere." };
      const pe = periapsis(el) - f.body.radius;
      if (pe >= SAFE_ALT && el.e < 1 && f.throttle === 0) return { done: true, status: `In orbit: periapsis ${km(pe)}.` };
      return { done: false, status: `Periapsis ${km(pe)}; it needs ${km(SAFE_ALT)}.` };
    },
  },
  {
    id: "circularise",
    title: "Circularise",
    goal: "Turn an 80 × 700 km orbit into a circle: eccentricity under 0.01.",
    hint: "Place a node at apoapsis and pull prograde until the orbit's two ends meet, then execute it.",
    setup: (params) => {
      const sys = makeSystem(params);
      const b = sys.bodies[ONDRA];
      const rp = b.radius + 80_000;
      const ra = b.radius + 700_000;
      const a = (rp + ra) / 2;
      const e = (ra - rp) / (ra + rp);
      const s = elementsToState(makeElements(b.mu, a, e, 0, 0, 0, 0.35));
      return { sys, engine: WREN, t: 0, state: { body: ONDRA, ...s }, attitude: pointing(s.v), target: null };
    },
    check: (f) => {
      const el = ondraEl(f);
      if (!el) return { done: false, status: "Back to Ondra's sphere." };
      const pe = periapsis(el) - f.body.radius;
      const ok = el.e < 0.01 && pe > SAFE_ALT && f.throttle === 0;
      return { done: ok, status: ok ? `Circular: e = ${el.e.toFixed(4)}.` : `e = ${el.e.toFixed(4)}; under 0.0100 to pass.` };
    },
  },
  {
    id: "hohmann",
    title: "Hohmann transfer",
    goal: "Climb from a 100 km circle to a 2,400 km circle, beyond the rings: both apsides within 50 km of it.",
    hint: "Two prograde burns: one to stretch apoapsis to 2,400 km, one there to lift periapsis. The minimum is shown in the maths.",
    setup: (params) => {
      const sys = makeSystem(params);
      const s = circular(sys, ONDRA, 100_000, 0);
      return { sys, engine: WREN, t: 0, state: { body: ONDRA, ...s }, attitude: pointing(s.v), target: null };
    },
    check: (f) => {
      const el = ondraEl(f);
      if (!el || el.e >= 1) return { done: false, status: "Stay in orbit about Ondra." };
      const R = f.body.radius;
      const pe = periapsis(el) - R;
      const ap = apoapsis(el) - R;
      const ok = Math.abs(pe - 2_400_000) < 50_000 && Math.abs(ap - 2_400_000) < 50_000 && f.throttle === 0;
      const h = hohmann(f.mu, R + 100_000, R + 2_400_000);
      return {
        done: ok,
        status: ok
          ? `Done for ${f.dvUsed.toFixed(0)} m/s; Hohmann's minimum is ${h.total.toFixed(0)} m/s.`
          : `Apsides ${km(pe)} × ${km(ap)}.`,
      };
    },
  },
  {
    id: "rendezvous",
    title: "Rendezvous",
    goal: "Meet Tern station in its 300 km orbit: within 200 m, moving under 2 m/s relative to it.",
    hint: "Wait for the phase angle the maths gives, burn a Hohmann transfer, then hold Kill rel. v near the closest approach.",
    setup: (params) => {
      const sys = makeSystem(params);
      const s = circular(sys, ONDRA, 100_000, 0);
      const st = circular(sys, ONDRA, 300_000, (75 * Math.PI) / 180);
      return {
        sys,
        engine: WREN,
        t: 0,
        state: { body: ONDRA, ...s },
        attitude: pointing(s.v),
        target: { kind: "vessel", vessel: { name: "Tern station", body: ONDRA, t0: 0, r0: st.r, v0: st.v } },
      };
    },
    check: (f) => {
      const rel = f.relativeToTarget();
      if (!rel || f.s.body !== ONDRA) return { done: false, status: "Stay about Ondra." };
      const d = norm(rel.r);
      const dv = norm(rel.v);
      const ok = d < 200 && dv < 2;
      return { done: ok, status: ok ? "Alongside the station." : `Station ${d > 10_000 ? km(d) : `${d.toFixed(0)} m`} away, ${dv.toFixed(1)} m/s relative.` };
    },
  },
  {
    id: "moon",
    title: "Fly to Pell",
    goal: "Leave a 100 km orbit, reach Pell and stay: a closed orbit about it with periapsis above 10 km.",
    hint: "Burn prograde when Pell leads by the phase angle in the maths, then burn retrograde at Pell's periapsis to capture.",
    setup: (params) => {
      const sys = makeSystem(params);
      const s = circular(sys, ONDRA, 100_000, 0);
      return { sys, engine: WREN, t: 0, state: { body: ONDRA, ...s }, attitude: pointing(s.v), target: { kind: "body", index: PELL } };
    },
    check: (f) => {
      if (f.s.body !== PELL) return { done: false, status: "Not yet in Pell's sphere of influence." };
      const el = f.elements();
      const pe = periapsis(el) - f.body.radius;
      const ok = el.e < 1 && apoapsis(el) < f.body.soi && pe > 10_000 && f.throttle === 0;
      return {
        done: ok,
        status: ok ? `Captured: ${km(pe)} × ${km(apoapsis(el) - f.body.radius)} about Pell.` : el.e >= 1 ? `Passing Pell (e = ${el.e.toFixed(2)}); burn retrograde at periapsis.` : `Periapsis ${km(pe)}.`,
      };
    },
  },
  {
    id: "assist",
    title: "Gravity assist",
    goal: "Already bound for Pell: use its pull to throw apoapsis past 12,000 km from Ondra's centre, spending under 100 m/s.",
    hint: "The lower the pass, the harder Pell bends the path and the more speed it lends. A node early on, a few m/s prograde, moves the pass: watch the periapsis at Pell.",
    setup: (params) => assistStart(makeSystem(params)),
    check: (f) => {
      if (f.dvUsed > ASSIST_BUDGET)
        return { done: false, status: `Spent ${f.dvUsed.toFixed(0)} m/s: over the ${ASSIST_BUDGET} m/s budget. Restart to try again.` };
      if (f.s.body !== ONDRA)
        return { done: false, status: f.s.body === PELL ? "In Pell's sphere: the assist is happening." : "Out of Ondra's sphere." };
      const el = f.elements();
      const ap = el.e < 1 ? apoapsis(el) : Infinity;
      const ok = (ap > ASSIST_GOAL || el.e >= 1) && f.throttle === 0 && f.log.some((l) => l.text.includes("Pell → Ondra"));
      const apText = Number.isFinite(ap) ? km(ap) : "∞";
      return {
        done: ok,
        status: ok
          ? `Thrown out: apoapsis ${apText} from Ondra's centre, for ${f.dvUsed.toFixed(0)} m/s.`
          : `Apoapsis ${apText} from Ondra's centre; ${f.dvUsed.toFixed(0)} of ${ASSIST_BUDGET} m/s spent.`,
      };
    },
  },
  {
    id: "sandbox",
    title: "Sandbox",
    goal: "No goal: change the bodies' masses and Pell's distance, and see what the orbits do.",
    hint: "Masses and distances are on the Sandbox panel; the craft keeps its state about Ondra when they change.",
    setup: (params) => {
      const sys = makeSystem(params);
      const s = circular(sys, ONDRA, 100_000, 0);
      return { sys, engine: WREN, t: 0, state: { body: ONDRA, ...s }, attitude: pointing(s.v), target: { kind: "body", index: PELL } };
    },
    check: () => ({ done: false, status: "Free flight." }),
  },
];

/**
 * The gravity assist's start: just after a burn from a 100 km orbit onto a
 * transfer whose apoapsis reaches a little past Pell's orbit, timed so the
 * craft arrives where Pell will be, and 16 m/s short, so it passes Pell
 * about 1,300 km up and gains nothing. The craft starts ten minutes after the
 * burn, with the propellant for it already spent.
 */
export function assistStart(sys: System): FlightInit {
  const b = sys.bodies[ONDRA];
  const r1 = b.radius + 100_000;
  const r2 = sys.bodies[PELL].orbit!.a * 1.04;
  const h = hohmann(b.mu, r1, r2);
  const arrive = bodyStateRel(sys, PELL, h.tof).r;
  const lon = Math.atan2(arrive[1], arrive[0]) + Math.PI;
  const c = elementsToState(makeElements(b.mu, r1, 0, 0, 0, 0, lon));
  const dv = h.dv1 - ASSIST_SHORT;
  const v = add(c.v, scale(normalize(c.v), dv));
  const after = propagateKepler(c.r, v, b.mu, 600);
  return {
    sys,
    engine: WREN,
    t: 600,
    state: { body: ONDRA, r: after.r, v: after.v },
    mass: (WREN.dry + WREN.fuel) * Math.exp(-dv / WREN.ve),
    attitude: pointing(after.v),
    target: { kind: "body", index: PELL },
  };
}

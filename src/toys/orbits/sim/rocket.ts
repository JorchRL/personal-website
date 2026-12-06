// The craft's engine and the rocket equation. A burn of Δv costs propellant:
//
//   Δv = vₑ · ln(m₀ / m₁)        (Tsiolkovsky)
//
// so the Δv left is vₑ·ln(m / m_dry), and a burn's length at constant thrust F
// is the propellant it uses divided by the mass flow F/vₑ.

export type Engine = {
  /** Thrust at full throttle (N). */
  thrust: number;
  /** Effective exhaust velocity (m/s); Isp = vₑ / g₀. */
  ve: number;
  /** Mass with empty tanks (kg). */
  dry: number;
  /** Propellant at the start (kg). */
  fuel: number;
};

/** The craft "Wren": a small tug with one engine. */
export const WREN: Engine = { thrust: 90_000, ve: 3_250, dry: 2_800, fuel: 5_200 };

export const G0 = 9.80665;

/** Δv left with total mass m (m/s). */
export const dvRemaining = (m: number, e: Engine): number => e.ve * Math.log(m / e.dry);

/** Mass after a burn of Δv from mass m₀. */
export const massAfter = (m0: number, dv: number, ve: number): number => m0 * Math.exp(-dv / ve);

/** Burn time (s) for Δv from mass m₀ at full thrust. */
export const burnTime = (m0: number, dv: number, e: Engine): number =>
  ((m0 - massAfter(m0, dv, e.ve)) * e.ve) / e.thrust;

/**
 * When to start a burn so that half its Δv falls on each side of the node:
 * the time to burn the first half (not half the burn time: the craft gets
 * lighter, so the second half takes less time).
 */
export const halfDvLead = (m0: number, dv: number, e: Engine): number => burnTime(m0, dv / 2, e);

/** Mass flow at full throttle (kg/s). */
export const massFlow = (e: Engine): number => e.thrust / e.ve;

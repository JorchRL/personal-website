// Brightness and distance: parallax to distance, the distance modulus, and
// how a star of a given magnitude is drawn (its sprite's radius and energy).
//
// The sprite model: what matters is how far a star is above the limiting
// magnitude, Δ = limit − m. Its flux relative to a star at the limit is
// f = 10^(0.4 Δ). The eye (and a photograph) does not show that 1 : 1600
// range linearly, so the sprite's radius grows as f^0.18 and its energy as
// f^0.55; the tone map then turns the brightest cores white and lets their
// glow show. A star fades in over its first 0.6 magnitude above the limit.
// The star shader (render/shaders.ts) computes the same numbers.

/** Parsecs per light-year and the reverse. */
export const LY_PER_PC = 3.261563777;

/** Distance in parsecs from a parallax in milliarcseconds; NaN for none or a non-positive one. */
export function distancePc(parallaxMas: number): number {
  return parallaxMas > 0 ? 1000 / parallaxMas : NaN;
}

/**
 * The distance range a parallax and its 1σ uncertainty allow, in parsecs:
 * [1000 / (ϖ + σ), 1000 / (ϖ − σ)], open-ended (Infinity) when ϖ − σ ≤ 0.
 * Inverting a parallax is biased once σ/ϖ passes about 0.2; the catalogue card
 * says so rather than pretend.
 */
export function distanceRangePc(parallaxMas: number, errorMas: number): [number, number] {
  if (!(parallaxMas > 0) || !(errorMas >= 0)) return [NaN, NaN];
  const near = 1000 / (parallaxMas + errorMas);
  const far = parallaxMas > errorMas ? 1000 / (parallaxMas - errorMas) : Infinity;
  return [near, far];
}

/** Fractional parallax error past which a distance is called uncertain. */
export const UNCERTAIN_FRACTION = 0.2;

/** How far out the 3D view places a star whose parallax is missing or not significant, in parsecs. */
export const FAR_PC = 2500;

/** The distance the 3D view uses: the inverted parallax, capped at FAR_PC; FAR_PC for none. */
export function placedDistancePc(parallaxMas: number): number {
  const d = distancePc(parallaxMas);
  return Number.isFinite(d) ? Math.min(d, FAR_PC) : FAR_PC;
}

/** Absolute magnitude from apparent magnitude and distance in parsecs. */
export function absoluteMagnitude(m: number, pc: number): number {
  return m - 5 * Math.log10(pc / 10);
}

/** Apparent magnitude of a star of absolute magnitude M seen from `pc` parsecs. */
export function apparentMagnitude(M: number, pc: number): number {
  return M + 5 * Math.log10(Math.max(pc, 1e-9) / 10);
}

/** Radius of the faintest star's sprite, in CSS pixels; and the largest any star gets. */
export const SPRITE_MIN_RADIUS = 1.05;
export const SPRITE_MAX_RADIUS = 7;

/**
 * How a star `m` is drawn under a limiting magnitude: its sprite radius in CSS
 * pixels (the core's 2σ) and its energy (1 for a star well above the limit's
 * fade; it can run to a few hundred for the brightest). Zero energy below the limit.
 */
export function starSprite(m: number, limit: number): { radius: number; energy: number } {
  const delta = limit - m;
  const fade = smoothstep(0, 0.6, delta);
  const f = Math.pow(10, 0.4 * Math.max(delta, 0));
  return {
    radius: Math.min(SPRITE_MAX_RADIUS, SPRITE_MIN_RADIUS * Math.pow(f, 0.18)),
    energy: fade * Math.pow(f, 0.55),
  };
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

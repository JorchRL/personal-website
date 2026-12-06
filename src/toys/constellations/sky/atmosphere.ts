// The air between the observer and the stars, as a few textbook formulas and
// one hand-tuned curve:
//   refraction — Sæmundsson (1986), for 10 °C and 1010 hPa: it lifts a star
//     whose true altitude is 0° by 29′, and one at 45° by 1′;
//   air mass — Kasten & Young (1989), finite at the horizon (about 38);
//   extinction — k magnitudes per air mass, more in blue than in red;
//   twilight — the faintest star the sky's glow leaves visible as the Sun
//     rises, a smooth curve fitted by eye to the usual rules of thumb (stars
//     of the first magnitude at the end of civil twilight, the full sky at
//     the end of astronomical twilight). The shaders mirror these.

import { DEG } from "./spherical";

/** Refraction in degrees for a true (airless) altitude in degrees (Sæmundsson). Zero well below the horizon. */
export function refractionDegrees(trueAlt: number): number {
  const h = Math.max(trueAlt, -1.9);
  const r = 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * DEG); // arcminutes
  return Math.max(0, r) / 60;
}

/** Relative air mass at an apparent altitude in degrees (Kasten & Young 1989). */
export function airMass(alt: number): number {
  const h = Math.max(alt, 0);
  return 1 / (Math.sin(h * DEG) + 0.50572 * Math.pow(h + 6.07995, -1.6364));
}

/** Extinction coefficients, magnitudes per air mass, for a clear site at moderate height: V, and R, G, B for colour. */
export const EXTINCTION = { v: 0.2, r: 0.12, g: 0.19, b: 0.32 };

/** Magnitudes of extinction above the zenith's, for a star at an apparent altitude. */
export function extinctionMag(alt: number, k = EXTINCTION.v): number {
  return k * (airMass(alt) - 1);
}

/**
 * The faintest magnitude the twilight sky allows for a Sun at `sunAlt` degrees,
 * capped by the night's own limit `nightLimit` (the slider). Full darkness
 * below −18°; about +1 at the end of civil twilight (−6°); −4 by day, so only
 * the Moon, Venus and Jupiter can show.
 */
export function twilightLimit(sunAlt: number, nightLimit: number): number {
  const s = Math.max(-18, Math.min(8, sunAlt));
  // Piecewise linear through (−18, 7.5), (−12, 5.2), (−6, 1.2), (0, −2.5), (8, −4).
  const knots: [number, number][] = [
    [-18, 7.5],
    [-12, 5.2],
    [-6, 1.2],
    [0, -2.5],
    [8, -4],
  ];
  let limit = knots[knots.length - 1][1];
  for (let i = 0; i + 1 < knots.length; i++) {
    const [x0, y0] = knots[i];
    const [x1, y1] = knots[i + 1];
    if (s <= x1) {
      limit = y0 + ((s - x0) / (x1 - x0)) * (y1 - y0);
      break;
    }
  }
  return Math.min(nightLimit, limit);
}

/**
 * Naked-eye limiting magnitude to the sky's darkness, for the slider's labels
 * (Bortle's scale as usually summarised).
 */
export function skyName(limit: number): string {
  if (limit < 3.6) return "inner city";
  if (limit < 4.6) return "city";
  if (limit < 5.3) return "suburban";
  if (limit < 6.0) return "rural";
  if (limit < 6.6) return "dark site";
  return "excellent dark site";
}

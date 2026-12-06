// The guided tour: a fixed list of constellations, each shown on the first
// dark night from the start when it stands high for the chosen place. A pure
// function of the catalogue, the place and the start time, so the same inputs
// give the same tour (a test checks it). Its words are the facts in facts.ts.

import type { Catalogue } from "./catalogue";
import { constellationFacts } from "./facts";
import { altAz, j2000ToHorizon, type Place } from "./frames";
import { sun } from "./solar-system";
import { mulVec, type Vec3 } from "./spherical";

/** In the order the tour prefers; constellations that never rise high enough for the place are skipped. */
export const TOUR = ["Ori", "CMa", "Tau", "Gem", "Leo", "UMa", "Cru", "Cen", "Sco", "Sgr", "Lyr", "Cyg", "Cas", "Peg"];

export type TourStop = {
  abbr: string;
  index: number;
  /** When to show it: milliseconds, UTC. */
  time: number;
  /** The figure's centre, J2000 unit vector. */
  target: Vec3;
  /** Field of view that frames the figure, degrees. */
  fov: number;
  lines: string[];
};

/** The mean direction of a constellation's figure stars, and the largest angle from it to one of them. */
export function figureCentre(cat: Catalogue, k: number): { centre: Vec3; radius: number } {
  const stars = [...new Set(cat.constellations[k].lines)];
  const c: Vec3 = [0, 0, 0];
  for (const i of stars) for (let a = 0; a < 3; a++) c[a] += cat.dir[i * 3 + a];
  const n = Math.hypot(...c);
  const centre: Vec3 = [c[0] / n, c[1] / n, c[2] / n];
  let radius = 0;
  for (const i of stars) {
    const dot = centre[0] * cat.dir[i * 3] + centre[1] * cat.dir[i * 3 + 1] + centre[2] * cat.dir[i * 3 + 2];
    radius = Math.max(radius, (Math.acos(Math.min(1, dot)) * 180) / Math.PI);
  }
  return { centre, radius };
}

const HOUR = 3600000;

/**
 * The first hour, from `start` and within a year, when the Sun is 12° or more
 * below the horizon and `target` stands at least `minAlt` high; then, within
 * that same dark spell, the hour when it stands highest. Null if never.
 */
export function bestDarkHour(target: Vec3, place: Place, start: number, minAlt: number): number | null {
  const t0 = Math.floor(start / HOUR) * HOUR;
  const dark = (t: number) => {
    const m = j2000ToHorizon(t, place);
    return altAz(mulVec(m, sun(t).dir)).alt < -12 ? altAz(mulVec(m, target)).alt : -90;
  };
  for (let h = 0; h < 366 * 24; h++) {
    const t = t0 + h * HOUR;
    if (dark(t) < minAlt) continue;
    let best = t;
    let bestAlt = dark(t);
    for (let k = 1; k < 14; k++) {
      const alt = dark(t + k * HOUR);
      if (alt < minAlt) break;
      if (alt > bestAlt) {
        bestAlt = alt;
        best = t + k * HOUR;
      }
    }
    return best;
  }
  return null;
}

export function buildTour(cat: Catalogue, place: Place, start: number, max = 8): TourStop[] {
  const stops: TourStop[] = [];
  for (const abbr of TOUR) {
    if (stops.length >= max) break;
    const index = cat.constellations.findIndex((c) => c.abbr === abbr);
    const { centre, radius } = figureCentre(cat, index);
    // High enough to see well: within 50° of the zenith at culmination, so 40° up, or 25° for one that never climbs so far.
    const culmination = 90 - Math.abs(place.lat - (Math.asin(centre[2]) * 180) / Math.PI);
    if (culmination < 25) continue;
    const time = bestDarkHour(centre, place, start, Math.min(40, culmination - 5));
    if (time === null) continue;
    stops.push({
      abbr,
      index,
      time,
      target: centre,
      fov: Math.min(100, Math.max(30, radius * 2.6)),
      lines: constellationFacts(cat, index).lines,
    });
  }
  return stops.sort((a, b) => a.time - b.time || a.index - b.index);
}

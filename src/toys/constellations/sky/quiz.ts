// The quiz: "find Orion". A round picks, with a seeded generator (so a seed
// always deals the same round), one of the constellations whose figure stands
// 25° or more above the horizon and has a star of magnitude 3 or brighter. The
// visitor points at the sky; the answer is judged by the IAU boundaries, so
// anywhere inside the constellation counts, not only its lines.

import type { Catalogue } from "./catalogue";
import { altAz, j2000ToHorizon, type Place } from "./frames";
import { mulVec } from "./spherical";
import { figureCentre } from "./tour";

/** Mulberry32: a small, fast, seeded generator of numbers in [0, 1). */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The constellations a round can ask for at this time and place. */
export function quizCandidates(cat: Catalogue, place: Place, ms: number): number[] {
  const m = j2000ToHorizon(ms, place);
  const out: number[] = [];
  cat.constellations.forEach((c, k) => {
    const brightest = Math.min(...c.lines.map((i) => cat.mag[i]));
    if (brightest > 3) return;
    if (altAz(mulVec(m, figureCentre(cat, k).centre)).alt >= 25) out.push(k);
  });
  return out;
}

export function quizRound(cat: Catalogue, place: Place, ms: number, seed: number, avoid: number[] = []) {
  const candidates = quizCandidates(cat, place, ms);
  const fresh = candidates.filter((k) => !avoid.includes(k));
  const pool = fresh.length ? fresh : candidates;
  const random = seeded(seed);
  const answer = pool.length ? pool[Math.floor(random() * pool.length)] : -1;
  return { answer, candidates: pool.length };
}

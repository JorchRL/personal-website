// Copied from the toys project (src/toys/paint-with-waves/probe.ts) by its tools/sync-site.mjs: change it there.
// The probe's sums: what the pointer's cell hears from the two nearest
// sources. A wave from a source reaches a cell after travelling the distance
// to it, so two waves meet there apart by the difference of their paths, in
// wavelengths, plus the difference of their delays, in turns. A whole number
// of turns apart, their crests meet: they add up. Half a turn apart, a crest
// meets a trough: they cancel.
import { distance2, type Source } from "./wave";

export interface Paths {
  /** The two nearest sources' indices, nearest first. */
  sources: [number, number];
  /** How much farther the second is than the first, in wavelengths. */
  pathDifference: number;
  /** Where their waves meet in each other's cycle, 0 to 1 turn (0: in step, 0.5: opposed). */
  apart: number;
}

export function pathsAt(
  sources: readonly Source[],
  x: number,
  y: number,
  wavelength: number,
): Paths | null {
  if (sources.length < 2) return null;
  const near = sources
    .map((s, k) => ({ k, d: Math.sqrt(distance2(x, y, s)), delay: s.delay }))
    .sort((a, b) => a.d - b.d);
  const [a, b] = [near[0]!, near[1]!];
  const pathDifference = (b.d - a.d) / wavelength;
  const turns = pathDifference + (b.delay - a.delay) / (2 * Math.PI);
  const apart = ((turns % 1) + 1) % 1;
  return { sources: [a.k, b.k], pathDifference, apart };
}

/** In words: whether the two waves add up or cancel there. */
export function meeting(apart: number): string {
  const off = Math.min(apart, 1 - apart); // 0 in step … 0.5 opposed
  if (off < 0.125) return "in step: they add up";
  if (off > 0.375) return "opposed: they cancel";
  return "partly in step";
}

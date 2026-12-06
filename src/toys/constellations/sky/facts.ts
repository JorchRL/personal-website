// Facts about a constellation, computed from the catalogue and nothing else:
// its brightest star, how far apart in depth its figure's stars are, its area
// and rank among the 88, and how many of its stars the naked eye can see.
// The tour and the constellation card print these lines.

import { constellationArea } from "./boundaries";
import { designation, starLabel, type Catalogue } from "./catalogue";
import { LY_PER_PC, UNCERTAIN_FRACTION } from "./photometry";

/** Light-years to "8.6", "548", "1,300": two or three significant figures. */
export function formatLy(ly: number): string {
  if (!Number.isFinite(ly)) return "—";
  if (ly < 10) return ly.toFixed(1);
  const digits = Math.floor(Math.log10(ly)) + 1;
  const round = 10 ** Math.max(0, digits - (ly < 1000 ? 3 : 2));
  return (Math.round(ly / round) * round).toLocaleString("en-US");
}

/** Whether a star's parallax is good to 20% (its distance is then quoted plainly). */
export function distanceIsFirm(cat: Catalogue, i: number): boolean {
  return cat.plx[i] > 0 && cat.plxErr[i] / cat.plx[i] <= UNCERTAIN_FRACTION;
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

export type Facts = {
  brightest: number;
  area: number;
  areaRank: number;
  nakedEye: number;
  /** Nearest and farthest star of the stick figure. */
  near: number;
  far: number;
  lines: string[];
};

const areaCache = new WeakMap<Catalogue, number[]>();

export function constellationFacts(cat: Catalogue, k: number): Facts {
  let areas = areaCache.get(cat);
  if (!areas) {
    areas = cat.constellations.map((_, j) => constellationArea(cat, j));
    areaCache.set(cat, areas);
  }
  const area = areas[k];
  const areaRank = areas.filter((a) => a > area).length + 1;
  let brightest = -1;
  let nakedEye = 0;
  for (let i = 0; i < cat.count; i++) {
    if (cat.con[i] !== k) continue;
    if (brightest < 0) brightest = i; // stars run brightest first
    if (cat.mag[i] <= 6) nakedEye++;
  }
  const figure = [...new Set(cat.constellations[k].lines)];
  let near = figure[0];
  let far = figure[0];
  for (const i of figure) {
    if (cat.dist[i] < cat.dist[near]) near = i;
    if (cat.dist[i] > cat.dist[far]) far = i;
  }
  const ly = (i: number) => `${distanceIsFirm(cat, i) ? "" : "roughly "}${formatLy(cat.dist[i] * LY_PER_PC)} light-years`;
  const name = (i: number) => (cat.proper.has(i) ? `${starLabel(cat, i)} (${designation(cat, i)})` : designation(cat, i));
  const lines = [
    `Its brightest star is ${name(brightest)}, magnitude ${cat.mag[brightest].toFixed(2)}, ${ly(brightest)} away.`,
    `The stars of its figure lie between ${ly(near).replace(" light-years", "")} (${starLabel(cat, near)}) and ${ly(far)} (${starLabel(cat, far)}) from the Sun.`,
    `It covers ${Math.round(area).toLocaleString("en-US")} square degrees, ${areaRank === 1 ? "the largest" : `the ${ordinal(areaRank)} largest`} of the 88, with ${nakedEye} stars brighter than magnitude 6.`,
  ];
  return { brightest, area, areaRank, nakedEye, near, far, lines };
}

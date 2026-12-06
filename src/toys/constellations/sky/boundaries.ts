// The IAU boundaries in use: which constellation a direction falls in, each
// constellation's area, and the boundaries as lines to draw. The boundaries
// were drawn in 1930 along meridians and parallels of the B1875 equator, so a
// direction is taken back to B1875 before the test, and an edge is drawn by
// stepping along its meridian or parallel in B1875 and carrying each step
// forward to J2000, where the edges curve slightly.

import type { Catalogue } from "./catalogue";
import {
  B1875,
  J2000,
  mulVec,
  precessionMatrix,
  radecToVec,
  ringArea,
  ringContains,
  vecToRadec,
  wrapDelta,
  type Vec3,
} from "./spherical";

const TO_1875 = precessionMatrix(J2000, B1875);
const FROM_1875 = precessionMatrix(B1875, J2000);

/** The index of the constellation that contains a J2000 direction, or −1 (never, for a whole sphere). */
export function constellationAt(cat: Catalogue, dirJ2000: Vec3): number {
  const [ra, dec] = vecToRadec(mulVec(TO_1875, dirJ2000));
  return cat.constellations.findIndex((c) => c.bounds1875.some((r) => ringContains(r, ra, dec)));
}

/** A constellation's area in square degrees. */
export function constellationArea(cat: Catalogue, index: number): number {
  return cat.constellations[index].bounds1875.reduce((s, r) => s + ringArea(r), 0);
}

/**
 * A constellation's boundary as J2000 polylines (closed rings of unit
 * vectors), each edge stepped every `stepDeg` degrees along its B1875
 * meridian or parallel.
 */
export function boundaryRings(cat: Catalogue, index: number, stepDeg = 1): Vec3[][] {
  return cat.constellations[index].bounds1875.map((ring) => {
    const out: Vec3[] = [];
    for (let i = 0; i < ring.length; i++) {
      const [a1, d1] = ring[i];
      const [a2, d2] = ring[(i + 1) % ring.length];
      const da = wrapDelta(a1, a2);
      const len = Math.max(Math.abs(da) * Math.cos((d1 * Math.PI) / 180), Math.abs(d2 - d1));
      const steps = Math.max(1, Math.ceil(len / stepDeg));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        out.push(mulVec(FROM_1875, radecToVec(a1 + da * t, d1 + (d2 - d1) * t)));
      }
    }
    return out;
  });
}

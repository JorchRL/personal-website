import { describe, expect, it } from "vitest";
import { Pile } from "@/toys/squish/pile";
import { CAP, SIDES, STRIDE, SUB, Tubes } from "@/toys/squish/tube";

/** A pile run for `seconds`, with its tubes following. */
function meshed(seconds: number) {
  const pile = new Pile(), tubes = new Tubes(pile);
  pile.drop(1);
  for (let frame = 0; frame < seconds * 60; frame++) {
    pile.world.step();
    tubes.relax();
  }
  tubes.update();
  return { pile, tubes };
}

/** The middle of ring `r` of a stroke: the mean of its vertices. */
function ringCentre(tubes: Tubes, firstVertex: number, r: number): number[] {
  const centre = [0, 0, 0];
  for (let m = 0; m < SIDES; m++) {
    const o = (firstVertex + r * (SIDES + 1) + m) * STRIDE;
    for (let a = 0; a < 3; a++) centre[a] += tubes.vertices[o + a] / SIDES;
  }
  return centre;
}

describe("the tubes", () => {
  it("makes a ring of vertices for every sample of every stroke", () => {
    const { pile, tubes } = meshed(0);
    // SUB rings per gap, one for the last particle, and CAP more at each end
    const rows = pile.strokes.reduce((sum, s) => sum + (s.count - 1) * SUB + 1 + 2 * CAP, 0);
    expect(tubes.vertices.length).toBe(rows * (SIDES + 1) * STRIDE);
    // two triangles per patch, and a stroke of n rings has n − 1 bands of SIDES patches
    expect(tubes.triangles).toBe((rows - pile.strokes.length) * SIDES * 2);
    expect(tubes.vertices.every(Number.isFinite)).toBe(true);
  });

  it("carries each ring's first vertex along the stroke without twisting", () => {
    const { tubes } = meshed(3);
    let worst = 1;
    for (const s of tubes.strokes) {
      let before: number[] | null = null;
      for (let r = CAP; r < s.rows - CAP; r++) {
        // the unit vector from the ring's centre to its first vertex
        const centre = ringCentre(tubes, s.firstVertex, r);
        const o = (s.firstVertex + r * (SIDES + 1)) * STRIDE;
        const d = [0, 1, 2].map((a) => tubes.vertices[o + a] - centre[a]);
        const length = Math.hypot(d[0], d[1], d[2]);
        const unit = d.map((v) => v / length);
        // 1 when it points the same way as the ring before it
        if (before) worst = Math.min(worst, unit[0] * before[0] + unit[1] * before[1] + unit[2] * before[2]);
        before = unit;
      }
    }
    expect(worst).toBeGreaterThan(0.9);
  });

  it("gives every vertex a unit normal that points out of the tube", () => {
    const { tubes } = meshed(3);
    const V = tubes.vertices;
    let inward = 0, total = 0;
    for (const s of tubes.strokes) {
      // the two tips are single points with no ring round them: leave them out
      for (let r = 1; r < s.rows - 1; r++) {
        const centre = ringCentre(tubes, s.firstVertex, r);
        for (let m = 0; m < SIDES; m++) {
          const o = (s.firstVertex + r * (SIDES + 1) + m) * STRIDE;
          expect(Math.hypot(V[o + 3], V[o + 4], V[o + 5])).toBeCloseTo(1, 4);
          const out = (V[o] - centre[0]) * V[o + 3] + (V[o + 1] - centre[1]) * V[o + 4] + (V[o + 2] - centre[2]) * V[o + 5];
          if (out < 0) inward++;
          total++;
        }
      }
    }
    expect(inward / total).toBeLessThan(0.002);
  });

  it("flattens against the floor instead of sinking into it", () => {
    const { pile, tubes } = meshed(12);
    const { pos, p } = pile.world;
    // how deep a round tube would reach: under the lowest particle by one radius
    let round = Infinity;
    for (const s of pile.strokes) {
      for (let i = s.start; i < s.start + s.count; i++) round = Math.min(round, pos[i * 3 + 1] - p.radius);
    }
    let skin = Infinity;
    for (let o = 1; o < tubes.vertices.length; o += STRIDE) skin = Math.min(skin, tubes.vertices[o]);
    console.log(`lowest point at rest: a round tube ${round.toFixed(3)}, the squashed skin ${skin.toFixed(3)}`);
    expect(round).toBeLessThan(-0.03);
    expect(skin).toBeGreaterThan(round / 2);
  }, 20_000);
});

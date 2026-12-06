// The five letters as soft bodies in one World: each stroke resampled into a chain of
// particles, the links that make chains into a letter, and where the letters start.

import { mulberry32 } from "./rng";
import { LETTERS, resample } from "./letters";
import { BEND, SHAPE, STRETCH, World, type Params } from "./sim";

/** One stroke's chain: its letter, its first particle and how many it has. */
export type Stroke = { letter: number; start: number; count: number };

/** Where a letter is put: three turns, then a move. Angles in radians. */
export type Placement = { roll: number; tip: number; yaw: number; x: number; y: number; z: number };

export class Pile {
  readonly world: World;
  /** Every stroke of every letter, in order. */
  readonly strokes: Stroke[] = [];
  /** Each letter's two helper particles: the first sits above its plane, the second below. */
  readonly helpers: [number, number][] = [];
  /**
   * The rest shape: each particle's place in its own letter's frame, where x runs right
   * along the letter, y up it, and z out of its face.
   */
  private rest: number[] = [];

  constructor(params: Partial<Params> = {}) {
    this.world = new World(params);
    LETTERS.forEach((_, li) => this.build(li));
  }

  /** Builds one letter at the origin, in its rest shape. */
  private build(li: number) {
    const world = this.world, p = world.p;
    world.beginLetter();
    const first = world.n;
    const strokes: Stroke[] = [];
    for (const path of LETTERS[li].strokes) {
      const points = resample(path, p.radius * p.spacing);
      strokes.push({ letter: li, start: world.n, count: points.length });
      for (const [x, y] of points) this.add(x, y, 0);
    }
    this.strokes.push(...strokes);
    const real = world.n; // one past the last particle that is part of a stroke

    if (p.helpers) {
      // two particles on the line through the letter's middle, square to its face
      let cx = 0, cy = 0;
      for (let i = first; i < real; i++) {
        cx += this.rest[i * 3] / (real - first);
        cy += this.rest[i * 3 + 1] / (real - first);
      }
      const above = this.add(cx, cy, 0.8), below = this.add(cx, cy, -0.8);
      world.helper[above] = world.helper[below] = true;
      this.helpers.push([above, below]);
    }

    // shape: every pair in the letter, softly, helpers included. They go in first, so
    // each substep solves them first and the stiffer links after them have the last word
    const strokeOf = (i: number) => strokes.findIndex((s) => i >= s.start && i < s.start + s.count);
    for (let i = first; i < world.n; i++) {
      for (let j = i + 1; j < world.n; j++) {
        // neighbours and next-but-ones on one stroke get their own links below
        const close = j - i <= 2 && j < real && strokeOf(i) === strokeOf(j);
        if (!close) world.addLink(i, j, p.shapeCompliance, SHAPE);
      }
    }
    // bend: each particle to the next but one on its stroke
    for (const s of strokes) {
      for (let k = 0; k + 2 < s.count; k++) world.addLink(s.start + k, s.start + k + 2, p.bendCompliance, BEND);
    }
    // stretch: each particle to the next on its stroke
    for (const s of strokes) {
      for (let k = 0; k + 1 < s.count; k++) world.addLink(s.start + k, s.start + k + 1, p.stretchCompliance, STRETCH);
    }
    // welds: a stroke's end sticks to the nearest particle of another stroke, if one is near
    for (const s of strokes) {
      for (const end of [s.start, s.start + s.count - 1]) {
        let nearest = -1, gap = p.radius * 1.5;
        for (const other of strokes) {
          if (other === s) continue;
          for (let j = other.start; j < other.start + other.count; j++) {
            if (world.distance(end, j) < gap) [nearest, gap] = [j, world.distance(end, j)];
          }
        }
        if (nearest >= 0) world.addLink(end, nearest, p.stretchCompliance, STRETCH);
      }
    }
  }

  /** Adds a particle at a point of the rest shape, and remembers the point. */
  private add(x: number, y: number, z: number): number {
    this.rest.push(x, y, z);
    return this.world.addParticle(x, y, z);
  }

  /**
   * Puts letter `li` somewhere, at rest and in its rest shape. Each particle's rest
   * point is turned three times, then moved: rolled about the letter's own z (it spins
   * in its plane), tipped about x (0 stands it upright, −90° lays it on its back, face
   * up), turned about the world's y, and carried to (x, y, z).
   */
  place(li: number, at: Placement) {
    const { pos, prev, vel } = this.world;
    const [cr, sr] = [Math.cos(at.roll), Math.sin(at.roll)];
    const [ct, st] = [Math.cos(at.tip), Math.sin(at.tip)];
    const [cy, sy] = [Math.cos(at.yaw), Math.sin(at.yaw)];
    const [first, end] = this.world.ranges[li];
    for (let i = first; i < end; i++) {
      const k = i * 3;
      let x = this.rest[k], y = this.rest[k + 1], z = this.rest[k + 2];
      // each turn mixes the two axes it does not turn about
      [x, y] = [x * cr - y * sr, x * sr + y * cr];
      [y, z] = [y * ct - z * st, y * st + z * ct];
      [x, z] = [x * cy + z * sy, -x * sy + z * cy];
      pos[k] = prev[k] = x + at.x;
      pos[k + 1] = prev[k + 1] = y + at.y;
      pos[k + 2] = prev[k + 2] = z + at.z;
      vel[k] = vel[k + 1] = vel[k + 2] = 0;
    }
    this.world.wake(li);
  }

  /**
   * Starts a pile: the letters in the air, face up with a little tilt, one above the
   * other in a shuffled order. The same seed gives the same pile. `lineUp` lays them
   * flat in reading order instead.
   */
  drop(seed: number, lineUp = false) {
    const random = mulberry32(seed);
    // a shuffle: each slot, from the last down, swaps with a random earlier one
    const order = LETTERS.map((_, li) => li);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    order.forEach((li, slot) => {
      const yaw = (random() - 0.5) * 1.4, tilt = (random() - 0.5) * 0.9, roll = (random() - 0.5) * 0.9;
      const x = (random() - 0.5) * 2.4, z = (random() - 0.5) * 1.6;
      if (lineUp) this.place(li, { roll: 0, tip: -Math.PI / 2, yaw: 0, x: (li - 2) * 2, y: 0.5, z: 0 });
      else this.place(li, { roll, tip: -Math.PI / 2 + tilt, yaw, x, y: 2.2 + slot * 2.4, z });
    });
    this.world.release();
    this.world.frame = 0;
  }
}

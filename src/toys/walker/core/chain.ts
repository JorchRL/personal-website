// Secondary motion: a chain of points on springs (the tail with its lamp, the
// two antennae). Verlet integration: each point keeps its last position, so
// its velocity is implicit. Each point is pulled toward its rest place in the
// root's frame (stiffer near the root, looser toward the tip), falls a little
// under gravity, and is then held at its segment's length from the point
// before it. Being dragged by the body is what makes it swing: nothing here
// knows about walking.

import { add, scale, sub, toWorld, v3, type Basis, type V3 } from "./math";

export class SpringChain {
  points: V3[];
  private prev: V3[];
  private lengths: number[];

  constructor(
    /** Rest positions in the root's frame, the root first. */
    private rest: V3[],
    /** Pull toward rest at the root and at the tip, per second squared. */
    private stiffness: [number, number],
    /** Fraction of velocity kept per second. */
    private damping: number,
    private gravity: number,
  ) {
    this.points = rest.map((p) => ({ ...p }));
    this.prev = rest.map((p) => ({ ...p }));
    this.lengths = rest.slice(1).map((p, i) => Math.hypot(p.x - rest[i].x, p.y - rest[i].y, p.z - rest[i].z));
  }

  /** Puts every point at rest for this root pose, with no velocity. */
  place(origin: V3, basis: Basis) {
    this.points = this.rest.map((p) => toWorld(origin, basis, p));
    this.prev = this.points.map((p) => ({ ...p }));
  }

  update(dt: number, origin: V3, basis: Basis) {
    const n = this.points.length;
    const keep = Math.pow(this.damping, dt);
    this.points[0] = toWorld(origin, basis, this.rest[0]);
    this.prev[0] = this.points[0];
    for (let i = 1; i < n; i++) {
      const p = this.points[i];
      const k = this.stiffness[0] + (this.stiffness[1] - this.stiffness[0]) * ((i - 1) / Math.max(1, n - 2));
      const home = toWorld(origin, basis, this.rest[i]);
      const velocity = scale(sub(p, this.prev[i]), keep);
      const accel = add(scale(sub(home, p), k), v3(0, -this.gravity, 0));
      this.prev[i] = p;
      this.points[i] = add(add(p, velocity), scale(accel, dt * dt));
    }
    // Segment lengths, root outward (two passes are enough at this step).
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < n; i++) {
        const a = this.points[i - 1];
        const b = this.points[i];
        const d = sub(b, a);
        const l = Math.hypot(d.x, d.y, d.z) || 1e-9;
        this.points[i] = add(a, scale(d, this.lengths[i - 1] / l));
      }
    }
  }
}

// The solver: extended position-based dynamics (XPBD) in small steps. One
// fixed step of h seconds is split into n substeps of Δt = h / n, and each
// substep does, once:
//
//   1. integrate: v += Δt (g + f/m); remember x; x += Δt v (pins hold still)
//   2. project the constraints, each once, in order: distances (stretch,
//      shear, a soft body's edges), bending, tetrahedra, balloon volumes,
//      the grab, the tethers
//   3. collide: the cloth with itself, balls with everything, everything
//      with the shapes and the ground (friction included)
//   4. v = (x − x_before) / Δt, then damping
//
// Many substeps of one iteration converge faster than one step of many
// iterations (Macklin et al., "Small Steps in Physics Simulation", 2019).
// After the substeps, the step tears what is stretched too far.
// Nothing here is random, so the same inputs give the same numbers.

import { aeroForces, windField, type Wind } from "./aero";
import { collideBalls, collideShapes, integrateBalls, updateBalls, type Ball, type Shape, type Vec3 } from "./colliders";
import { dampEdges, solveAttachment, solveBending, solveDistances, solveTethers, solveTets, solveVolume, type Compliance } from "./constraints";
import { SelfCollision } from "./selfCollision";
import { cutParticles, strainOf, tearPass } from "./tear";
import { STRETCH, dihedral, rebuild, updateMasses, type Constraints } from "./topology";
import type { World } from "./world";

export type Params = {
  substeps: number;
  /** Compliances, m/N (bending: rad²/J): 0 is rigid. */
  stretch: number;
  shear: number;
  /** Compliance of a cloth edge under compression. */
  compress: number;
  bend: number;
  soft: number;
  volume: number;
  /** A balloon's volume over its rest volume. */
  pressure: number;
  /** Multiplies every body's density. */
  massScale: number;
  /** Velocity damping, 1/s. */
  damping: number;
  /** The fraction of each edge's stretching speed taken out every substep (0–1). */
  edgeDamping: number;
  gravity: number;
  wind: Wind;
  friction: number;
  /** The cloth's distance from the shapes, m. */
  thickness: number;
  /** How far apart self-collision keeps the cloth's particles, m (about its particle spacing). */
  selfThickness: number;
  selfCollision: boolean;
  /** Tethers allow this much over the rest path to a pin (1.02 = 2%); 0 turns them off. */
  tetherSlack: number;
  tearing: boolean;
  /** Strain at which an edge tears (0.5 = half again its rest length). */
  tearStrain: number;
};

/**
 * The visitor's hand: the particles within GRAB_RADIUS (at rest) of the point
 * taken hold of, each pulled toward the target plus where it sat relative to
 * that point, by springs that add up to a stiffness of 1/GRAB_COMPLIANCE, each
 * softer the farther out it is. Gripping a patch, not one triangle, spreads
 * the pull, so a hard pull rips the cloth rather than plucking a flake out.
 */
export type Grab = {
  /** The triangle taken hold of, and where on it. */
  t: number;
  bary: [number, number, number];
  target: Vec3;
  /** The particles held, their offsets from the point (3 each), and their compliances. */
  held: Int32Array;
  offsets: Float64Array;
  compliance: Float64Array;
  /** A pinned particle being moved instead (its pin follows the target). */
  pinned: number;
};

/** How far round the point the hand holds, m at rest. */
export const GRAB_RADIUS = 0.07;

export type Energy = { kinetic: number; gravity: number; elastic: number };

export type StepStats = {
  /** Milliseconds the step took. */
  ms: number;
  /** Particles split by tearing in it. */
  splits: number;
};

export const GRAB_COMPLIANCE = 2e-4;

export class Sim {
  world: World;
  cons: Constraints;
  params: Params;
  shapes: Shape[];
  balls: Ball[] = [];
  grab: Grab | null = null;
  time = 0;
  /** Increments whenever the triangles change (a tear, a cut). */
  version = 0;
  private self = new SelfCollision();
  private force: Float64Array;
  private air: Float64Array;
  private scratch: Float64Array;
  /** Self-collision pairs listed in the last step. */
  get selfPairs() {
    return this.self.pairs;
  }
  /** Balloon volumes, for the readout and the tests. */
  volumes: number[] = [];

  constructor(world: World, shapes: Shape[], params: Params) {
    this.world = world;
    this.shapes = shapes;
    this.params = params;
    this.cons = rebuild(world, params.massScale);
    this.force = new Float64Array(world.n * 3);
    this.air = new Float64Array(world.nt * 3);
    this.scratch = new Float64Array(world.n * 3);
  }

  /** The mesh changed: constraints again, and the work arrays sized to it. */
  private remesh() {
    this.cons = rebuild(this.world, this.params.massScale);
    this.version++;
    if (this.force.length < this.world.n * 3) {
      this.force = new Float64Array(this.world.n * 6);
      this.scratch = new Float64Array(this.world.n * 6);
    }
  }

  setParams(params: Params) {
    const massChanged = params.massScale !== this.params.massScale;
    this.params = params;
    if (massChanged) updateMasses(this.world, params.massScale);
  }

  compliance(): Compliance {
    const p = this.params;
    return { stretch: p.stretch, shear: p.shear, compress: p.compress, soft: p.soft, bend: p.bend, volume: p.volume };
  }

  /** Advances one fixed step of h seconds. */
  step(h: number): StepStats {
    const started = performance.now();
    const { world, params } = this;
    const n = Math.max(1, Math.round(params.substeps));
    const dt = h / n;
    const comp = this.compliance();
    const { x, p, v, w, pinned, pin } = world;
    const g = params.gravity;
    const damp = Math.exp(-params.damping * dt);
    const aero = params.wind.drag > 0 || params.wind.lift > 0;

    if (aero) windField(world, params.wind, this.time, this.air);
    if (params.selfCollision) this.self.build(world, 2 * params.selfThickness);

    for (let s = 0; s < n; s++) {
      const count = world.n;
      // 1. Integrate.
      if (aero) {
        this.force.fill(0, 0, count * 3);
        aeroForces(world, params.wind, this.air, this.force);
      }
      const f = this.force;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        p[i3] = x[i3];
        p[i3 + 1] = x[i3 + 1];
        p[i3 + 2] = x[i3 + 2];
        if (pinned[i]) {
          x[i3] = pin[i3];
          x[i3 + 1] = pin[i3 + 1];
          x[i3 + 2] = pin[i3 + 2];
          continue;
        }
        const wi = w[i];
        if (aero) {
          v[i3] += dt * f[i3] * wi;
          v[i3 + 1] += dt * f[i3 + 1] * wi;
          v[i3 + 2] += dt * f[i3 + 2] * wi;
        }
        v[i3 + 1] -= dt * g;
        x[i3] += dt * v[i3];
        x[i3 + 1] += dt * v[i3 + 1];
        x[i3 + 2] += dt * v[i3 + 2];
      }
      integrateBalls(this.balls, g, dt);

      // 2. Constraints.
      solveDistances(world, this.cons, comp, dt);
      solveBending(world, this.cons, comp, dt);
      if (world.ntet) solveTets(world, comp, dt);
      this.volumes.length = 0;
      for (const body of world.bodies) {
        if (body.kind !== "balloon") continue;
        this.volumes.push(solveVolume(world, body.triStart, body.triEnd, body.pStart, body.pEnd, params.pressure * body.restVolume, comp, dt, this.scratch));
      }
      const grab = this.grab;
      if (grab && grab.pinned < 0) {
        const { held, offsets, compliance, target } = grab;
        for (let k = 0; k < held.length; k++) {
          const p = held[k];
          if (p >= world.n) continue;
          solveAttachment(world, p, [target[0] + offsets[k * 3], target[1] + offsets[k * 3 + 1], target[2] + offsets[k * 3 + 2]], compliance[k], dt);
        }
      }
      // Tethers last: a hand cannot pull cloth longer than it is.
      if (params.tetherSlack > 0) solveTethers(world, this.cons, params.tetherSlack);

      // 3. Collisions.
      if (params.selfCollision) this.self.solve(world, params.selfThickness, 0.1);
      if (this.balls.length) collideBalls(world, this.balls, this.shapes, params.thickness, params.friction);
      collideShapes(world, this.shapes, params.thickness, params.friction);

      // 4. Velocities.
      const inv = 1 / dt;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        v[i3] = (x[i3] - p[i3]) * inv * damp;
        v[i3 + 1] = (x[i3 + 1] - p[i3 + 1]) * inv * damp;
        v[i3 + 2] = (x[i3 + 2] - p[i3 + 2]) * inv * damp;
      }
      if (params.edgeDamping > 0) dampEdges(world, this.cons, params.edgeDamping);
      updateBalls(this.balls, dt);
    }
    this.time += h;
    this.balls = this.balls.filter((b) => b.age < 30 && b.x[1] > -5);

    let splits = 0;
    if (params.tearing) {
      splits = tearPass(world, this.cons, params.tearStrain, 8);
      if (splits) this.remesh();
    }
    return { ms: performance.now() - started, splits };
  }

  /** The largest strain of the cloth's weave (stretch) edges, or of a soft body's edges where there is no cloth. */
  maxStrain(): number {
    const c = this.cons;
    let max = 0;
    let any = false;
    for (let k = 0; k < c.nd; k++) {
      if (c.dKind[k] !== STRETCH) continue;
      any = true;
      max = Math.max(max, strainOf(this.world, c, k));
    }
    if (!any) for (let k = 0; k < c.nd; k++) max = Math.max(max, strainOf(this.world, c, k));
    return max;
  }

  /**
   * Kinetic energy, gravity's potential (from y = 0) and the elastic energy
   * stored in compliant constraints, ½ C² / α. Rigid constraints (α = 0)
   * store none.
   */
  energy(): Energy {
    const { world, cons: c, params } = this;
    const { x, v, m, n } = world;
    let kinetic = 0;
    let gravity = 0;
    for (let i = 0; i < n; i++) {
      if (world.w[i] === 0) continue;
      kinetic += 0.5 * m[i] * (v[i * 3] ** 2 + v[i * 3 + 1] ** 2 + v[i * 3 + 2] ** 2);
      gravity += m[i] * params.gravity * x[i * 3 + 1];
    }
    for (const b of this.balls) {
      kinetic += 0.5 * b.m * (b.v[0] ** 2 + b.v[1] ** 2 + b.v[2] ** 2);
      gravity += b.m * params.gravity * b.x[1];
    }
    let elastic = 0;
    const alpha = [params.stretch, params.shear, params.soft];
    for (let k = 0; k < c.nd; k++) {
      const a = alpha[c.dKind[k]];
      if (a <= 0) continue;
      const C = strainOf(world, c, k) * c.dRest[k];
      elastic += (0.5 * C * C) / a;
    }
    if (params.bend > 0) {
      for (let k = 0; k < c.nb; k++) {
        let C = dihedral(x, c.bq[k * 4], c.bq[k * 4 + 1], c.bq[k * 4 + 2], c.bq[k * 4 + 3]) - c.bRest[k];
        if (C > Math.PI) C -= 2 * Math.PI;
        else if (C < -Math.PI) C += 2 * Math.PI;
        elastic += (0.5 * C * C * c.bK[k]) / params.bend;
      }
    }
    return { kinetic, gravity, elastic };
  }

  // --- What the visitor does -------------------------------------------

  togglePin(i: number) {
    if (i < 0 || i >= this.world.n) return;
    this.world.setPin(i, !this.world.pinned[i]);
    // New pins, new tethers (the triangles are unchanged).
    this.cons = rebuild(this.world, this.params.massScale);
  }

  /** Grabs the point with barycentric weights `bary` on triangle `t`, or, if a pinned corner is nearest, that pin. */
  startGrab(t: number, bary: [number, number, number], target: Vec3) {
    const { world } = this;
    const { tris, pinned, x, r } = world;
    if (t < 0 || t >= world.nt) return;
    const tri = [tris[t * 3], tris[t * 3 + 1], tris[t * 3 + 2]];
    const near = bary.indexOf(Math.max(...bary));
    // The point, at rest and now.
    const rest = [0, 0, 0];
    const now = [0, 0, 0];
    for (let c = 0; c < 3; c++)
      for (let k = 0; k < 3; k++) {
        rest[k] += bary[c] * r[tri[c] * 3 + k];
        now[k] += bary[c] * x[tri[c] * 3 + k];
      }
    const body = world.body[tri[0]];
    const held: number[] = [];
    const weights: number[] = [];
    for (let i = 0; i < world.n; i++) {
      if (world.body[i] !== body) continue;
      const d = Math.hypot(r[i * 3] - rest[0], r[i * 3 + 1] - rest[1], r[i * 3 + 2] - rest[2]);
      if (d >= GRAB_RADIUS && !tri.includes(i)) continue;
      held.push(i);
      weights.push(Math.max(0.15, 1 - (d / GRAB_RADIUS) ** 2));
    }
    const total = weights.reduce((s, w) => s + w, 0);
    this.grab = {
      t,
      bary,
      target,
      held: Int32Array.from(held),
      offsets: Float64Array.from(held.flatMap((i) => [x[i * 3] - now[0], x[i * 3 + 1] - now[1], x[i * 3 + 2] - now[2]])),
      compliance: Float64Array.from(weights.map((w) => (GRAB_COMPLIANCE * total) / w)),
      pinned: pinned[tri[near]] ? tri[near] : -1,
    };
  }

  moveGrab(target: Vec3) {
    const grab = this.grab;
    if (!grab) return;
    grab.target = target;
    if (grab.pinned >= 0) for (let k = 0; k < 3; k++) this.world.pin[grab.pinned * 3 + k] = target[k];
  }

  endGrab() {
    this.grab = null;
  }

  throwBall(from: Vec3, velocity: Vec3, radius = 0.12, mass = 0.6) {
    this.balls.push({ x: [...from], p: [...from], v: [...velocity], r: radius, m: mass, age: 0 });
    if (this.balls.length > 6) this.balls.shift();
  }

  /** Cuts the cloth at the listed particles across the plane (point, normal). */
  cut(list: ArrayLike<number>, normal: Vec3, point: Vec3): number {
    const splits = cutParticles(this.world, this.cons, list, normal, point);
    if (splits) this.remesh();
    return splits;
  }
}

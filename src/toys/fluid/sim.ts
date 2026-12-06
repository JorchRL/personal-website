// One step of the fluid on the GPU, in order:
//   1. splats (the pointer's strokes) and the scene's sources;
//   2. advection of velocity and ink (semi-Lagrangian, MacCormack or BFECC);
//   3. body forces: vorticity confinement and buoyancy;
//   4. viscosity, implicitly;
//   5. projection: divergence, the pressure solve, the gradient subtracted;
//   6. the divergence left, measured from the new velocity, and, on a
//      measured step, the instruments' numbers folded into the results row.
// The grid is N × M cells, one unit tall (h = 1/M); the ink is DYE_SCALE
// times finer. Velocities are in units/s. This file only issues passes; the
// shaders are in shaders/, the solver in solver.ts.

import type { Mask, Shape } from "./obstacles";
import { maskBytes, rasterize } from "./obstacles";
import { DYE_SCALE, DT, type Advection } from "./params";
import { buildLevels, type Domain } from "./reference";
import { FIRST, OP, Reducer } from "./reduce";
import type { Bounds, Source } from "./scenes";
import { PressureSolver, type Programs as SolverPrograms } from "./solver";
import { MAX_SOURCES, MAX_SPLATS } from "./shaders/forces";
import type { Splat } from "./splat";
import { int, ivec, pass, vec2s, vec4s, type Value } from "./pass";
import { clear, drop, pair, target, type Formats, type Pair, type Target } from "./targets";
import { SLOTS } from "./readback";
import type { Owned } from "../kit/webgl";

type Program = { program: WebGLProgram; uniform: (name: string) => WebGLUniformLocation | null };

export type Programs = SolverPrograms & {
  advectVelocity: Program;
  advectScalar: Program;
  splatVelocity: Program;
  splatInk: Program;
  sources: Program;
  curl: Program;
  forces: Program;
  diffuse: Program;
  divergence: Program;
  gradient: Program;
  cellVelocity: Program;
  resampleVelocity: Program;
  resampleScalar: Program;
};

export type StepParams = {
  advection: Advection;
  solver: "jacobi" | "multigrid";
  iterations: number;
  /** Vorticity confinement's ε; buoyancy's β (units/s² per unit temperature); viscosity ν (units²/s). */
  eps: number;
  beta: number;
  nu: number;
  /** Per-step factors for the three inks and for temperature. */
  decay: [number, number, number, number];
  splats: Splat[];
  sources: Source[];
  measure: boolean;
};

/** Viscosity's Jacobi iterations a step: enough for α up to a few; the error left is smooth and small. */
const DIFFUSE_ITERATIONS = 10;

export class Simulation {
  readonly N: number;
  readonly M: number;
  readonly S = DYE_SCALE;
  readonly vel: Pair;
  readonly ink: Pair;
  readonly curl: Target;
  readonly div: Target;
  readonly divAfter: Target;
  readonly cellVel: Target;
  readonly mask: Target;
  readonly results: Target;
  readonly solver: PressureSolver;
  /** How many residual entries the last measured step wrote. */
  historyLength = 0;
  private velTmp: Target[];
  private inkTmp: Target[];
  private cellReducer: Reducer;
  private velReducer: Reducer;
  private bounds: Bounds;
  private solid: Mask;
  private splatBuf = { s: new Float32Array(MAX_SPLATS * 4), v: new Float32Array(MAX_SPLATS * 2), c: new Float32Array(MAX_SPLATS * 4) };

  constructor(
    private gl: WebGL2RenderingContext,
    private owned: Owned,
    private prog: Programs,
    readonly formats: Formats,
    N: number,
    M: number,
    bounds: Bounds,
    shapes: Shape[],
  ) {
    this.N = N;
    this.M = M;
    this.bounds = bounds;
    const f = formats;
    const linear = { filter: gl.LINEAR };
    this.vel = pair(gl, owned, N + 1, M + 1, f.rg);
    this.velTmp = [0, 1, 2, 3].map(() => target(gl, owned, N + 1, M + 1, f.rg));
    const [w, h] = [N * this.S, M * this.S];
    this.ink = pair(gl, owned, w, h, gl.RGBA16F, linear);
    this.inkTmp = [0, 1, 2].map(() => target(gl, owned, w, h, gl.RGBA16F, linear));
    this.curl = target(gl, owned, N, M, f.r);
    this.div = target(gl, owned, N, M, f.r);
    this.divAfter = target(gl, owned, N, M, f.r);
    this.cellVel = target(gl, owned, N, M, gl.RG16F, linear);
    this.mask = target(gl, owned, N, M, gl.R8);
    this.results = target(gl, owned, SLOTS, 1, f.rgba);
    this.cellReducer = new Reducer(gl, owned, prog.reduce, N, M, f.rgba);
    this.velReducer = new Reducer(gl, owned, prog.reduce, N + 1, M + 1, f.rgba);
    this.solid = rasterize(shapes, N, M, this.h);
    this.solver = new PressureSolver(gl, owned, prog, f, buildLevels(this.domain()));
    this.uploadMask();
    for (const t of [this.vel.read, this.ink.read, this.curl, this.div, this.divAfter, this.results]) clear(gl, t);
  }

  /** Cell size in units. */
  get h(): number {
    return 1 / this.M;
  }

  private domain(): Domain {
    const o = this.bounds.open;
    return { N: this.N, M: this.M, solid: this.solid.cells, open: o };
  }

  private uploadMask(rows?: [number, number]) {
    const gl = this.gl;
    const [j0, j1] = rows ?? [0, this.M - 1];
    gl.bindTexture(gl.TEXTURE_2D, this.mask.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, j0, this.N, j1 - j0 + 1, gl.RED, gl.UNSIGNED_BYTE, maskBytes(this.solid, [j0, j1]));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  /** The solid cells as the CPU sees them (the obstacle tools paint into this). */
  get solidMask(): Mask {
    return this.solid;
  }

  /**
   * After painting into solidMask: upload the changed rows and rebuild the
   * solver's levels; `coarse` also recomputes the coarsest grid's inverse.
   */
  obstaclesChanged(rows: [number, number] | null, coarse = true) {
    if (rows) this.uploadMask(rows);
    else this.uploadMask();
    this.solver.upload(buildLevels(this.domain()), coarse);
  }

  /** A new scene: its sides, obstacles, first ink and starting flow. */
  load(bounds: Bounds, shapes: Shape[], ink: Float32Array, flow: number) {
    const gl = this.gl;
    this.bounds = bounds;
    this.solid = rasterize(shapes, this.N, this.M, this.h);
    this.obstaclesChanged(null);
    clear(gl, this.vel.read, [flow, 0, 0, 0]);
    // Walls and obstacles take their fixed values before the first step (a splat pass with no splats).
    pass(gl, this.prog.splatVelocity, this.vel.write, { uVel: this.vel.read.tex, uCount: int(0), ...this.velocityUniforms() });
    this.vel.swap();
    gl.bindTexture(gl.TEXTURE_2D, this.ink.read.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.N * this.S, this.M * this.S, gl.RGBA, gl.FLOAT, ink);
    this.solver.reset();
  }

  private velocityUniforms(): Record<string, Value> {
    const inflow = this.bounds.inflow;
    return {
      uN: ivec(this.N, this.M),
      uW: this.solver.weights,
      uInflow: inflow ? [inflow.speed, inflow.y0 * this.M, inflow.y1 * this.M] : [0, -1, -1],
    };
  }

  /** Applies up to MAX_SPLATS splats at a time to velocity and ink. */
  private splat(splats: Splat[]) {
    const gl = this.gl;
    const b = this.splatBuf;
    const scale = this.M; // units to cells
    for (let start = 0; start < splats.length; start += MAX_SPLATS) {
      const batch = splats.slice(start, start + MAX_SPLATS);
      b.s.fill(0);
      b.v.fill(0);
      b.c.fill(0);
      batch.forEach((s, k) => {
        b.s.set([s.x * scale, s.y * scale, Math.max(0.5, s.r * scale), s.pull], k * 4);
        b.v.set([s.vx, s.vy], k * 2);
        b.c.set(s.ink, k * 4);
      });
      const n = int(batch.length);
      if (batch.some((s) => s.pull > 0)) {
        pass(gl, this.prog.splatVelocity, this.vel.write, {
          uVel: this.vel.read.tex,
          uS: vec4s(b.s),
          uV: vec2s(b.v),
          uCount: n,
          ...this.velocityUniforms(),
        });
        this.vel.swap();
      }
      if (batch.some((s) => s.ink.some((c) => c > 0))) {
        pass(gl, this.prog.splatInk, this.ink.write, { uInk: this.ink.read.tex, uScale: this.S, uS: vec4s(b.s), uC: vec4s(b.c), uCount: n });
        this.ink.swap();
      }
    }
  }

  private applySources(sources: Source[]) {
    if (!sources.length) return;
    const rect = new Float32Array(MAX_SOURCES * 4);
    const color = new Float32Array(MAX_SOURCES * 4);
    const mode = new Float32Array(MAX_SOURCES * 2);
    const s = this.M;
    sources.slice(0, MAX_SOURCES).forEach((src, k) => {
      rect.set([src.x0 * s, src.y0 * s, src.x1 * s, src.y1 * s], k * 4);
      color.set(src.ink, k * 4);
      mode.set([src.add ? 1 : 0, src.stripes], k * 2);
    });
    pass(this.gl, this.prog.sources, this.ink.write, {
      uInk: this.ink.read.tex,
      uScale: this.S,
      uRows: this.M,
      uRect: vec4s(rect),
      uC: vec4s(color),
      uMode: vec2s(mode),
      uCount: int(Math.min(sources.length, MAX_SOURCES)),
    });
    this.ink.swap();
  }

  /** Advects a field with the chosen scheme. `velocity` picks the shader; temporaries come from `tmp`. */
  private advect(field: Pair, tmp: Target[], scheme: Advection, velocity: boolean, decay: number | number[]) {
    const gl = this.gl;
    const prog = velocity ? this.prog.advectVelocity : this.prog.advectScalar;
    const k = DT / this.h;
    const one = velocity ? 1 : [1, 1, 1, 1];
    const base: Record<string, Value> = velocity
      ? { uVel: this.vel.read.tex, ...this.velocityUniforms() }
      : { uVel: this.vel.read.tex, uN: ivec(this.N, this.M), uMask: this.mask.tex, uScale: this.S };
    const src = field.read.tex;
    const run = (to: Target, u: Record<string, Value>) =>
      pass(gl, prog, to, { ...base, uSrc: src, uOrig: src, uFwd: src, uBack: src, uMode: int(0), uK: k, uDecay: one, ...u });
    if (scheme === "sl") {
      run(field.write, { uDecay: decay });
      field.swap();
      return;
    }
    const [fwd, back, corr] = tmp;
    run(fwd, {});
    run(back, { uSrc: fwd.tex, uK: -k });
    if (scheme === "maccormack") {
      run(field.write, { uMode: int(1), uFwd: fwd.tex, uBack: back.tex, uDecay: decay });
    } else {
      pass(gl, this.prog.lincomb, corr, { uA: src, uB: back.tex, uNum: src, uDen: src, uCa: 1.5, uCb: -0.5, uRatio: int(0) });
      run(field.write, { uMode: int(2), uSrc: corr.tex, uFwd: fwd.tex, uDecay: decay });
    }
    field.swap();
  }

  /** One step of DT. Returns nothing; on a measured step the results row is filled. */
  step(p: StepParams) {
    const gl = this.gl;
    const vu = () => this.velocityUniforms();
    const results = p.measure && this.formats.full ? this.results : null;

    // 1. Splats and sources.
    if (p.splats.length) this.splat(p.splats);
    this.applySources(p.sources);

    // 2. Advection: the ink first, through the velocity as it is, then the velocity itself.
    this.advect(this.ink, this.inkTmp, p.advection, false, p.decay);
    this.advect(this.vel, this.velTmp, p.advection, true, 1);

    // 3. Body forces. The vorticity is needed for confinement and for the display.
    pass(gl, this.prog.curl, this.curl, { uVel: this.vel.read.tex, uN: ivec(this.N, this.M), uInvH: this.M });
    if (p.eps > 0 || p.beta > 0) {
      pass(gl, this.prog.forces, this.vel.write, {
        uVel: this.vel.read.tex,
        uCurl: this.curl.tex,
        uInk: this.ink.read.tex,
        uScale: this.S,
        uEps: p.eps,
        uBeta: p.beta,
        uH: this.h,
        uDt: DT,
        ...vu(),
      });
      this.vel.swap();
    }

    // 4. Viscosity: (1 + 4α) u − α Σ neighbours = u₀, α = ν dt / h².
    if (p.nu > 0) {
      const u0 = this.velTmp[3];
      pass(gl, this.prog.lincomb, u0, { uA: this.vel.read.tex, uB: this.vel.read.tex, uNum: this.vel.read.tex, uDen: this.vel.read.tex, uCa: 1, uCb: 0, uRatio: int(0) });
      const alpha = (p.nu * DT) / (this.h * this.h);
      for (let k = 0; k < DIFFUSE_ITERATIONS; k++) {
        pass(gl, this.prog.diffuse, this.vel.write, { uVel: this.vel.read.tex, uU0: u0.tex, uAlpha: alpha, ...vu() });
        this.vel.swap();
      }
    }

    // 5. Projection.
    const fine = { uW: this.solver.weights, uSize: ivec(this.N, this.M) };
    pass(gl, this.prog.divergence, this.div, { uVel: this.vel.read.tex, ...fine });
    if (results) this.cellReducer.run(this.div.tex, FIRST.range, OP.max, results, [0, 0]);
    const solver = this.formats.full ? p.solver : "jacobi";
    const written = this.solver.solve(this.div.tex, solver, p.iterations, results);
    pass(gl, this.prog.gradient, this.vel.write, { uVel: this.vel.read.tex, uP: this.solver.x.read.tex, ...vu() });
    this.vel.swap();

    // 6. What is left, measured again from the velocity.
    pass(gl, this.prog.divergence, this.divAfter, { uVel: this.vel.read.tex, ...fine });
    if (results) {
      this.historyLength = written;
      this.cellReducer.run(this.divAfter.tex, FIRST.range, OP.max, results, [1, 0]);
      this.velReducer.run(this.vel.read.tex, FIRST.speed, OP.max, results, [2, 0]);
      this.cellReducer.run(this.solver.x.read.tex, FIRST.range, OP.max, results, [3, 0]);
      this.cellReducer.run(this.curl.tex, FIRST.range, OP.max, results, [4, 0]);
    }
  }

  /** The velocity at cell centres, for the display. */
  updateCellVelocity() {
    pass(this.gl, this.prog.cellVelocity, this.cellVel, { uVel: this.vel.read.tex });
  }

  /** Takes the state of a simulation on another grid (a change of quality): velocity and ink resampled, pressure dropped. */
  copyFrom(old: Simulation) {
    const gl = this.gl;
    pass(gl, this.prog.resampleVelocity, this.vel.write, {
      uOld: old.vel.read.tex,
      uOldN: ivec(old.N, old.M),
      uRatio: old.M / this.M,
      ...this.velocityUniforms(),
    });
    this.vel.swap();
    pass(gl, this.prog.resampleScalar, this.ink.write, { uOld: old.ink.read.tex, uSize: [this.N * this.S, this.M * this.S] });
    this.ink.swap();
  }

  dispose() {
    const o = this.owned;
    for (const p of [this.vel, this.ink]) {
      drop(o, p.read);
      drop(o, p.write);
    }
    for (const t of [...this.velTmp, ...this.inkTmp, this.curl, this.div, this.divAfter, this.cellVel, this.mask, this.results]) drop(o, t);
    this.cellReducer.dispose();
    this.velReducer.dispose();
    this.solver.dispose();
  }
}

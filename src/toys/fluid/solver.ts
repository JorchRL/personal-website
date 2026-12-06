// The pressure solve on the GPU: Jacobi, or conjugate gradients
// preconditioned by a multigrid V-cycle (MGPCG). The algorithm, with its
// reasons, is in reference.ts; this file issues the same steps as passes.
// CG's scalars (r·z, d·Ad) are reduced into 1 × 1 textures that the next
// passes read, so the solve never waits on the CPU. On a measured step it
// also folds the residual after each iteration (or at a few checkpoints of
// Jacobi) into the results row, for the instruments' convergence plot.

import { jacobiCheckpoints } from "./params";
import { MG_SWEEPS, coarseInverse, type Level } from "./reference";
import { int, ivec, pass, type Value } from "./pass";
import { FIRST, OP, Reducer } from "./reduce";
import { clear, drop, pair, target, type Formats, type Pair, type Target } from "./targets";
import type { Owned } from "../kit/webgl";

type Program = { program: WebGLProgram; uniform: (name: string) => WebGLUniformLocation | null };

export type Programs = {
  relax: Program;
  residual: Program;
  apply: Program;
  restrict: Program;
  prolong: Program;
  coarse: Program;
  lincomb: Program;
  reduce: Program;
};

type GpuLevel = { N: number; M: number; w: Target; p: Pair; rhs: Target | null };

/** The slots of the results row that hold the residual's history. */
export const HISTORY_SLOT = 5;
export const HISTORY_SLOTS = 11;


export class PressureSolver {
  /** The pressure, kept between steps as the next solve's first guess. */
  readonly x: Pair;
  private r: Pair;
  private d: Pair;
  private q: Target;
  private rz: [Target, Target];
  private dq: Target;
  private levels: GpuLevel[] = [];
  private reducer: Reducer;
  /** The coarsest level's dense inverse, n × n (n = its cell count). */
  private inverse: Target;
  private N: number;
  private M: number;

  constructor(
    private gl: WebGL2RenderingContext,
    private owned: Owned,
    private prog: Programs,
    private formats: Formats,
    cpuLevels: Level[],
  ) {
    const { N, M } = cpuLevels[0];
    this.N = N;
    this.M = M;
    const R = formats.r;
    this.x = pair(gl, owned, N, M, R);
    this.r = pair(gl, owned, N, M, R);
    this.d = pair(gl, owned, N, M, R);
    this.q = target(gl, owned, N, M, R);
    this.rz = [target(gl, owned, 1, 1, formats.rgba), target(gl, owned, 1, 1, formats.rgba)];
    this.dq = target(gl, owned, 1, 1, formats.rgba);
    this.reducer = new Reducer(gl, owned, prog.reduce, N, M, formats.rgba);
    for (const [k, L] of cpuLevels.entries()) {
      this.levels.push({
        N: L.N,
        M: L.M,
        w: target(gl, owned, L.N + 1, L.M + 1, formats.rgba),
        p: pair(gl, owned, L.N, L.M, R),
        rhs: k === 0 ? null : target(gl, owned, L.N, L.M, R),
      });
    }
    const last = cpuLevels[cpuLevels.length - 1];
    this.inverse = target(gl, owned, last.N * last.M, last.N * last.M, R);
    this.upload(cpuLevels, true);
    clear(gl, this.x.read);
  }

  /**
   * Uploads every level's face weights (after the obstacles change) and,
   * with `coarse`, the coarsest level's inverse (a few milliseconds of CPU,
   * so the engine refreshes it at most a few times a second while a wall is
   * being drawn: a stale inverse is still a symmetric positive
   * preconditioner, so CG still converges, a little slower).
   */
  upload(cpuLevels: Level[], coarse: boolean) {
    const gl = this.gl;
    for (const [k, L] of cpuLevels.entries()) {
      const w = L.N + 1;
      const h = L.M + 1;
      const data = new Float32Array(w * h * 4);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const o = (j * w + i) * 4;
          if (j < L.M) data[o] = L.wx[j * w + i];
          if (i < L.N) data[o + 1] = L.wy[j * L.N + i];
          if (i < L.N && j < L.M) data[o + 2] = L.active[j * L.N + i];
        }
      gl.bindTexture(gl.TEXTURE_2D, this.levels[k].w.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, data);
    }
    if (coarse) {
      const last = cpuLevels[cpuLevels.length - 1];
      const n = last.N * last.M;
      gl.bindTexture(gl.TEXTURE_2D, this.inverse.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RED, gl.FLOAT, Float32Array.from(coarseInverse(last)));
    }
  }

  /** The fine level's face weights: the velocity passes read them too. */
  get weights(): WebGLTexture {
    return this.levels[0].w.tex;
  }

  get levelCount(): number {
    return this.levels.length;
  }

  private op(L: GpuLevel): Record<string, Value> {
    return { uW: L.w.tex, uSize: ivec(L.N, L.M) };
  }

  private relax(L: GpuLevel, p: Pair, rhs: WebGLTexture, parity: number, zero = false) {
    pass(this.gl, this.prog.relax, p.write, {
      uP: p.read.tex,
      uRhs: rhs,
      uParity: int(parity),
      uZero: int(zero ? 1 : 0),
      ...this.op(L),
    });
    p.swap();
  }

  /** Red–black sweeps; `fromZero` starts from a zero guess instead of the texture's contents. */
  private sweeps(k: number, rhs: WebGLTexture, n: number, down: boolean, fromZero = false) {
    const L = this.levels[k];
    for (let s = 0; s < n; s++) {
      this.relax(L, L.p, rhs, down ? 0 : 1, fromZero && s === 0);
      this.relax(L, L.p, rhs, down ? 1 : 0);
    }
  }

  /** One V-cycle from level k from a zero guess; the result is in levels[k].p.read. */
  private vcycle(k: number, rhs: WebGLTexture) {
    if (k === this.levels.length - 1) {
      const C = this.levels[k];
      pass(this.gl, this.prog.coarse, C.p.write, { uInv: this.inverse.tex, uRhs: rhs, uSize: ivec(C.N, C.M) });
      C.p.swap();
      return;
    }
    const L = this.levels[k];
    this.sweeps(k, rhs, MG_SWEEPS, true, true);
    const C = this.levels[k + 1];
    pass(this.gl, this.prog.restrict, C.rhs!, { uP: L.p.read.tex, uRhs: rhs, uCoarseW: C.w.tex, ...this.op(L) });
    this.vcycle(k + 1, C.rhs!.tex);
    pass(this.gl, this.prog.prolong, L.p.write, { uP: L.p.read.tex, uE: C.p.read.tex, ...this.op(L) });
    L.p.swap();
    this.sweeps(k, rhs, MG_SWEEPS, false);
  }

  private lincomb(out: Pair, a: WebGLTexture, b: WebGLTexture, ca: number, cb: number, ratio?: [Target, Target]) {
    pass(this.gl, this.prog.lincomb, out.write, {
      uA: a,
      uB: b,
      uNum: ratio ? ratio[0].tex : a,
      uDen: ratio ? ratio[1].tex : a,
      uCa: ca,
      uCb: cb,
      uRatio: int(ratio ? 1 : 0),
    });
    out.swap();
  }

  /** Records the largest |residual| (in r) into the results row. */
  private record(results: Target | null, slot: number) {
    if (results && slot < HISTORY_SLOTS) this.reducer.run(this.r.read.tex, FIRST.range, OP.max, results, [HISTORY_SLOT + slot, 0]);
  }

  /**
   * Solves A x = div from the last step's x. With `results`, writes the
   * residual history into it; returns how many entries it wrote.
   */
  solve(div: WebGLTexture, solver: "jacobi" | "multigrid", iterations: number, results: Target | null): number {
    const fine = this.levels[0];
    const residual = () => {
      pass(this.gl, this.prog.residual, this.r.write, { uP: this.x.read.tex, uRhs: div, ...this.op(fine) });
      this.r.swap();
    };

    if (solver === "jacobi") {
      const marks = results ? jacobiCheckpoints(iterations) : [];
      let written = 0;
      for (let k = 0; k <= iterations; k++) {
        if (marks.includes(k)) {
          residual();
          this.record(results, written++);
        }
        if (k < iterations) this.relax(fine, this.x, div, -1);
      }
      return written;
    }

    // MGPCG. z lives in the fine level's V-cycle pair.
    const z = () => fine.p.read.tex;
    residual();
    this.record(results, 0);
    this.vcycle(0, this.r.read.tex);
    this.lincomb(this.d, z(), z(), 1, 0);
    this.reducer.run(this.r.read.tex, FIRST.product, OP.sum, this.rz[0], [0, 0], z());
    let cur = 0;
    for (let it = 0; it < iterations; it++) {
      pass(this.gl, this.prog.apply, this.q, { uP: this.d.read.tex, ...this.op(fine) });
      this.reducer.run(this.d.read.tex, FIRST.product, OP.sum, this.dq, [0, 0], this.q.tex);
      const alpha: [Target, Target] = [this.rz[cur], this.dq];
      this.lincomb(this.x, this.x.read.tex, this.d.read.tex, 1, 1, alpha);
      this.lincomb(this.r, this.r.read.tex, this.q.tex, 1, -1, alpha);
      this.record(results, it + 1);
      if (it === iterations - 1) break; // the last direction would go unused
      this.vcycle(0, this.r.read.tex);
      this.reducer.run(this.r.read.tex, FIRST.product, OP.sum, this.rz[1 - cur], [0, 0], z());
      this.lincomb(this.d, z(), this.d.read.tex, 1, 1, [this.rz[1 - cur], this.rz[cur]]);
      cur = 1 - cur;
    }
    return Math.min(iterations + 1, HISTORY_SLOTS);
  }

  /** Forgets the pressure (a new scene). */
  reset() {
    clear(this.gl, this.x.read);
  }

  dispose() {
    const o = this.owned;
    for (const p of [this.x, this.r, this.d]) {
      drop(o, p.read);
      drop(o, p.write);
    }
    for (const t of [this.q, ...this.rz, this.dq, this.inverse]) drop(o, t);
    for (const L of this.levels) {
      drop(o, L.w);
      drop(o, L.p.read);
      drop(o, L.p.write);
      if (L.rhs) drop(o, L.rhs);
    }
    this.reducer.dispose();
    this.levels = [];
  }

  get size(): [number, number] {
    return [this.N, this.M];
  }

  get format(): Formats {
    return this.formats;
  }
}

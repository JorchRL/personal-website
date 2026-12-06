// The projection step on the CPU: the same algorithm the shaders run
// (shaders/project.ts), written plainly in TypeScript so it can be read,
// tested and compared. Nothing here runs in the browser's frame loop.
//
// The grid is a MAC grid (staggered): pressure lives at cell centres, the
// x velocity u on the cells' left and right faces, the y velocity v on their
// bottom and top faces. Each face has a weight: 0 where a solid cell (a
// wall, an obstacle) is on either side, so its velocity is fixed and the
// solver never changes it; 1 between two fluid cells; 2 on an open side of
// the domain, where the pressure is zero on the face itself (the ghost cell
// beyond holds −p, so the difference across the face is twice p).
//
// Projection makes the velocity divergence-free: with D the net outflow of
// each fluid cell, solve  Σ_faces w (p_neighbour − p) = D  for p (zero
// beyond the domain), then subtract w times p's difference across every
// face. On this grid the divergence after the subtraction is exactly the
// solver's residual, so the two instruments check each other.
//
// Two solvers. Jacobi: each cell takes the value its neighbours ask for, all
// at once; cheap, but its slowest error mode falls by only about
// 1 − (π/2N)² an iteration, so on a grid N cells wide the large-scale part
// of the divergence stays. Multigrid-preconditioned conjugate gradients
// (MGPCG, as McAdams, Sifakis and Teran 2010): conjugate gradients on the
// pressure equation, each iteration preconditioned by one multigrid
// V-cycle. The V-cycle smooths with red–black Gauss–Seidel (red then black
// on the way down, black then red on the way up, so it is symmetric, as CG
// needs), sums the residual of each 2 × 2 block onto a grid half as fine,
// gives the correction back to all four children unchanged, and halves
// down to a grid of at most 200 cells, solved exactly by a dense inverse.
// A coarse face's weight is the mean of the fine faces it covers, so a thin
// wall stays a partial wall on every grid.
// A plain V-cycle of this kind (or with bilinear interpolation) stalls or
// even diverges beside thin drawn walls; inside CG it cannot, and the
// residual falls about thirtyfold an iteration.
// Tested in test/fluid.test.ts.

export const FLUID = 0;
export const SOLID = 1;
/** Outside the domain on an open side. */
export const OPEN = 2;

/** Multigrid: red–black sweeps before and after the coarse correction. */
export const MG_SWEEPS = 2;
/**
 * The coarsest grid has at most this many cells and is solved exactly, by a
 * dense inverse computed on the CPU when the obstacles change: on the GPU
 * that is one pass (a matrix–vector product, every cell in parallel), where
 * the levels below would cost two or three passes each, and a pass costs a
 * fixed 35–60 µs on an Apple M4 however small it is.
 */
export const COARSE_CELLS = 200;

export type Sides = { left: boolean; right: boolean; bottom: boolean; top: boolean };

/** The simulation's grid: its size, its solid cells (1), and which sides are open. */
export type Domain = { N: number; M: number; solid: Uint8Array; open: Sides };

/**
 * One grid of the pressure solver's hierarchy: face weights wx ((N+1) × M,
 * the face left of cell i) and wy (N × (M+1), the face below cell j), and
 * which cells are solved for.
 */
export type Level = { N: number; M: number; wx: Float64Array; wy: Float64Array; active: Uint8Array };

export type Velocity = { N: number; M: number; u: Float64Array; v: Float64Array };

export function cellType(d: Domain, i: number, j: number): number {
  if (i < 0) return d.open.left ? OPEN : SOLID;
  if (i >= d.N) return d.open.right ? OPEN : SOLID;
  if (j < 0) return d.open.bottom ? OPEN : SOLID;
  if (j >= d.M) return d.open.top ? OPEN : SOLID;
  return d.solid[j * d.N + i] ? SOLID : FLUID;
}

export const uAt = (N: number, i: number, j: number) => j * (N + 1) + i;
export const vAt = (N: number, i: number, j: number) => j * N + i;

/** A face's weight from the cells on its two sides. */
function weight(a: number, b: number): number {
  if (a === SOLID || b === SOLID) return 0;
  return a === OPEN || b === OPEN ? 2 : 1;
}

/** The finest level: face weights from the domain's cells and sides. */
export function fineLevel(d: Domain): Level {
  const { N, M } = d;
  const wx = new Float64Array((N + 1) * M);
  const wy = new Float64Array(N * (M + 1));
  for (let j = 0; j < M; j++)
    for (let i = 0; i <= N; i++) wx[uAt(N, i, j)] = weight(cellType(d, i - 1, j), cellType(d, i, j));
  for (let j = 0; j <= M; j++)
    for (let i = 0; i < N; i++) wy[vAt(N, i, j)] = weight(cellType(d, i, j - 1), cellType(d, i, j));
  const active = new Uint8Array(N * M);
  for (let c = 0; c < N * M; c++) active[c] = d.solid[c] ? 0 : 1;
  return { N, M, wx, wy, active };
}

/** A velocity face is fixed (by a wall, an obstacle or an inflow) where its weight is 0. */
export const uFixed = (L: Level, i: number, j: number) => L.wx[uAt(L.N, i, j)] === 0;
export const vFixed = (L: Level, i: number, j: number) => L.wy[vAt(L.N, i, j)] === 0;

/**
 * The next coarser level: half the cells each way, rounded up. A coarse face
 * takes the mean weight of the fine faces it covers (two, or one at an odd
 * edge); a coarse cell is solved for if any child is.
 */
export function coarser(L: Level): Level {
  const N = Math.ceil(L.N / 2);
  const M = Math.ceil(L.M / 2);
  const wx = new Float64Array((N + 1) * M);
  const wy = new Float64Array(N * (M + 1));
  for (let J = 0; J < M; J++)
    for (let I = 0; I <= N; I++) {
      const i = Math.min(2 * I, L.N);
      const rows = [2 * J, 2 * J + 1].filter((j) => j < L.M);
      wx[uAt(N, I, J)] = rows.reduce((s, j) => s + L.wx[uAt(L.N, i, j)], 0) / rows.length;
    }
  for (let J = 0; J <= M; J++)
    for (let I = 0; I < N; I++) {
      const j = Math.min(2 * J, L.M);
      const cols = [2 * I, 2 * I + 1].filter((i) => i < L.N);
      wy[vAt(N, I, J)] = cols.reduce((s, i) => s + L.wy[vAt(L.N, i, j)], 0) / cols.length;
    }
  const active = new Uint8Array(N * M);
  for (let J = 0; J < M; J++)
    for (let I = 0; I < N; I++)
      for (let b = 0; b < 2; b++)
        for (let a = 0; a < 2; a++) {
          const i = 2 * I + a;
          const j = 2 * J + b;
          if (i < L.N && j < L.M && L.active[j * L.N + i]) active[J * N + I] = 1;
        }
  return { N, M, wx, wy, active };
}

/** The sizes of the hierarchy: halve (rounding up) until the grid has at most COARSE_CELLS cells. */
export function levelSizes(N: number, M: number): [number, number][] {
  const sizes: [number, number][] = [[N, M]];
  while (N * M > COARSE_CELLS && sizes.length < 10) {
    N = Math.ceil(N / 2);
    M = Math.ceil(M / 2);
    sizes.push([N, M]);
  }
  return sizes;
}

export function buildLevels(d: Domain): Level[] {
  const levels = [fineLevel(d)];
  for (let k = 1; k < levelSizes(d.N, d.M).length; k++) levels.push(coarser(levels[k - 1]));
  return levels;
}

export function zeroVelocity(N: number, M: number): Velocity {
  return { N, M, u: new Float64Array((N + 1) * M), v: new Float64Array(N * (M + 1)) };
}

/** Each fluid cell's net outflow (the divergence times the cell size); zero elsewhere. */
export function divergence(L: Level, vel: Velocity): Float64Array {
  const { N, M } = L;
  const d = new Float64Array(N * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < N; i++) {
      if (!L.active[j * N + i]) continue;
      d[j * N + i] = vel.u[uAt(N, i + 1, j)] - vel.u[uAt(N, i, j)] + vel.v[vAt(N, i, j + 1)] - vel.v[vAt(N, i, j)];
    }
  return d;
}

/** Σ w·p over the cell's four faces (p is zero beyond the grid), and Σ w. */
function neighbours(L: Level, p: Float64Array, i: number, j: number): [number, number] {
  const { N, M } = L;
  const at = (a: number, b: number) => (a < 0 || b < 0 || a >= N || b >= M ? 0 : p[b * N + a]);
  const we = L.wx[uAt(N, i + 1, j)];
  const ww = L.wx[uAt(N, i, j)];
  const wn = L.wy[vAt(N, i, j + 1)];
  const ws = L.wy[vAt(N, i, j)];
  const sum = we * at(i + 1, j) + ww * at(i - 1, j) + wn * at(i, j + 1) + ws * at(i, j - 1);
  return [sum, we + ww + wn + ws];
}

/**
 * One relaxation pass, as the shader draws it: every cell reads the old
 * values. parity −1 is a Jacobi iteration; 0 or 1 updates only the cells
 * whose (i + j) has that parity (one colour of red–black Gauss–Seidel).
 */
export function relax(L: Level, p: Float64Array, rhs: Float64Array, parity: -1 | 0 | 1): Float64Array {
  const out = new Float64Array(p.length);
  for (let j = 0; j < L.M; j++)
    for (let i = 0; i < L.N; i++) {
      const c = j * L.N + i;
      if (!L.active[c]) continue;
      if (parity >= 0 && ((i + j) & 1) !== parity) {
        out[c] = p[c];
        continue;
      }
      const [sum, k] = neighbours(L, p, i, j);
      out[c] = k > 0 ? (sum - rhs[c]) / k : 0;
    }
  return out;
}

/** rhs − A p in active cells: what is left of the divergence. */
export function residual(L: Level, p: Float64Array, rhs: Float64Array): Float64Array {
  const r = new Float64Array(p.length);
  for (let j = 0; j < L.M; j++)
    for (let i = 0; i < L.N; i++) {
      const c = j * L.N + i;
      if (!L.active[c]) continue;
      const [sum, k] = neighbours(L, p, i, j);
      r[c] = rhs[c] - (sum - k * p[c]);
    }
  return r;
}

/**
 * The residual onto the coarser grid: the sum of each coarse cell's
 * children. (The coarse problem is written per cell twice the size: its
 * Laplacian times (2h)², four times the fine one's per-cell scale, so the
 * children's mean times four: their sum.)
 */
export function restrict(fine: Level, r: Float64Array, coarse: Level): Float64Array {
  const out = new Float64Array(coarse.N * coarse.M);
  for (let J = 0; J < coarse.M; J++)
    for (let I = 0; I < coarse.N; I++) {
      if (!coarse.active[J * coarse.N + I]) continue;
      let s = 0;
      for (let b = 0; b < 2; b++)
        for (let a = 0; a < 2; a++) {
          const i = 2 * I + a;
          const j = 2 * J + b;
          if (i < fine.N && j < fine.M) s += r[j * fine.N + i];
        }
      out[J * coarse.N + I] = s;
    }
  return out;
}

/** Adds the coarse correction to the fine pressure: each active fine cell takes its parent's value. */
export function prolongAdd(fine: Level, p: Float64Array, coarse: Level, e: Float64Array): void {
  for (let j = 0; j < fine.M; j++)
    for (let i = 0; i < fine.N; i++) {
      if (fine.active[j * fine.N + i]) p[j * fine.N + i] += e[(j >> 1) * coarse.N + (i >> 1)];
    }
}

/** Red–black Gauss–Seidel sweeps: red then black ("down"), or black then red ("up"). */
function sweeps(L: Level, p: Float64Array, rhs: Float64Array, n: number, down: boolean): Float64Array {
  const [a, b]: [0 | 1, 0 | 1] = down ? [0, 1] : [1, 0];
  for (let s = 0; s < n; s++) p = relax(L, relax(L, p, rhs, a), rhs, b);
  return p;
}

/**
 * The pseudo-inverse of −A on a (coarsest) level, n × n row-major with
 * n = N·M, zero in the rows and columns of cells that are not solved for.
 * −A is singular wherever a region of fluid touches no open side (a closed
 * box, or a pocket walled off): its pressure is free up to a constant. For
 * each such region, with u its normalised constant vector, (−A + uuᵀ) is
 * invertible and its inverse minus uuᵀ is the pseudo-inverse, which never
 * puts anything into the constant. (A small shift δI instead would multiply
 * any constant round-off by 1/δ, and conjugate gradients then blows up once
 * the residual reaches round-off.) Factorised by Cholesky, then one solve
 * per column.
 */
export function coarseInverse(L: Level): Float64Array {
  const n = L.N * L.M;
  const cells: number[] = [];
  for (let c = 0; c < n; c++) if (L.active[c]) cells.push(c);
  const m = cells.length;
  const index = new Map(cells.map((c, k) => [c, k]));
  const B = new Float64Array(m * m);
  const open = new Float64Array(m); // weight on faces with no solved cell beyond
  const links: number[][] = cells.map(() => []);
  for (const [k, c] of cells.entries()) {
    const i = c % L.N;
    const j = Math.floor(c / L.N);
    const faces: [number, number, number][] = [
      [L.wx[uAt(L.N, i + 1, j)], i + 1, j],
      [L.wx[uAt(L.N, i, j)], i - 1, j],
      [L.wy[vAt(L.N, i, j + 1)], i, j + 1],
      [L.wy[vAt(L.N, i, j)], i, j - 1],
    ];
    let diag = 0;
    for (const [w, a, b] of faces) {
      diag += w;
      const other = a >= 0 && b >= 0 && a < L.N && b < L.M ? index.get(b * L.N + a) : undefined;
      if (other !== undefined) {
        B[k * m + other] -= w;
        if (w > 0) links[k].push(other);
      } else open[k] += w;
    }
    B[k * m + k] = diag;
  }
  // Regions of solved cells joined by open faces; the closed ones get uuᵀ added.
  const region = new Int32Array(m).fill(-1);
  const closedRegions: number[][] = [];
  for (let start = 0; start < m; start++) {
    if (region[start] >= 0) continue;
    const members = [start];
    region[start] = start;
    for (let q = 0; q < members.length; q++)
      for (const o of links[members[q]])
        if (region[o] < 0) {
          region[o] = start;
          members.push(o);
        }
    if (members.every((k) => open[k] === 0)) closedRegions.push(members);
  }
  for (const members of closedRegions)
    for (const a of members) for (const b of members) B[a * m + b] += 1 / members.length;
  // Cholesky: B = R Rᵀ, R lower triangular, in place.
  for (let a = 0; a < m; a++) {
    for (let b = 0; b <= a; b++) {
      let sum = B[a * m + b];
      for (let k = 0; k < b; k++) sum -= B[a * m + k] * B[b * m + k];
      B[a * m + b] = a === b ? Math.sqrt(Math.max(sum, 1e-300)) : sum / B[b * m + b];
    }
  }
  const inv = new Float64Array(n * n);
  const y = new Float64Array(m);
  for (let col = 0; col < m; col++) {
    // Solve R y = e_col, then Rᵀ x = y.
    for (let a = 0; a < m; a++) {
      let sum = a === col ? 1 : 0;
      for (let k = 0; k < a; k++) sum -= B[a * m + k] * y[k];
      y[a] = sum / B[a * m + a];
    }
    for (let a = m - 1; a >= 0; a--) {
      let sum = y[a];
      for (let k = a + 1; k < m; k++) sum -= B[k * m + a] * y[k];
      y[a] = sum / B[a * m + a];
    }
    for (let a = 0; a < m; a++) inv[cells[a] * n + cells[col]] = y[a];
  }
  for (const members of closedRegions)
    for (const a of members) for (const b of members) inv[cells[a] * n + cells[b]] -= 1 / members.length;
  return inv;
}

const inverses = new WeakMap<Level, Float64Array>();

/** The coarsest grid's solve: e = −(−A)⁺ rhs, as the one-pass shader computes it. */
export function coarseSolve(L: Level, rhs: Float64Array): Float64Array {
  let inv = inverses.get(L);
  if (!inv) inverses.set(L, (inv = coarseInverse(L)));
  const n = L.N * L.M;
  const e = new Float64Array(n);
  for (let a = 0; a < n; a++) {
    let sum = 0;
    for (let b = 0; b < n; b++) sum += inv[a * n + b] * rhs[b];
    e[a] = -sum;
  }
  return e;
}

/**
 * One V-cycle from level k down to the coarsest and back, from a zero
 * guess: an approximate solution e of A e = rhs. Symmetric in rhs, as a
 * preconditioner for conjugate gradients must be.
 */
export function vcycle(levels: Level[], k: number, rhs: Float64Array): Float64Array {
  const L = levels[k];
  let p: Float64Array = new Float64Array(L.N * L.M);
  if (k === levels.length - 1) return coarseSolve(L, rhs);
  p = sweeps(L, p, rhs, MG_SWEEPS, true);
  const coarse = levels[k + 1];
  const e = vcycle(levels, k + 1, restrict(L, residual(L, p, rhs), coarse));
  prolongAdd(L, p, coarse, e);
  return sweeps(L, p, rhs, MG_SWEEPS, false);
}

/** Subtracts w times the pressure's difference across every face (zero beyond the grid). */
export function subtractGradient(L: Level, vel: Velocity, p: Float64Array): void {
  const { N, M } = L;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= N || j >= M ? 0 : p[j * N + i]);
  for (let j = 0; j < M; j++)
    for (let i = 0; i <= N; i++) vel.u[uAt(N, i, j)] -= L.wx[uAt(N, i, j)] * (at(i, j) - at(i - 1, j));
  for (let j = 0; j <= M; j++)
    for (let i = 0; i < N; i++) vel.v[vAt(N, i, j)] -= L.wy[vAt(N, i, j)] * (at(i, j) - at(i, j - 1));
}

export function maxAbs(a: Float64Array): number {
  let m = 0;
  for (const x of a) m = Math.max(m, Math.abs(x));
  return m;
}

export type SolveOptions = { solver: "jacobi" | "multigrid"; iterations: number };

const dot = (a: Float64Array, b: Float64Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

/** α = num / den, or 0 when den is 0 (nothing left to solve): what the shader does too. */
export const safeRatio = (num: number, den: number) => (den !== 0 && Number.isFinite(num / den) ? num / den : 0);

/**
 * Conjugate gradients on A p = rhs, preconditioned by one V-cycle, from p
 * (changed in place). A is negative semi-definite here; CG's steps come out
 * the same as for −A. Returns the largest |residual| after each iteration.
 */
export function mgpcg(levels: Level[], p: Float64Array, rhs: Float64Array, iterations: number): number[] {
  const L = levels[0];
  const r = residual(L, p, rhs);
  let z = vcycle(levels, 0, r);
  const d = Float64Array.from(z);
  let rz = dot(r, z);
  const history: number[] = [];
  for (let k = 0; k < iterations; k++) {
    const q = new Float64Array(d.length).fill(0);
    // q = A d: the residual of d against a zero right-hand side, negated.
    const ad = residual(L, d, q);
    for (let c = 0; c < q.length; c++) q[c] = -ad[c];
    const alpha = safeRatio(rz, dot(d, q));
    for (let c = 0; c < p.length; c++) {
      p[c] += alpha * d[c];
      r[c] -= alpha * q[c];
    }
    history.push(maxAbs(r));
    z = vcycle(levels, 0, r);
    const next = dot(r, z);
    const beta = safeRatio(next, rz);
    rz = next;
    for (let c = 0; c < d.length; c++) d[c] = z[c] + beta * d[c];
  }
  return history;
}

/**
 * Projects the velocity in place, starting the pressure from `p0` (the last
 * step's, a warm start) or zero. Returns the pressure, the largest |residual|
 * before and after each iteration, and the largest |divergence| before and
 * after (measured again from the velocity).
 */
export function project(
  levels: Level[],
  vel: Velocity,
  options: SolveOptions,
  p0?: Float64Array,
): { p: Float64Array; history: number[]; before: number; after: number } {
  const L = levels[0];
  const rhs = divergence(L, vel);
  let p: Float64Array = p0 ? Float64Array.from(p0) : new Float64Array(L.N * L.M);
  const history = [maxAbs(residual(L, p, rhs))];
  if (options.solver === "jacobi") {
    for (let k = 0; k < options.iterations; k++) {
      p = relax(L, p, rhs, -1);
      history.push(maxAbs(residual(L, p, rhs)));
    }
  } else history.push(...mgpcg(levels, p, rhs, options.iterations));
  subtractGradient(L, vel, p);
  return { p, history, before: maxAbs(rhs), after: maxAbs(divergence(L, vel)) };
}

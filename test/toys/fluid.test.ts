// The fluid toy's pure parts: the CPU reference of the projection (the same
// algorithm as the shaders), the splat and obstacle rasterisers, and the
// controls' mapping to physical values. Deterministic: seeded noise only.

import { describe, expect, it } from "vitest";
import { inside, maskBytes, paint, rasterize, type Shape } from "@/toys/fluid/obstacles";
import {
  PCG_STEPS,
  JACOBI_STEPS,
  buoyancyOf,
  decayPerStep,
  gridSize,
  initialLevel,
  inkHalfLife,
  sci,
  sliderOfViscosity,
  stepChoice,
  viscosityOf,
} from "@/toys/fluid/params";
import {
  buildLevels,
  coarseInverse,
  coarser,
  divergence,
  fineLevel,
  levelSizes,
  maxAbs,
  project,
  relax,
  residual,
  safeRatio,
  subtractGradient,
  uAt,
  uFixed,
  vAt,
  vFixed,
  zeroVelocity,
  type Domain,
  type Level,
  type Velocity,
} from "@/toys/fluid/reference";
import { dropSplat, gaussian, strokeSplats } from "@/toys/fluid/splat";
import { SCENES } from "@/toys/fluid/scenes";

/** A small seeded generator (mulberry32), so every run sees the same field. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const closed = { left: false, right: false, bottom: false, top: false };

function domain(N: number, M: number, shapes: Shape[] = [], open = closed): Domain {
  return { N, M, solid: rasterize(shapes, N, M, 1 / M).cells, open };
}

/** Random velocities on the free faces, zero on the fixed ones. */
function randomVelocity(L: Level, seed: number): Velocity {
  const r = rng(seed);
  const vel = zeroVelocity(L.N, L.M);
  for (let j = 0; j < L.M; j++) for (let i = 0; i <= L.N; i++) if (!uFixed(L, i, j)) vel.u[uAt(L.N, i, j)] = r() * 2 - 1;
  for (let j = 0; j <= L.M; j++) for (let i = 0; i < L.N; i++) if (!vFixed(L, i, j)) vel.v[vAt(L.N, i, j)] = r() * 2 - 1;
  return vel;
}

const cylinder: Shape = { kind: "disc", x: 0.45, y: 0.5, r: 0.12, solid: true };

describe("fluid: projection on a MAC grid (CPU reference)", () => {
  const thin: Shape = { kind: "segment", ax: 0.9, ay: 0.15, bx: 1.1, by: 0.8, r: 0.006, solid: true };
  const open = { left: false, right: true, bottom: false, top: false };

  it("makes a random field divergence-free to round-off with enough MGPCG iterations", () => {
    const levels = buildLevels(domain(64, 40, [cylinder, thin]));
    const vel = randomVelocity(levels[0], 1);
    const { before, after } = project(levels, vel, { solver: "multigrid", iterations: 14 });
    expect(before).toBeGreaterThan(1);
    expect(after / before).toBeLessThan(1e-10);
  });

  it("leaves exactly the solver's residual as the divergence after projection", () => {
    // On a MAC grid div(u − ∇p) = div u − A p: the two instruments must agree.
    const levels = buildLevels(domain(40, 24, [cylinder], open));
    const vel = randomVelocity(levels[0], 2);
    const rhs = divergence(levels[0], vel);
    const { p } = project(levels, vel, { solver: "jacobi", iterations: 7 });
    const r = residual(levels[0], p, rhs);
    const d = divergence(levels[0], vel);
    for (let c = 0; c < d.length; c++) expect(d[c]).toBeCloseTo(r[c], 12);
  });

  it("removes far more divergence with one MGPCG iteration than with forty Jacobi iterations", () => {
    const levels = buildLevels(domain(64, 40, [cylinder]));
    const jacobi = project(levels, randomVelocity(levels[0], 3), { solver: "jacobi", iterations: 40 });
    const mg = project(levels, randomVelocity(levels[0], 3), { solver: "multigrid", iterations: 1 });
    expect(mg.after / mg.before).toBeLessThan(0.05);
    expect(jacobi.after / jacobi.before).toBeGreaterThan(5 * (mg.after / mg.before));
    // Jacobi takes off the rough part quickly and then stalls on the smooth part.
    const late = jacobi.history.slice(-11);
    expect(late[10] / late[0]).toBeGreaterThan(0.6);
  });

  it("keeps converging beside a thin drawn wall, with an open side, at the real grid size", () => {
    for (const [N, M] of [
      [256, 160],
      [154, 192],
    ]) {
      const levels = buildLevels(domain(N, M, [cylinder, thin], open));
      const { history } = project(levels, randomVelocity(levels[0], 4), { solver: "multigrid", iterations: 6 });
      expect(history[6] / history[0], `${N}×${M}`).toBeLessThan(3e-4);
    }
  });

  it("converges slowly with Jacobi, as its slowest mode predicts", () => {
    // Jacobi's smoothest error mode on an N-cell box decays by about
    // cos²(π/2N) an iteration (a little slower here: cells by a wall divide
    // by fewer neighbours): on 32 cells about 0.998.
    const levels = buildLevels(domain(32, 32));
    const { history } = project(levels, randomVelocity(levels[0], 5), { solver: "jacobi", iterations: 600 });
    const rate = (history[600] / history[400]) ** (1 / 200);
    expect(rate).toBeGreaterThan(Math.cos(Math.PI / 64) ** 2 - 0.0005);
    expect(rate).toBeLessThan(1);
  });

  it("lets flow out through an open side: an inflow on the left leaves on the right", () => {
    const d = domain(16, 8, [], open);
    const levels = buildLevels(d);
    const vel = zeroVelocity(16, 8);
    // An inflow on the left wall: fixed faces set to 1.
    for (let j = 0; j < 8; j++) vel.u[uAt(16, 0, j)] = 1;
    const { after } = project(levels, vel, { solver: "multigrid", iterations: 12 });
    expect(after).toBeLessThan(1e-9);
    for (let j = 0; j < 8; j++) expect(vel.u[uAt(16, 16, j)]).toBeCloseTo(1, 6);
  });

  it("never changes a fixed face", () => {
    const levels = buildLevels(domain(24, 16, [cylinder]));
    const L = levels[0];
    const vel = randomVelocity(L, 6);
    vel.u[uAt(24, 0, 3)] = 0.7; // a fixed face with an inflow value
    const p = new Float64Array(24 * 16).map((_, k) => Math.sin(k));
    const u = Float64Array.from(vel.u);
    subtractGradient(L, vel, p);
    for (let j = 0; j < 16; j++)
      for (let i = 0; i <= 24; i++) if (uFixed(L, i, j)) expect(vel.u[uAt(24, i, j)]).toBe(u[uAt(24, i, j)]);
  });

  it("updates only one colour per red–black pass", () => {
    const L = buildLevels(domain(8, 8))[0];
    const p = new Float64Array(64).fill(3);
    const rhs = new Float64Array(64).fill(1);
    const out = relax(L, p, rhs, 0);
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        if ((i + j) & 1) expect(out[j * 8 + i]).toBe(3);
        else expect(out[j * 8 + i]).not.toBe(3);
      }
  });

  it("weights an open side's faces 2 and a coarse face by the mean of the fine faces it covers", () => {
    const fine = fineLevel(domain(4, 2, [], open));
    expect(fine.wx[uAt(4, 4, 0)]).toBe(2);
    expect(fine.wx[uAt(4, 0, 0)]).toBe(0);
    expect(fine.wx[uAt(4, 2, 1)]).toBe(1);
    // A wall across one of the two fine faces a coarse face covers.
    fine.wx[uAt(4, 2, 1)] = 0;
    const c = coarser(fine);
    expect([c.N, c.M]).toEqual([2, 1]);
    expect(c.wx[uAt(2, 1, 0)]).toBe(0.5);
    expect(c.wx[uAt(2, 2, 0)]).toBe(2);
  });

  it("halves the grid until the coarsest has at most 200 cells", () => {
    expect(levelSizes(256, 160).map(([n, m]) => `${n}×${m}`)).toEqual(["256×160", "128×80", "64×40", "32×20", "16×10"]);
    expect(levelSizes(206, 256).at(-1)).toEqual([7, 8]);
    expect(levelSizes(384, 240).at(-1)).toEqual([12, 8]);
  });

  it("inverts the coarsest grid's operator exactly, up to the constant in a closed box", () => {
    for (const sides of [open, closed]) {
      const L = buildLevels(domain(64, 40, [cylinder], sides)).at(-1)!;
      const n = L.N * L.M;
      const inv = coarseInverse(L);
      const solved = Array.from(L.active).reduce((a, b) => a + b, 0);
      // −A times each column of the pseudo-inverse: the identity, minus the
      // projection onto the constant where the region is closed.
      for (let col = 0; col < n; col += 7) {
        if (!L.active[col]) continue;
        const x = new Float64Array(n);
        for (let a = 0; a < n; a++) x[a] = inv[a * n + col];
        const minusAx = residual(L, x, new Float64Array(n));
        const shift = sides === closed ? 1 / solved : 0;
        for (let a = 0; a < n; a++) if (L.active[a]) expect(minusAx[a]).toBeCloseTo((a === col ? 1 : 0) - shift, 9);
        if (sides === closed) expect(x.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
      }
    }
  });

  it("survives a step with nothing to solve: no NaN when the divergence is zero", () => {
    const levels = buildLevels(domain(16, 16));
    const vel = zeroVelocity(16, 16);
    const { p, after } = project(levels, vel, { solver: "multigrid", iterations: 3 });
    expect(after).toBe(0);
    expect(p.every((x) => x === 0)).toBe(true);
    expect(safeRatio(0, 0)).toBe(0);
    expect(maxAbs(new Float64Array([1, -3]))).toBe(3);
  });
});

describe("fluid: obstacle rasteriser", () => {
  it("fills the cells whose centres are inside a disc, and about its area", () => {
    const M = 100;
    const mask = rasterize([{ kind: "disc", x: 0.5, y: 0.5, r: 0.2, solid: true }], 100, M, 1 / M);
    const count = mask.cells.reduce((a, b) => a + b, 0);
    expect(count / (M * M)).toBeCloseTo(Math.PI * 0.04, 2);
    expect(mask.cells[50 * 100 + 50]).toBe(1);
    expect(mask.cells[0]).toBe(0);
  });

  it("erases with a clear shape painted over a solid one, and reports the rows it changed", () => {
    const mask = rasterize([{ kind: "rect", x0: 0, y0: 0, x1: 1, y1: 1, solid: true }], 10, 10, 0.1);
    const rows = paint(mask, { kind: "segment", ax: 0.05, ay: 0.55, bx: 0.95, by: 0.55, r: 0.04, solid: false }, 0.1);
    expect(rows).toEqual([5, 5]);
    expect(Array.from(mask.cells.slice(50, 60))).toEqual(new Array(10).fill(0));
    expect(mask.cells[40]).toBe(1);
    expect(paint(mask, { kind: "disc", x: 0.55, y: 0.55, r: 0.01, solid: false }, 0.1)).toBeNull();
  });

  it("measures a rounded segment's distance to its nearest point", () => {
    const s: Shape = { kind: "segment", ax: 0, ay: 0, bx: 1, by: 0, r: 0.1, solid: true };
    expect(inside(s, 0.5, 0.09)).toBe(true);
    expect(inside(s, 0.5, 0.11)).toBe(false);
    expect(inside(s, 1.07, 0.07)).toBe(true);
    expect(inside(s, 1.08, 0.08)).toBe(false);
  });

  it("writes the mask bottom row first, 255 where solid", () => {
    const bytes = maskBytes({ N: 2, M: 2, cells: new Uint8Array([1, 0, 0, 1]) });
    expect(Array.from(bytes)).toEqual([255, 0, 0, 255]);
  });
});

describe("fluid: splats", () => {
  const options = { radius: 0.02, maxSpeed: 3, ink: [1, 0, 0, 0] as [number, number, number, number] };

  it("spaces a stroke's splats at most half a radius apart", () => {
    const splats = strokeSplats({ x: 0, y: 0, t: 0 }, { x: 0.1, y: 0, t: 0.05 }, options);
    expect(splats.length).toBe(10);
    expect(splats.at(-1)!.x).toBeCloseTo(0.1, 12);
    expect(splats[0].vx).toBeCloseTo(2, 12);
  });

  it("lays the same ink for a stroke however often the pointer reports", () => {
    const total = (steps: number) => {
      let sum = 0;
      for (let k = 0; k < steps; k++) {
        const a = { x: (0.2 * k) / steps, y: 0, t: (0.1 * k) / steps };
        const b = { x: (0.2 * (k + 1)) / steps, y: 0, t: (0.1 * (k + 1)) / steps };
        for (const s of strokeSplats(a, b, options)) sum += s.ink[0];
      }
      return sum;
    };
    expect(total(3)).toBeCloseTo(total(40), 9);
  });

  it("clamps the velocity a fast flick gives the flow", () => {
    const [s] = strokeSplats({ x: 0, y: 0, t: 0 }, { x: 0, y: 0.03, t: 0.001 }, options);
    expect(Math.hypot(s.vx, s.vy)).toBeCloseTo(3, 9);
  });

  it("ignores a move shorter than a hundredth of the radius", () => {
    expect(strokeSplats({ x: 0, y: 0, t: 0 }, { x: 0.0001, y: 0, t: 0.01 }, options)).toEqual([]);
  });

  it("integrates the Gaussian to π r² over a grid", () => {
    const r = 5;
    let sum = 0;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) sum += gaussian(i * i + j * j, r);
    expect(sum).toBeCloseTo(Math.PI * r * r, 6);
    expect(dropSplat(0, 0, 1, [1, 0, 0, 0]).pull).toBe(0);
  });
});

describe("fluid: controls and their physical values", () => {
  it("maps viscosity on a log scale with zero at the foot, and back", () => {
    expect(viscosityOf(0)).toBe(0);
    expect(viscosityOf(1)).toBeCloseTo(1e-2, 12);
    expect(viscosityOf(0.5)).toBeCloseTo(1e-4, 12);
    for (const s of [0.1, 0.37, 0.8]) expect(sliderOfViscosity(viscosityOf(s))).toBeCloseTo(s, 12);
  });

  it("turns the ink's half-life into a per-step factor that halves it on time", () => {
    expect(inkHalfLife(0)).toBe(Infinity);
    expect(decayPerStep(Infinity)).toBe(1);
    const k = decayPerStep(inkHalfLife(1), 1 / 60);
    expect(k ** (60 * inkHalfLife(1))).toBeCloseTo(0.5, 9);
  });

  it("sizes the grid to the frame's shape with square cells", () => {
    expect(gridSize("high", 1.6)).toEqual([256, 160]);
    expect(gridSize("medium", 0.8)).toEqual([154, 192]);
    expect(gridSize("low", 1)).toEqual([128, 128]);
  });

  it("starts phones and software renderers lower", () => {
    expect(initialLevel({ coarsePointer: false, renderer: "Apple M4", maxTexture: 16384 })).toBe("high");
    expect(initialLevel({ coarsePointer: true, renderer: "Apple GPU", maxTexture: 16384 })).toBe("medium");
    expect(initialLevel({ coarsePointer: false, renderer: "SwiftShader", maxTexture: 8192 })).toBe("low");
  });

  it("steps through the solver's choices and stops at the ends", () => {
    expect(stepChoice(JACOBI_STEPS, 40, 1)).toBe(80);
    expect(stepChoice(JACOBI_STEPS, 320, 1)).toBe(320);
    expect(stepChoice(PCG_STEPS, 1, -1)).toBe(1);
    expect(buoyancyOf(2)).toBe(buoyancyOf(1));
  });

  it("prints numbers for the instruments", () => {
    expect(sci(3.2e-5)).toBe("3.2 × 10⁻⁵");
    expect(sci(0.032)).toBe("0.032");
    expect(sci(9.96e-7)).toBe("1.0 × 10⁻⁶");
    expect(sci(null)).toBe("—");
    expect(sci(-2e6)).toBe("−2.0 × 10⁶");
  });
});

describe("fluid: scenes", () => {
  it("keeps every scene's domain solvable: an inflow needs an open side", () => {
    for (const scene of Object.values(SCENES)) {
      if (scene.bounds.inflow) expect(scene.bounds.open.right, scene.name).toBe(true);
    }
  });

  it("builds each scene's first ink on its grid, finite and non-negative", () => {
    for (const scene of Object.values(SCENES)) {
      const dye = scene.ink(64, 40, 1.6);
      expect(dye.length).toBe(64 * 40 * 4);
      for (const x of dye) {
        expect(Number.isFinite(x)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

// The toy's settings and how its controls map to physical values: grid sizes
// for each quality level, the sliders' curves (viscosity, ink fade,
// vorticity confinement, buoyancy), the solver's choices, and the number
// formats the instruments print. Pure: no DOM, no GL. Tested in
// test/fluid.test.ts.

export type SceneName = "drop" | "street" | "jet" | "plumes" | "bath";
export type View = "ink" | "flow" | "pressure" | "vorticity" | "divergence";
export type Advection = "sl" | "maccormack" | "bfecc";
export type Solver = "jacobi" | "multigrid";
export type Tool = "stir" | "wall" | "erase";
/** The ink a stroke lays: sumi, Prussian blue, vermilion, or clear water (stir only). */
export type Ink = 0 | 1 | 2 | 3;
export type Quality = "auto" | "low" | "medium" | "high" | "ultra";
export type Level = Exclude<Quality, "auto">;

export type Settings = {
  scene: SceneName;
  view: View;
  advection: Advection;
  solver: Solver;
  /** Jacobi iterations a step. */
  iterations: number;
  /** Multigrid-preconditioned CG iterations a step. */
  pcg: number;
  vorticity: boolean;
  /** Slider positions, 0 to 1. */
  confinement: number;
  viscosity: number;
  fade: number;
  buoyancy: number;
  smoke: boolean;
  tool: Tool;
  ink: Ink;
  quality: Quality;
  running: boolean;
};

export const INITIAL: Settings = {
  scene: "drop",
  view: "ink",
  advection: "maccormack",
  solver: "multigrid",
  iterations: 40,
  pcg: 2,
  vorticity: true,
  confinement: 0.25,
  viscosity: 0,
  fade: 0,
  buoyancy: 0.5,
  smoke: false,
  tool: "stir",
  ink: 0,
  quality: "auto",
  running: true,
};

export const JACOBI_STEPS = [10, 20, 40, 80, 160, 320];
export const PCG_STEPS = [1, 2, 3, 4, 6, 8];

/** The Jacobi iterations after which the residual is measured (at most 11: the results row's slots). */
export function jacobiCheckpoints(n: number): number[] {
  const marks = [0, 1, 2, 5, 10, 20, 40, 80, 160, 320].filter((k) => k < n);
  return [...marks, n].slice(-11);
}

/** Moves through a list of choices by one, staying at its ends. */
export function stepChoice(list: number[], value: number, by: -1 | 1): number {
  const i = list.indexOf(value);
  const at = i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + by));
  return list[at];
}

/** The fixed simulation step: 60 a second of simulated time, whatever the screen's rate. */
export const DT = 1 / 60;

/** Cells along the grid's long side at each quality level. */
export const LONG_SIDE: Record<Level, number> = { low: 128, medium: 192, high: 256, ultra: 384 };
export const LEVELS: Level[] = ["low", "medium", "high", "ultra"];
/** Dye cells per simulation cell, along each axis. */
export const DYE_SCALE = 2;

/**
 * The grid for a frame of this shape (width / height): the long side gets
 * the level's cells, the short side as many as keep cells square.
 */
export function gridSize(level: Level, aspect: number): [number, number] {
  const long = LONG_SIDE[level];
  if (aspect >= 1) return [long, Math.max(8, Math.round(long / aspect))];
  return [Math.max(8, Math.round(long * aspect)), long];
}

/**
 * The domain is one unit tall; a cell is 1 / rows units. Viscosity, speeds
 * and the obstacles are in these units, so they mean the same at any grid.
 */
export function cellSize(rows: number): number {
  return 1 / rows;
}

/** Kinematic viscosity ν in units²/s: 0 at the slider's foot, then 10⁻⁶ to 10⁻² on a log scale. */
export function viscosityOf(s: number): number {
  if (s <= 0) return 0;
  return 10 ** (-6 + 4 * Math.min(1, s));
}

/** The slider position for a viscosity (the inverse of viscosityOf). */
export function sliderOfViscosity(nu: number): number {
  if (nu <= 0) return 0;
  return Math.max(0, Math.min(1, (Math.log10(nu) + 6) / 4));
}

/** The ink's half-life in seconds: none (Infinity) at the slider's foot, then 100 s down to 3 s. */
export function inkHalfLife(s: number): number {
  if (s <= 0) return Infinity;
  return 10 ** (2 - 1.5 * Math.min(1, s));
}

/** The factor a step multiplies by, for a half-life. */
export function decayPerStep(halfLife: number, dt = DT): number {
  return halfLife === Infinity ? 1 : 0.5 ** (dt / halfLife);
}

/** Vorticity confinement's ε (dimensionless; the force is ε·h·(N × ω)). */
export function confinementOf(s: number): number {
  return 0.8 * Math.max(0, Math.min(1, s));
}

/** Buoyancy β: upward acceleration per unit temperature, units/s². */
export function buoyancyOf(s: number): number {
  return 3 * Math.max(0, Math.min(1, s));
}

/**
 * The quality to start at when the visitor leaves it on Auto: a phone or a
 * tablet, a software renderer or a small texture limit start low; the
 * rest start high, and the governor steps down if frames run long.
 */
export function initialLevel(device: { coarsePointer: boolean; renderer: string; maxTexture: number }): Level {
  if (/swiftshader|llvmpipe|software/i.test(device.renderer)) return "low";
  if (device.maxTexture < 4096) return "low";
  if (device.coarsePointer || /mali|adreno|powervr|apple gpu/i.test(device.renderer)) return "medium";
  return "high";
}

const SUPERSCRIPT: Record<string, string> = {
  "-": "⁻",
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

/** A number in scientific notation for the instruments: "3.2 × 10⁻⁵"; "—" for none. */
export function sci(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  if (x === 0) return "0";
  const sign = x < 0 ? "−" : "";
  let e = Math.floor(Math.log10(Math.abs(x)));
  let m = Math.abs(x) / 10 ** e;
  if (Number(m.toFixed(digits)) >= 10) {
    m /= 10;
    e += 1;
  }
  if (e >= -2 && e <= 3) return sign + Math.abs(x).toFixed(Math.max(0, digits - e));
  const exp = String(e)
    .split("")
    .map((c) => SUPERSCRIPT[c])
    .join("");
  return `${sign}${m.toFixed(digits)} × 10${exp}`;
}

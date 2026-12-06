// The settings the panel shows for each stage (label, range, step, how to
// print the value), what each stage does in one line, and how a world's seed
// and changed settings go into the address (#seed=kestrel&shape.land=0.5), so
// a world can be shared by its link.

import { DEFAULTS, DEFAULT_SEED, type Params } from "./core/pipeline";

export type Slider = {
  /** A path into Params: "shape.land", "hydraulic.droplets.erode". */
  path: string;
  label: string;
  min: number;
  max: number;
  step: number;
  show: (v: number) => string;
  /** Shown only for this hydraulic model. */
  model?: "droplets" | "stream";
};

export type Choice = { path: string; label: string; options: { value: string; label: string }[] };

const fixed = (d: number, unit = "") => (v: number) => `${v.toFixed(d)}${unit}`;
const thousands = (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v));

export const STAGE_NOTES: string[] = [
  "Gradient noise summed over octaves, each finer and fainter than the last; the warp bends it.",
  "A mask raises the middle and sinks the edges; the sea level is set by the share of land.",
  "Water carves the valleys and lays the sediment down where it slows.",
  "Loose rock slides off slopes steeper than its angle of repose.",
  "Flow accumulates into rivers, pits fill into lakes, and moisture spreads from the water.",
  "Temperature from latitude and height, precipitation from moisture, a biome from both.",
  "Trees, bushes and rocks on Poisson-disc points, kept by biome and slope; grass near the eye.",
];

export const CHOICES: Choice[][] = [
  [
    {
      path: "base.kind",
      label: "Noise",
      options: [
        { value: "fbm", label: "fBm" },
        { value: "ridged", label: "Ridged" },
        { value: "billow", label: "Billow" },
      ],
    },
  ],
  [],
  [
    {
      path: "hydraulic.model",
      label: "Model",
      options: [
        { value: "droplets", label: "Droplets" },
        { value: "stream", label: "Stream power" },
      ],
    },
  ],
  [],
  [],
  [],
  [],
];

export const SLIDERS: Slider[][] = [
  [
    { path: "base.octaves", label: "Octaves", min: 1, max: 10, step: 1, show: String },
    { path: "base.frequency", label: "Frequency", min: 1, max: 6, step: 0.1, show: fixed(1) },
    { path: "base.gain", label: "Gain", min: 0.25, max: 0.7, step: 0.01, show: fixed(2) },
    { path: "base.lacunarity", label: "Lacunarity", min: 1.6, max: 2.6, step: 0.01, show: fixed(2) },
    { path: "base.warp", label: "Warp", min: 0, max: 0.25, step: 0.005, show: fixed(3) },
  ],
  [
    { path: "shape.land", label: "Land", min: 0.15, max: 0.7, step: 0.01, show: (v) => `${Math.round(v * 100)}%` },
    { path: "shape.radius", label: "Radius", min: 0.5, max: 1.1, step: 0.01, show: fixed(2) },
    { path: "shape.coast", label: "Coast", min: 0, max: 0.7, step: 0.01, show: fixed(2) },
    { path: "shape.peak", label: "Peak", min: 300, max: 2400, step: 10, show: (v) => `${v} m` },
    { path: "shape.exponent", label: "Exponent", min: 0.8, max: 3, step: 0.05, show: fixed(2) },
  ],
  [
    { path: "hydraulic.droplets.droplets", label: "Droplets", min: 0, max: 400_000, step: 10_000, show: thousands, model: "droplets" },
    { path: "hydraulic.droplets.erode", label: "Erode", min: 0.01, max: 0.5, step: 0.01, show: fixed(2), model: "droplets" },
    { path: "hydraulic.droplets.deposit", label: "Deposit", min: 0.01, max: 0.5, step: 0.01, show: fixed(2), model: "droplets" },
    { path: "hydraulic.droplets.capacity", label: "Capacity", min: 0.1, max: 2, step: 0.05, show: fixed(2), model: "droplets" },
    { path: "hydraulic.droplets.inertia", label: "Inertia", min: 0, max: 0.6, step: 0.01, show: fixed(2), model: "droplets" },
    { path: "hydraulic.droplets.radius", label: "Brush", min: 1, max: 6, step: 0.5, show: fixed(1, " cells"), model: "droplets" },
    { path: "hydraulic.stream.k", label: "K", min: 0.001, max: 0.06, step: 0.001, show: fixed(3), model: "stream" },
    { path: "hydraulic.stream.m", label: "m", min: 0.3, max: 0.6, step: 0.01, show: fixed(2), model: "stream" },
    { path: "hydraulic.stream.diffusion", label: "Diffusion", min: 0, max: 30, step: 0.5, show: (v) => `${v} m²`, model: "stream" },
    { path: "hydraulic.stream.steps", label: "Steps", min: 0, max: 60, step: 1, show: String, model: "stream" },
  ],
  [
    { path: "thermal.talus", label: "Talus", min: 15, max: 60, step: 1, show: (v) => `${v}°` },
    { path: "thermal.iterations", label: "Passes", min: 0, max: 150, step: 1, show: String },
  ],
  [
    { path: "water.riverCells", label: "Rivers", min: 100, max: 6000, step: 50, show: (v) => `${thousands(v)} cells` },
    { path: "water.reach", label: "Reach", min: 150, max: 3000, step: 50, show: (v) => `${v} m` },
  ],
  [
    { path: "climate.south", label: "South", min: -5, max: 32, step: 0.5, show: fixed(1, " °C") },
    { path: "climate.spread", label: "N–S drop", min: 0, max: 30, step: 0.5, show: fixed(1, " °C") },
    { path: "climate.lapse", label: "Lapse", min: 2, max: 12, step: 0.1, show: fixed(1, " °C/km") },
    { path: "climate.rain", label: "Rain", min: 50, max: 500, step: 10, show: (v) => `${v} cm` },
  ],
  [
    { path: "scatter.spacing", label: "Spacing", min: 8, max: 40, step: 1, show: (v) => `${v} m` },
    { path: "scatter.density", label: "Density", min: 0, max: 2, step: 0.05, show: fixed(2) },
  ],
];

/** The stage a settings path belongs to. */
export function stageOf(path: string): number {
  const head = path.split(".")[0];
  return ["base", "shape", "hydraulic", "thermal", "water", "climate", "scatter"].indexOf(head);
}

export function getPath(params: Params, path: string): number | string {
  let v: unknown = params;
  for (const k of path.split(".")) v = (v as Record<string, unknown>)[k];
  return v as number | string;
}

export function setPath(params: Params, path: string, value: number | string): Params {
  const next = structuredClone(params);
  const keys = path.split(".");
  let o = next as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[keys[keys.length - 1]] = value;
  return next;
}

const ALL_PATHS = [...SLIDERS.flat().map((s) => s.path), ...CHOICES.flat().map((c) => c.path)];

/** The address's hash for a seed and its settings: only the settings that differ from the defaults. */
export function toHash(seed: string, params: Params): string {
  const parts = [`seed=${encodeURIComponent(seed)}`];
  for (const path of ALL_PATHS) {
    const v = getPath(params, path);
    if (v !== getPath(DEFAULTS, path)) parts.push(`${path}=${encodeURIComponent(String(v))}`);
  }
  return `#${parts.join("&")}`;
}

/** Reads a hash back; unknown keys and values out of range are ignored. */
export function fromHash(hash: string): { seed: string; params: Params } {
  let seed = DEFAULT_SEED;
  let params = structuredClone(DEFAULTS);
  const sliders = new Map(SLIDERS.flat().map((s) => [s.path, s]));
  const choices = new Map(CHOICES.flat().map((c) => [c.path, c]));
  for (const pair of hash.replace(/^#/, "").split("&")) {
    const [k, raw] = pair.split("=");
    if (!k || raw === undefined) continue;
    const value = decodeURIComponent(raw);
    if (k === "seed") {
      if (value.trim()) seed = value.trim().slice(0, 40);
      continue;
    }
    const slider = sliders.get(k);
    if (slider) {
      const v = Number(value);
      if (Number.isFinite(v) && v >= slider.min && v <= slider.max) params = setPath(params, k, v);
      continue;
    }
    const choice = choices.get(k);
    if (choice && choice.options.some((o) => o.value === value)) params = setPath(params, k, value);
  }
  return { seed, params };
}

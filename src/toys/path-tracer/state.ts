// What the page shows and edits: the settings and the selection
// (EngineState), and what the engine measures (Readings), with their starting
// values. Shared by the face, the live part and the engine.

import type { Material } from "./core/scene";
import { SCENES } from "./core/scenes";
import type { VIEW } from "./gl/glsl/views";
import type { Techniques } from "./gl/renderer";

/** Samples per pixel after which it stops. */
export const SPP_CAP = 4096;

export type Quality = "low" | "medium" | "high";
export type View = keyof typeof VIEW;
export type Tonemap = "agx" | "aces" | "clip";
export type Technique = keyof Techniques | "denoise";
/** What the left side of a comparison switches off. */
export type CompareKey = "mis" | "nee" | "envIS" | "sobol" | "rr";

export type EngineState = {
  sceneId: string;
  techniques: Record<Technique, boolean>;
  maxBounces: number;
  exposure: number;
  tonemap: Tonemap;
  view: View;
  aperture: number;
  focus: number;
  compare: CompareKey | null;
  split: number;
  quality: Quality;
  selected: number;
  /** The selected object's name and material, for the inspector. */
  inspected: { name: string; material: Material; movable: boolean } | null;
  objects: { name: string; movable: boolean }[];
};

export type Readings = {
  status: "compiling" | "rendering" | "converged" | "moving";
  spp: number;
  samplesPerSecond: number;
  frameMs: number | null;
  gpuMs: number | null;
  cpuMs: number | null;
  passes: number;
  scale: number;
  width: number;
  height: number;
  /** Relative RMS error of the image, estimated from each pixel's sample variance; null until measured. */
  noise: number | null;
  device: string;
  gpuTimer: boolean;
};

export const INITIAL_STATE: EngineState = {
  sceneId: SCENES[0].id,
  techniques: { nee: true, mis: true, rr: true, sobol: true, envIS: true, dispersion: true, denoise: false },
  maxBounces: 8,
  exposure: SCENES[0].exposure,
  tonemap: "agx",
  view: "beauty",
  aperture: SCENES[0].camera.aperture,
  focus: SCENES[0].camera.focus,
  compare: null,
  split: 0.5,
  quality: "medium",
  selected: -1,
  inspected: null,
  objects: SCENES[0].objects.map((o) => ({ name: o.name, movable: o.movable })),
};

export const NO_READINGS: Readings = {
  status: "compiling",
  spp: 0,
  samplesPerSecond: 0,
  frameMs: null,
  gpuMs: null,
  cpuMs: null,
  passes: 0,
  scale: 0,
  width: 0,
  height: 0,
  noise: null,
  device: "—",
  gpuTimer: false,
};


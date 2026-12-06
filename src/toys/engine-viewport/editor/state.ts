// The editor's state as one plain object: the scene document, the selection,
// the render settings, the panels' layout, the history's labels, the console
// and the latest measurements. The face renders it as it starts; the live
// part replaces it on every change (the panels compare by reference). No
// browser APIs here: the server renders the initial state too.

import type { GizmoMode, Space } from "../core/gizmo";
import { defaultScene } from "../core/examples";
import type { Scene } from "../core/scene";
import { serialize, type Problem } from "../core/validate";
import type { ViewMode } from "../render/glsl";

export type Toggles = {
  shadows: boolean;
  ao: boolean;
  reflections: boolean;
  fog: boolean;
  aces: boolean;
  bloom: boolean;
  vignette: boolean;
  grain: boolean;
  taa: boolean;
  outline: boolean;
  grid: boolean;
  bounds: boolean;
  slice: boolean;
  cull: boolean;
  relax: boolean;
  adaptive: boolean;
};

export type Settings = {
  mode: ViewMode;
  steps: number;
  scale: number;
  budget: number;
  bloomStrength: number;
  sliceAxis: 0 | 1 | 2;
  sliceOffset: number;
  toggles: Toggles;
};

export type LogLine = { at: string; level: "info" | "warn" | "error"; text: string; detail?: string };

export type PanelLayout = {
  /** Width of the right dock, height of the bottom dock (px), the outliner's share of the right dock. */
  right: number;
  bottom: number;
  split: number;
  rightOpen: boolean;
  bottomOpen: boolean;
  rightTab: "details" | "render";
  bottomTab: "console" | "file" | "history" | "profiler";
};

export type Readings = {
  frameMs: number | null;
  gpuMs: number | null;
  cpuMs: number | null;
  worstMs: number;
  gpuTimer: boolean | null;
  scopes: [string, number][];
  /** The GPU timer counts whole command buffers: passes after the first include it. */
  wholeFrameTimer: boolean;
  width: number;
  height: number;
  accumulated: number;
  device: string;
  state: string;
};

export type CompileState = {
  status: "waiting" | "compiling" | "ready" | "error";
  ms: number | null;
  lines: number;
  shapes: number;
  containers: number;
  parallel: boolean | null;
};

export type UiState = {
  scene: Scene;
  selection: string | null;
  collapsed: string[];
  renaming: string | null;
  settings: Settings;
  gizmo: GizmoMode;
  space: Space;
  snapping: boolean;
  playing: boolean;
  time: number;
  duration: number;
  history: { labels: string[]; index: number };
  log: LogLine[];
  compile: CompileState;
  readings: Readings;
  json: { text: string; problems: Problem[]; editing: boolean };
  layout: PanelLayout;
  overlay: null | "palette" | "help";
  palette: { query: string; index: number };
  menu: string | null;
  saved: "saved" | "unsaved" | "off";
  live: boolean;
};

export const DEFAULT_TOGGLES: Toggles = {
  shadows: true,
  ao: true,
  reflections: true,
  fog: true,
  aces: true,
  bloom: true,
  vignette: true,
  grain: false,
  taa: true,
  outline: true,
  grid: true,
  bounds: false,
  slice: false,
  cull: true,
  relax: true,
  adaptive: true,
};

export const DEFAULT_SETTINGS: Settings = {
  mode: 0,
  steps: 128,
  scale: 0.75,
  budget: 11,
  bloomStrength: 0.06,
  sliceAxis: 1,
  sliceOffset: 0.6,
  toggles: DEFAULT_TOGGLES,
};

export const DEFAULT_LAYOUT: PanelLayout = {
  right: 330,
  bottom: 170,
  split: 0.42,
  rightOpen: true,
  bottomOpen: true,
  rightTab: "details",
  bottomTab: "console",
};

export const NO_READINGS: Readings = {
  frameMs: null,
  gpuMs: null,
  cpuMs: null,
  worstMs: 0,
  gpuTimer: null,
  scopes: [],
  wholeFrameTimer: false,
  width: 0,
  height: 0,
  accumulated: 0,
  device: "—",
  state: "idle",
};

export function initialState(scene: Scene = defaultScene()): UiState {
  return {
    scene,
    selection: scene.nodes.find((n) => n.name === "Core")?.id ?? null,
    collapsed: [],
    renaming: null,
    settings: DEFAULT_SETTINGS,
    gizmo: "translate",
    space: "world",
    snapping: false,
    playing: false,
    time: 0,
    duration: 15,
    history: { labels: [], index: 0 },
    log: [],
    compile: { status: "waiting", ms: null, lines: 0, shapes: 0, containers: 0, parallel: null },
    readings: NO_READINGS,
    json: { text: serialize(scene), problems: [], editing: false },
    layout: DEFAULT_LAYOUT,
    overlay: null,
    palette: { query: "", index: 0 },
    menu: null,
    saved: "off",
    live: false,
  };
}

/** Each switch's name, as the render panel, the menus and the console say it. */
export const TOGGLE_NAMES: Record<keyof Toggles, string> = {
  shadows: "Soft shadows",
  ao: "Ambient occlusion",
  reflections: "Reflections",
  fog: "Distance fog",
  aces: "ACES tone map",
  bloom: "Bloom",
  vignette: "Vignette",
  grain: "Film grain",
  taa: "Temporal accumulation",
  outline: "Selection outline",
  grid: "Grid",
  bounds: "Bounding spheres",
  slice: "Distance slice",
  cull: "Bounding-volume culling",
  relax: "Step relaxation",
  adaptive: "Adaptive resolution",
};

// The simulator's panel, shown in a frame beside the essay, and what the two
// say to each other. The simulator is a project of its own and none of its
// code is here: the panel's side of this contract is its src/essay/messages.ts.

/**
 * Where the panel is served: a copy of the simulator's build in this site's
 * public/apps/watercolor/ (scripts/watercolor-app.sh), so it runs on the
 * essay's own origin. Until it is up the essay shows its stills and has
 * nothing to run, so test/watercolor-essay.test.ts keeps it from being published.
 */
export const PANEL_PATH = "/apps/watercolor";

/** True once PANEL_PATH holds essay.html, demo.html and twins.html. */
export const PANEL_IS_UP: boolean = true;

export type Mix = "tea" | "coffee" | "milk" | "cream";

export type Ask =
  | { do: "scene"; name: string }
  | { do: "replay" }
  | { do: "clear" }
  | { do: "speed"; times: number }
  | { do: "solver"; name: string; on: boolean }
  | { do: "swap"; name: string; by: string | null }
  | { do: "tune"; id: string; value: number | null }
  | { do: "reset" }
  | { do: "view"; field: string | null }
  | { do: "closer"; times: number }
  | { do: "drag"; as: "paint" | "move" }
  | { do: "paint"; pigment: string | null; mix: Mix };

export const PANEL = "watercolor-panel";

export interface PanelState {
  from: typeof PANEL;
  state: "starting" | "running" | "failed";
  why: string | null;
  scene: string | null;
  playing: boolean;
  yours: boolean;
  speed: number;
  closer: number;
  drag: "paint" | "move"; // what a drag on the card does
  view: string | null;
  off: string[];
  swapped: Record<string, string>;
  tuned: Record<string, number>;
  paperTimeS: number;
  fps: number;
}

/** The parts a button can switch, in the essay's words, by the solver's name in the core. */
export const SOLVERS: Record<string, string> = {
  transport: "carrying paint",
  settleLift: "settling",
  absorption: "soaking in",
  capillary: "wicking",
  airLayer: "drying",
};

/** What the card can show instead of the paint. */
export const VIEWS: { field: string | null; label: string }[] = [
  { field: null, label: "the paint" },
  { field: "surfaceWaterMm", label: "water on the paper" },
  { field: "paperWaterMm", label: "water in the paper" },
  { field: "suspendedPigmentGPerM2", label: "pigment afloat" },
  { field: "depositedPigmentGPerM2", label: "pigment settled" },
  { field: "airHumidityRise", label: "damp air above it" },
];

/** The paints, with the colour of each one's masstone and of a wash of it, as the simulator works them out. */
export const PAINTS: { pigment: string | null; label: string; colour: string }[] = [
  { pigment: "synthetic ultramarine", label: "Ultramarine", colour: "#0033ea" },
  { pigment: "quinacridone red", label: "Quinacridone red", colour: "#fd2f51" },
  { pigment: "burnt sienna", label: "Burnt sienna", colour: "#a1512f" },
  { pigment: "hansa yellow", label: "Hansa yellow", colour: "#ffca00" },
  { pigment: "lunar black", label: "Lunar black", colour: "#3a3a3a" },
  { pigment: "titanium white", label: "Titanium white", colour: "#f5f4f3" },
  { pigment: null, label: "Clear water", colour: "transparent" },
];

export const MIXES: Mix[] = ["tea", "coffee", "milk", "cream"];

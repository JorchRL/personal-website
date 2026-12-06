// The presets, each a regime of the same solver: the domain's sides (walls,
// an inflow, an open outflow), its obstacles, its first ink (and, in the
// alpha channel, temperature), what keeps being injected, an optional
// scripted stroke (the opening's comb through the ink drops), the controls it
// sets, and how far to fast-forward before it shows. The domain is one unit
// tall and W units wide. Pure. Tested in test/fluid.test.ts.

import type { Shape } from "./obstacles";
import type { SceneName, Settings } from "./params";
import type { Sides } from "./reference";

export type Bounds = {
  open: Sides;
  /** Fixed inflow through the left wall: speed in units/s, between heights y0 and y1. */
  inflow: { speed: number; y0: number; y1: number } | null;
};

/** A region where ink or heat is set (or added) every step. Units; `stripes` bands it across y. */
export type Source = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ink: [number, number, number, number];
  add: boolean;
  /** Bands per unit of height, inked on 35% of each; 0 for a solid region. */
  stripes: number;
};

export type Scene = {
  name: SceneName;
  label: string;
  /** One line under the frame: what to look for. */
  note: string;
  bounds: Bounds;
  obstacles: (W: number) => Shape[];
  /** The first ink, w × h dye cells, RGBA rows bottom first: sumi, Prussian, vermilion, temperature. */
  ink: (w: number, h: number, W: number) => Float32Array;
  /** The whole domain's starting velocity along x (units/s). */
  flow: number;
  sources: (t: number, W: number) => Source[];
  /** A scripted pen: where it is at time t, or null when lifted. */
  script?: (t: number, W: number) => { x: number; y: number; ink: number } | null;
  /** A nudge at the start that breaks the mirror symmetry (a wake is unstable, but only to a disturbance). */
  kick?: (W: number) => { x: number; y: number; vx: number; vy: number; r: number };
  settings: Partial<Settings>;
  /** Simulated seconds run before the first frame shows. */
  warm: number;
};

const closed: Sides = { left: false, right: false, bottom: false, top: false };
const outflow: Sides = { left: false, right: true, bottom: false, top: false };

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** A field filled cell by cell from a function of the cell's centre (units). */
function fill(w: number, h: number, W: number, f: (x: number, y: number) => [number, number, number, number]) {
  const out = new Float32Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const y = (j + 0.5) / h;
    for (let i = 0; i < w; i++) {
      const c = f(((i + 0.5) / w) * W, y);
      out.set(c, (j * w + i) * 4);
    }
  }
  return out;
}

/**
 * Suminagashi drops: ink laid on still water in concentric rings, each ring
 * a drop of ink then a drop of clear water touched to the centre. Rings are
 * anti-aliased over about one dye cell.
 */
function rings(x: number, y: number, cx: number, cy: number, radius: number, spacing: number, px: number) {
  const r = Math.hypot(x - cx, y - cy);
  if (r > radius + px) return 0;
  const phase = (r / spacing) % 1;
  const band = smooth(0, px / spacing, phase) * (1 - smooth(0.52 - px / spacing, 0.52, phase));
  return band * (1 - smooth(radius - px, radius + px, r));
}

/** The opening's drops: centre (x as a fraction of the width), radius and ring spacing in units, and ink. */
const DROPS = [
  { x: 0.36, y: 0.54, r: 0.36, s: 0.072, ink: 0 },
  { x: 0.75, y: 0.4, r: 0.25, s: 0.062, ink: 1 },
  { x: 0.62, y: 0.83, r: 0.11, s: 0.055, ink: 2 },
];

export const SCENES: Record<SceneName, Scene> = {
  drop: {
    name: "drop",
    label: "Ink drops",
    note: "Suminagashi: rings of ink laid on still water, then one slow stroke through them. Drag to stir; the walls are closed.",
    bounds: { open: closed, inflow: null },
    obstacles: () => [],
    ink: (w, h, W) => {
      const px = 1.2 / h;
      return fill(w, h, W, (x, y) => {
        const c: [number, number, number, number] = [0, 0, 0, 0];
        for (const d of DROPS) {
          const a = rings(x, y, d.x * W, d.y, d.r * Math.min(1, W), d.s, px);
          c[d.ink] = Math.max(c[d.ink], 1.15 * a);
        }
        return c;
      });
    },
    flow: 0,
    sources: () => [],
    // One slow stroke through the rings, along a gentle S, as a stylus drawn across the bath.
    script: (t, W) => {
      if (t < 0.1 || t > 1.5) return null;
      const s = (t - 0.1) / 1.4;
      return { x: W * (0.04 + 0.92 * s), y: 0.52 + 0.16 * Math.sin(s * Math.PI * 2), ink: 3 };
    },
    settings: { viscosity: 0, confinement: 0.15, vorticity: true, smoke: false, fade: 0 },
    warm: 1.9,
  },
  street: {
    name: "street",
    label: "Vortex street",
    note: "Uniform inflow past a cylinder. Vortices shed alternately, two rows of them.",
    bounds: { open: outflow, inflow: { speed: 0.6, y0: 0, y1: 1 } },
    obstacles: (W) => [{ kind: "disc", x: Math.min(0.32, W * 0.28), y: 0.5, r: 0.07, solid: true }],
    ink: (w, h) => new Float32Array(w * h * 4),
    flow: 0.6,
    sources: () => [
      { x0: 0, y0: 0, x1: 0.025, y1: 1, ink: [1.1, 0, 0, 0], add: false, stripes: 14 },
      { x0: 0, y0: 0.485, x1: 0.025, y1: 0.515, ink: [0, 0, 1.3, 0], add: false, stripes: 0 },
    ],
    kick: (W) => ({ x: Math.min(0.32, W * 0.28) + 0.12, y: 0.53, vx: 0, vy: 0.25, r: 0.05 }),
    settings: { viscosity: 0.65, confinement: 0, vorticity: false, smoke: false, fade: 0 },
    warm: 5,
  },
  jet: {
    name: "jet",
    label: "Jet",
    note: "A narrow jet into still water: its shear layers roll up into vortices.",
    bounds: { open: outflow, inflow: { speed: 1.4, y0: 0.465, y1: 0.535 } },
    obstacles: () => [],
    ink: (w, h) => new Float32Array(w * h * 4),
    flow: 0,
    sources: (t) => {
      const pulse = Math.floor(t / 0.7) % 3;
      const ink: [number, number, number, number] = pulse === 2 ? [0, 0, 1.4, 0] : pulse === 1 ? [0, 1.3, 0, 0] : [1.2, 0, 0, 0];
      return [{ x0: 0, y0: 0.465, x1: 0.03, y1: 0.535, ink, add: false, stripes: 0 }];
    },
    kick: () => ({ x: 0.2, y: 0.5, vx: 0, vy: 0.2, r: 0.04 }),
    settings: { viscosity: 0, confinement: 0.15, vorticity: true, smoke: false, fade: 0 },
    warm: 1.6,
  },
  plumes: {
    name: "plumes",
    label: "Plumes",
    note: "Smoke mode: a hot layer under cold water rises in Rayleigh–Taylor fingers.",
    bounds: { open: closed, inflow: null },
    obstacles: () => [],
    ink: (w, h, W) => {
      const px = 1 / h;
      return fill(w, h, W, (x, y) => {
        const k = (2 * Math.PI) / W;
        const edge =
          0.26 + 0.012 * Math.sin(7 * k * x) + 0.008 * Math.sin(13 * k * x + 1.3) + 0.005 * Math.sin(29 * k * x + 0.4);
        const hot = 1 - smooth(edge - px, edge + px, y);
        return [0.9 * hot, 0, 0.25 * hot, hot];
      });
    },
    flow: 0,
    sources: (t, W) => [
      { x0: W * 0.46, y0: 0, x1: W * 0.54, y1: 0.025, ink: [0.06, 0, 0.02, 0.08], add: true, stripes: 0 },
    ],
    settings: { smoke: true, buoyancy: 0.5, viscosity: 0, confinement: 0.3, vorticity: true, fade: 0 },
    warm: 0.4,
  },
  bath: {
    name: "bath",
    label: "Clear bath",
    note: "Still water and nothing else: draw walls with the pointer, then stir.",
    bounds: { open: closed, inflow: null },
    obstacles: () => [],
    ink: (w, h) => new Float32Array(w * h * 4),
    flow: 0,
    sources: () => [],
    settings: { viscosity: 0, confinement: 0.25, smoke: false, fade: 0 },
    warm: 0,
  },
};

export const SCENE_LIST: SceneName[] = ["drop", "street", "jet", "plumes", "bath"];

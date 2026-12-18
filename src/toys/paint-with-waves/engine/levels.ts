// Copied from the toys project (src/toys/paint-with-waves/levels.ts) by its tools/sync-site.mjs: change it there.
// The levels: puzzles in the tank. A level is data, as a design is: its own
// walls, glass and sources (fixed, so the player can't erase or move them),
// its targets, and the settings it runs at. What the player adds is an
// ordinary design (document.ts), painted under the level's fixed parts.
//
// A level runs on a fixed grid, the same on every screen, so a solution that
// works on one screen works on all: the wavelength is in cells, and on the
// free bench's grid (which follows the window) the same plate would be a
// different number of wavelengths wide.
import { type Design, KNOBS, type PlacedSource, type Stroke } from "./document";
import type { Rules } from "./rules";
import type { Target } from "./targets";

/** The grid every level runs on: 16 by 10, as the plate is drawn in level mode. */
export const LEVEL_GRID = { width: 384, height: 240 } as const;

export interface Level {
  id: string;
  title: string;
  /** The goal, in one line. */
  goal: string;
  targets: Target[];
  /** The level's own parts: painted over the player's, and locked. */
  fixed: { strokes: Stroke[]; sources: PlacedSource[] };
  /** The knobs it runs at. */
  setting: Pick<Design, "wavelength" | "glass" | "absorb">;
  rules: Rules;
  /**
   * A solution: what a player could add. The levels' check proves it solves
   * the level within its rules, and that the level without it is unsolved.
   */
  solution: { strokes: Stroke[]; sources: PlacedSource[] };
}

const wall = (points: [number, number][]): Stroke => ({
  brush: "wall",
  width: 0.03,
  points,
});

const line = (
  brush: "wall" | "glass",
  width: number,
  points: [number, number][],
): Stroke => ({ brush, width, points });

/** A bar of sources down the left edge: a straight wave across the plate. */
const BAR: PlacedSource = { from: [0.06, 0.04], to: [0.06, 0.96], delay: 0 };
const WALL_BRUSH = 0.025;
const GLASS_BRUSH = 0.06;

// The levels, one idea each, in the order the essay meets them. Each
// threshold sits between the swing measured with the solution and without
// it, with room on both sides (levels.check.ts measures both, every check).
export const LEVELS: Level[] = [
  {
    id: "harbour",
    title: "Calm the harbour",
    goal: "A wall stops a wave. Keep the water in the harbour calm.",
    targets: [{ at: [0.8, 0.5], radius: 0.05, kind: "calm", share: 0.15 }],
    fixed: {
      strokes: [
        wall([
          [0.62, 0.4],
          [0.62, 0.22],
          [0.92, 0.22],
          [0.92, 0.78],
          [0.62, 0.78],
          [0.62, 0.6],
        ]),
      ],
      sources: [BAR],
    },
    setting: { ...KNOBS },
    rules: {
      tools: ["wall"],
      ink: 0.35,
      sources: 0,
      par: 0.24,
      brush: WALL_BRUSH,
    },
    solution: {
      strokes: [
        line("wall", WALL_BRUSH, [
          [0.6, 0.38],
          [0.6, 0.62],
        ]),
      ],
      sources: [],
    },
  },
  {
    id: "corner",
    title: "Round the corner",
    goal: "A wall also throws a wave back. Send it down to the buoy.",
    targets: [{ at: [0.62, 0.78], radius: 0.03, kind: "loud", share: 0.4 }],
    fixed: {
      strokes: [
        wall([
          [0, 0.5],
          [0.7, 0.5],
        ]),
      ],
      sources: [{ from: [0.06, 0.06], to: [0.06, 0.44], delay: 0 }],
    },
    setting: { ...KNOBS },
    rules: {
      tools: ["wall"],
      ink: 0.8,
      sources: 0,
      par: 0.55,
      brush: WALL_BRUSH,
    },
    solution: {
      strokes: [
        line("wall", WALL_BRUSH, [
          [0.8, 0.15],
          [0.95, 0.6],
        ]),
      ],
      sources: [],
    },
  },
  {
    id: "echo",
    title: "The echo chamber",
    goal: "Here the edges throw every wave back. Calm the spot.",
    targets: [{ at: [0.75, 0.5], radius: 0.03, kind: "calm", share: 0.1 }],
    fixed: {
      strokes: [],
      sources: [{ from: [0.25, 0.5], to: [0.25, 0.5], delay: 0 }],
    },
    setting: { ...KNOBS, absorb: 0 },
    rules: {
      tools: ["wall"],
      ink: 0.9,
      sources: 0,
      par: 0.66,
      brush: WALL_BRUSH,
    },
    solution: {
      strokes: [
        line("wall", WALL_BRUSH, [
          [0.7, 0.42],
          [0.8, 0.42],
          [0.8, 0.58],
          [0.7, 0.58],
          [0.7, 0.42],
        ]),
      ],
      sources: [],
    },
  },
  {
    id: "focus",
    title: "Light the buoy",
    goal: "Waves run slower in glass. Gather the wave onto the buoy.",
    targets: [{ at: [0.62, 0.5], radius: 0.025, kind: "loud", share: 1.7 }],
    fixed: { strokes: [], sources: [BAR] },
    setting: { ...KNOBS },
    rules: {
      tools: ["glass"],
      ink: 1,
      sources: 0,
      par: 0.75,
      brush: GLASS_BRUSH,
    },
    solution: {
      strokes: [
        line("glass", GLASS_BRUSH, [
          [0.3, 0.28],
          [0.3, 0.72],
        ]),
        line("glass", GLASS_BRUSH, [
          [0.34, 0.36],
          [0.34, 0.64],
        ]),
      ],
      sources: [],
    },
  },
  {
    id: "steer",
    title: "Steer the beam",
    goal: "Slow one side of the beam and it turns. Aim it at the buoy.",
    targets: [{ at: [0.8, 0.22], radius: 0.03, kind: "loud", share: 0.6 }],
    fixed: {
      strokes: [],
      sources: [{ from: [0.06, 0.3], to: [0.06, 0.7], delay: 0 }],
    },
    setting: { ...KNOBS },
    rules: {
      tools: ["glass"],
      ink: 1.1,
      sources: 0,
      par: 0.85,
      brush: GLASS_BRUSH,
    },
    solution: {
      strokes: [
        line("glass", GLASS_BRUSH, [
          [0.3, 0.28],
          [0.3, 0.72],
        ]),
        line("glass", GLASS_BRUSH, [
          [0.34, 0.45],
          [0.34, 0.72],
        ]),
        line("glass", GLASS_BRUSH, [
          [0.38, 0.6],
          [0.38, 0.72],
        ]),
      ],
      sources: [],
    },
  },
  {
    id: "quiet",
    title: "One quiet spot",
    goal: "Two waves can cancel. Add a pin: hush the near buoy, keep the far one loud.",
    targets: [
      { at: [0.7, 0.5], radius: 0.02, kind: "calm", share: 0.06 },
      { at: [0.7, 0.25], radius: 0.02, kind: "loud", share: 0.15 },
    ],
    fixed: {
      strokes: [],
      sources: [{ from: [0.3, 0.5], to: [0.3, 0.5], delay: 0 }],
    },
    setting: { ...KNOBS },
    rules: { tools: ["source"], ink: 0, sources: 1, par: 0, brush: WALL_BRUSH },
    solution: {
      strokes: [],
      sources: [{ from: [0.3, 0.62], to: [0.3, 0.62], delay: 0.37 }],
    },
  },
];

/** The design a player starts a level from: nothing of their own yet. */
export function levelStart(level: Level): Design {
  return {
    preset: "open",
    strokes: [],
    sources: [],
    sweep: false,
    ...level.setting,
  };
}

/**
 * What the tank runs: the player's design with the level's parts added. The
 * fixed strokes come last, so they are painted over the player's (an Erase
 * can't touch them); the fixed sources come after the player's, so the
 * player's keep their indices for selection.
 */
export function withLevel(design: Design, level: Level): Design {
  return {
    ...design,
    ...level.setting,
    strokes: [...design.strokes, ...level.fixed.strokes],
    sources: [...design.sources, ...level.fixed.sources],
  };
}

/** A level's start with a solution's strokes and sources added. */
export function levelWith(
  level: Level,
  added: { strokes: Stroke[]; sources: PlacedSource[] },
): Design {
  return { ...levelStart(level), ...JSON.parse(JSON.stringify(added)) };
}

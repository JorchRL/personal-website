// Copied from the toys project (src/toys/paint-with-waves/essay-scenes.ts) by its tools/sync-site.mjs: change it there.
// The essay's scenes: what the pinned tank shows as the reader reaches each
// section of "Paint with waves: how it's built" on the site. They live here,
// beside the toy, so they are type-checked against it, and a script here makes
// each one's still picture (tools/stills.mjs); the site gets a copy of this
// file with the rest (tools/sync-site.mjs). Positions are plate coordinates.
import type { Knob, Print } from "./bench";
import { type Design, KNOBS, type PlacedSource } from "./document";
import type { PaintToy } from "./index";
import type { SceneName } from "./scenes";

export interface EssayScene {
  /** Its name in the essay (`<Scene name="…" />`) and its still's file name. */
  name: string;
  /** A line for the reader: what the tank now shows. */
  title: string;
  /** A preset as its button opens it… */
  preset?: SceneName;
  /** …or a design of its own. */
  design?: Design;
  /** …or a level, empty or playing its own solution. */
  level?: { id: string; solved: boolean };
  knobs?: Partial<Record<Knob, number>>;
  print?: Print;
}

const pin = (x: number, y: number, delay = 0): PlacedSource => ({
  from: [x, y],
  to: [x, y],
  delay,
});

const open = (over: Partial<Design>): Design => ({
  preset: "open",
  strokes: [],
  sources: [],
  sweep: false,
  ...KNOBS,
  ...over,
});

export const ESSAY_SCENES: EssayScene[] = [
  // 1. A wave on a grid
  {
    name: "one-pin",
    title: "One pin in an open tank. Click the water to strike it.",
    design: open({ sources: [pin(0.5, 0.5)] }),
    print: "halftone",
  },
  {
    name: "short-waves",
    title: "The same pin at the shortest wavelength, 8 cells.",
    design: open({ sources: [pin(0.5, 0.5)], wavelength: 8 }),
    print: "halftone",
  },
  // 2. The GPU paradigm
  {
    name: "double-slit",
    title: "The double slit, stepped 240 times a second on your GPU.",
    preset: "slit",
    print: "halftone",
  },
  // 3. What the waves meet
  {
    name: "a-bar",
    title: "A slanted bar: a row of pins moving together.",
    design: open({
      sources: [{ from: [0.2, 0.25], to: [0.32, 0.75], delay: 0 }],
    }),
    print: "halftone",
  },
  {
    name: "lens",
    title: "A lens of slower water. Its focus is where the beam narrows.",
    preset: "lens",
    print: "halftone",
  },
  // 4. The design as data
  {
    name: "your-lens",
    title: "A lens of your own: paint glass, then watch the design below.",
    design: open({
      sources: [{ from: [0.08, 0], to: [0.08, 1], delay: 0 }],
      strokes: [
        {
          brush: "glass",
          width: 0.12,
          points: [
            [0.3, 0.3],
            [0.33, 0.5],
            [0.3, 0.7],
          ],
        },
      ],
    }),
    print: "halftone",
  },
  // 5. Seeing the pattern
  {
    name: "fringes",
    title: "The double slit in the Intensity print: the stripes stand still.",
    preset: "slit",
    print: "intensity",
  },
  {
    name: "two-pins",
    title: "Two pins. Hover over the water to read the paths.",
    design: open({ sources: [pin(0.45, 0.42), pin(0.45, 0.58)] }),
    print: "intensity",
  },
  // 6. A design in a link
  {
    name: "phased-array",
    title: "The phased array: fourteen pins whose delays sweep a beam.",
    preset: "array",
    print: "halftone",
  },
  // 7. A goal you can measure
  {
    name: "harbour",
    title:
      "A level: calm the harbour. The ring is the line; the disc is the swing.",
    level: { id: "harbour", solved: false },
    print: "intensity",
  },
  {
    name: "harbour-solved",
    title: "The level's own solution: one breakwater, 0.24 of ink, at par.",
    level: { id: "harbour", solved: true },
    print: "intensity",
  },
];

export function essayScene(name: string): EssayScene | undefined {
  return ESSAY_SCENES.find((s) => s.name === name);
}

/** Shows a scene on the toy. */
export function applyScene(toy: PaintToy, scene: EssayScene): void {
  if (scene.level) void toy.level(scene.level.id, scene.level.solved);
  else if (scene.design) toy.load(scene.design);
  else toy.preset(scene.preset ?? "slit");
  for (const [name, value] of Object.entries(scene.knobs ?? {}))
    toy.knob(name as Knob, value);
  toy.print(scene.print ?? "halftone");
}

// The essay's scenes: each one's caption here, what the hand paints in the
// simulator's own src/essay/scenes.ts, under the same name. Stills:
// public/blog/watercolor-on-the-gpu/scenes/<name>.jpg.

export interface EssayScene {
  name: string;
  title: string;
}

export const SCENES: EssayScene[] = [
  { name: "opening", title: "An evening, painting itself" },
  { name: "core", title: "The same stroke on dry paper and on wet" },
  { name: "plate", title: "Paint on porcelain, the mixing plate" },
  { name: "time", title: "Three strokes on a sheet wet all over" },
  { name: "edges", title: "Strokes at a slant, on dry paper" },
  { name: "bleed", title: "Coffee above, cream below, on a wet sheet" },
  { name: "grains", title: "Black, blue, red and sienna, dried" },
  { name: "glaze", title: "Two paints crossed, each over the other" },
  { name: "brushes", title: "Four brushes, one load each" },
];

export const sceneNamed = (name: string) => SCENES.find((s) => s.name === name);

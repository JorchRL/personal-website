// The apps deployed under /apps, in the order /apps lists them: each a static
// build in public/apps/<slug>/ (scripts/<slug>-app.sh, and its line in
// next.config.ts). Apart from the toys (src/toys): an app is a whole program
// with its own repository. Add a line here when one is deployed.

export type App = {
  slug: string;
  title: string;
  /** What kind of thing it is: "Simulator", "Game". */
  kind: string;
  /** "Playable", or "In progress" while it is still being tuned. */
  status: string;
  description: string;
  stack: string[];
};

export const apps: App[] = [
  {
    slug: "watercolor",
    title: "Watercolor simulator",
    kind: "Simulator",
    status: "In progress",
    description: "A watercolor simulator that runs in the browser: real brush, water and pigment dynamics on the GPU.",
    stack: ["TypeScript", "WebGPU"],
  },
  {
    slug: "paper-boat",
    title: "Paper Boat",
    kind: "Game",
    status: "In progress",
    description: "Steer a paper boat down today's painted river. Made for a phone.",
    stack: ["TypeScript", "three.js", "React Three Fiber"],
  },
  {
    slug: "paper-drift",
    title: "Paper Drift",
    kind: "Game",
    status: "In progress",
    description: "Drift a cardboard coupe around a circuit for points, and fire the flame kit. Made for a phone.",
    stack: ["TypeScript", "three.js", "React Three Fiber"],
  },
];

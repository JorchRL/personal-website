// Orbits, built with Claude Code (src/widgets/orbits/ on the with-toys branch),
// brought into this section as it is: a small space simulator with real
// orbital mechanics. The visitor flies the tug Wren about an invented system
// (Ondra, its moon Pell, the ringed giant Saska, the star Anvar): makes orbit,
// plans burns with manoeuvre nodes, and flies to the moon. The face is the
// opening shot in the console's box; the live part (Live.tsx) mounts the
// console over it in view.
//
// Folders: sim/ is the physics, with no DOM and no three.js (tested in
// test/toys/orbits.test.ts); render/ draws it with three.js; ui/ is the engine
// that runs both and the panels that show them.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Stage } from "./Stage";
import { Still } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "orbits",
  title: "Orbits",
  description:
    "Fly a small spacecraft about an invented planet and its moon with real orbital mechanics: make orbit, plan burns with manoeuvre nodes, and reach the moon. Built with Claude Code.",
};

function StillFace({ no }: FaceProps) {
  return (
    <Stage no={no} readout="Still frame · the opening shot">
      <Still />
    </Stage>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

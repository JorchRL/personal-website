// Terrain, built with Claude Code (src/widgets/terrain/ on the with-toys
// branch), brought into this section as it is: a procedural island made in
// seven stages from one seed (noise, continent, hydraulic and thermal
// erosion, water, biomes, scattering), each stage visible as its own map and
// as its effect on the 3D terrain, which is drawn with continuous LOD and can
// be flown over. The face is the default world's opening frame on the stage;
// the live part (Live.tsx) mounts over it in view.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Stage } from "./Stage";
import { Still } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "terrain",
  title: "Terrain",
  description:
    "A procedural island made from one seed in seven stages you can step through, tune and replay, then fly over. Built with Claude Code.",
};

function StillFace({ no }: FaceProps) {
  return (
    <Stage no={no} readout="Still frame · the default island">
      <Still />
    </Stage>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

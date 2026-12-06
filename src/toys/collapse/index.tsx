// Collapse, built with Claude Code (src/widgets/collapse/ on the with-toys
// branch), brought into this section as it is: a procedural generation
// workbench around wave function collapse (the tiled model). The workbench is
// a 3D model that assembles itself tile by tile, the plan of the wave beside
// it, a timeline over the solver's history and panels to paint constraints,
// inspect any cell and read the tile set's sockets. The face is the stage's
// still of the default world with the caption under it, set in the boxes the
// workbench gives them; the live part (Live.tsx) mounts the workbench over it
// in view. The solver (core/) knows nothing of rendering or React.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { Caption, STAGE_WIDTH } from "./Caption";
import { live } from "./load";
import { StageStill } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "collapse",
  title: "Collapse",
  description:
    "Wave function collapse as a workbench: paint a few tiles and watch a consistent town, dungeon or island assemble around them, then scrub the solver back and ask any cell why. Built with Claude Code.",
};

function StillFace({ no = "Fig. 1" }: FaceProps) {
  return (
    <figure className="plate" aria-label="Collapse">
      <div className="plate-head grid untitled">
        <span className="fig">{no}</span>
        <span className="readout mono toy-ui" aria-live="off">
          Still frame · hill town, seed 2026, 16 × 16
        </span>
      </div>
      <div className="frame" style={{ aspectRatio: "4 / 3", width: STAGE_WIDTH }}>
        <StageStill />
      </div>
      <Caption no={no} style={{ width: STAGE_WIDTH }} />
    </figure>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

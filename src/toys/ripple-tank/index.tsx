// The ripple tank, built with Claude Code (src/widgets/ripple-tank/ on the
// with-toys branch), brought into this section as it is. The face is a still
// of the simulation's first frame in the figure's plate; the live part
// (Live.tsx) mounts over it when the visitor presses Run (kit/RunSlot.tsx).

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Controls, INITIAL, Plate } from "./Plate";
import { Still } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "ripple-tank",
  title: "Ripple tank",
  description: "Waves on a plate: the wave equation stepped on the GPU and printed as a halftone. Built with Claude Code.",
};

function StillFace({ no }: FaceProps) {
  return (
    <Plate no={no} readout="Still frame · phased array" placeholder controls={<Controls state={INITIAL} />}>
      <Still />
    </Plate>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} />;
}

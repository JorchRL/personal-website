// The walker, built with Claude Code (src/widgets/walker/ on the with-toys
// branch), brought into this section as it is: a many-legged creature crossing
// rough moorland at dusk, every step planned and solved as it walks. The face
// is the walk's first frame on the stage; the live part (Live.tsx) mounts over
// it in view, with its controls as a panel over the scene.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Stage } from "./Stage";
import { Still } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "walker",
  title: "Walker",
  description:
    "A long-legged creature crosses a rough moor at dusk with no authored animation: every step is planned, scheduled and solved as it walks. Built with Claude Code.",
};

function StillFace({ no }: FaceProps) {
  return (
    <Stage no={no} readout="Still frame · the walk’s first frame">
      <Still />
    </Stage>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

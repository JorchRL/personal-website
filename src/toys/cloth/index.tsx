// Cloth, built with Claude Code (src/widgets/cloth/ on the with-toys branch),
// brought into this section as it is: a playground of cloth and soft bodies on
// extended position-based dynamics (XPBD). The face is the banner scene's
// first frame on the stage; the live part (Live.tsx) mounts over it in view,
// with the controls in a panel and the readouts along the stage's foot.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Stage } from "./Stage";
import { Still } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "cloth",
  title: "Cloth",
  description:
    "Cloth and soft bodies on extended position-based dynamics: grab, pin, cut, tear and blow on fabric, and squash jelly. Built with Claude Code.",
};

function StillFace({ no }: FaceProps) {
  return (
    <Stage no={no} readout="Still frame · the banner in the wind">
      <Still />
    </Stage>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

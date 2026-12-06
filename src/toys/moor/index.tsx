// The moor at dusk, built with Claude Code (src/widgets/moor/ on the with-toys
// branch), brought into this section as it is. A raymarched scene filling a
// stage that sticks to the screen while its walk scrolls past, so the scroll
// walks the camera toward the stone and lowers the sun. The face is the walk's
// first frame; the live part (Live.tsx) mounts over it in view, with a small
// dock of its own controls. Its box is in face.css, which the face needs to
// hold the walk's height (a media query) before the live part loads.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Still } from "./Still";
import "./face.css";

export { live };

export const manifest: ToyManifest = {
  slug: "moor",
  title: "Moor at dusk",
  description:
    "A raymarched moor at dusk: scroll to walk toward a standing stone while the sun goes down. Built with Claude Code.",
};

function StillFace() {
  return (
    <div className="moor-walk">
      <div className="moor-stage">
        <Still />
      </div>
    </div>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace />} props={{ full: true, no }} />;
}

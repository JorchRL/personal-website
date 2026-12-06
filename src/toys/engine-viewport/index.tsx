// The engine viewport, built with Claude Code (src/widgets/engine-viewport/ on
// the with-toys branch), brought into this section as it is: a small scene
// editor in its own dark engine-tools look. The scene is data (a tree of
// nodes, core/), compiled to a raymarching shader (render/), edited through
// commands that can all be undone (editor/), in a workspace of docked panels
// (Workspace.tsx, ui/).
//
// The face is the default scene's still in a box as tall as the workspace
// (face.css); the live part (Live.tsx) mounts the workspace, with its own
// stylesheet, in the same box when the visitor presses Run. Without JavaScript the
// box is just the still.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Still } from "./Still";
import "./face.css";

export { live };

export const manifest: ToyManifest = {
  slug: "engine-viewport",
  title: "Engine viewport",
  description:
    "A small scene editor: a tree of signed-distance shapes, booleans and modifiers compiled to a raymarching shader, with gizmos, undo, a live scene file, physically based materials and a profiler. Built with Claude Code.",
};

function StillFace() {
  return (
    <div className="ev-face">
      <div className="ev-face-vp">
        <Still />
      </div>
    </div>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace />} props={{ full: true, no }} />;
}

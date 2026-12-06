// The path tracer, built with Claude Code (src/widgets/path-tracer/ on the
// with-toys branch), brought into this section as it is: a progressive,
// physically based renderer in one fragment shader. The figure is the plate
// (the view, the instruments, the control panel). The face is the plate with
// the converged still and the panel printed but hidden; the live part
// (Live.tsx) mounts over it in view.
//
// The code, in the order it can be rebuilt: core/ (the scene, meshes, BVH,
// packing, the sky and the sampling maths, all plain TypeScript and tested),
// gl/glsl/ (the shader, piece by piece), gl/ (programs, targets, the
// renderer's passes), engine.ts (the frame loop), controls.ts (input), and
// Bench.tsx / Live.tsx (the page).

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { Bench } from "./Bench";
import { live } from "./load";
import { INITIAL_STATE, NO_READINGS } from "./state";
import { Still } from "./Still";
import "./face.css";

export { live };

export const manifest: ToyManifest = {
  slug: "path-tracer",
  title: "Path tracer",
  description:
    "A progressive path tracer in a fragment shader: move the camera, the objects and the lights, change their materials, and watch the noise settle into a render. Built with Claude Code.",
};

function StillFace({ no = "Fig. 1" }: FaceProps) {
  return <Bench no={no} state={INITIAL_STATE} readings={NO_READINGS} viewport={<Still />} />;
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

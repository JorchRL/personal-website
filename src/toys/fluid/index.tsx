// The ink bath, built with Claude Code (src/widgets/fluid/ on the with-toys
// branch), brought into this section as it is: a real-time incompressible
// fluid on the GPU. The figure is a stage: the bath beside a panel of
// controls and instruments. The face is the stage with the bath's still and
// every control disabled; the live part (Live.tsx) mounts over it in view.
//
// Reading order for the code: params.ts (settings, units), reference.ts (the
// projection on the CPU, the heart of it), shaders/ (each pass), solver.ts and
// sim.ts (the step on the GPU), render.ts and shaders/display.ts (the
// picture), engine.ts (clock, input, quality), Live.tsx and Stage.tsx (the page).

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { INITIAL } from "./params";
import { FluidStage } from "./Stage";
import { Still } from "./Still";
import "./face.css";

export { live };

export const manifest: ToyManifest = {
  slug: "fluid",
  title: "Ink bath",
  description:
    "A real-time incompressible fluid on the GPU: stir ink on water, draw walls in it, and watch the pressure solve keep it divergence-free. Built with Claude Code.",
};

function StillFace({ no }: FaceProps) {
  return (
    <FluidStage no={no ?? "Fig. 1"} settings={INITIAL} readings={null}>
      <Still />
    </FluidStage>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

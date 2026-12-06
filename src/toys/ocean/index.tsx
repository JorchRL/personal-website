// The open ocean, built with Claude Code (src/widgets/ocean/ on the with-toys
// branch), brought into this section as it is: a statistical sea (a wave
// spectrum, an inverse FFT on the GPU in three cascades), a physically based
// sky and a boat that floats on the surface the GPU computes. The figure is a
// stage the sheet's full width; the face is its first frame, and the live part
// (Live.tsx) lays the control sheet and the instrument strip over the render.
//
// Reading order for a rebuild: spectrum.ts → fft.ts → cascades.ts →
// shaders/sim.ts + simulation.ts → shaders/surface.ts + water.ts →
// atmosphere.ts + shaders/sky.ts → boat.ts + buoyancy.ts → renderer.ts →
// engine.ts, input.ts → Live.tsx, Panel.tsx.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Still } from "./Still";
import "./face.css";

export { live };

export const manifest: ToyManifest = {
  slug: "ocean",
  title: "Open ocean",
  description:
    "An open sea made from an oceanographic wave spectrum by an inverse FFT on the GPU, under a physically based sky, with a boat that floats on it. Built with Claude Code.",
};

function StillFace() {
  return (
    <div className="oc-stage">
      <Still />
    </div>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace />} props={{ full: true, no }} />;
}

// Watercolour, built with Claude Code (src/widgets/watercolour/ on the
// with-toys branch), brought into this section as it is: a sheet of wet paper
// to paint on with three pigments. The face is the sheet's still in its plate;
// the live part (Live.tsx) is a WebGL2 simulation, mounted over it when the
// visitor presses Run.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { INITIAL_TECHNIQUES, TechniqueControls, WatercolourPlate } from "./Plate";
import { SHEET_STYLE, Still } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "watercolour",
  title: "Watercolour",
  description:
    "A sheet of wet paper to paint on with ultramarine, burnt sienna and quinacridone gold, simulated on the GPU so washes bloom, granulate and dry with dark edges. Built with Claude Code.",
};

function StillFace({ no }: FaceProps) {
  return (
    <WatercolourPlate
      no={no}
      readout="Still frame · the opening blooms"
      placeholder
      controls={<TechniqueControls techniques={INITIAL_TECHNIQUES} />}
    >
      <div style={SHEET_STYLE}>
        <Still alt="Ultramarine, burnt sienna and gold watercolour blooms on the paper." />
      </div>
    </WatercolourPlate>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

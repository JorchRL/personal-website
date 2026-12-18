// The figure both the still and the live game are set in, so nothing on the
// page moves on Run. The frame is never taller than the window: the whole
// plate and the game's bar stay in view while playing.

import type { ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";

export function Plate({ no = "Fig. 1", readout, children }: { no?: string; readout: ReactNode; children: ReactNode }) {
  return (
    <ToyPlate
      mark={no}
      label="Paint with waves"
      readout={readout}
      aspect="16 / 10.75"
      aspectNarrow="4 / 5"
      frameProps={{ style: { maxHeight: "92svh", width: "100%" } }}
      caption="Pick a level, build with the water still, then press Run (or Space). Esc goes back to the levels. Free paint is the same tank with every tool."
    >
      {children}
    </ToyPlate>
  );
}

// Cloth set as the page's figure: <ToyPlate> with a studio stage for a frame
// (the scene, the control panel on its right, the readouts along its foot)
// and the technical note for a caption. The face renders it with the still;
// the live part with its canvas and controls. The frame's height is inline,
// so the face holds the same box before the toy's stylesheet loads. Only the
// live part's frame carries .cl-stage (cloth.css arrives a moment before the
// live part mounts).
//
// No hooks here: the face is a server component, the live part a client one.

import type { CSSProperties, ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";

/** The stage: as tall as the screen allows, the studio's pale grey behind the still. */
export const STAGE_STYLE: CSSProperties = {
  height: "clamp(520px, calc(100svh - 120px), 1000px)",
  background: "#e9edef",
};

type Props = { no?: string; readout: ReactNode; live?: boolean; children: ReactNode };

export function Stage({ no = "Fig. 1", readout, live, children }: Props) {
  return (
    <ToyPlate
      mark={no}
      label="Cloth"
      readout={readout}
      frameClass={live ? "cl-stage" : undefined}
      frameProps={{ style: STAGE_STYLE }}
      caption={
        <p>
          <b>{no} — Fabric on position-based dynamics.</b> A solver in a worker thread steps the cloth 60 times a
          second in 8 to 16 substeps of extended position-based dynamics: distance constraints for stretch and shear,
          dihedral bending, tethers to the pins, volume constraints for the soft bodies, drag and lift on every
          triangle, and collisions with friction. Edges stretched too far split the mesh; three.js draws it between
          the last two steps, with a woven sheen and soft shadows.
        </p>
      }
    >
      {children}
    </ToyPlate>
  );
}

// The walker set as the page's figure: <ToyPlate> with a stage for a frame
// (the scene, and the toy's panel, dock and gait diagram laid over it) and
// the technical note for a caption. The face renders it with the still; the
// live part with its canvas and controls. The frame's height is inline, so
// the face holds the same box before the toy's stylesheet loads.
//
// No hooks here: the face is a server component, the live part a client one.

import type { CSSProperties, ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";

/** The stage: as tall as the screen allows, dark behind the still. */
export const STAGE_STYLE: CSSProperties = {
  height: "clamp(520px, calc(100svh - 120px), 1000px)",
  background: "#1b1d27",
};

export function Stage({ no = "Fig. 1", readout, children }: { no?: string; readout: ReactNode; children: ReactNode }) {
  return (
    <ToyPlate
      mark={no}
      label="Walker"
      readout={readout}
      frameClass="wk-stage"
      frameProps={{ style: STAGE_STYLE }}
      caption={
        <p>
          <b>{no} — A walk planned as it goes.</b> A gait scheduler decides which feet may lift, a planner casts rays
          onto the ground ahead to choose where they land, and inverse kinematics poses each leg to reach them; the
          body’s height and tilt follow its feet on springs. It runs at a fixed 120 steps a second, drawn with
          three.js. Steer it with W A S D or the arrow keys, click the ground to send it there, or drag its body or a
          foot.
        </p>
      }
    >
      {children}
    </ToyPlate>
  );
}

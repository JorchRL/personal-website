// Orbits set as the page's figure: <ToyPlate> with the console for a frame
// (the flight view with its strip, and the instrument sheets beside it) and
// the technical note for a caption. The face renders it with the opening
// shot; the live part with the console. The frame's height is inline, so the
// face holds the console's box before the toy's stylesheet loads; under
// 1100 px, where the sheets stack under the view, orbits.css (loaded with the
// live part) lets the frame grow to hold them. Only the live part's frame
// carries .ob-frame: orbits.css arrives a moment before the live part
// mounts, and must not rearrange the face.
//
// No hooks here: the face is a server component, the live part a client one.

import type { CSSProperties, ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";

/** The console's box: a screen tall, dark behind the still. */
export const STAGE_STYLE: CSSProperties = {
  height: "max(600px, 100svh)",
  background: "#030406",
};

type Props = { no?: string; readout: ReactNode; live?: boolean; children: ReactNode };

export function Stage({ no = "Fig. 1", readout, live, children }: Props) {
  return (
    <ToyPlate
      mark={no}
      label="Orbits"
      readout={readout}
      frameClass={live ? "ob-frame" : undefined}
      frameProps={{ style: STAGE_STYLE }}
      caption={
        <p>
          <b>{no} — Orbital mechanics, flown.</b> The craft is integrated at a fixed 50 Hz step under patched-conic
          or full n-body gravity, with a choice of Euler, Verlet or RK4, and rides its conic exactly at high warp. The
          path ahead is solved conic by conic through each sphere of influence; burns cost propellant by the rocket
          equation. three.js draws it camera-relative with a logarithmic depth buffer. With the view focused: W S
          pitch, A D yaw, Q E roll, Shift and Ctrl throttle, M map, comma and period warp, N node, B execute.
        </p>
      }
    >
      {children}
    </ToyPlate>
  );
}

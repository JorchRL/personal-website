// Terrain set as the page's figure: <ToyPlate> with a stage for a frame (the
// island, the panel printed over its left side, a sheet at its foot on a
// phone) and the technical note for a caption. The face renders it with the
// still; the live part with its canvas and panel. The frame's height is
// inline, so the face holds the same box before the toy's stylesheet loads.
// Only the live part's frame carries .tr-stage (terrain.css arrives a moment
// before the live part mounts).
//
// No hooks here: the face is a server component, the live part a client one.

import type { CSSProperties, ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";

/** The stage: as tall as the screen allows, dark behind the still. */
export const STAGE_STYLE: CSSProperties = {
  height: "max(560px, calc(100svh - 60px))",
  background: "#0c0f12",
};

type Props = { no?: string; readout: ReactNode; live?: boolean; children: ReactNode };

export function Stage({ no = "Fig. 1", readout, live, children }: Props) {
  return (
    <ToyPlate
      mark={no}
      label="Terrain"
      readout={readout}
      frameClass={live ? "tr-stage" : undefined}
      frameProps={{ style: STAGE_STYLE }}
      caption={
        <p>
          <b>{no} — An island in seven stages.</b> A worker builds the island in stages: fractal gradient noise, a
          continent mask and sea level, droplet or stream-power erosion, talus slippage, rivers and lakes from flow
          routing, biomes from a Whittaker lookup, and Poisson-disc scattering. three.js draws it with a CDLOD
          quadtree that morphs between levels, baked sun shadows and horizon occlusion, single-scattering sky and
          aerial perspective, and instanced trees. Drag to look; the arrow and W A S D keys move; M switches between
          the map table and the world.
        </p>
      }
    >
      {children}
    </ToyPlate>
  );
}

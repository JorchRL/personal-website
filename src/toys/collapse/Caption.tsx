// The workbench's caption (a .caption, not a figcaption: in the live part it
// sits inside the workbench's left column): what the face and the live part both print right
// under the stage, as wide as the stage, so it stays where it is when the
// live part mounts.
//
// No hooks here: the face is a server component, the live part a client one.

import type { CSSProperties } from "react";

export function Caption({ no = "Fig. 1", style }: { no?: string; style?: CSSProperties }) {
  return (
    <div className="caption grid" style={style}>
      <div className="cap">
        <p>
          <b>{no} — Wave function collapse, tile by tile.</b> Tiles are drawn as 3 × 3 letters; their edge sockets,
          turned by each tile’s symmetry, give the adjacency table. The solver collapses the lowest-entropy cell,
          propagates arc consistency over bitsets, enforces connectivity with articulation points, and handles
          contradictions by backtracking or by re-collapsing a region. Every change is recorded, so the 3D model and
          the plan replay it at any speed, forwards or back.
        </p>
      </div>
    </div>
  );
}

/**
 * The stage's width: the whole figure up to 1100 px, and from there the
 * column the workbench leaves beside its 420 px side column and 28 px gap
 * (collapse.css). The clamp is 0 up to 1100 px and 448 px past it, so the
 * face needs no stylesheet of its own to match.
 */
export const STAGE_WIDTH = "calc(100% - clamp(0px, (100vw - 1100px) * 1000, 448px))";

// The workbench's stills, captured from the live part's own canvases once the
// default world (hill town, seed 2026, 16 × 16) is solved: the 3D stage
// (4:3 at every width) and the plan. They are the face, and
// what the live part shows until its first frame, which is that same world
// from the same camera, so nothing jumps.

export const STAGE_WIDE = { src: "/toys/collapse-wide.webp", width: 1600, height: 1200 };
export const PLAN = { src: "/toys/collapse-plan.png", width: 800, height: 800 };

export const STAGE_ALT =
  "A small hill town generated tile by tile, as a model on a pale plinth: cottages with red roofs along sandy lanes, a river crossed by stone bridges, walled terraces with a round tower, groves of faceted trees, all in soft light.";
export const PLAN_ALT = "The same town as a plan: each cell drawn as its tile's three-by-three pattern of terrain colours.";

export function StageStill() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="still" src={STAGE_WIDE.src} width={STAGE_WIDE.width} height={STAGE_WIDE.height} alt={STAGE_ALT} decoding="async" />
  );
}

export function PlanStill() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="co-still" src={PLAN.src} width={PLAN.width} height={PLAN.height} alt={PLAN_ALT} decoding="async" />
  );
}

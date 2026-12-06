// The bath's first frame (the ink drops once combed), captured from the live
// part's own canvas in the frame's two shapes: 16:10, and 4:5 on a phone (the
// frame switches at 700 px, as the plate's frames do). The live part shows it
// until its own first frame is drawn, in the same box, so nothing jumps.
//
// A plain <picture>, not next/image: the files are already the sizes they
// show at, and next/image would add client JavaScript. It is in the page's
// first screen, so it loads eagerly.

export const STILL_ALT =
  "Sumi ink, Prussian blue and vermilion floating on pale water in concentric rings, combed into curling marbled bands.";

export function Still() {
  return (
    <picture>
      <source media="(max-width: 700px)" srcSet="/toys/fluid-tall.webp" width={800} height={1000} />
      <img className="still" src="/toys/fluid-wide.webp" width={1600} height={1000} alt={STILL_ALT} decoding="async" />
    </picture>
  );
}

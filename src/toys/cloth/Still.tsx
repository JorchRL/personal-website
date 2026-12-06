// The banner scene's first frame (after its run-on in the wind), captured from
// the canvas (public/toys/cloth-*.webp, by the agents' capture script, not in this repository) in
// two shapes: wider than any wide screen, and a phone held upright. The view's
// vertical field is fixed (widened on a narrow screen), so a still cropped at
// its sides (object-fit: cover) is close to what the live part draws.

export const STILL_WIDE = { src: "/toys/cloth-wide.webp", width: 1600, height: 760 };
export const STILL_TALL = { src: "/toys/cloth-tall.webp", width: 780, height: 1352 };
export const STILL_ALT =
  "An indigo curtain gathered on rings along a dark rod in a pale studio, swinging in a breeze, its pleats lit from the upper left and casting a soft shadow on the floor.";

export function Still() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 4/5)" srcSet={STILL_TALL.src} width={STILL_TALL.width} height={STILL_TALL.height} />
      <img className="still" src={STILL_WIDE.src} width={STILL_WIDE.width} height={STILL_WIDE.height} alt={STILL_ALT} decoding="async" />
    </picture>
  );
}

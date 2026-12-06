// The walk's first frame (the far side of the swell, the sun just above the
// horizon), captured from the canvas (public/toys/moor-*.webp) in two shapes:
// wider than any wide screen, and wider than any phone held upright. The
// scene's field of view is fixed vertically and the stone keeps its place
// within each shape, so a still cropped at its sides (object-fit: cover, in
// face.css) is what the live part draws: nothing jumps when it swaps. It is
// the first screen of its page, so it loads eagerly.

export const STILL_ALT =
  "A moor at dusk, rendered: dark heather under an orange horizon, a weathered standing stone on a knoll, mist in the hollows.";

export function Still() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 4/5)" srcSet="/toys/moor-tall.webp" width={600} height={1200} />
      <img className="moor-still" src="/toys/moor-wide.webp" width={1600} height={727} alt={STILL_ALT} decoding="async" />
    </picture>
  );
}

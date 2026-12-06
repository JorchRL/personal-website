// The walker's first frame, captured from its own canvas (public/toys/walker-*.webp,
// by the agents' capture script, not in this repository) in two shapes: wider than any
// wide screen, and taller than a phone held upright. The camera's field of
// view is vertical and the creature is centred, so a still cropped at its
// sides (object-fit: cover) is the frame the live part draws first.

export const STILL_WIDE = { src: "/toys/walker-wide.webp", width: 1600, height: 727 };
export const STILL_TALL = { src: "/toys/walker-tall.webp", width: 600, height: 1200 };
export const STILL_ALT =
  "A many-legged creature at dusk on a moor: a dark pod of a body on eight long jointed legs, a lamp glowing on its arched tail, boulders and heather around it under a warm horizon.";

export function Still() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 4/5)" srcSet={STILL_TALL.src} width={STILL_TALL.width} height={STILL_TALL.height} />
      <img className="still" src={STILL_WIDE.src} width={STILL_WIDE.width} height={STILL_WIDE.height} alt={STILL_ALT} decoding="async" />
    </picture>
  );
}

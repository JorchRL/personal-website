// The opening shot, captured from the toy's own canvas (public/toys/orbits-*.webp):
// Ondra as a crescent with its ring, Pell beyond it. Two shapes, wide for a
// laptop and tall for a phone; the camera's field of view is vertical, so a
// still cropped at its sides (object-fit: cover) matches what the live part
// draws in a narrower stage, and nothing jumps when it swaps.

export const STILL_WIDE = { src: "/toys/orbits-wide.webp", width: 1600, height: 900 };
export const STILL_TALL = { src: "/toys/orbits-tall.webp", width: 780, height: 1200 };
export const STILL_ALT =
  "Night side of Ondra, a planet with teal seas and rust continents, seen as a thin lit crescent with a faint ring; its grey moon Pell hangs beyond as a smaller crescent against the stars.";

export function Still() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 2/3)" srcSet={STILL_TALL.src} width={STILL_TALL.width} height={STILL_TALL.height} />
      <img className="still" src={STILL_WIDE.src} width={STILL_WIDE.width} height={STILL_WIDE.height} alt={STILL_ALT} decoding="async" />
    </picture>
  );
}

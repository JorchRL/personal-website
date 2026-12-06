// The first frame, captured from the canvas (public/toys/ocean-*.webp) in two
// shapes: wider than any wide screen, and taller than any phone held upright.
// The camera's field of view is fixed vertically and the boat keeps its place
// relative to the centre within each shape, so a still cropped at its sides
// (object-fit: cover, in face.css) is what the live part draws first. It is
// the page's first screen, so it loads eagerly.

export const STILL_ALT =
  "A rendered open sea at sunset: a small white launch with an orange roof rides long swells; the low sun lays a glittering path across the water and lights the crests from behind.";

export function Still() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 1/1)" srcSet="/toys/ocean-tall.webp" width={600} height={1100} />
      <img
        className="oc-still"
        src="/toys/ocean-wide.webp"
        width={1760}
        height={800}
        alt={STILL_ALT}
        decoding="async"
        fetchPriority="high"
      />
    </picture>
  );
}

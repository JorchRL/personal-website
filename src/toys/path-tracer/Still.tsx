// The default scene converged (4096 samples a pixel), captured from the
// toy's own canvas in the two shapes its view takes: 16:10 from 701 px wide,
// square below (public/toys/path-tracer-*.webp). The live view has exactly
// these shapes, so nothing moves when the live image replaces the still. It
// is in the page's first screen, so it loads eagerly.

export const STILL_ALT =
  "A path-traced still life on a walnut table: a teal glazed vase, a clear glass sphere throwing a caustic, a gold sphere, a copper block, a cream bowl and an orange book, lit by a window with mullions.";

export function Still() {
  return (
    <picture>
      <source media="(max-width: 700px)" srcSet="/toys/path-tracer-square.webp" width={900} height={900} />
      <img className="pt-still still" src="/toys/path-tracer-wide.webp" width={1600} height={1000} alt={STILL_ALT} decoding="async" />
    </picture>
  );
}

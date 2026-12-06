// The default world's opening frame, captured from the live canvas
// (public/toys/terrain-*.webp) in two shapes: wider than any wide screen,
// and taller than any phone held upright. The camera's vertical field of
// view is fixed for each shape, so the still cropped at its sides
// (object-fit: cover) is what the live part draws when it takes over.

export const STILL_WIDE = {
  src: "/toys/terrain-wide.webp",
  width: 1600,
  height: 800,
};
export const STILL_TALL = {
  src: "/toys/terrain-tall.webp",
  width: 600,
  height: 1200,
};
export const STILL_ALT =
  "A generated island at golden hour: eroded ridges with snow on the highest, forested valleys, a river running to a bay, haze over the far peaks.";

export function Still() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 4/5)" srcSet={STILL_TALL.src} width={STILL_TALL.width} height={STILL_TALL.height} />
      <img
        className="still"
        src={STILL_WIDE.src}
        width={STILL_WIDE.width}
        height={STILL_WIDE.height}
        alt={STILL_ALT}
        decoding="async"
      />
    </picture>
  );
}

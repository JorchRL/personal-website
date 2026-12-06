// The opening view as a picture (public/toys/constellations/still-*.webp,
// captured from the live canvas by tools/capture-still.mjs): the sky over
// Mexico City on a fixed night, in two shapes, wider than any wide screen and
// taller than any phone held upright, cropped to the stage (object-fit:
// cover). The live part opens on the current night instead, so it fades
// from this picture to its own first frame.

export const STILL_WIDE = { src: "/toys/constellations/still-wide.webp", width: 1600, height: 727 };
export const STILL_TALL = { src: "/toys/constellations/still-tall.webp", width: 600, height: 1200 };
export const STILL_ALT =
  "The night sky over Mexico City, rendered: Scorpius and Sagittarius above the southern horizon, the Milky Way rising through them, stars coloured from blue-white to orange, constellation figures drawn in fine lines.";

/** The picture fills the stage (inline, so the face needs no stylesheet). */
const FILL = { display: "block", width: "100%", height: "100%" } as const;

export function Still() {
  return (
    <picture style={FILL}>
      <source media="(max-aspect-ratio: 4/5)" srcSet={STILL_TALL.src} width={STILL_TALL.width} height={STILL_TALL.height} />
      <img
        className="cx-still"
        src={STILL_WIDE.src}
        width={STILL_WIDE.width}
        height={STILL_WIDE.height}
        alt={STILL_ALT}
        decoding="async"
        style={{ ...FILL, objectFit: "cover" }}
      />
    </picture>
  );
}

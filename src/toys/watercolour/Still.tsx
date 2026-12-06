// The sheet as the simulation leaves it once its opening blooms have dried,
// captured from the canvas (public/toys/watercolour.webp). It is the face, and
// the live part shows it until its own first frame is ready: the two match, so
// nothing jumps. White is clean paper: the image multiplies onto the page.
//
// The sheet's box and the still's placement are inline styles, so the face
// holds the same box with JavaScript off as the live part does with it on (the
// toy's own stylesheet loads only with the live part).
//
// A plain <img>, not next/image: the file is already the size it shows at,
// and next/image would add client JavaScript for nothing.

import type { CSSProperties } from "react";

/** The sheet: 3:2, no taller than 70% of the screen, centred in the frame; it carries the three pigments the live part reads. */
export const SHEET_STYLE = {
  position: "relative",
  width: "100%",
  aspectRatio: "3 / 2",
  maxWidth: "min(100%, calc(70svh * 1.5))",
  marginInline: "auto",
  "--pigment-1": "#2b4a9b",
  "--pigment-2": "#a4472a",
  "--pigment-3": "#c7922a",
} as CSSProperties;

const PAINT_STYLE: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  mixBlendMode: "multiply",
};

export function Still({ alt = "" }: { alt?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/toys/watercolour.webp"
      alt={alt}
      width={1440}
      height={960}
      loading="lazy"
      decoding="async"
      className="toy-paint"
      style={PAINT_STYLE}
    />
  );
}

// A toy set as a figure on the sheet (copied from the with-toys branch's
// src/widgets/ToyPlate.tsx; its look is plate.css, beside it): the head (its mark, an optional title and
// the live readout), the frame, and the caption with the controls beside it.
// The face renders it with the still in the frame and the controls as a
// placeholder (same box, hidden and inert, absent without JavaScript); the
// live part renders it with its canvas, readout and controls. Both have the
// same boxes, so nothing on the page moves when the live part mounts.
//
// No hooks here: the face is a server component, the live part a client one.
// The readout and the controls carry `toy-ui`: they exist only while the toy is
// live, and `pnpm verify` leaves them out when it compares the page with
// JavaScript on and off.

import type { ReactNode } from "react";

type Props = {
  /** The figure's mark: "Fig. 1", "Fig. 3.4". */
  mark: string;
  /** A title in the plate's head (on the home page); a toy's page has its h1 instead. */
  title?: string;
  /** The figure's id (and its title's: `h-<id>`). */
  id?: string;
  /** Names the figure when it has no title. */
  label?: string;
  /** The live readout, or the face's note. */
  readout: ReactNode;
  /** What fills the frame: the still, or the canvas and its overlays. */
  children: ReactNode;
  caption: ReactNode;
  /** The controls, set beside the caption. */
  controls?: ReactNode;
  /** The face's controls: reserve their box, show nothing. */
  placeholder?: boolean;
  frameClass?: string;
  /** The frame's shape as CSS aspect-ratio ("12 / 5"), and on a phone (≤ 700 px). Inline, so the face holds its box without the toy's own stylesheet. */
  aspect?: string;
  aspectNarrow?: string;
  /** Extra frame attributes, e.g. the live part's ref or data-tool. */
  frameProps?: React.HTMLAttributes<HTMLDivElement> & {
    ref?: React.Ref<HTMLDivElement>;
  };
};

export function ToyPlate({
  mark,
  title,
  id,
  label,
  readout,
  children,
  caption,
  controls,
  placeholder,
  frameClass = "",
  frameProps,
  aspect,
  aspectNarrow,
}: Props) {
  const shape = {
    ...(aspect ? { "--aspect": aspect } : {}),
    ...(aspectNarrow ? { "--aspect-narrow": aspectNarrow } : {}),
    ...frameProps?.style,
  } as React.CSSProperties;
  const titled = title && id;
  return (
    <figure
      className="plate"
      id={id}
      aria-labelledby={titled ? `h-${id}` : undefined}
      aria-label={titled ? undefined : (label ?? title)}
    >
      <div className={`plate-head grid ${titled ? "" : "untitled"}`.trim()}>
        <span className="fig">{mark}</span>
        {titled && <h2 id={`h-${id}`}>{title}</h2>}
        <span className="readout mono toy-ui" aria-live="off">
          {readout}
        </span>
      </div>
      <div {...frameProps} style={shape} className={`frame ${frameClass} ${frameProps?.className ?? ""}`.trim()}>
        {children}
      </div>
      <figcaption className="grid">
        <div className="cap">{caption}</div>
        {controls && (
          <div
            className="controls toy-ui"
            data-placeholder={placeholder ? "" : undefined}
            aria-hidden={placeholder || undefined}
            inert={placeholder || undefined}
          >
            {controls}
          </div>
        )}
      </figcaption>
    </figure>
  );
}

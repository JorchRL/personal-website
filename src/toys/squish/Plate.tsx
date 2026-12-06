// Squish as the page prints it, for both of its states: the face (the still, the
// controls held in place but hidden) and the live part (the still under the canvas
// that mount.ts adds, the controls live). The same boxes in both, so nothing on the
// page moves when the live part takes over. No hooks: the face is a server component.
//
// The frame is 16:9, and 4:5 on a phone (as on the bench, where the stage is 125vw
// tall there); the controls' look is inline, so the face holds their box without
// the toy's stylesheet.

import type { CSSProperties, ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";
import { LETTERS } from "./letters";
import { MATERIALS } from "./materials";

/** The frame Squish opens on, captured from the live part: the line-up at rest. */
export const STILL = {
  alt: "A still of Squish: five soft letters, J R L G S, lying in a row, in chrome, felt, clay, lacquer and gold.",
};

const LIST: CSSProperties = {
  listStyle: "none",
  margin: 0,
  padding: "6px 0",
  display: "flex",
  flexWrap: "wrap",
  gap: "4px 6px",
  borderTop: "1px solid var(--rule)",
  borderBottom: "1px solid var(--hair)",
};

/** A letter's label changes length with its look: one width for all five, wide enough for the longest. */
const LOOK: CSSProperties = { minWidth: "21ch", textAlign: "left" };

function Still() {
  return (
    <picture>
      <source media="(max-width: 700px)" srcSet="/toys/squish-tall.webp" width={656} height={814} />
      <img
        className="still"
        src="/toys/squish-wide.webp"
        width={1360}
        height={762}
        alt={STILL.alt}
        loading="lazy"
        decoding="async"
      />
    </picture>
  );
}

export function Plate({ no, live, readout }: { no: string; live?: boolean; readout: ReactNode }) {
  return (
    <ToyPlate
      mark={no}
      label="Squish"
      aspect="16 / 9"
      aspectNarrow="4 / 5"
      frameClass="sq-frame"
      frameProps={{ "data-stage": "" } as React.HTMLAttributes<HTMLDivElement>}
      readout={<span data-readout="">{readout}</span>}
      caption={<p>Five soft letters. Drag one; drag the floor to turn the view.</p>}
      controls={<Controls />}
      placeholder={!live}
    >
      <Still />
    </ToyPlate>
  );
}

/**
 * The bench's controls, as its index.html had them; mount.ts finds them by data-action.
 * Each letter's button opens with the label mount.ts will write on it (a letter's first
 * look is the material of its own number), so the row is the same size in the face.
 */
function Controls() {
  return (
    <ul className="sq-controls" style={LIST}>
      <li>
        <button type="button" data-action="drop" disabled>
          Drop again
        </button>
      </li>
      <li>
        <button type="button" data-action="line" disabled>
          Line up
        </button>
      </li>
      {LETTERS.map((letter, li) => (
        <li key={letter.name}>
          <button type="button" data-action="look" data-letter={li} disabled style={LOOK}>
            {letter.name} · {MATERIALS[li].name}
          </button>
        </li>
      ))}
    </ul>
  );
}

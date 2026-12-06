// The Watercolour set as a figure on its page: <ToyPlate> with the sheet in
// its frame, its caption, and the technique switches beside it. The face
// renders it with the still and the switches as a placeholder; the live part
// with its canvas, readout and live switches.
//
// No hooks here: the face is a server component, the live part a client one.

import type { ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";

export type Technique = "granulation" | "edges" | "height" | "wetDark";
export type Techniques = Record<Technique, boolean>;

export const INITIAL_TECHNIQUES: Techniques = {
  granulation: true,
  edges: true,
  height: true,
  wetDark: true,
};

const LABELS: { name: Technique; label: string }[] = [
  { name: "granulation", label: "Granulation" },
  { name: "edges", label: "Dark edges" },
  { name: "height", label: "Paper height" },
  { name: "wetDark", label: "Wet darkening" },
];

export function TechniqueControls({
  techniques,
  onToggle,
  onReplay,
}: {
  techniques: Techniques;
  onToggle?: (name: Technique) => void;
  onReplay?: () => void;
}) {
  return (
    <dl className="mono">
      <dt>
        <b>a</b>Techniques
      </dt>
      <dd>
        {LABELS.map(({ name, label }) => (
          <button
            key={name}
            type="button"
            aria-pressed={techniques[name]}
            disabled={!onToggle}
            onClick={onToggle ? () => onToggle(name) : undefined}
          >
            {label}
          </button>
        ))}
      </dd>
      <dt>
        <b>b</b>Sheet
      </dt>
      <dd>
        <button type="button" disabled={!onReplay} onClick={onReplay}>
          Replay the opening
        </button>
      </dd>
    </dl>
  );
}

type Props = {
  no?: string;
  readout: ReactNode;
  controls: ReactNode;
  placeholder?: boolean;
  children: ReactNode;
};

export function WatercolourPlate({ no = "Fig.", readout, controls, placeholder, children }: Props) {
  return (
    <ToyPlate
      mark={no}
      label="Watercolour"
      readout={readout}
      frameClass="paper-frame"
      controls={controls}
      placeholder={placeholder}
      caption={
        <p>
          <b>{no} — Wet paper.</b> Drag across the sheet to paint; the brush moves to the next pigment after each
          stroke, or pick one from the chips. Strokes run dry as they go. The technique switches change how new paint
          behaves; replay the opening to see the three first drops again.
        </p>
      }
    >
      <div className="toy-stage">{children}</div>
    </ToyPlate>
  );
}

// The ripple tank as the sheet prints it: <ToyPlate> with its caption and its
// lettered controls. The face renders it with the still and the controls as a
// placeholder; the live part with its canvas, readout and live controls. The
// toy's page has the title (its h1), so the plate has none.
//
// No hooks here: the face is a server component, the live part a client one.

import { Fragment, type ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";
import { SCENE_NAMES, type SceneName } from "./scenes";

export type Mode = 0 | 1 | 2;
export type Tool = "strike" | "wall" | "erase";

export type ControlState = {
  scene: SceneName;
  mode: Mode;
  lambda: number;
  tool: Tool;
  absorb: boolean;
  running: boolean;
};

export type Action =
  | { scene: SceneName }
  | { mode: Mode }
  | { lambda: -1 | 1 }
  | { tool: Tool }
  | { absorb: boolean }
  | { run: true }
  | { strike: true }
  | { reset: true };

export const INITIAL: ControlState = {
  scene: "array",
  mode: 0,
  lambda: 20,
  tool: "strike",
  absorb: true,
  running: true,
};

const MODES: { mode: Mode; label: string }[] = [
  { mode: 0, label: "Halftone" },
  { mode: 1, label: "Contour" },
  { mode: 2, label: "Tone" },
];

const TOOLS: { tool: Tool; label: string }[] = [
  { tool: "strike", label: "Strike" },
  { tool: "wall", label: "Draw wall" },
  { tool: "erase", label: "Erase" },
];

export function Controls({ state, on }: { state: ControlState; on?: (action: Action) => void }) {
  const button = (label: string, action: Action, pressed?: boolean, aria?: string) => (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={aria}
      onClick={on ? () => on(action) : undefined}
      disabled={!on}
    >
      {label}
    </button>
  );
  return (
    <dl className="mono">
      <dt>
        <b>a</b>Scene
      </dt>
      <dd>
        {SCENE_NAMES.map((s) => (
          <Fragment key={s.name}>{button(s.label, { scene: s.name }, state.scene === s.name)}</Fragment>
        ))}
      </dd>
      <dt>
        <b>b</b>Print
      </dt>
      <dd>
        {MODES.map((m) => (
          <Fragment key={m.mode}>{button(m.label, { mode: m.mode }, state.mode === m.mode)}</Fragment>
        ))}
      </dd>
      <dt>
        <b>c</b>Wavelength
      </dt>
      <dd>
        {button("−", { lambda: -1 }, undefined, "Shorter wavelength")}
        <output>λ = {state.lambda} cells</output>
        {button("+", { lambda: 1 }, undefined, "Longer wavelength")}
      </dd>
      <dt>
        <b>d</b>Pointer
      </dt>
      <dd>
        {TOOLS.map((t) => (
          <Fragment key={t.tool}>{button(t.label, { tool: t.tool }, state.tool === t.tool)}</Fragment>
        ))}
        {button("Strike centre", { strike: true }, undefined, "Strike the centre of the plate")}
      </dd>
      <dt>
        <b>e</b>Edges
      </dt>
      <dd>
        {button("Sponge layer", { absorb: true }, state.absorb)}
        {button("Hard walls", { absorb: false }, !state.absorb)}
      </dd>
      <dt>
        <b>f</b>Clock
      </dt>
      <dd>
        {button(state.running ? "Pause" : "Run", { run: true })}
        {button("Reset scene", { reset: true })}
      </dd>
    </dl>
  );
}

type Props = {
  /** The figure's mark. */
  no?: string;
  readout: ReactNode;
  children: ReactNode;
  controls: ReactNode;
  placeholder?: boolean;
  frameProps?: React.HTMLAttributes<HTMLDivElement> & {
    ref?: React.Ref<HTMLDivElement>;
  };
};

export function Plate({ no = "Fig. 1", readout, children, controls, placeholder, frameProps }: Props) {
  return (
    <ToyPlate
      mark={no}
      id="tank"
      label="Ripple tank"
      readout={readout}
      frameClass="ripple"
      aspect="12 / 5"
      aspectNarrow="1 / 1.05"
      frameProps={frameProps}
      controls={controls}
      placeholder={placeholder}
      caption={
        <p>
          <b>{no} — Waves on a plate.</b> The scalar wave equation <em>∂²u/∂t² = c(x)²∇²u</em>, stepped on the GPU with
          a leapfrog finite-difference scheme in float textures, six steps a frame, with a sponge layer at the edges so
          nothing reflects back in. Walls are cells where <em>c = 0</em>; the lens is a region where waves travel at 0.6{" "}
          <em>c</em>. The plate is printed as a 45° halftone screen in a fragment shader. Strike it with a click or a
          tap, or with Strike centre from the keyboard; drag to leave a wake.
        </p>
      }
    >
      {children}
    </ToyPlate>
  );
}

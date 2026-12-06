// The toy as the sheet prints it: <ToyPlate> with its caption and lettered
// controls. The face renders it with the still and the controls as a
// placeholder; the live part with its canvases, readout and live controls.
//
// No hooks here: the face is a server component, the live part a client one.

import { Fragment, type ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";
import { DEFAULT_CAR, DEFAULT_FLAGS, type Flags, type Grip } from "./model";

export type View = "circuit" | "follow";

export type ControlState = {
  grip: Grip;
  frontWeight: number;
  brakeBias: number;
  cgHeight: number;
  stiffness: number;
  flags: Flags;
  autoIdle: boolean;
  ghost: boolean;
  view: View;
  running: boolean;
};

export const INITIAL: ControlState = {
  grip: "dry",
  frontWeight: DEFAULT_CAR.frontWeight,
  brakeBias: DEFAULT_CAR.brakeBias,
  cgHeight: DEFAULT_CAR.cgHeight,
  stiffness: 1,
  flags: DEFAULT_FLAGS,
  autoIdle: true,
  ghost: true,
  view: "circuit",
  running: true,
};

export type Slider = "frontWeight" | "brakeBias" | "cgHeight" | "stiffness";

export type Action =
  | { grip: Grip }
  | { slider: Slider; value: number }
  | { flag: keyof Flags }
  | { autoIdle: true }
  | { ghost: true }
  | { view: View }
  | { run: true }
  | { reset: true };

const GRIPS: { grip: Grip; label: string }[] = [
  { grip: "dry", label: "Dry μ 1.10" },
  { grip: "damp", label: "Damp 0.85" },
  { grip: "wet", label: "Wet 0.62" },
];

export const SLIDERS: {
  key: Slider;
  letter: string;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}[] = [
  { key: "frontWeight", letter: "c", label: "Weight front", min: 0.4, max: 0.62, step: 0.01, format: (v) => `${Math.round(v * 100)}%` },
  { key: "brakeBias", letter: "d", label: "Brake bias", min: 0.5, max: 0.8, step: 0.01, format: (v) => `${Math.round(v * 100)}% front` },
  { key: "cgHeight", letter: "e", label: "CG height", min: 0.3, max: 0.7, step: 0.01, format: (v) => `${v.toFixed(2)} m` },
  { key: "stiffness", letter: "f", label: "Tyre stiffness", min: 0.6, max: 1.6, step: 0.05, format: (v) => `${v.toFixed(2)}×` },
];

const FLAGS: { flag: keyof Flags; label: string }[] = [
  { flag: "combinedSlip", label: "Combined slip" },
  { flag: "loadSensitivity", label: "Load sensitivity" },
  { flag: "loadTransfer", label: "Load transfer" },
];

// The sliders' and the keys' look is inline, not in the toy's stylesheet: the
// face prints the same controls and caption before that stylesheet loads, so
// they keep one size with JavaScript off and on.
const RANGE_STYLE = { width: "min(180px, 52%)", margin: "0 6px 0 7px", accentColor: "var(--ink)" };
const KBD_STYLE = {
  fontFamily: "var(--mono)",
  fontSize: "11px",
  padding: "0 4px",
  border: "1px solid var(--hair)",
  color: "var(--ink)",
};

function K({ children }: { children: ReactNode }) {
  return <kbd style={KBD_STYLE}>{children}</kbd>;
}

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
        <b>a</b>Driver
      </dt>
      <dd>
        {button("Auto-drive when idle", { autoIdle: true }, state.autoIdle)}
        {button(state.running ? "Pause" : "Run", { run: true })}
        {button("Reset", { reset: true }, undefined, "Reset: the car to the start, laps and marks cleared")}
      </dd>
      <dt>
        <b>b</b>Grip
      </dt>
      <dd>
        {GRIPS.map((g) => (
          <Fragment key={g.grip}>{button(g.label, { grip: g.grip }, state.grip === g.grip)}</Fragment>
        ))}
      </dd>
      {SLIDERS.map((s) => {
        const id = `tt-${s.key}`;
        return (
          <Fragment key={s.key}>
            <dt>
              <b>{s.letter}</b>
              <label htmlFor={id}>{s.label}</label>
            </dt>
            <dd className="tt-range">
              <input
                id={id}
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={state[s.key]}
                disabled={!on}
                style={RANGE_STYLE}
                onChange={on ? (e) => on({ slider: s.key, value: Number(e.currentTarget.value) }) : undefined}
              />
              <output htmlFor={id} style={{ textAlign: "left" }}>{s.format(state[s.key])}</output>
            </dd>
          </Fragment>
        );
      })}
      <dt>
        <b>g</b>Model
      </dt>
      <dd>
        {FLAGS.map((f) => (
          <Fragment key={f.flag}>{button(f.label, { flag: f.flag }, state.flags[f.flag])}</Fragment>
        ))}
      </dd>
      <dt>
        <b>h</b>View
      </dt>
      <dd>
        {button("Circuit", { view: "circuit" }, state.view === "circuit")}
        {button("Follow", { view: "follow" }, state.view === "follow")}
        {button("Ghost lap", { ghost: true }, state.ghost)}
      </dd>
    </dl>
  );
}

type Props = {
  no?: string;
  readout: ReactNode;
  children: ReactNode;
  controls: ReactNode;
  placeholder?: boolean;
  frameProps?: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> };
};

export function Plate({ no = "Fig. 1", readout, children, controls, placeholder, frameProps }: Props) {
  return (
    <ToyPlate
      mark={no}
      id="tyres"
      label="Tyre telemetry"
      readout={readout}
      frameClass="tyre"
      frameProps={frameProps}
      controls={controls}
      placeholder={placeholder}
      caption={
        <>
          <p>
            <b>{no} — Four tyres at work.</b> A planar four-wheel car on a short circuit, stepped at 480 Hz. Each tyre
            has its own load, slip angle <em>α</em> and slip ratio <em>κ</em>, and its force comes from Pacejka’s Magic
            Formula with load sensitivity and combined slip. Beside the plan (below it on a phone), each tyre’s force inside its friction
            circle (forward up, left left; the circle grows and shrinks with the tyre’s load); below them the
            lateral curves at each tyre’s load now, with where each tyre is on its curve; then the g-g diagram, the
            balance between front and rear slip angles, and ten seconds of traces.
          </p>
          <p className="tt-keys" style={{ marginTop: "10px" }}>
            Drive: select the plan, then <K>↑</K> <K>↓</K> <K>←</K> <K>→</K> or <K>W</K>{" "}
            <K>A</K> <K>S</K> <K>D</K>; <K>R</K> puts the car back on the track; <K>Esc</K> hands
            it back to the auto-driver. On a phone, the pedals and steering on the plan; a gamepad works too. Left
            alone, the auto-driver laps.
          </p>
        </>
      }
    >
      {children}
    </ToyPlate>
  );
}

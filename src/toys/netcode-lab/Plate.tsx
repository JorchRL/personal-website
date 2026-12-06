// The netcode lab as the sheet prints it: <ToyPlate> around three views (Player
// 1's client, the server, Player 2's client), each with its readouts, then the
// two connections' packet timelines, then the caption and the lettered
// controls. The face renders it with stills in the canvases' places, dashes for
// the readouts and the controls as a placeholder; the live part renders the
// same boxes with its canvases, numbers and live controls, so nothing moves
// when it mounts.
//
// No hooks here: the face is a server component, the live part a client one.
//
// The sheet's layout is in inline styles (st, below), and its two media
// queries in face.css: the face prints before the toy's own stylesheet loads
// (netcode-lab.css, with the live part), so the face and the live part share
// one box with JavaScript off and on. netcode-lab.css holds only what does not
// move anything: colours, hover and focus, the sliders' track and thumb.

import { Fragment, type CSSProperties, type ReactNode } from "react";
import { ToyPlate } from "../kit/ToyPlate";
import { PRESETS, RATES, type PresetName } from "./presets";
import type { Techniques } from "./sim";

export type Slot = "p1" | "server" | "p2" | "line0" | "line1";

const legendMark: CSSProperties = { fontStyle: "normal", display: "inline-block" };
const lane: CSSProperties = {
  position: "absolute",
  left: 0,
  fontSize: 10,
  fontWeight: 600,
  lineHeight: "12px",
  paddingRight: 6,
  background: "var(--paper)",
  letterSpacing: "0.04em",
};

/** The sheet's inline styles (see the head of this file). */
export const st = {
  frame: { padding: "14px 0 12px", overflow: "visible" },
  vhead: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
    height: 26,
    fontSize: 12,
    letterSpacing: "0.02em",
    whiteSpace: "nowrap",
  },
  letter: { fontWeight: 600, color: "var(--accent-ink)" },
  vtitle: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" },
  vnote: { marginLeft: "auto", color: "var(--ink-3)", fontSize: 11 },
  fire: {
    font: "inherit",
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.04em",
    borderWidth: 1,
    borderStyle: "solid",
    borderRadius: 0,
    padding: "1px 12px",
  },
  arena: { position: "relative", aspectRatio: "16 / 10", border: "1px solid var(--rule)", background: "var(--paper)" },
  still: { position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" },
  traceStill: { objectFit: "cover", objectPosition: "right center" },
  ro: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    margin: 0,
    borderBottom: "1px solid var(--hair)",
  },
  roCell: { padding: "5px 0 4px", borderTop: "1px solid var(--hair)", minWidth: 0 },
  roDt: { fontSize: 10, letterSpacing: "0.04em", color: "var(--ink-3)", whiteSpace: "nowrap" },
  roDd: {
    margin: 0,
    fontSize: 12,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  lines: { marginTop: 22 },
  nextLine: { marginTop: 10 },
  trace: { position: "relative", height: 86, overflow: "hidden" },
  laneC: { ...lane, top: 8 },
  laneS: { ...lane, bottom: 18 },
  legend: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px 18px",
    margin: "10px 0 0",
    fontSize: 11,
    color: "var(--ink-2)",
  },
  legendItem: { display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" },
  up: { ...legendMark, width: 16, height: 0, borderTop: "1px solid var(--ink)", transform: "rotate(28deg)" },
  down: { ...legendMark, width: 16, height: 0, borderTop: "1px dashed var(--ink-3)", transform: "rotate(-28deg)" },
  accentMark: { ...legendMark, color: "var(--accent)", fontWeight: 600 },
  fireMark: { ...legendMark, width: 7, height: 7, background: "var(--accent)", transform: "rotate(45deg)" },
  scale: { color: "var(--ink-3)" },
  range: { display: "inline-flex", alignItems: "center", gap: 6, marginRight: 10, fontSize: 12 },
  rangeLabel: { color: "var(--ink-2)", minWidth: "3.2em" },
  rangeInput: { width: 112, margin: 0, background: "transparent", cursor: "pointer" },
  rangeOutput: { minWidth: "4em", textAlign: "right" },
} satisfies Record<string, CSSProperties>;

export type ClientReadout = {
  rtt: string;
  pending: string;
  corrections: string;
  error: string;
  interp: string;
  age: string;
};

export type ServerReadout = {
  tick: string;
  rate: string;
  p1: string;
  p2: string;
  shots: string;
  rewind: string;
};

export type Readouts = { clients: [ClientReadout, ClientReadout]; server: ServerReadout };

const DASH = "—";
export const NO_READOUTS: Readouts = {
  clients: [0, 1].map(() => ({ rtt: DASH, pending: DASH, corrections: DASH, error: DASH, interp: DASH, age: DASH })) as [
    ClientReadout,
    ClientReadout,
  ],
  server: { tick: DASH, rate: DASH, p1: DASH, p2: DASH, shots: DASH, rewind: DASH },
};

export type ControlState = {
  preset: PresetName | null;
  techniques: Techniques;
  latency: [number, number];
  jitter: number;
  /** Percent. */
  loss: number;
  tickRate: number;
  sendRate: number;
  p2: "script" | "keys";
  running: boolean;
  speed: number;
};

export type Action =
  | { preset: PresetName }
  | { technique: keyof Techniques }
  | { latency: [0 | 1, number] }
  | { jitter: number }
  | { loss: number }
  | { tickRate: number }
  | { sendRate: number }
  | { p2: "script" | "keys" }
  | { run: true }
  | { step: true }
  | { speed: number }
  | { reset: true }
  | { fire: true };

export const TECHNIQUES: { key: keyof Techniques; label: string }[] = [
  { key: "prediction", label: "Prediction" },
  { key: "reconciliation", label: "Reconciliation" },
  { key: "interpolation", label: "Interpolation" },
  { key: "lagCompensation", label: "Lag compensation" },
  { key: "redundancy", label: "Input redundancy" },
];

const SPEEDS = [
  { speed: 1, label: "1×" },
  { speed: 0.25, label: "¼×" },
  { speed: 0.1, label: "⅒×" },
];

export function Controls({ state, on }: { state: ControlState; on?: (action: Action) => void }) {
  const button = (label: string, action: Action, pressed?: boolean, extra: { aria?: string; disabled?: boolean } = {}) => (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={extra.aria}
      onClick={on ? () => on(action) : undefined}
      disabled={!on || extra.disabled}
    >
      {label}
    </button>
  );
  const range = (
    id: string,
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    unit: string,
    act: (v: number) => Action,
  ) => (
    <span className="nl-range" style={st.range}>
      <label htmlFor={id} style={st.rangeLabel}>
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={!on}
        style={st.rangeInput}
        onChange={on ? (e) => on(act(Number(e.currentTarget.value))) : undefined}
        aria-valuetext={`${value} ${unit}`}
      />
      <output htmlFor={id} style={st.rangeOutput}>
        {value}
        {unit === "%" ? "%" : ` ${unit}`}
      </output>
    </span>
  );
  return (
    <dl className="mono nl-controls">
      <dt>
        <b>a</b>Preset
      </dt>
      <dd>
        {PRESETS.map((p) => (
          <Fragment key={p.name}>{button(p.label, { preset: p.name }, state.preset === p.name)}</Fragment>
        ))}
      </dd>
      <dt>
        <b>b</b>Techniques
      </dt>
      <dd>
        {TECHNIQUES.map((t) => (
          <Fragment key={t.key}>
            {button(t.label, { technique: t.key }, state.techniques[t.key], {
              disabled: t.key === "reconciliation" && !state.techniques.prediction,
            })}
          </Fragment>
        ))}
      </dd>
      <dt>
        <b>c</b>Latency
      </dt>
      <dd>
        {range("nl-lat-0", "P1", state.latency[0], 0, 500, 10, "ms", (v) => ({ latency: [0, v] }))}
        {range("nl-lat-1", "P2", state.latency[1], 0, 500, 10, "ms", (v) => ({ latency: [1, v] }))}
      </dd>
      <dt>
        <b>d</b>Link
      </dt>
      <dd>
        {range("nl-jitter", "Jitter", state.jitter, 0, 150, 5, "ms", (v) => ({ jitter: v }))}
        {range("nl-loss", "Loss", state.loss, 0, 30, 1, "%", (v) => ({ loss: v }))}
      </dd>
      <dt>
        <b>e</b>Server tick
      </dt>
      <dd>
        {RATES.map((r) => (
          <Fragment key={r}>
            {button(`${r} Hz`, { tickRate: r }, state.tickRate === r, { aria: `Server tick ${r} Hz` })}
          </Fragment>
        ))}
      </dd>
      <dt>
        <b>f</b>Client send
      </dt>
      <dd>
        {RATES.map((r) => (
          <Fragment key={r}>
            {button(`${r} Hz`, { sendRate: r }, state.sendRate === r, { aria: `Client send rate ${r} Hz` })}
          </Fragment>
        ))}
      </dd>
      <dt>
        <b>g</b>Player 2
      </dt>
      <dd>
        {button("Patrol", { p2: "script" }, state.p2 === "script")}
        {button("Keys I J K L, U", { p2: "keys" }, state.p2 === "keys", { aria: "Drive player 2 with I J K L, U to fire" })}
      </dd>
      <dt>
        <b>h</b>Clock
      </dt>
      <dd>
        {button(state.running ? "Pause" : "Run", { run: true })}
        {button("Step one tick", { step: true })}
        {SPEEDS.map((s) => (
          <Fragment key={s.speed}>
            {button(s.label, { speed: s.speed }, state.speed === s.speed, { aria: `Speed ${s.label}` })}
          </Fragment>
        ))}
        {button("Reset", { reset: true })}
      </dd>
    </dl>
  );
}

type ViewProps = {
  slot: "p1" | "server" | "p2";
  letter: string;
  title: string;
  note: ReactNode;
  children: ReactNode;
  readouts: [string, string][];
  arenaProps?: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> };
};

function View({ slot, letter, title, note, children, readouts, arenaProps }: ViewProps) {
  return (
    <section className={`nl-view nl-${slot}`} aria-label={title}>
      <header className="nl-vhead mono" style={st.vhead}>
        <span className="nl-letter" style={st.letter}>
          {letter}
        </span>
        <span className="nl-vtitle" style={st.vtitle}>
          {title}
        </span>
        <span className="nl-vnote" style={st.vnote}>
          {note}
        </span>
      </header>
      <div
        {...arenaProps}
        className={`nl-arena ${arenaProps?.className ?? ""}`.trim()}
        style={st.arena}
        data-slot={slot}
      >
        {children}
      </div>
      <dl className="nl-ro mono" style={st.ro}>
        {readouts.map(([k, v]) => (
          <div key={k} style={st.roCell}>
            <dt style={st.roDt}>{k}</dt>
            <dd style={st.roDd}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const clientRows = (r: ClientReadout, other: string): [string, string][] => [
  ["RTT", r.rtt],
  ["Unacked", r.pending],
  ["Fixes/s", r.corrections],
  ["Error", r.error],
  ["Interp.", r.interp],
  [`${other} age`, r.age],
];

type SheetProps = {
  /** What fills each canvas's box: a still, or the canvas's host. */
  slots: Record<Slot, ReactNode>;
  readouts: Readouts;
  p2: "script" | "keys";
  /** The fire button's handler; absent on the face. */
  onFire?: () => void;
  p1Props?: ViewProps["arenaProps"];
};

export function Sheet({ slots, readouts, p2, onFire, p1Props }: SheetProps) {
  const s = readouts.server;
  return (
    <>
      <div className="nl-views">
        <View
          slot="p1"
          letter="A"
          title="Player 1 · client"
          note={
            <button type="button" className="nl-fire" style={st.fire} onClick={onFire} disabled={!onFire}>
              Fire
            </button>
          }
          readouts={clientRows(readouts.clients[0], "P2")}
          arenaProps={p1Props}
        >
          {slots.p1}
        </View>
        <View
          slot="server"
          letter="B"
          title="Server"
          note="authoritative"
          readouts={[
            ["Tick", s.tick],
            ["Rate", s.rate],
            ["P1 cmd", s.p1],
            ["P2 cmd", s.p2],
            ["Hits", s.shots],
            ["Rewind", s.rewind],
          ]}
        >
          {slots.server}
        </View>
        <View
          slot="p2"
          letter="C"
          title="Player 2 · client"
          note={p2 === "script" ? "patrol" : "keys I J K L"}
          readouts={clientRows(readouts.clients[1], "P1")}
        >
          {slots.p2}
        </View>
      </div>
      <div className="nl-lines" style={st.lines}>
        {(["line0", "line1"] as const).map((slot, i) => (
          <div className="nl-line" key={slot} style={i > 0 ? st.nextLine : undefined}>
            <div className="nl-trace" style={st.trace} data-slot={slot}>
              {slots[slot]}
              <span className="nl-lane nl-lane-c mono" style={st.laneC} aria-hidden="true">
                P{i + 1}
              </span>
              <span className="nl-lane nl-lane-s mono" style={st.laneS} aria-hidden="true">
                SRV
              </span>
            </div>
          </div>
        ))}
        <p className="nl-legend mono" style={st.legend} aria-hidden="true">
          <span style={st.legendItem}>
            <i style={st.up} /> input packet
          </span>
          <span style={st.legendItem}>
            <i style={st.down} /> snapshot
          </span>
          <span style={st.legendItem}>
            <i style={st.accentMark}>×</i> lost
          </span>
          <span style={st.legendItem}>
            <i style={st.accentMark}>▾</i> correction
          </span>
          <span style={st.legendItem}>
            <i style={st.fireMark} /> shot
          </span>
          <span className="lg-scale" style={{ ...st.legendItem, ...st.scale }}>
            grid 100 ms · now at right
          </span>
        </p>
      </div>
    </>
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

export function NetPlate({ no = "Fig. 1", readout, children, controls, placeholder, frameProps }: Props) {
  return (
    <ToyPlate
      mark={no}
      id="netlab"
      label="Netcode lab"
      readout={readout}
      frameClass="netlab"
      frameProps={{ ...frameProps, style: st.frame }}
      controls={controls}
      placeholder={placeholder}
      caption={
        <>
          <p>
            <b>{no} — One world, three views.</b> Two clients and an authoritative server, joined by a simulated
            network with its own latency, jitter and loss, all in this page and seeded, so a run repeats exactly. The
            server ticks at a fixed rate; each client samples its input 60 times a second.
          </p>
          <p style={{ marginTop: 8 }}>
            Drive player 1 with the arrow keys or W A S D once view A has focus (click it), or drag in it; Space or
            Fire shoots at player 2 as you see it. Then choose <em>All off, 250 ms</em> and switch the techniques on
            one at a time.
          </p>
        </>
      }
    >
      {children}
    </ToyPlate>
  );
}

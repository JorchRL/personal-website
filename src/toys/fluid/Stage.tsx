// The toy's stage as the sheet prints it: the figure (its head with the live
// readout, the bath's frame, the caption) and the panel beside it (the
// lettered controls, then the instruments: a title block of readings and the
// pressure solve's convergence plot). The face renders it with the still,
// the starting settings and every control disabled; the live part with its
// canvas, the live values and handlers. Same boxes either way, so nothing
// moves when the live part mounts.
//
// The figure's head and frame use the plate's classes (kit/plate.css) and the
// stage's box is in face.css, so the face reads right before fluid.css (the
// live part's stylesheet) loads.
//
// No hooks here: the face is a server component, the live part a client one.
// Everything the live part adds carries `toy-ui` (pnpm verify leaves it out
// when it compares the page with JavaScript on and off).

import type { ReactNode, Ref } from "react";
import type { Readings } from "./engine";
import {
  buoyancyOf,
  jacobiCheckpoints,
  confinementOf,
  inkHalfLife,
  sci,
  viscosityOf,
  type Settings,
} from "./params";
import { SCENES, SCENE_LIST } from "./scenes";

export type Handlers = {
  set: (patch: Partial<Settings>) => void;
  act: (action: "reset" | "step" | "clear-walls" | "drop" | "run") => void;
  steps: (key: "iterations" | "pcg", by: -1 | 1) => void;
};

type Props = {
  no: string;
  settings: Settings;
  readings: Readings | null;
  on?: Handlers;
  /** What fills the frame: the still, or the canvas host and its overlays. */
  children: ReactNode;
  frameRef?: Ref<HTMLDivElement>;
  /** The frame's data-tool, for its cursor. */
  tool?: string;
};

const VIEW_LABELS: [Settings["view"], string][] = [
  ["ink", "Ink"],
  ["flow", "Flow"],
  ["pressure", "Pressure"],
  ["vorticity", "Vorticity"],
  ["divergence", "Divergence"],
];

/** The bath's shape, inline so the face holds it without the toy's stylesheet (kit/plate.css reads it). */
const SHAPE = { "--aspect": "16 / 10", "--aspect-narrow": "4 / 5" } as React.CSSProperties;

const ms = (x: number | null, d = 1) => (x === null ? "—" : `${x.toFixed(d)} ms`);

export function FluidStage({ no, settings: s, readings: r, on, children, frameRef, tool }: Props) {
  const scene = SCENES[s.scene];
  const live = r && r.phase === "live";
  const readout = !r ? (
    "Still frame · the opening"
  ) : (
    <>
      {`${r.grid[0]}×${r.grid[1]} cells · `}
      <span className="ro-opt">{`${r.format} · `}</span>
      {live ? (s.running ? `frame ${ms(r.frameMs)}` : "paused") : "warming"}
      {r.gpuMs !== null ? ` · GPU ${ms(r.gpuMs, 2)}` : ""}
    </>
  );
  return (
    <div className="fl-stage">
      <figure className="fl-fig" aria-labelledby="fl-cap">
        <div className="plate-head grid untitled">
          <span className="fig">{no}</span>
          <span className="readout mono toy-ui" aria-live="off">
            {readout}
          </span>
        </div>
        <div ref={frameRef} className="fl-frame frame" style={SHAPE} data-tool={tool ?? s.tool}>
          <i className="fl-crop tl" aria-hidden="true" />
          <i className="fl-crop tr" aria-hidden="true" />
          <i className="fl-crop bl" aria-hidden="true" />
          <i className="fl-crop br" aria-hidden="true" />
          {children}
        </div>
        <figcaption id="fl-cap" className="fl-cap">
          <p>
            <b>{no} — {scene.label}.</b> <span className="toy-ui">{scene.note}</span>
          </p>
          <p className="fl-how">
            Two-dimensional incompressible Navier–Stokes on a staggered grid (256 cells across at High quality),
            stepped on the GPU 60 times a simulated second: advection, forces, viscosity, then a pressure projection
            that leaves the velocity divergence-free. Drag to stir (several fingers at once on a touch screen). From the keyboard,
            focus the bath: the arrow keys stir, Space drops ink.
          </p>
        </figcaption>
      </figure>
      <Panel s={s} r={r} on={on} />
    </div>
  );
}

function Panel({ s, r, on }: { s: Settings; r: Readings | null; on?: Handlers }) {
  const disabled = !on;
  const button = (label: string, pressed: boolean | undefined, onClick: () => void, aria?: string) => (
    <button type="button" aria-pressed={pressed} aria-label={aria} disabled={disabled} onClick={on ? onClick : undefined}>
      {label}
    </button>
  );
  const set = (patch: Partial<Settings>) => () => on?.set(patch);
  const slider = (
    id: string,
    label: string,
    value: number,
    key: "confinement" | "viscosity" | "fade" | "buoyancy",
    shown: string,
    off?: boolean,
  ) => (
    <div className="fl-slider">
      <label htmlFor={`fl-${id}`} className="fl-sr">
        {label}
      </label>
      <input
        id={`fl-${id}`}
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        disabled={disabled || off}
        aria-valuetext={shown}
        onChange={on ? (e) => on.set({ [key]: Number(e.target.value) }) : undefined}
        style={{ "--f": `${value * 100}%` } as React.CSSProperties}
      />
      <output htmlFor={`fl-${id}`}>{shown}</output>
    </div>
  );
  const nu = viscosityOf(s.viscosity);
  const half = inkHalfLife(s.fade);
  const iterations = s.solver === "jacobi" ? s.iterations : s.pcg;
  return (
    <aside className="fl-panel toy-ui" aria-label="Controls and instruments" data-placeholder={on ? undefined : ""}>
      <dl className="fl-controls mono">
        <dt>
          <b>a</b>Scene
        </dt>
        <dd>{SCENE_LIST.map((n) => <span key={n}>{button(SCENES[n].label, s.scene === n, set({ scene: n }))}</span>)}</dd>
        <dt>
          <b>b</b>View
        </dt>
        <dd>{VIEW_LABELS.map(([v, l]) => <span key={v}>{button(l, s.view === v, set({ view: v }))}</span>)}</dd>
        <dt>
          <b>c</b>Hand
        </dt>
        <dd>
          {button("Stir", s.tool === "stir", set({ tool: "stir" }))}
          {button("Draw wall", s.tool === "wall", set({ tool: "wall" }))}
          {button("Erase", s.tool === "erase", set({ tool: "erase" }))}
          {button("Clear walls", undefined, () => on?.act("clear-walls"))}
        </dd>
        <dt>
          <b>d</b>Ink
        </dt>
        <dd>
          {(["Sumi", "Prussian", "Vermilion", "Water"] as const).map((l, i) => (
            <span key={l} className={`fl-ink ink-${i}`}>
              {button(l, s.ink === i, set({ ink: i as Settings["ink"] }))}
            </span>
          ))}
          {button("Drop", undefined, () => on?.act("drop"), "Drop ink at the pen")}
        </dd>
        <dt>
          <b>e</b>Advection
        </dt>
        <dd>
          {button("Semi-Lagrangian", s.advection === "sl", set({ advection: "sl" }))}
          {button("MacCormack", s.advection === "maccormack", set({ advection: "maccormack" }))}
          {button("BFECC", s.advection === "bfecc", set({ advection: "bfecc" }))}
        </dd>
        <dt>
          <b>f</b>Pressure
        </dt>
        <dd>
          {button("Jacobi", s.solver === "jacobi", set({ solver: "jacobi" }))}
          {button("Multigrid PCG", s.solver === "multigrid", set({ solver: "multigrid" }))}
          <span className="fl-stepper">
            {button("−", undefined, () => on?.steps(s.solver === "jacobi" ? "iterations" : "pcg", -1), "Fewer iterations")}
            <output>{`${iterations} it.`}</output>
            {button("+", undefined, () => on?.steps(s.solver === "jacobi" ? "iterations" : "pcg", 1), "More iterations")}
          </span>
        </dd>
        <dt>
          <b>g</b>Confinement
        </dt>
        <dd>
          {button(s.vorticity ? "On" : "Off", s.vorticity, set({ vorticity: !s.vorticity }), "Vorticity confinement")}
          {slider("eps", "Confinement strength", s.confinement, "confinement", `ε ${confinementOf(s.confinement).toFixed(2)}`, !s.vorticity)}
        </dd>
        <dt>
          <b>h</b>Viscosity
        </dt>
        <dd>{slider("nu", "Viscosity", s.viscosity, "viscosity", nu === 0 ? "ν 0" : `ν ${sci(nu)}`)}</dd>
        <dt>
          <b>i</b>Ink fade
        </dt>
        <dd>{slider("fade", "Ink fade", s.fade, "fade", half === Infinity ? "none" : `½ in ${half.toFixed(0)} s`)}</dd>
        <dt>
          <b>j</b>Smoke
        </dt>
        <dd>
          {button(s.smoke ? "On" : "Off", s.smoke, set({ smoke: !s.smoke }), "Smoke mode: buoyancy from temperature")}
          {slider("beta", "Buoyancy", s.buoyancy, "buoyancy", `β ${buoyancyOf(s.buoyancy).toFixed(1)}`, !s.smoke)}
        </dd>
        <dt>
          <b>k</b>Quality
        </dt>
        <dd>
          {(["auto", "low", "medium", "high", "ultra"] as const).map((q) => (
            <span key={q}>{button(q[0].toUpperCase() + q.slice(1), s.quality === q, set({ quality: q }))}</span>
          ))}
        </dd>
        <dt>
          <b>l</b>Clock
        </dt>
        <dd>
          {button(s.running ? "Pause" : "Run", undefined, () => on?.act("run"))}
          {button("Step", undefined, () => on?.act("step"), "Advance one step")}
          {button("Reset", undefined, () => on?.act("reset"), "Reset the scene")}
        </dd>
      </dl>
      <Instruments s={s} r={r} />
    </aside>
  );
}

function Instruments({ s, r }: { s: Settings; r: Readings | null }) {
  const ratio = r && r.divBefore && r.divAfter !== null ? r.divAfter / r.divBefore : null;
  const rows: [string, ReactNode][] = [
    ["Frame", r ? `${ms(r.frameMs)} · CPU ${ms(r.cpuMs, 2)} · GPU ${ms(r.gpuMs, 2)}` : "—"],
    ["Grid", r ? `${r.grid[0]} × ${r.grid[1]} MAC cells, ${r.format}; ink ${r.ink[0]} × ${r.ink[1]}` : "—"],
    [
      "Solver",
      r
        ? s.solver === "jacobi"
          ? `Jacobi, ${s.iterations} iterations a step`
          : `CG + multigrid V-cycle (${r.levels} grids), ${s.pcg} it.`
        : "—",
    ],
    ["|∇·u| before", r ? `${sci(r.divBefore)} s⁻¹` : "—"],
    ["|∇·u| after", r ? `${sci(r.divAfter)} s⁻¹${ratio !== null ? ` (${sci(ratio)} of before)` : ""}` : "—"],
    ["Fastest", r && r.speed !== null ? `${r.speed.toFixed(2)} units/s · CFL ${r.cfl!.toFixed(1)}` : "—"],
  ];
  if (r?.reynolds) rows.push(["Re = UD/ν", `${Math.round(r.reynolds)}`]);
  rows.push(["Device", r ? r.device : "—"]);
  return (
    <div className="fl-inst">
      <h3 className="label">Instruments</h3>
      <dl className="fl-readings mono">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <Convergence history={r?.history ?? []} solver={s.solver} iterations={s.solver === "jacobi" ? s.iterations : s.pcg} />
    </div>
  );
}

/** The residual after each iteration (or Jacobi checkpoint), on a log scale from 1 to 10⁻⁸ of the divergence before. */
function Convergence({ history, solver, iterations }: { history: number[]; solver: Settings["solver"]; iterations: number }) {
  const W = 300;
  const H = 96;
  const pad = { l: 34, r: 8, t: 8, b: 18 };
  const y = (v: number) =>
    pad.t + (Number.isFinite(v) ? Math.min(8, Math.max(0, -Math.log10(Math.max(v, 1e-12)))) / 8 : 0) * (H - pad.t - pad.b);
  const marks = solver === "jacobi" ? jacobiCheckpoints(iterations) : Array.from({ length: iterations + 1 }, (_, k) => k);
  const xs = marks.slice(0, history.length || marks.length);
  const span = Math.max(1, xs.length - 1);
  const x = (i: number) => pad.l + (i / span) * (W - pad.l - pad.r);
  const pts = history.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = history.length ? history[history.length - 1] : null;
  return (
    <figure className="fl-plot">
      <figcaption className="mono">
        Residual of the pressure solve, ‖r‖∞ / ‖∇·u*‖∞, per {solver === "jacobi" ? "checkpoint" : "CG iteration"}
        {last !== null ? ` · last ${sci(last)}` : ""}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Residual history: ${history.map((v) => sci(v)).join(", ") || "not measured yet"}`}>
        {[0, 2, 4, 6, 8].map((d) => (
          <g key={d}>
            <line x1={pad.l} x2={W - pad.r} y1={y(10 ** -d)} y2={y(10 ** -d)} className="grid" />
            <text x={pad.l - 4} y={y(10 ** -d) + 3} textAnchor="end">
              {d === 0 ? "1" : `1e-${d}`}
            </text>
          </g>
        ))}
        {xs.map((k, i) => (
          <text key={i} x={x(i)} y={H - 4} textAnchor="middle">
            {k}
          </text>
        ))}
        {pts && <polyline points={pts} className="line" />}
        {history.map((v, i) => (
          <rect key={i} x={x(i) - 2} y={y(v) - 2} width={4} height={4} className={i === history.length - 1 ? "end" : "pt"} />
        ))}
      </svg>
    </figure>
  );
}

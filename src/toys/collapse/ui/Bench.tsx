// The workbench as markup: the 3D stage with its transport and instruments,
// and beside it the plan and four panels (Paint, Cell, Tiles, Solver). The
// face renders it with the stills, the starting values and every control
// disabled; the live part with its canvases, live values and handlers. Same
// boxes either way, so nothing moves when the live part mounts.
//
// No hooks here: the face is a server component, the live part a client one.

import type { KeyboardEvent, ReactNode } from "react";
import { REASON_NAMES, Reason } from "../core/history";
import type { Rules } from "../core/rules";
import { MAX_SIZE, MIN_SIZE, type Settings } from "../core/settings";
import { THEMES } from "../core/themes";
import { SIDES } from "../core/tiles";
import type { Brush, Inspector, Readings, Toggles } from "../engine";
import { Glyph } from "./Glyph";
import { Matrix, Fits } from "./Tables";

export type Tab = "paint" | "cell" | "tiles" | "solver";
export type QualityChoice = "auto" | "high" | "medium" | "low";

export type UiState = {
  tab: Tab;
  brush: Brush;
  proto: number;
  toggles: Toggles;
  quality: QualityChoice;
  speedIndex: number;
  tileFocus: number;
  adjSide: number;
};

export const SPEEDS = [1, 2, 4, 8, 15, 30, 60, 120, 240, 480, Infinity];
export const speedLabel = (s: number) => (s === Infinity ? "instant" : `${s} steps/s`);

export const INITIAL_UI: UiState = {
  tab: "paint",
  brush: "inspect",
  proto: 6,
  toggles: { entropy: true, numbers: true, wave: true, animation: true, shadows: true },
  quality: "auto",
  speedIndex: 6,
  tileFocus: 6,
  adjSide: 1,
};

export const NO_READINGS: Readings = {
  ready: false,
  frameMs: null,
  gpuMs: null,
  step: 0,
  steps: 0,
  solving: false,
  status: "done",
  failure: "",
  collapsed: 0,
  cells: 0,
  propagations: 0,
  backtracks: 0,
  restarts: 0,
  contradictions: 0,
  solveMs: 0,
  label: "",
  playing: false,
  intro: false,
  renderScale: 1,
  device: "",
  tiles: 0,
};

export type Handlers = {
  theme: (id: string) => void;
  tab: (t: Tab) => void;
  tabKey: (e: KeyboardEvent<HTMLElement>) => void;
  brush: (b: Brush) => void;
  proto: (p: number) => void;
  constraint: (key: "border" | "connect") => void;
  clear: () => void;
  mode: (m: Settings["mode"]) => void;
  seed: (s: number) => void;
  newSeed: () => void;
  size: (n: number) => void;
  speed: (i: number) => void;
  toggle: (key: keyof Toggles) => void;
  quality: (q: QualityChoice) => void;
  weight: (proto: number, w: number) => void;
  resetWeights: () => void;
  focusTile: (p: number) => void;
  adjSide: (d: number) => void;
  play: () => void;
  step: (d: number) => void;
  seek: (k: number) => void;
  toStart: () => void;
  toEnd: () => void;
  resetView: () => void;
  regrow: () => void;
};

type Props = {
  mark: string;
  settings: Settings;
  rules: Rules;
  ui: UiState;
  readings: Readings;
  inspector: Inspector | null;
  handlers?: Handlers;
  /** The stage's content: the still, or the canvas. */
  stage: ReactNode;
  /** The plan's content: the still, or the canvas. */
  plan: ReactNode;
  /** The live part reports while it is starting. */
  note?: string;
  /** The figure's caption, set right under the stage (where the face has it). */
  caption?: ReactNode;
};

const BRUSHES: { key: Brush; label: string; hint: string }[] = [
  { key: "inspect", label: "Inspect", hint: "Select a cell to see why it is what it is." },
  { key: "paint", label: "Paint", hint: "Fix the chosen tile in a cell (any of its turns)." },
  { key: "forbid", label: "Forbid", hint: "Keep the chosen tile out of a cell." },
  { key: "pathA", label: "Path A", hint: "One end of a walk that must exist; set both ends." },
  { key: "pathB", label: "Path B", hint: "The other end of the walk. With both set, Play grows the world around them." },
  { key: "erase", label: "Erase", hint: "Remove a cell's constraints." },
];

const TOGGLES: { key: keyof Toggles; label: string }[] = [
  { key: "entropy", label: "Entropy shading" },
  { key: "numbers", label: "Option counts" },
  { key: "wave", label: "Propagation wave" },
  { key: "animation", label: "Placement animation" },
  { key: "shadows", label: "Soft shadows" },
];

const MODES: { key: Settings["mode"]; label: string; note: string }[] = [
  { key: "backtrack", label: "Backtrack", note: "undo to the last choice, ban it; restart after a budget" },
  { key: "recollapse", label: "Re-collapse", note: "reset the cells around the contradiction" },
  { key: "stop", label: "Stop", note: "give up at the first contradiction" },
];

const fmt = (v: number) => v.toLocaleString("en-GB");

export function Bench({ mark, settings, rules, ui, readings: r, inspector, handlers: h, stage, plan, note, caption }: Props) {
  const off = !h || !r.ready;
  const theme = rules.theme;
  const n = settings.size;
  const failed = r.status === "failed" && r.step >= r.steps;
  const statusText = !r.ready
    ? (note ?? "Still frame · hill town, seed 2026, 16 × 16")
    : failed
      ? r.failure
      : r.solving
        ? "Solving…"
        : r.status === "done"
          ? r.step >= r.steps
            ? "Solved"
            : r.playing || r.intro
              ? "Solved · replaying"
              : "Paused · K or ▶ plays"
          : r.status === "failed"
            ? "Failed further on · paused"
            : "";
  return (
    <div className="co-bench" data-ready={r.ready ? "" : undefined}>
      <div className="co-head grid">
        <span className="fig">{mark}</span>
        <span className="co-title mono">Workbench · {theme.name}</span>
        <span className="readout mono toy-ui" aria-live="off">
          {r.ready ? `frame ${r.frameMs === null ? "—" : `${r.frameMs.toFixed(1)} ms`} · ${r.device}` : "Still frame"}
        </span>
      </div>

      <div className="co-main">
        <div className="co-left">
          <div className="co-stage frame toy-sheet">{stage}</div>
          {caption}
          <div className="co-legend mono toy-ui" aria-hidden={off || undefined}>
            <span>Drag · orbit</span>
            <span>Wheel / pinch · zoom</span>
            <span>Click · {BRUSHES.find((b) => b.key === ui.brush)?.label.toLowerCase()}</span>
            <button type="button" disabled={off} onClick={h?.resetView}>
              Reset view
            </button>
          </div>

          <div className="co-transport toy-ui" role="group" aria-label="Solver timeline">
            <div className="co-buttons">
              <button type="button" disabled={off} onClick={h?.toStart} aria-label="Go to the start" title="Start">
                ⏮
              </button>
              <button type="button" disabled={off} onClick={h && (() => h.step(-1))} aria-label="Step back (J)" title="Step back · J">
                ◀
              </button>
              <button
                type="button"
                className="co-play"
                disabled={off}
                onClick={h?.play}
                aria-label={r.playing ? "Pause (K)" : "Play (K)"}
                title={r.playing ? "Pause · K" : "Play · K"}
              >
                {r.playing ? "❚❚" : "▶"}
              </button>
              <button type="button" disabled={off} onClick={h && (() => h.step(1))} aria-label="Step forward (L)" title="Step forward · L">
                ▶
              </button>
              <button type="button" disabled={off} onClick={h?.toEnd} aria-label="Go to the end" title="End">
                ⏭
              </button>
            </div>
            <label className="co-scrub">
              <span className="sr-only">Step in the solver’s history</span>
              <input
                type="range"
                min={0}
                max={Math.max(1, r.steps)}
                step={1}
                value={Math.min(r.step, r.steps)}
                disabled={off}
                onChange={h && ((e) => h.seek(Number(e.target.value)))}
                aria-valuetext={`Step ${r.step} of ${r.steps}: ${r.label}`}
                style={{ ["--f" as string]: `${r.steps ? (100 * Math.min(r.step, r.steps)) / r.steps : 0}%` }}
              />
            </label>
            <label className="co-speed">
              <span className="label">Speed</span>
              <input
                type="range"
                min={0}
                max={SPEEDS.length - 1}
                step={1}
                value={ui.speedIndex}
                disabled={off}
                onChange={h && ((e) => h.speed(Number(e.target.value)))}
                aria-valuetext={speedLabel(SPEEDS[ui.speedIndex])}
              />
              <output className="mono">{speedLabel(SPEEDS[ui.speedIndex])}</output>
            </label>
            <p className="co-step mono" aria-live="polite">
              <b>
                Step {fmt(r.step)} / {fmt(r.steps)}
                {r.solving ? "+" : ""}
              </b>{" "}
              {r.label}
            </p>
          </div>

          <dl className="co-instruments mono toy-ui">
            <div>
              <dt>Frame</dt>
              <dd>{r.frameMs === null ? "—" : `${r.frameMs.toFixed(1)} ms`}</dd>
            </div>
            <div>
              <dt>Collapsed</dt>
              <dd>
                {fmt(r.collapsed)} / {fmt(r.cells || n * n)}
              </dd>
            </div>
            <div>
              <dt>Propagations</dt>
              <dd>{fmt(r.propagations)}</dd>
            </div>
            <div>
              <dt>{settings.mode === "recollapse" ? "Re-collapses" : "Backtracks"}</dt>
              <dd>
                {fmt(r.backtracks)}
                {r.restarts ? ` · ${r.restarts} restart${r.restarts > 1 ? "s" : ""}` : ""}
              </dd>
            </div>
            <div>
              <dt>Contradictions</dt>
              <dd>{fmt(r.contradictions)}</dd>
            </div>
            <div>
              <dt>Solve time</dt>
              <dd>{r.ready ? `${r.solveMs.toFixed(1)} ms` : "—"}</dd>
            </div>
            <div className="co-status" data-failed={failed ? "" : undefined}>
              <dt>Status</dt>
              <dd>{statusText}</dd>
            </div>
          </dl>
        </div>

        <div className="co-side">
          <div className="co-themes" role="group" aria-label="Tile set">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={t.id === settings.theme}
                disabled={off}
                onClick={h && (() => h.theme(t.id))}
              >
                {t.name}
              </button>
            ))}
          </div>
          <p className="co-blurb">{theme.blurb}</p>

          <div className="co-plan frame toy-sheet">{plan}</div>
          <p className="co-plan-key mono">
            Plan · number = tiles left · darker = fewer · <i className="co-swatch" aria-hidden="true" /> the wave ·{" "}
            <i className="co-tri" aria-hidden="true" /> painted · × forbidden
          </p>

          <div className="co-tabs" role="tablist" aria-label="Panels" onKeyDown={h?.tabKey}>
            {(["paint", "cell", "tiles", "solver"] as Tab[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`co-tab-${t}`}
                aria-selected={ui.tab === t}
                aria-controls={`co-panel-${t}`}
                tabIndex={ui.tab === t ? 0 : -1}
                disabled={off}
                onClick={h && (() => h.tab(t))}
              >
                {t === "paint" ? "Paint" : t === "cell" ? "Cell" : t === "tiles" ? "Tiles" : "Solver"}
              </button>
            ))}
          </div>

          <div className="co-panel" role="tabpanel" id={`co-panel-${ui.tab}`} aria-labelledby={`co-tab-${ui.tab}`}>
            {ui.tab === "paint" && <PaintPanel settings={settings} rules={rules} ui={ui} h={h} off={off} />}
            {ui.tab === "cell" && <CellPanel rules={rules} inspector={inspector} n={n} h={h} />}
            {ui.tab === "tiles" && <TilesPanel settings={settings} rules={rules} ui={ui} h={h} off={off} />}
            {ui.tab === "solver" && <SolverPanel settings={settings} ui={ui} h={h} off={off} readings={r} />}
          </div>
        </div>
      </div>
    </div>
  );
}

type PanelProps = { settings: Settings; rules: Rules; ui: UiState; h?: Handlers; off: boolean };

function PaintPanel({ settings, rules, ui, h, off }: PanelProps) {
  const theme = rules.theme;
  const brush = BRUSHES.find((b) => b.key === ui.brush)!;
  const constrained = settings.paint.length + settings.forbid.length + (settings.path ? 1 : 0);
  return (
    <>
      <div className="co-row" role="group" aria-label="Brush">
        {BRUSHES.map((b) => (
          <button key={b.key} type="button" className="co-chip" aria-pressed={ui.brush === b.key} disabled={off} onClick={h && (() => h.brush(b.key))}>
            {b.label}
          </button>
        ))}
      </div>
      <p className="co-hint">{brush.hint} On the plan: arrows move, Enter applies.</p>
      <div className="co-palette" role="group" aria-label="Tile for Paint and Forbid">
        {theme.protos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={ui.proto === i}
            disabled={off}
            onClick={h && (() => h.proto(i))}
            title={p.name}
          >
            <Glyph grid={p.grid} theme={theme} size={27} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      <div className="co-row co-checks" role="group" aria-label="Constraints">
        <label>
          <input type="checkbox" checked={settings.border} disabled={off} onChange={h && (() => h.constraint("border"))} />
          Fix the border ({theme.letters[theme.border[1]]})
        </label>
        <label>
          <input type="checkbox" checked={settings.connect} disabled={off} onChange={h && (() => h.constraint("connect"))} />
          Walkable cells connected
        </label>
      </div>
      <div className="co-row">
        <button type="button" className="co-btn" disabled={off} onClick={h?.regrow}>
          Grow ▶
        </button>
        <button type="button" className="co-btn" disabled={off || !constrained} onClick={h?.clear}>
          Clear {constrained ? `${constrained} constraint${constrained > 1 ? "s" : ""}` : "constraints"}
        </button>
      </div>
    </>
  );
}

function CellPanel({ rules, inspector: i, n, h }: { rules: Rules; inspector: Inspector | null; n: number; h?: Handlers }) {
  const theme = rules.theme;
  if (!i) {
    return (
      <p className="co-hint">
        Pick the Inspect brush and click a cell, on the plan or the model (or arrows and Enter on the plan). Its options and
        every change to them, up to the playhead, show here.
      </p>
    );
  }
  const at = (c: number) => `(${c % n}, ${Math.floor(c / n)})`;
  const protoOf = (t: number) => rules.variants[t].proto;
  const groups = (tiles: number[]) => {
    const m = new Map<number, number>();
    for (const t of tiles) m.set(protoOf(t), (m.get(protoOf(t)) ?? 0) + 1);
    return [...m.entries()];
  };
  return (
    <>
      <p className="co-cell-head">
        <b>Cell {at(i.cell)}</b>{" "}
        <span className="mono">
          {i.options.length === 1 ? "decided" : i.options.length === 0 ? "contradiction: no tile left" : `${i.options.length} tiles left`}
        </span>
      </p>
      <div className="co-options">
        {i.options.slice(0, 48).map((t) => (
          <Glyph key={t} grid={rules.variants[t].grid} theme={theme} size={21} title={theme.protos[protoOf(t)].name} />
        ))}
        {i.options.length > 48 && <span className="mono">+{i.options.length - 48}</span>}
      </div>
      <h3 className="label co-sub">Why: every change, oldest first</h3>
      {i.hidden > 0 && <p className="co-hint">{i.hidden} earlier changes not shown.</p>}
      <ol className="co-changes">
        {i.changes.map((c) => (
          <li key={c.delta}>
            <button type="button" className="co-step-link mono" disabled={!h} onClick={h && (() => h.seek(c.step + 1))} title="Move the playhead here">
              step {c.step + 1}
            </button>{" "}
            <b>{REASON_NAMES[c.reason]}</b>
            {c.reason === Reason.Propagate && c.cause >= 0 && (
              <>
                {" "}
                from the {["north", "east", "south", "west"][c.side]} neighbour {at(c.cause)}: its {["south", "west", "north", "east"][c.side]} edges offer{" "}
                <code>{c.offered.slice(0, 6).join(" ")}{c.offered.length > 6 ? " …" : ""}</code>; removed tiles needed{" "}
                <code>{c.needed.slice(0, 6).join(" ")}{c.needed.length > 6 ? " …" : ""}</code>.
              </>
            )}
            {c.reason === Reason.Collapse &&
              ` ${theme.protos[protoOf(c.kept[0] ?? 0)].name} chosen at random, by weight, among the tiles left.`}
            {c.reason === Reason.Connect && " the walk between walkable cells needs this cell (or this edge)."}
            {c.reason === Reason.Border && ` the outer edge must show ${theme.border}.`}
            {c.reason === Reason.Ban && " this tile led to a contradiction, so it is ruled out here."}
            {c.reason === Reason.Reset && ` a contradiction at ${at(c.cause)} reset the cells around it.`}
            <span className="co-delta">
              {c.removed.length > 0 && (
                <span>
                  − {groups(c.removed).map(([p, k]) => `${theme.protos[p].name}${k > 1 ? ` ×${k}` : ""}`).join(", ")}
                </span>
              )}
              {c.added.length > 0 && (
                <span>
                  + {groups(c.added).map(([p, k]) => `${theme.protos[p].name}${k > 1 ? ` ×${k}` : ""}`).join(", ")}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

function TilesPanel({ settings, rules, ui, h, off }: PanelProps) {
  const theme = rules.theme;
  const weights = settings.weights ?? theme.protos.map((p) => p.weight);
  const focus = theme.protos[ui.tileFocus] ? ui.tileFocus : 0;
  return (
    <>
      <p className="co-hint">
        Each tile is drawn as 3 × 3 letters; its sockets are its edges read clockwise. Two tiles fit when one socket is the
        other backwards. Turns come from the tile’s symmetry ({rules.n} tiles from {theme.protos.length} drawings).
      </p>
      <ul className="co-tiles">
        {theme.protos.map((p, i) => {
          const variants = rules.variants.filter((v) => v.proto === i).length;
          const base = rules.variants.find((v) => v.proto === i)!;
          return (
            <li key={p.id} data-focus={focus === i ? "" : undefined}>
              <button type="button" className="co-tile-pick" aria-pressed={focus === i} disabled={off} onClick={h && (() => h.focusTile(i))}>
                <Glyph grid={p.grid} theme={theme} size={30} sockets={base.sockets} />
                <span className="co-tile-name">
                  {p.name}
                  <span className="mono">
                    {p.symmetry} · {variants} turn{variants > 1 ? "s" : ""}
                  </span>
                </span>
              </button>
              <label className="co-weight">
                <span className="sr-only">Weight of {p.name}</span>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.05}
                  value={weights[i]}
                  disabled={off}
                  onChange={h && ((e) => h.weight(i, Number(e.target.value)))}
                />
                <output className="mono">{weights[i].toFixed(2)}</output>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="co-row">
        <button type="button" className="co-btn" disabled={off || !settings.weights} onClick={h?.resetWeights}>
          Reset weights
        </button>
      </div>
      <h3 className="label co-sub">What fits beside {theme.protos[focus].name}</h3>
      <Fits rules={rules} proto={focus} />
      <h3 className="label co-sub">Adjacency table</h3>
      <div className="co-row" role="group" aria-label="Side">
        {SIDES.map((s, d) => (
          <button key={s} type="button" className="co-chip" aria-pressed={ui.adjSide === d} disabled={off} onClick={h && (() => h.adjSide(d))}>
            {s}
          </button>
        ))}
      </div>
      <Matrix rules={rules} side={ui.adjSide} />
    </>
  );
}

function SolverPanel({ settings, ui, h, off, readings }: Omit<PanelProps, "rules"> & { readings: Readings }) {
  return (
    <>
      <h3 className="label co-sub">On a contradiction</h3>
      <div className="co-radios" role="radiogroup" aria-label="On a contradiction">
        {MODES.map((m) => (
          <label key={m.key}>
            <input type="radio" name="co-mode" checked={settings.mode === m.key} disabled={off} onChange={h && (() => h.mode(m.key))} />
            <b>{m.label}</b> <span>{m.note}</span>
          </label>
        ))}
      </div>
      <div className="co-fields">
        <label>
          <span className="label">Seed</span>
          <input
            type="number"
            min={0}
            max={4294967295}
            value={settings.seed}
            disabled={off}
            readOnly={!h}
            onChange={
              h &&
              ((e) => {
                const v = Number(e.target.value);
                if (Number.isInteger(v) && v >= 0 && v <= 4294967295) h.seed(v);
              })
            }
          />
        </label>
        <button type="button" className="co-btn" disabled={off} onClick={h?.newSeed}>
          New seed
        </button>
        <label className="co-size">
          <span className="label">Grid</span>
          <input
            type="range"
            min={MIN_SIZE}
            max={MAX_SIZE}
            step={1}
            value={settings.size}
            disabled={off}
            onChange={h && ((e) => h.size(Number(e.target.value)))}
          />
          <output className="mono">
            {settings.size} × {settings.size}
          </output>
        </label>
      </div>
      <h3 className="label co-sub">Techniques</h3>
      <div className="co-row" role="group" aria-label="Techniques">
        {TOGGLES.map((t) => (
          <button key={t.key} type="button" className="co-chip" aria-pressed={ui.toggles[t.key]} disabled={off} onClick={h && (() => h.toggle(t.key))}>
            {t.label}
          </button>
        ))}
      </div>
      <h3 className="label co-sub">Quality</h3>
      <div className="co-row" role="group" aria-label="Quality">
        {(["auto", "high", "medium", "low"] as QualityChoice[]).map((q) => (
          <button key={q} type="button" className="co-chip" aria-pressed={ui.quality === q} disabled={off} onClick={h && (() => h.quality(q))}>
            {q === "auto" ? "Auto" : q[0].toUpperCase() + q.slice(1)}
          </button>
        ))}
      </div>
      <p className="co-hint">
        Render scale {Math.round(readings.renderScale * 100)}% · {readings.tiles} tiles. The same seed and constraints
        always give the same world; the address holds them, so a link reproduces it.
      </p>
    </>
  );
}

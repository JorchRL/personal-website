"use client";

// The panel over the stage, in the site's print language: the seed, the
// seven stages as a numbered rail (each with its time), the selected stage's
// settings and maps, and the view's settings; then the instruments along the
// stage's foot. Every control is a native button, range or text field, so
// the keyboard reaches all of it. Purely presentational: Live.tsx owns the state.

import { type CSSProperties, useState } from "react";
import { CHOICES, SLIDERS, STAGE_NOTES, getPath } from "./controls";
import { STAGES, type Params, type World } from "./core/pipeline";
import { KINDS } from "./core/scatter";
import type { Mode } from "./render/camera";
import type { Quality } from "./render/config";
import type { Readings, Technique, Techniques } from "./render/engine";
import { MAPS, type MapId, type MapImage } from "./views/maps";
import { MapView, OctaveStrip, Whittaker } from "./views/MapView";

export type PanelState = {
  ready: boolean;
  seed: string;
  params: Params | null;
  stage: number;
  times: (number | null)[];
  running: { stage: number; fraction: number } | null;
  watching: boolean;
  mapId: MapId;
  map: MapImage | null;
  world: World | null;
  worldVersion: number;
  techniques: Techniques;
  sun: [number, number];
  haze: number;
  quality: Quality;
  mode: Mode;
  readings: Readings | null;
  split: number;
  copied: boolean;
};

export type PanelHandlers = {
  seed: (value: string) => void;
  newWorld: () => void;
  copyLink: () => void;
  param: (path: string, value: number | string) => void;
  stage: (k: number) => void;
  rerun: (k: number) => void;
  build: () => void;
  map: (id: MapId) => void;
  toggle: (key: Technique) => void;
  sun: (azimuth: number, elevation: number) => void;
  haze: (v: number) => void;
  quality: (q: Quality) => void;
  mode: (m: Mode) => void;
  split: (v: number) => void;
};

const TECHNIQUES: { key: Technique; label: string }[] = [
  { key: "detail", label: "Detail noise" },
  { key: "shadows", label: "Sun shadows" },
  { key: "ao", label: "Horizon occlusion" },
  { key: "aerial", label: "Aerial perspective" },
  { key: "reflections", label: "Reflections" },
  { key: "wire", label: "LOD wireframe" },
  { key: "contours", label: "Contours" },
  { key: "drape", label: "Map on terrain" },
  { key: "split", label: "Before / after erosion" },
  { key: "adaptive", label: "Adaptive res." },
];

const KIND_NAMES: Record<string, string> = {
  conifer: "Conifers",
  broadleaf: "Broadleaf trees",
  bush: "Bushes",
  rock: "Rocks",
  grass: "Grass tufts (one tile)",
};

const pad = (k: number) => String(k + 1).padStart(2, "0");
const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));
const msText = (v: number | null) => (v === null ? "—" : v < 10 ? `${v.toFixed(1)} ms` : `${Math.round(v)} ms`);

export function Panel({ state, on }: { state: PanelState; on: PanelHandlers }) {
  const [tab, setTab] = useState<"world" | "view">("world");
  const [open, setOpen] = useState<boolean | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const disabled = !state.ready || !state.params;
  const s = state;
  // Open by default where there is room beside the scene (set on first render in the browser).
  const isOpen = open ?? (typeof window !== "undefined" && window.matchMedia("(min-width: 901px)").matches);

  return (
    <>
      <aside className="tr-panel toy-ui" aria-label="Terrain generator" data-open={isOpen ? "" : undefined}>
        <div className="tr-panel-bar">
          <button type="button" className="tr-btn" aria-expanded={isOpen} aria-controls="tr-panel-body" onClick={() => setOpen(!isOpen)}>
            Controls
          </button>
          <span className="tr-panel-now mono">
            {pad(s.stage)} {STAGES[s.stage].name}
            {s.running && !s.watching ? ` · making ${pad(s.running.stage)}` : ""}
          </span>
          <button
            type="button"
            className="tr-btn primary"
            disabled={disabled || s.watching}
            onClick={() => {
              setTab("world");
              on.build();
            }}
          >
            {s.watching ? "Building…" : "Build ▸"}
          </button>
        </div>
        <div className="tr-panel-body" id="tr-panel-body" hidden={!isOpen}>
          <div className="tr-tabs" role="tablist" aria-label="Panel">
            {(["world", "view"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`tr-tab-${t}`}
                aria-selected={tab === t}
                aria-controls={`tr-pane-${t}`}
                tabIndex={tab === t ? 0 : -1}
                onClick={() => setTab(t)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                    const next = t === "world" ? "view" : "world";
                    setTab(next);
                    document.getElementById(`tr-tab-${next}`)?.focus();
                  }
                }}
              >
                {t === "world" ? "Generate" : "View"}
              </button>
            ))}
          </div>

          <div role="tabpanel" id="tr-pane-world" aria-labelledby="tr-tab-world" hidden={tab !== "world"}>
            <form
              className="tr-seed"
              onSubmit={(e) => {
                e.preventDefault();
                if (draft !== null) on.seed(draft);
                setDraft(null);
              }}
            >
              <label htmlFor="tr-seed" className="tr-label">
                Seed
              </label>
              <input
                id="tr-seed"
                type="text"
                value={draft ?? s.seed}
                spellCheck={false}
                autoComplete="off"
                maxLength={40}
                disabled={disabled}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => {
                  if (draft !== null && draft.trim() && draft.trim() !== s.seed) on.seed(draft);
                  setDraft(null);
                }}
              />
              <button type="button" className="tr-btn" disabled={disabled} onClick={on.newWorld}>
                New world
              </button>
              <button type="button" className="tr-btn" disabled={disabled} onClick={on.copyLink}>
                {s.copied ? "Copied" : "Copy link"}
              </button>
            </form>

            <ol className="tr-rail" aria-label="Stages">
              {STAGES.map((st, k) => {
                const run = s.running && s.running.stage === k ? s.running.fraction : null;
                const pending = s.times[k] === null;
                return (
                  <li key={st.id}>
                    <button
                      type="button"
                      aria-pressed={s.stage === k}
                      disabled={disabled || (pending && run === null && !s.world?.heights[Math.min(k, 3)])}
                      onClick={() => on.stage(k)}
                      style={{ "--f": run === null ? (pending ? "0%" : "100%") : `${Math.round(run * 100)}%` } as CSSProperties}
                    >
                      <span className="tr-rail-no">{pad(k)}</span>
                      <span className="tr-rail-name">{st.name}</span>
                      <span className="tr-rail-t">{run !== null ? `${Math.round(run * 100)}%` : msText(s.times[k])}</span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {s.params && <StageDetail state={s} on={on} disabled={disabled} />}
          </div>

          <div role="tabpanel" id="tr-pane-view" aria-labelledby="tr-tab-view" hidden={tab !== "view"}>
            <ViewPane state={s} on={on} disabled={!s.ready} />
          </div>
        </div>
      </aside>
      <Instruments state={s} on={on} />
    </>
  );
}

function StageDetail({ state: s, on, disabled }: { state: PanelState; on: PanelHandlers; disabled: boolean }) {
  const k = s.stage;
  const params = s.params!;
  const model = params.hydraulic.model;
  const maps = MAPS.filter((m) => m.stage <= k);
  const world = s.world;
  return (
    <section className="tr-detail" aria-labelledby="tr-detail-h">
      <header>
        <h3 id="tr-detail-h">
          <span className="no">{pad(k)}</span> {STAGES[k].long}
        </h3>
        <button type="button" className="tr-btn small" disabled={disabled || s.watching} onClick={() => on.rerun(k)}>
          Replay
        </button>
      </header>
      <p className="tr-note">{STAGE_NOTES[k]}</p>
      {k === 2 && world?.erosion && <SedimentTally world={world} />}

      <div className="tr-maps" role="group" aria-label="Map">
        {maps.map((m) => (
          <button key={m.id} type="button" className="tr-chip" aria-pressed={s.mapId === m.id} disabled={disabled} onClick={() => on.map(m.id)}>
            {m.name}
          </button>
        ))}
      </div>
      <MapView map={s.map} label={MAPS.find((m) => m.id === s.mapId)?.name ?? ""} camera={s.readings?.camera ?? null} />
      <div className="tr-settings">
      {CHOICES[k].map((c) => (
        <div className="tr-choice" role="group" aria-label={c.label} key={c.path}>
          <span className="tr-label">{c.label}</span>
          {c.options.map((o) => (
            <button
              key={o.value}
              type="button"
              className="tr-chip"
              aria-pressed={getPath(params, c.path) === o.value}
              disabled={disabled}
              onClick={() => on.param(c.path, o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      ))}
      {SLIDERS[k]
        .filter((sl) => !sl.model || sl.model === model)
        .map((sl) => {
          const v = getPath(params, sl.path) as number;
          return (
            <Slider
              key={sl.path}
              id={`tr-${sl.path.replaceAll(".", "-")}`}
              label={sl.label}
              value={v}
              min={sl.min}
              max={sl.max}
              step={sl.step}
              shown={sl.show(v)}
              disabled={disabled}
              onInput={(x) => on.param(sl.path, x)}
            />
          );
        })}

      </div>
      {k === 0 && world && world.octaves.length > 0 && <OctaveStrip world={world} key={`o${s.worldVersion}`} />}
      {k === 5 && world?.climate && <Whittaker world={world} key={`w${s.worldVersion}`} />}
      {k === 6 && world?.scatter && (
        <table className="tr-counts">
          <caption className="tr-legend-label">Instances · placed and drawn this frame</caption>
          <thead>
            <tr>
              <th scope="col">Kind</th>
              <th scope="col">Placed</th>
              <th scope="col">Drawn</th>
            </tr>
          </thead>
          <tbody>
            {[...KINDS, "grass" as const].map((kind) => (
              <tr key={kind}>
                <th scope="row">{KIND_NAMES[kind]}</th>
                <td>{fmt(world.scatter!.counts[kind])}</td>
                <td>{fmt(s.readings?.drawn[kind] ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function SedimentTally({ world }: { world: World }) {
  const e = world.erosion!;
  let eroded = 0;
  let deposited = 0;
  for (let i = 0; i < e.eroded.length; i++) {
    eroded += e.eroded[i];
    deposited += e.deposited[i];
  }
  const area = 400; // m² per cell
  const m3 = (v: number) => `${(v * area / 1e6).toFixed(2)} M m³`;
  return (
    <dl className="tr-tally">
      <div>
        <dt>Eroded</dt>
        <dd>{m3(eroded)}</dd>
      </div>
      <div>
        <dt>Deposited</dt>
        <dd>{m3(deposited)}</dd>
      </div>
      <div>
        <dt>{e.model === "droplets" ? "Off the map" : "Carried out"}</dt>
        <dd>{m3(e.model === "droplets" ? e.exported : Math.max(0, eroded - deposited))}</dd>
      </div>
    </dl>
  );
}

function ViewPane({ state: s, on, disabled }: { state: PanelState; on: PanelHandlers; disabled: boolean }) {
  return (
    <div className="tr-view">
      <div className="tr-choice" role="group" aria-label="Camera">
        <span className="tr-label">Camera</span>
        {(["table", "world"] as const).map((m) => (
          <button key={m} type="button" className="tr-chip" aria-pressed={s.mode === m} disabled={disabled} onClick={() => on.mode(m)}>
            {m === "table" ? "Map table" : "In the world"}
          </button>
        ))}
      </div>
      <Slider id="tr-sun-az" label="Sun dir." value={s.sun[0]} min={0} max={359} step={1} shown={`${s.sun[0]}°`} disabled={disabled} onInput={(v) => on.sun(v, s.sun[1])} />
      <Slider id="tr-sun-el" label="Sun height" value={s.sun[1]} min={-4} max={70} step={0.5} shown={`${s.sun[1].toFixed(1)}°`} disabled={disabled} onInput={(v) => on.sun(s.sun[0], v)} />
      <Slider id="tr-haze" label="Haze" value={s.haze} min={0} max={4} step={0.05} shown={s.haze.toFixed(2)} disabled={disabled} onInput={on.haze} />
      <div className="tr-techniques" role="group" aria-label="Techniques">
        {TECHNIQUES.map((t) => (
          <button key={t.key} type="button" className="tr-chip" aria-pressed={s.techniques[t.key]} disabled={disabled} onClick={() => on.toggle(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {s.techniques.split && (
        <Slider id="tr-split" label="Split" value={Math.round(s.split * 100)} min={5} max={95} step={1} shown={`${Math.round(s.split * 100)}%`} disabled={disabled} onInput={(v) => on.split(v / 100)} />
      )}
      <div className="tr-choice" role="group" aria-label="Quality">
        <span className="tr-label">Quality</span>
        {(["low", "medium", "high"] as const).map((q) => (
          <button key={q} type="button" className="tr-chip" aria-pressed={s.quality === q} disabled={disabled} onClick={() => on.quality(q)}>
            {q[0].toUpperCase() + q.slice(1)}
          </button>
        ))}
      </div>
      <dl className="tr-keys">
        <div>
          <dt>Drag</dt>
          <dd>look (world) · turn the table</dd>
        </div>
        <div>
          <dt>W A S D</dt>
          <dd>fly · slide the table</dd>
        </div>
        <div>
          <dt>Q E</dt>
          <dd>down, up · zoom</dd>
        </div>
        <div>
          <dt>Arrows</dt>
          <dd>turn</dd>
        </div>
        <div>
          <dt>Shift</dt>
          <dd>faster</dd>
        </div>
        <div>
          <dt>Wheel, pinch</dt>
          <dd>forward · zoom</dd>
        </div>
        <div>
          <dt>M · 1–7</dt>
          <dd>switch view · pick a stage (with the scene focused)</dd>
        </div>
      </dl>
    </div>
  );
}

function Instruments({ state: s, on }: { state: PanelState; on: PanelHandlers }) {
  const r = s.readings;
  const total = s.times.every((t) => t !== null) ? s.times.reduce<number>((a, t) => a + (t ?? 0), 0) : null;
  return (
    <>
      <div className="tr-modes toy-ui" role="group" aria-label="Camera">
        {(["table", "world"] as const).map((m) => (
          <button key={m} type="button" className="tr-btn" aria-pressed={s.mode === m} disabled={!s.ready} onClick={() => on.mode(m)}>
            {m === "table" ? "Map table" : "In the world"}
          </button>
        ))}
      </div>
      <div className="tr-hud toy-ui">
      <dl className="tr-readout" aria-live="off">
        <div>
          <dt>Frame</dt>
          <dd>{r ? msText(r.frameMs) : "—"}</dd>
        </div>
        <div>
          <dt>GPU</dt>
          <dd>{r?.gpuMs != null ? msText(r.gpuMs) : "—"}</dd>
        </div>
        <div>
          <dt>Tris</dt>
          <dd>{r ? fmt(r.triangles) : "—"}</dd>
        </div>
        <div className="narrow-hide">
          <dt>Draws</dt>
          <dd>{r ? r.calls : "—"}</dd>
        </div>
        <div className="narrow-hide">
          <dt>Patches</dt>
          <dd>{r ? r.patches : "—"}</dd>
        </div>
        <div>
          <dt>Instances</dt>
          <dd>{r ? fmt(r.instances) : "—"}</dd>
        </div>
        <div className="wide">
          <dt>World</dt>
          <dd>{total !== null ? `made in ${msText(total)}` : s.running ? `making ${pad(s.running.stage)}` : "—"}</dd>
        </div>
        <div className="wide">
          <dt>Res.</dt>
          <dd>{r ? `${r.width}×${r.height} · ${Math.round(r.scale * 100)}%` : "—"}</dd>
        </div>
      </dl>
      </div>
    </>
  );
}

type SliderProps = {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  disabled: boolean;
  onInput: (value: number) => void;
};

function Slider({ id, label, value, min, max, step, shown, disabled, onInput }: SliderProps) {
  return (
    <label className="tr-ctl" htmlFor={id}>
      <span className="tr-label">{label}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onInput(Number(event.target.value))}
        style={{ "--f": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <output htmlFor={id}>{shown}</output>
    </label>
  );
}

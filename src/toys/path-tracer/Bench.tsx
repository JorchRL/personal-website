// The path tracer's figure, as markup: the plate's head and readout, the
// view (the still, or the canvas, with its overlays), the instruments under
// it, and the lettered control panel beside it. The face renders it with the
// still, the starting values and the panel printed but hidden; the live part
// with its canvas, live values and handlers. Same boxes either way, so
// nothing moves when the live part mounts.
//
// The view's shape is inline (--aspect, read by kit/plate.css) and the bench's
// columns and the instruments' cells are in face.css, so the face holds the
// same boxes before path-tracer.css (the live part's stylesheet) loads.
//
// Everything the live part adds carries `toy-ui` (pnpm verify leaves it out
// when it compares the page with JavaScript on and off). No hooks here: the
// face is a server component.

import type { CSSProperties, ReactNode, Ref } from "react";
import { SPP_CAP, type CompareKey, type EngineState, type Quality, type Readings, type Technique, type Tonemap, type View } from "./state";
import { MATERIAL_KINDS, type Material } from "./core/scene";
import { SCENES } from "./core/scenes";
import { linearToHex, hexToLinear } from "./core/vec";

export type Handlers = {
  scene: (id: string) => void;
  view: (v: View) => void;
  toggle: (t: Technique) => void;
  compare: (c: CompareKey | null) => void;
  set: (key: "maxBounces" | "exposure" | "aperture" | "focus" | "split", value: number) => void;
  tonemap: (t: Tonemap) => void;
  quality: (q: Quality) => void;
  select: (i: number) => void;
  material: (patch: Partial<Material>) => void;
  resetCamera: () => void;
};

const SCENE_SHORT: Record<string, string> = {
  "still-life": "Still life",
  room: "Room",
  caustics: "Caustics",
  night: "Night",
  furnace: "White furnace",
};

export const VIEWS: { key: View; label: string }[] = [
  { key: "beauty", label: "Beauty" },
  { key: "normals", label: "Normals" },
  { key: "albedo", label: "Albedo" },
  { key: "bounces", label: "Bounces" },
  { key: "direct", label: "Direct" },
  { key: "indirect", label: "Indirect" },
  { key: "cost", label: "BVH cost" },
];

export const TECHNIQUES: { key: Technique; label: string; name: string }[] = [
  { key: "nee", label: "NEE", name: "Next-event estimation" },
  { key: "mis", label: "MIS", name: "Multiple importance sampling" },
  { key: "envIS", label: "Sky IS", name: "Sky importance sampling" },
  { key: "rr", label: "Roulette", name: "Russian roulette" },
  { key: "sobol", label: "Sobol–Owen", name: "Owen-scrambled Sobol sequence" },
  { key: "dispersion", label: "Dispersion", name: "Spectral dispersion" },
  { key: "denoise", label: "Denoise", name: "À-trous denoiser (biased)" },
];

export const COMPARE: { key: CompareKey; label: string; side: string }[] = [
  { key: "mis", label: "MIS", side: "Without MIS" },
  { key: "nee", label: "NEE", side: "Without NEE" },
  { key: "envIS", label: "Sky IS", side: "Uniform sky" },
  { key: "sobol", label: "Sobol", side: "White noise" },
  { key: "rr", label: "Roulette", side: "Without roulette" },
];

const TONEMAPS: { key: Tonemap; label: string }[] = [
  { key: "agx", label: "AgX" },
  { key: "aces", label: "ACES" },
  { key: "clip", label: "Clip" },
];

const QUALITIES: { key: Quality; label: string }[] = [
  { key: "low", label: "Low" },
  { key: "medium", label: "Medium" },
  { key: "high", label: "High" },
];

const fmt = (n: number) => n.toLocaleString("en-US");
const ms = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)} ms`);

/** 0 at 30% noise, 1 at 0.5%, on a log scale: how far along the image is. */
export function convergence(noise: number | null): number {
  if (noise === null) return 0;
  return Math.max(0, Math.min(1, Math.log(0.3 / Math.max(noise, 1e-6)) / Math.log(0.3 / 0.005)));
}

type Props = {
  /** The figure's mark: "Fig. 1". */
  no: string;
  state: EngineState;
  readings: Readings;
  on?: Handlers;
  viewport: ReactNode;
  viewRef?: Ref<HTMLDivElement>;
};

export function Bench({ no, state, readings: r, on, viewport, viewRef }: Props) {
  const live = !!on;
  const off = !live;
  const scene = SCENES.find((s) => s.id === state.sceneId) ?? SCENES[0];
  const sps = r.samplesPerSecond >= 1e6 ? `${(r.samplesPerSecond / 1e6).toFixed(1)} M` : fmt(Math.round(r.samplesPerSecond));
  const converged = r.spp >= SPP_CAP || (r.noise !== null && r.noise < 0.01);
  const status = !live
    ? "Still: 4,096 samples a pixel"
    : r.status === "compiling"
      ? "Compiling shaders"
      : r.status === "moving"
        ? "Moving: half resolution"
        : converged
          ? "Converged"
          : "Converging";
  const compare = COMPARE.find((c) => c.key === state.compare);
  const progress = live ? convergence(r.noise) : 1;

  return (
    <figure className="plate pt" aria-label="Path tracer">
      <div className="plate-head grid">
        <span className="fig">{no}</span>
        <p className="readout mono toy-ui" aria-live="off">
          {live ? (
            <>
              {fmt(r.spp)} spp · {sps} samples/s<span className="ro-opt"> · frame {ms(r.frameMs)}{r.gpuMs !== null ? ` · GPU ${ms(r.gpuMs)}` : ""}</span>
            </>
          ) : (
            "Path tracer · WebGL 2"
          )}
        </p>
      </div>

      <div className="pt-bench">
        <div className="pt-figure">
          <div
            className="frame pt-frame"
            ref={viewRef}
            data-selected={state.selected >= 0 ? "" : undefined}
            style={{ "--split": `${state.split * 100}%`, "--aspect": "16 / 10", "--aspect-narrow": "1 / 1" } as CSSProperties}
          >
            {viewport}
            <div className="pt-ov pt-ov-top toy-ui" aria-hidden="true">
              <span className="pt-chip">{scene.name}</span>
              <span className="pt-chip pt-spp">
                {live ? fmt(r.spp) : "4,096"} <small>spp</small>
              </span>
            </div>
            {compare && live && (
              <div className="pt-ov pt-ov-compare toy-ui" aria-hidden="true">
                <span className="pt-chip">{compare.side}</span>
                <span className="pt-chip">All on</span>
              </div>
            )}
            <div className="pt-ov pt-ov-bottom toy-ui" aria-hidden="true">
              <span className="pt-chip">{status}</span>
              {live && state.inspected && <span className="pt-chip pt-sel">{state.inspected.name}</span>}
            </div>
            <div className="pt-conv toy-ui" aria-hidden="true">
              <span style={{ width: `${progress * 100}%` }} />
            </div>
          </div>

          <dl className="pt-inst mono toy-ui" aria-label="Instruments">
            <div>
              <dt>Samples/px</dt>
              <dd>{live ? fmt(r.spp) : "4,096"}</dd>
            </div>
            <div>
              <dt>Samples/s</dt>
              <dd>{live ? sps : "—"}</dd>
            </div>
            <div>
              <dt>Frame</dt>
              <dd>{ms(r.frameMs)}</dd>
            </div>
            <div>
              <dt>GPU</dt>
              <dd>{!live ? "—" : r.gpuTimer ? ms(r.gpuMs) : "no timer"}</dd>
            </div>
            <div>
              <dt>Passes/frame</dt>
              <dd>{!live ? "—" : r.passes >= 1 ? r.passes : `1/${Math.round(1 / r.passes)}`}</dd>
            </div>
            <div>
              <dt>Bounces</dt>
              <dd>{state.maxBounces}</dd>
            </div>
            <div>
              <dt>Render scale</dt>
              <dd>{live && r.width ? `${Math.round(r.scale * 100)}% · ${r.width}×${r.height}` : "—"}</dd>
            </div>
            <div>
              <dt>Noise</dt>
              <dd>{live && r.noise !== null ? `${(r.noise * 100).toFixed(r.noise < 0.1 ? 2 : 1)}%` : "—"}</dd>
            </div>
          </dl>

          <figcaption className="pt-cap">
            <p className="cap">
              <b>{no} — Light, followed backwards.</b> Every pixel sends a path into the scene each frame and the
              image is their running mean, so it starts as noise and settles. <em>Drag</em> to orbit,{" "}
              <em>shift-drag</em> or right-drag to pan, <em>wheel</em> or pinch to zoom. <em>Click</em> an object to
              select it, then drag it to move it; <em>double-click</em> focuses the lens. On the image:{" "}
              <em>arrows</em> orbit, <em>shift+arrows</em> pan, <em>+ −</em> zoom, <em>[ ]</em> select,{" "}
              <em>W A S D</em> move the selection, <em>Q E</em> lower and raise it, <em>F</em> focuses on it,{" "}
              <em>Esc</em> deselects, <em>R</em> resets the camera.
            </p>
          </figcaption>
        </div>

        <div className="controls pt-panel toy-ui" data-placeholder={live ? undefined : ""} inert={!live || undefined}>
          <dl>
            <Row k="a" label="Scene">
              {SCENES.map((s) => (
                <button key={s.id} type="button" aria-pressed={state.sceneId === s.id} disabled={off} title={s.blurb} onClick={on && (() => on.scene(s.id))}>
                  {SCENE_SHORT[s.id] ?? s.name}
                </button>
              ))}
            </Row>
            <Row k="b" label="View">
              {VIEWS.map((v) => (
                <button key={v.key} type="button" aria-pressed={state.view === v.key} disabled={off} onClick={on && (() => on.view(v.key))}>
                  {v.label}
                </button>
              ))}
            </Row>
            <Row k="c" label="Techniques">
              {TECHNIQUES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={state.techniques[t.key]}
                  aria-label={t.name}
                  title={t.name}
                  disabled={off}
                  onClick={on && (() => on.toggle(t.key))}
                >
                  {t.label}
                </button>
              ))}
            </Row>
            <Row k="d" label="Compare">
              <button type="button" aria-pressed={state.compare === null} disabled={off} onClick={on && (() => on.compare(null))}>
                Off
              </button>
              {COMPARE.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={state.compare === c.key}
                  aria-label={`Compare: left half ${c.side.toLowerCase()}`}
                  disabled={off}
                  onClick={on && (() => on.compare(c.key))}
                >
                  {c.label}
                </button>
              ))}
              {state.compare && (
                <Slider label="Split" value={state.split} min={0.05} max={0.95} step={0.01} shown={`${Math.round(state.split * 100)}%`} disabled={off} onInput={on && ((v) => on.set("split", v))} />
              )}
            </Row>
            <Row k="e" label="Bounces">
              <Slider label="Maximum bounces" value={state.maxBounces} min={1} max={16} step={1} shown={String(state.maxBounces)} disabled={off} onInput={on && ((v) => on.set("maxBounces", v))} />
            </Row>
            <Row k="f" label="Exposure">
              <Slider
                label="Exposure"
                value={state.exposure}
                min={-4}
                max={4}
                step={0.1}
                shown={`${state.exposure >= 0 ? "+" : "−"}${Math.abs(state.exposure).toFixed(1)} EV`}
                disabled={off}
                onInput={on && ((v) => on.set("exposure", v))}
              />
              {TONEMAPS.map((t) => (
                <button key={t.key} type="button" aria-pressed={state.tonemap === t.key} aria-label={`Tone map: ${t.label}`} disabled={off} onClick={on && (() => on.tonemap(t.key))}>
                  {t.label}
                </button>
              ))}
            </Row>
            <Row k="g" label="Lens">
              <Slider label="Aperture radius" value={state.aperture} min={0} max={0.08} step={0.001} shown={state.aperture === 0 ? "pinhole" : `r ${state.aperture.toFixed(3)}`} disabled={off} onInput={on && ((v) => on.set("aperture", v))} />
              <Slider label="Focus distance" value={state.focus} min={0.3} max={12} step={0.01} shown={`${state.focus.toFixed(2)} m`} disabled={off} onInput={on && ((v) => on.set("focus", v))} />
            </Row>
            <Row k="h" label="Quality">
              {QUALITIES.map((q) => (
                <button key={q.key} type="button" aria-pressed={state.quality === q.key} aria-label={`Quality: ${q.label}`} disabled={off} onClick={on && (() => on.quality(q.key))}>
                  {q.label}
                </button>
              ))}
              <button type="button" disabled={off} onClick={on && (() => on.resetCamera())}>
                Reset camera
              </button>
            </Row>
            <Row k="i" label="Object">
              <select aria-label="Selected object" value={state.selected} disabled={off} onChange={on && ((e) => on.select(Number(e.target.value)))}>
                <option value={-1}>None selected</option>
                {state.objects.map((o, i) => (
                  <option key={i} value={i}>
                    {o.name}
                    {o.movable ? "" : " (fixed)"}
                  </option>
                ))}
              </select>
            </Row>
            {state.inspected && <MaterialRows m={state.inspected.material} on={on} off={off} />}
          </dl>
        </div>
      </div>
    </figure>
  );
}

function MaterialRows({ m, on, off }: { m: Material; on?: Handlers; off: boolean }) {
  const set = (patch: Partial<Material>) => on?.material(patch);
  return (
    <>
      <Row k="j" label="Material">
        {MATERIAL_KINDS.map((k) => (
          <button key={k.kind} type="button" aria-pressed={m.kind === k.kind} aria-label={`Material: ${k.label}`} disabled={off} onClick={on && (() => set({ kind: k.kind }))}>
            {k.label}
          </button>
        ))}
      </Row>
      <Row k="k" label="Surface">
        {m.kind === "glass" ? (
          <Colour label="Tint after 1 m" value={m.absorb} disabled={off} onInput={on && ((c) => set({ absorb: c }))} />
        ) : m.kind === "emissive" ? (
          <Colour label="Emission" value={m.emission} disabled={off} onInput={on && ((c) => set({ emission: c }))} />
        ) : (
          <Colour label={m.kind === "metal" ? "Reflectance F0" : "Albedo"} value={m.color} disabled={off} onInput={on && ((c) => set({ color: c }))} />
        )}
        {(m.kind === "metal" || m.kind === "plastic" || m.kind === "glass") && (
          <Slider label="Roughness" value={m.roughness} min={0} max={1} step={0.01} shown={`rough ${m.roughness.toFixed(2)}`} disabled={off} onInput={on && ((v) => set({ roughness: v }))} />
        )}
        {(m.kind === "plastic" || m.kind === "glass") && (
          <Slider label="Index of refraction" value={m.ior} min={1.05} max={2.4} step={0.01} shown={`ior ${m.ior.toFixed(2)}`} disabled={off} onInput={on && ((v) => set({ ior: v }))} />
        )}
        {m.kind === "glass" && (
          <Slider label="Dispersion" value={m.dispersion} min={0} max={1} step={0.01} shown={`disp ${m.dispersion.toFixed(2)}`} disabled={off} onInput={on && ((v) => set({ dispersion: v }))} />
        )}
        {m.kind === "emissive" && (
          <Slider label="Power" value={m.power} min={0} max={80} step={0.5} shown={`power ${m.power.toFixed(1)}`} disabled={off} onInput={on && ((v) => set({ power: v }))} />
        )}
      </Row>
    </>
  );
}

function Row({ k, label, children }: { k: string; label: string; children: ReactNode }) {
  return (
    <>
      <dt>
        <b>{k}</b>
        {label}
      </dt>
      <dd>{children}</dd>
    </>
  );
}

type SliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  disabled: boolean;
  onInput?: (v: number) => void;
};

function Slider({ label, value, min, max, step, shown, disabled, onInput }: SliderProps) {
  return (
    <label className="pt-slider">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={onInput && ((e) => onInput(Number(e.target.value)))}
        readOnly={!onInput}
        style={{ "--f": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <output>{shown}</output>
    </label>
  );
}

function Colour({ label, value, disabled, onInput }: { label: string; value: [number, number, number]; disabled: boolean; onInput?: (c: [number, number, number]) => void }) {
  return (
    <label className="pt-colour">
      <input type="color" aria-label={label} value={linearToHex(value)} disabled={disabled} onChange={onInput && ((e) => onInput(hexToLinear(e.target.value)))} readOnly={!onInput} />
      <output>{label}</output>
    </label>
  );
}

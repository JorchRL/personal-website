// The control sheet beside the sea, and the instrument strip under it, as
// markup with no hooks: the face prints them with the starting settings and
// every control disabled; the live part with live values and handlers. The
// same boxes either way, so nothing moves when the toy goes live. Every
// part carries `toy-ui` (pnpm verify leaves it out of the no-JS comparison).

import type { CSSProperties, ReactNode } from "react";
import { PATCH_SIZES } from "./cascades";
import { SEA_STATES } from "./presets";
import { SUN_RANGE, type Readings, type Settings } from "./state";

export type PanelHandlers = {
  set: (patch: Partial<Settings>) => void;
  resetBoat: () => void;
  toggleOpen: () => void;
  timeFft: () => void;
};

type Props = {
  settings: Settings;
  disabled: boolean;
  open: boolean;
  on?: PanelHandlers;
  /** No FFT here: its controls are disabled. */
  noFft?: boolean;
};

const TECHNIQUES: { key: keyof Settings; label: string }[] = [
  { key: "choppy", label: "Choppiness" },
  { key: "foam", label: "Foam" },
  { key: "sss", label: "Subsurface" },
  { key: "refraction", label: "Refraction" },
  { key: "wake", label: "Wake" },
  { key: "wire", label: "Wireframe" },
];

const INSPECT: { value: Settings["inspect"]; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "spectrum", label: "Spectrum" },
  { value: "displacement", label: "Displacement" },
  { value: "normals", label: "Slopes" },
  { value: "jacobian", label: "Jacobian" },
  { value: "foam", label: "Foam" },
];

export function Panel({ settings: s, disabled, open, on, noFft }: Props) {
  const set = (patch: Partial<Settings>) => on?.set(patch);
  // The face is a server component: it may not hand functions to the page.
  const act = (f: () => void) => (on ? f : undefined);
  const live = Boolean(on);
  return (
    <div className="oc-sheet toy-ui" data-open={open ? "" : undefined}>
      <button
        type="button"
        className="oc-sheet-toggle"
        aria-expanded={open}
        aria-controls="oc-controls"
        disabled={disabled}
        onClick={on?.toggleOpen}
      >
        Controls
      </button>
      <div className="oc-controls" id="oc-controls">
        <Group title="Sea state" note="Beaufort">
          <div className="oc-states" role="group" aria-label="Sea state">
            {SEA_STATES.map((state) => (
              <button
                key={state.id}
                type="button"
                className="oc-state"
                aria-pressed={s.seaState === state.id}
                disabled={disabled}
                onClick={act(() => set({ seaState: state.id }))}
              >
                <span className="b">B{state.beaufort}</span>
                <span className="n">{state.name}</span>
                <span className="v">{state.wind} m/s</span>
              </button>
            ))}
          </div>
        </Group>

        <Group title="Wind and sea" note={s.seaState === "custom" ? "custom" : undefined}>
          <Slider id="oc-wind" label="Wind" value={s.wind} min={1} max={28} step={0.5} shown={`${s.wind.toFixed(1)} m/s`} disabled={disabled} live={live} onInput={(v) => set({ wind: v })} />
          <Slider id="oc-dir" label="Toward" value={s.windDir} min={0} max={359} step={1} shown={`${Math.round(s.windDir)}°`} disabled={disabled} live={live} onInput={(v) => set({ windDir: v })} />
          <Slider id="oc-fetch" label="Fetch" value={s.fetch} min={5} max={1000} step={5} shown={`${Math.round(s.fetch)} km`} disabled={disabled || s.kind === "phillips"} live={live} onInput={(v) => set({ fetch: v })} />
          <Slider id="oc-swell" label="Swell" value={s.swell} min={0} max={1} step={0.05} shown={s.swell.toFixed(2)} disabled={disabled || s.kind === "phillips"} live={live} onInput={(v) => set({ swell: v })} />
          <Slider id="oc-chop" label="Chop λ" value={s.chop} min={0} max={1.4} step={0.05} shown={s.chop.toFixed(2)} disabled={disabled} live={live} onInput={(v) => set({ chop: v })} />
        </Group>

        <Group title="Model">
          <Choice
            label="Spectrum"
            value={s.kind}
            options={[
              { value: "jonswap", label: "JONSWAP" },
              { value: "phillips", label: "Phillips" },
            ]}
            disabled={disabled}
            live={live}
            onPick={(v) => set({ kind: v })}
          />
          <Choice
            label="Waves"
            value={s.waves}
            options={[
              { value: "fft", label: "FFT", off: noFft },
              { value: "gerstner", label: "Gerstner" },
            ]}
            disabled={disabled}
            live={live}
            onPick={(v) => set({ waves: v })}
          />
        </Group>

        <Group title="Sun" note="or drag it">
          <Slider id="oc-sun" label="Height" value={s.sunElev} min={SUN_RANGE.min} max={SUN_RANGE.max} step={0.5} shown={`${s.sunElev.toFixed(1)}°`} disabled={disabled} live={live} onInput={(v) => set({ sunElev: v })} />
          <Slider id="oc-az" label="Bearing" value={s.sunAz} min={0} max={359} step={1} shown={`${Math.round(s.sunAz)}°`} disabled={disabled} live={live} onInput={(v) => set({ sunAz: v })} />
        </Group>

        <Group title="Techniques">
          <div className="oc-chips" role="group" aria-label="Cascades">
            {PATCH_SIZES.map((L, i) => (
              <button
                key={L}
                type="button"
                className="oc-chip"
                aria-pressed={s.cascades[i]}
                disabled={disabled || s.waves !== "fft"}
                onClick={act(() => {
                  const c = [...s.cascades] as Settings["cascades"];
                  c[i] = !c[i];
                  set({ cascades: c });
                })}
              >
                Cascade {i + 1} · {L} m
              </button>
            ))}
          </div>
          <div className="oc-chips" role="group" aria-label="Techniques">
            {TECHNIQUES.map((t) => (
              <button
                key={t.key}
                type="button"
                className="oc-chip"
                aria-pressed={Boolean(s[t.key])}
                disabled={disabled}
                onClick={act(() => set({ [t.key]: !s[t.key] }))}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Choice
            label="Tone map"
            value={s.toneMap}
            options={[
              { value: "agx", label: "AgX" },
              { value: "aces", label: "ACES" },
            ]}
            disabled={disabled}
            live={live}
            onPick={(v) => set({ toneMap: v })}
          />
        </Group>

        <Group title="Inspect" note="per cascade">
          <div className="oc-chips" role="group" aria-label="Inspect">
            {INSPECT.map((o) => (
              <button
                key={o.value}
                type="button"
                className="oc-chip"
                aria-pressed={s.inspect === o.value}
                disabled={disabled || (o.value !== "off" && s.waves !== "fft")}
                onClick={act(() => set({ inspect: o.value }))}
              >
                {o.label}
              </button>
            ))}
          </div>
        </Group>

        <Group title="View">
          <Choice
            label="Camera"
            value={s.camera}
            options={[
              { value: "orbit", label: "Orbit" },
              { value: "ride", label: "Ride" },
            ]}
            disabled={disabled}
            live={live}
            onPick={(v) => set({ camera: v })}
          />
          <button type="button" className="oc-btn" disabled={disabled} onClick={on?.resetBoat}>
            Bring the boat back
          </button>
        </Group>

        <Group title="Quality">
          <Choice
            label="Level"
            value={s.quality}
            options={[
              { value: "auto", label: "Auto" },
              { value: "low", label: "Low" },
              { value: "medium", label: "Med" },
              { value: "high", label: "High" },
            ]}
            disabled={disabled}
            live={live}
            onPick={(v) => set({ quality: v })}
          />
          <Choice
            label="FFT"
            value={String(s.fft)}
            options={[
              { value: "auto", label: "Auto" },
              { value: "128", label: "128²" },
              { value: "256", label: "256²" },
              { value: "512", label: "512²" },
            ]}
            disabled={disabled || s.waves !== "fft"}
            live={live}
            onPick={(v) => set({ fft: v === "auto" ? "auto" : (Number(v) as Settings["fft"]) })}
          />
          <button type="button" className="oc-btn" disabled={disabled || s.waves !== "fft"} onClick={on?.timeFft}>
            Time the FFT
          </button>
        </Group>

        <Group title="Keys" note="with the sea focused">
          <dl className="oc-keys">
            <dt>Drag</dt>
            <dd>turn · the boat tows · the sun moves</dd>
            <dt>← → ↑ ↓</dt>
            <dd>turn the camera</dd>
            <dt>+ −</dt>
            <dd>zoom</dd>
            <dt>W S A D</dt>
            <dd>engine and rudder</dd>
            <dt>[ ]</dt>
            <dd>sun down, up</dd>
            <dt>C · G · X · B</dt>
            <dd>camera · FFT/Gerstner · grid · boat back</dd>
          </dl>
        </Group>
      </div>
    </div>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="oc-group">
      <legend>
        {title}
        {note && <span className="oc-note">{note}</span>}
      </legend>
      {children}
    </fieldset>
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
  live: boolean;
  onInput: (v: number) => void;
};

function Slider({ id, label, value, min, max, step, shown, disabled, live, onInput }: SliderProps) {
  return (
    <label className="oc-slider" htmlFor={id}>
      <span className="oc-label">{label}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={live ? (e) => onInput(Number(e.target.value)) : undefined}
        readOnly={!live}
        style={{ "--f": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <output htmlFor={id}>{shown}</output>
    </label>
  );
}

type ChoiceProps<T extends string> = {
  label: string;
  value: T;
  options: { value: T; label: string; off?: boolean }[];
  disabled: boolean;
  live: boolean;
  onPick: (v: T) => void;
};

function Choice<T extends string>({ label, value, options, disabled, live, onPick }: ChoiceProps<T>) {
  return (
    <div className="oc-choice" role="group" aria-label={label}>
      <span className="oc-label">{label}</span>
      <div className="oc-seg">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            disabled={disabled || o.off}
            onClick={live ? () => onPick(o.value) : undefined}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The instrument strip: frame and GPU times, the FFT, the boat's motion. */
export function Strip({ r, settings }: { r: Readings; settings: Settings }) {
  const ms = (v: number | null, d = 1) => (v === null ? "—" : `${v.toFixed(d)} ms`);
  const deg = (v: number) => `${((v * 180) / Math.PI).toFixed(1)}°`;
  const fft =
    settings.waves === "fft" && r.fftSize
      ? `${r.fftSize}² × ${r.cascades} cascades · ${r.fftMs !== null ? `${ms(r.fftMs, 2)} timed` : r.reduced ? "untimed" : "timing…"}`
      : settings.waves === "gerstner"
        ? "Gerstner sum · 40 waves"
        : "—";
  return (
    <dl className="oc-strip toy-ui" aria-live="off">
      <div>
        <dt>Frame</dt>
        <dd>{r.reduced ? "still (reduced motion)" : ms(r.frameMs)}</dd>
      </div>
      <div>
        <dt>GPU</dt>
        <dd>{r.gpuMs === null && r.gpuNote ? r.gpuNote : ms(r.gpuMs, 2)}</dd>
      </div>
      <div>
        <dt>FFT</dt>
        <dd>{fft}</dd>
      </div>
      <div className="wide">
        <dt>Render</dt>
        <dd>
          {r.width ? `${r.width}×${r.height} · ${Math.round(r.scale * 100)}% · ${r.quality}` : "—"}
        </dd>
      </div>
      <div className="wide">
        <dt>Boat</dt>
        <dd>{r.width ? `roll ${deg(r.roll)} · pitch ${deg(r.pitch)} · ${r.speed.toFixed(1)} m/s` : "—"}</dd>
      </div>
    </dl>
  );
}

/** The inspection thumbnails' frames: the canvas draws into their boxes. */
export function InspectFrames({ mode, n }: { mode: Settings["inspect"]; n: number | null }) {
  if (mode === "off") return null;
  return (
    <div className="oc-inspect toy-ui" aria-hidden="true">
      {PATCH_SIZES.map((L, i) => (
        <figure key={L} className="oc-thumb">
          <div className="oc-thumb-box" data-ocean-inspect={i} />
          <figcaption>
            C{i + 1} · {L} m{n ? ` · ${n}²` : ""}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

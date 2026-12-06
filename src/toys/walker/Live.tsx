"use client";

// The live walker: the canvas over the stage, and the controls around it in
// the site's print style (a panel of toggles and sliders, the gait diagram, a
// readout, a touch stick on touch screens). The scene itself is app.ts, loaded
// with three.js only here, after the toy has scrolled into view. The still
// stays up until the first frame is drawn (the same frame), then the canvas
// takes its place. On unmount every GPU resource is freed and the context
// released. It is set in the same stage as the face (Stage.tsx), so nothing
// moves when it mounts; its look (walker.css) loads with it, on this page only.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ms } from "../kit/meter";
import type { Pattern } from "./core/gait";
import type { Solver } from "./core/leg";
import { Stage } from "./Stage";
import { STILL_ALT, Still } from "./Still";
import "./walker.css";

type AppModule = typeof import("./app");
type Api = NonNullable<ReturnType<AppModule["startWalker"]>["api"]>;
type Stats = import("./app").Stats;
type Settings = import("./app").Settings;
type Flags = import("./app").Flags;
type QualityChoice = import("./app").QualityChoice;

const SHOW: { key: keyof Flags; label: string }[] = [
  { key: "targets", label: "Foot targets & rays" },
  { key: "zones", label: "Step zones" },
  { key: "ik", label: "IK chains & limits" },
  { key: "support", label: "Support polygon" },
  { key: "chart", label: "Gait diagram" },
  { key: "skeleton", label: "Skeleton only" },
];

const PATTERNS: { value: Pattern; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "wave", label: "Wave" },
  { value: "ripple", label: "Ripple" },
  { value: "tripod", label: "Tripod" },
];

const SOLVERS: { value: Solver; label: string }[] = [
  { value: "analytic", label: "Analytic" },
  { value: "fabrik", label: "FABRIK" },
];

const QUALITIES: { value: QualityChoice; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Med" },
  { value: "high", label: "High" },
];

const MODE_LABEL = { wander: "wandering", steer: "steered", path: "walking to a point" } as const;

export default function WalkerLive({ no = "Fig. 1" }: { no?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<Api | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [flags, setFlags] = useState<Flags | null>(null);
  const [quality, setQuality] = useState<QualityChoice>("auto");
  const [lifted, setLifted] = useState(false);
  const [touch, setTouch] = useState(false);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    const host = hostRef.current;
    if (!root || !host) return;
    const canvas = document.createElement("canvas");
    canvas.className = "wk-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      `${STILL_ALT} Live: it walks by itself; steer it with W A S D or the arrow keys, click the ground to send it there, drag its body or a foot.`,
    );
    host.append(canvas);
    setTouch(window.matchMedia("(pointer: coarse)").matches);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let handle: ReturnType<AppModule["startWalker"]> | null = null;
    let cancelled = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // three.js and the scene load here, not with the page.
    import("./app").then(
      (mod) => {
        if (cancelled) return;
        setSettings({ ...mod.INITIAL_SETTINGS });
        setFlags({ ...mod.INITIAL_FLAGS });
        try {
          handle = mod.startWalker({
            canvas,
            stageEl: root,
            chart: () => chartRef.current,
            reduced,
            callbacks: {
              onReady: () =>
                flushSync(() => {
                  apiRef.current = handle?.api ?? null;
                  setReady(true);
                  if (window.matchMedia("(min-width: 1000px)").matches) setOpen(true);
                }),
              onStats: setStats,
              onLost: () => fail(new Error("WebGL context lost")),
            },
          });
        } catch (error) {
          fail(error);
          return;
        }
        handle.ready.catch(fail);
      },
      (error) => fail(error),
    );
    return () => {
      cancelled = true;
      apiRef.current = null;
      handle?.dispose();
      canvas.remove();
    };
  }, []);

  const api = () => apiRef.current;
  const disabled = !ready || !!stats?.building;

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((s) => (s ? { ...s, [key]: value } : s));
    api()?.setSetting(key, value);
  };

  // Roughness rebuilds the moor: wait until the slider rests.
  const roughTimer = useRef(0);
  const setRoughness = (value: number) => {
    setSettings((s) => (s ? { ...s, roughness: value } : s));
    window.clearTimeout(roughTimer.current);
    roughTimer.current = window.setTimeout(() => api()?.setSetting("roughness", value), 300);
  };
  useEffect(() => () => window.clearTimeout(roughTimer.current), []);

  const toggle = (key: keyof Flags) => {
    if (!flags) return;
    const on = !flags[key];
    setFlags({ ...flags, [key]: on });
    api()?.setFlag(key, on);
  };

  const status = stats
    ? `${stats.building ? "Building the moor · " : ""}${cap(stats.pattern)} · β ${stats.duty.toFixed(2)} · ${stats.rate.toFixed(2)} cycles/s · ${stats.speed.toFixed(2)} m/s · ${stats.airborne}/${stats.limit} feet up · ${MODE_LABEL[stats.mode]}${stats.paused ? " · paused" : ""}`
    : "Building the moor";
  const perf = stats
    ? `${stats.paused ? "frame — (paused)" : `frame ${ms(stats.frameMs)}`} · CPU ${ms(stats.cpuMs, 2)}${stats.gpuMs !== null ? ` · GPU ${ms(stats.gpuMs, 2)}` : ""} · ${cap(stats.quality)} · ${stats.width}×${stats.height}`
    : "—";
  const margin = stats ? (Number.isFinite(stats.margin) ? `${stats.margin >= 0 ? "+" : "−"}${Math.abs(stats.margin * 100).toFixed(0)} cm` : "none") : "—";

  return (
    <Stage no={no} readout={stats ? perf : "Live figure · three.js"}>
    <div className="wk-live" ref={rootRef}>
      {!ready && <Still />}
      <div ref={hostRef} className="wk-canvas-host" data-ready={ready ? "" : undefined} tabIndex={0} aria-label="Walker scene: W A S D or arrows steer, Q and E orbit, Z and X zoom, 1 to 8 hold a foot up, B shoves it, P pauses." />

      <div className="wk-ui toy-ui">
        <div className="wk-dock">
          <button type="button" className="wk-btn" aria-expanded={open} aria-controls="wk-panel" onClick={() => setOpen(!open)}>
            Controls
          </button>
          <button type="button" className="wk-btn" disabled={disabled} aria-pressed={!!stats?.paused} onClick={() => api()?.setPaused(!stats?.paused)}>
            {stats?.paused ? "Play" : "Pause"}
          </button>
        </div>

        <aside className="wk-panel" id="wk-panel" hidden={!open} aria-label="Walker controls">
          <div className="wk-readout" aria-live="off">
            <p className="wk-status">{status}</p>
            <p className="wk-perf">
              {perf}
              {stats?.gpu ? ` · ${stats.gpu}` : ""}
            </p>
          </div>

          <Group title="Show">
            <div className="wk-chips">
              {SHOW.map((t) => (
                <button key={t.key} type="button" className="wk-chip" aria-pressed={!!flags?.[t.key]} disabled={!ready} onClick={() => toggle(t.key)}>
                  {t.label}
                </button>
              ))}
            </div>
          </Group>

          <Group title="Gait">
            <Segmented label="Pattern" options={PATTERNS} value={settings?.pattern ?? "auto"} disabled={disabled} onChange={(v) => set("pattern", v)} />
            <Segmented label="Solver" options={SOLVERS} value={settings?.solver ?? "analytic"} disabled={disabled} onChange={(v) => set("solver", v)} />
            <Segmented
              label="Legs"
              options={[
                { value: 2, label: "4" },
                { value: 3, label: "6" },
                { value: 4, label: "8" },
              ]}
              value={settings?.pairs ?? 4}
              disabled={disabled}
              onChange={(v) => set("pairs", v)}
            />
            <Slider id="wk-stride" label="Step length" min={0.4} max={1.2} step={0.05} value={settings?.stride ?? 0.8} shown={`${(settings?.stride ?? 0.8).toFixed(2)} m`} disabled={disabled} onInput={(v) => set("stride", v)} />
            <Slider id="wk-lift" label="Step height" min={0.05} max={0.4} step={0.01} value={settings?.stepHeight ?? 0.16} shown={`${Math.round((settings?.stepHeight ?? 0.16) * 100)} cm`} disabled={disabled} onInput={(v) => set("stepHeight", v)} />
            <Slider
              id="wk-speed"
              label="Speed"
              min={0.1}
              max={1.6}
              step={0.05}
              value={settings?.speed ?? 0.6}
              shown={`${(settings?.speed ?? 0.6).toFixed(2)} m/s`}
              note={stats && (settings?.speed ?? 0) > stats.topSpeed ? `capped at ${stats.topSpeed.toFixed(2)} by the gait` : undefined}
              disabled={disabled}
              onInput={(v) => set("speed", v)}
            />
            <Slider id="wk-height" label="Body height" min={0.35} max={0.85} step={0.01} value={settings?.bodyHeight ?? 0.62} shown={`${Math.round((settings?.bodyHeight ?? 0.62) * 100)} cm`} disabled={disabled} onInput={(v) => set("bodyHeight", v)} />
            <Slider id="wk-rough" label="Roughness" min={0} max={1} step={0.05} value={settings?.roughness ?? 0.55} shown={`${Math.round((settings?.roughness ?? 0.55) * 100)}%`} disabled={disabled} onInput={setRoughness} />
            <p className="wk-fact">
              Support margin <b>{margin}</b>
            </p>
          </Group>

          <Group title="Play with it">
            <div className="wk-row">
              <button type="button" className="wk-btn" disabled={disabled} onClick={() => api()?.wander()}>
                Wander
              </button>
              <button type="button" className="wk-btn" disabled={disabled} onClick={() => api()?.bump()}>
                Shove · B
              </button>
              <button
                type="button"
                className="wk-btn"
                disabled={disabled}
                aria-pressed={lifted}
                onClick={() => {
                  api()?.liftFoot(lifted ? null : 0);
                  setLifted(!lifted);
                }}
              >
                Hold L1 up · 1
              </button>
              <button type="button" className="wk-btn" disabled={disabled} onClick={() => api()?.reset()}>
                Reset
              </button>
              <button type="button" className="wk-btn" disabled={disabled} onClick={() => api()?.newMoor()}>
                New moor
              </button>
            </div>
            <Segmented label="Quality" options={QUALITIES} value={quality} disabled={!ready} onChange={(q) => { setQuality(q); api()?.setQuality(q); }} />
          </Group>

          <dl className="wk-keys">
            <div><dt>Drag body / foot</dt><dd>pick it up</dd></div>
            <div><dt>Click ground</dt><dd>walk there (shift: add a point)</dd></div>
            <div><dt>Drag elsewhere</dt><dd>orbit</dd></div>
            <div><dt>W A S D, arrows</dt><dd>steer</dd></div>
            <div><dt>Q E · Z X · pinch</dt><dd>orbit · zoom</dd></div>
            <div><dt>1–8 held</dt><dd>hold a foot up</dd></div>
            <div><dt>B · P</dt><dd>shove · pause</dd></div>
          </dl>
        </aside>

        <figure className="wk-chart" hidden={!flags?.chart}>
          <figcaption>
            <span>Gait diagram</span>
            <span>ink: foot down · orange: out of turn</span>
          </figcaption>
          <canvas ref={chartRef} aria-label="Which feet are on the ground over the last few seconds." role="img" />
        </figure>

        {touch && <Stick disabled={!ready} onMove={(s) => api()?.setStick(s)} />}
      </div>
    </div>
    </Stage>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="wk-group">
      <h2 className="wk-label">{title}</h2>
      {children}
    </section>
  );
}

function Segmented<T extends string | number>({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  disabled: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <div className="wk-seg" role="radiogroup" aria-label={label}>
      <span className="wk-seg-label">{label}</span>
      <div className="wk-seg-options">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            disabled={disabled}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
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
  note?: string;
  disabled: boolean;
  onInput: (value: number) => void;
};

function Slider({ id, label, value, min, max, step, shown, note, disabled, onInput }: SliderProps) {
  return (
    <div className="wk-ctl">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onInput(Number(e.target.value))}
        style={{ "--f": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <output htmlFor={id}>{shown}</output>
      {note && <span className="wk-note">{note}</span>}
    </div>
  );
}

/** A touch stick: drag from its centre to steer; let go to stop. */
function Stick({ disabled, onMove }: { disabled: boolean; onMove: (s: { x: number; y: number } | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    setKnob({ x, y });
    onMove({ x: Math.abs(x) < 0.12 ? 0 : x, y: Math.abs(y) < 0.12 ? 0 : y });
  };
  const end = () => {
    setKnob({ x: 0, y: 0 });
    onMove(null);
  };
  return (
    <div
      ref={ref}
      className="wk-stick"
      aria-hidden="true"
      data-disabled={disabled ? "" : undefined}
      onPointerDown={(e) => {
        if (disabled) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span style={{ transform: `translate(${knob.x * 34}px, ${knob.y * 34}px)` }} />
    </div>
  );
}

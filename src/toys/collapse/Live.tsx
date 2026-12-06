"use client";

// The live workbench: the face's markup with live values and handlers, and
// the engine (engine.ts, three.js and all) loaded with a dynamic import once
// this part is mounted, so the page shows the still and its controls first.
// The still stays until the first frame is drawn; the engine opens on the
// finished default world (what the still shows), rewinds it and regrows it.
// Each mount makes fresh canvases and releases everything on unmount. The
// stage and the caption sit where the face has them (index.tsx); the rest of
// the workbench comes in around them. Its look (collapse.css) loads with it,
// on this page only.

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "../kit/webgl";
import { buildRules } from "./core/rules";
import { decode, defaults, resize as resizeSettings, type Settings } from "./core/settings";
import { themeById } from "./core/themes";
import type { Engine, Inspector, Readings } from "./engine";
import type { Quality } from "./render/world";
import { Bench, INITIAL_UI, NO_READINGS, SPEEDS, type Handlers, type QualityChoice, type Tab, type UiState } from "./ui/Bench";
import { Caption } from "./Caption";
import { PlanStill, StageStill } from "./Still";
import "./collapse.css";

const BRUSH_TILE: Record<string, string> = { town: "cottage", dungeon: "door", island: "lighthouse" };
const brushTileOf = (theme: string) => Math.max(0, themeById(theme).protos.findIndex((p) => p.id === BRUSH_TILE[theme]));

function autoQuality(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const cores = navigator.hardwareConcurrency || 4;
  return coarse || cores <= 4 || window.innerWidth < 700 ? "medium" : "high";
}

const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.closest("input[type=number], textarea, select, [contenteditable]") !== null);

export default function CollapseLive({ no = "Fig. 1" }: { no?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const planHostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [fromHash] = useState(() => /(^#|&)t=/.test(window.location.hash));
  const [settings, setSettings] = useState<Settings>(() => (fromHash ? decode(window.location.hash) : defaults()));
  const [ui, setUi] = useState<UiState>(() => ({ ...INITIAL_UI, proto: brushTileOf(settings.theme), tileFocus: brushTileOf(settings.theme) }));
  const [readings, setReadings] = useState<Readings>(NO_READINGS);
  const [inspector, setInspector] = useState<Inspector | null>(null);
  const [note, setNote] = useState("Loading the solver and the 3D renderer");
  const [spoken, setSpoken] = useState("");
  const [, setFailed] = useState(false);
  const rules = useMemo(() => buildRules(themeById(settings.theme), settings.weights ?? undefined), [settings.theme, settings.weights]);
  // Handlers read the latest values through refs, so they never go stale.
  const settingsRef = useRef(settings);
  const uiRef = useRef(ui);
  useEffect(() => {
    settingsRef.current = settings;
    uiRef.current = ui;
  });

  useEffect(() => {
    const stage = stageRef.current;
    const host = hostRef.current;
    const planHost = planHostRef.current;
    if (!stage || !host || !planHost) return;
    const canvas = document.createElement("canvas");
    canvas.className = "co-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "The generated world in 3D. Drag or arrow keys to orbit, wheel or plus and minus to zoom, 0 to reset the view; click a cell to use the brush.",
    );
    host.append(canvas);
    const plan = document.createElement("canvas");
    plan.className = "co-plan-canvas";
    plan.tabIndex = 0;
    plan.setAttribute("role", "application");
    plan.setAttribute(
      "aria-label",
      "The plan of the grid. Arrow keys move the cursor; Enter or Space applies the brush (inspect, paint, forbid, path ends, erase); Escape clears the selection.",
    );
    planHost.append(plan);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let cancelled = false;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => engineRef.current?.setReduced(reduce.matches);
    import("./engine").then(
      ({ createEngine }) => {
        if (cancelled) return;
        setNote("Compiling the materials and solving");
        const q = uiRef.current.quality;
        try {
          engineRef.current = createEngine(
            stage,
            canvas,
            plan,
            {
              settings: settingsRef.current,
              toggles: uiRef.current.toggles,
              quality: q === "auto" ? autoQuality() : q,
              speed: SPEEDS[uiRef.current.speedIndex],
              reduced: prefersReducedMotion(),
              intro: !fromHash,
            },
            {
              onReady: () => flushSync(() => setReadings((r) => ({ ...r, ready: true }))),
              onReadings: setReadings,
              onInspect: setInspector,
              onSettings: setSettings,
              onLost: () => fail(new Error("WebGL context lost")),
              onAnnounce: setSpoken,
            },
          );
          engineRef.current.setBrush(uiRef.current.brush, uiRef.current.proto);
        } catch (error) {
          fail(error);
        }
      },
      (error) => fail(error),
    );
    reduce.addEventListener("change", onMotion);
    return () => {
      cancelled = true;
      reduce.removeEventListener("change", onMotion);
      engineRef.current?.dispose();
      engineRef.current = null;
      canvas.remove();
      plan.remove();
    };
  }, [fromHash]);

  // A pasted link: the hash names a world.
  useEffect(() => {
    const onHash = () => {
      if (!/(^#|&)t=/.test(window.location.hash)) return;
      const next = decode(window.location.hash);
      setSettings(next);
      engineRef.current?.setSettings(next, "grow");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const change = useCallback((next: Settings, mode: "grow" | "paint" | "end" = "grow") => {
    setSettings(next);
    engineRef.current?.setSettings(next, mode);
  }, []);

  const setUiPart = useCallback((part: Partial<UiState>) => {
    setUi((u) => {
      const next = { ...u, ...part };
      if (part.brush !== undefined || part.proto !== undefined) engineRef.current?.setBrush(next.brush, next.proto);
      if (part.toggles) engineRef.current?.setToggles(next.toggles);
      return next;
    });
  }, []);

  const handlers: Handlers = useMemo(
    () => ({
      theme: (id) => {
        const t = themeById(id);
        const s = settingsRef.current;
        setUiPart({ proto: brushTileOf(id), tileFocus: brushTileOf(id) });
        change({ ...s, theme: t.id, border: t.borderDefault, paint: [], forbid: [], path: null, weights: null });
      },
      tab: (t) => setUiPart({ tab: t }),
      tabKey: (e: KeyboardEvent<HTMLElement>) => {
        const tabs: Tab[] = ["paint", "cell", "tiles", "solver"];
        const i = tabs.indexOf(uiRef.current.tab);
        const j = e.key === "ArrowRight" ? (i + 1) % 4 : e.key === "ArrowLeft" ? (i + 3) % 4 : e.key === "Home" ? 0 : e.key === "End" ? 3 : -1;
        if (j < 0) return;
        e.preventDefault();
        setUiPart({ tab: tabs[j] });
        requestAnimationFrame(() => document.getElementById(`co-tab-${tabs[j]}`)?.focus());
      },
      brush: (b) => setUiPart({ brush: b }),
      proto: (p) => setUiPart({ proto: p, brush: uiRef.current.brush === "inspect" ? "paint" : uiRef.current.brush }),
      constraint: (key) => change({ ...settingsRef.current, [key]: !settingsRef.current[key] }),
      clear: () => change({ ...settingsRef.current, paint: [], forbid: [], path: null }, "paint"),
      mode: (m) => change({ ...settingsRef.current, mode: m }),
      seed: (seed) => change({ ...settingsRef.current, seed }),
      newSeed: () => change({ ...settingsRef.current, seed: Math.floor(Math.random() * 1_000_000) }),
      size: (n) => change(resizeSettings(settingsRef.current, n)),
      speed: (i) => {
        setUiPart({ speedIndex: i });
        engineRef.current?.setSpeed(SPEEDS[i]);
      },
      toggle: (key) => setUiPart({ toggles: { ...uiRef.current.toggles, [key]: !uiRef.current.toggles[key] } }),
      quality: (q: QualityChoice) => {
        setUiPart({ quality: q });
        engineRef.current?.setQuality(q === "auto" ? autoQuality() : q);
      },
      weight: (proto, w) => {
        const s = settingsRef.current;
        const weights = [...(s.weights ?? themeById(s.theme).protos.map((p) => p.weight))];
        weights[proto] = w;
        change({ ...s, weights }, "end");
      },
      resetWeights: () => change({ ...settingsRef.current, weights: null }, "end"),
      focusTile: (p) => setUiPart({ tileFocus: p }),
      adjSide: (d) => setUiPart({ adjSide: d }),
      play: () => engineRef.current?.toggle(),
      step: (d) => engineRef.current?.stepBy(d),
      seek: (k) => engineRef.current?.seek(k),
      toStart: () => engineRef.current?.seek(0),
      toEnd: () => engineRef.current?.toEnd(),
      resetView: () => engineRef.current?.resetView(),
      regrow: () => change({ ...settingsRef.current }, "grow"),
    }),
    [change, setUiPart],
  );

  // Video-player keys while the focus is in the workbench, unless typing: K play/pause, J back, L forward.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return;
      if (!(e.target instanceof Element) || !e.target.closest(".co-bench")) return;
      const k = e.key.toLowerCase();
      if (k === "k") handlers.play();
      else if (k === "j") handlers.step(-1);
      else if (k === "l") handlers.step(1);
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [handlers]);

  // The inspector opens on its tab when a cell is picked with the Inspect brush.
  const lastCell = useRef(-1);
  useEffect(() => {
    if (inspector && inspector.cell !== lastCell.current && ui.brush === "inspect") setUiPart({ tab: "cell" });
    lastCell.current = inspector?.cell ?? -1;
  }, [inspector, ui.brush, setUiPart]);

  return (
    <figure className="plate" aria-label="Collapse">
    <Bench
      mark={no}
      settings={settings}
      rules={rules}
      ui={ui}
      readings={readings}
      inspector={inspector}
      handlers={handlers}
      note={note}
      caption={<Caption no={no} />}
      stage={
        <div className="co-stage-inner" ref={stageRef}>
          {!readings.ready && <StageStill />}
          <div ref={hostRef} className="co-canvas-host" data-ready={readings.ready ? "" : undefined} />
        </div>
      }
      plan={
        <div className="co-plan-inner">
          {!readings.ready && <PlanStill />}
          <div ref={planHostRef} className="co-plan-host" data-ready={readings.ready ? "" : undefined} />
          <p className="sr-only" aria-live="polite">
            {spoken}
          </p>
        </div>
      }
    />
    </figure>
  );
}

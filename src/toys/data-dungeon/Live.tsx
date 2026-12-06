"use client";

// The host: the page around the runtime. It hands the runtime a level's text
// and the plugins the visitor switched on, feeds it input, and drives its
// frames. Everything level-specific is in levels/*.json; everything a plugin
// does is in plugins/*.ts. The runtime itself is runtime/.
//
// Each mount makes its own canvases; the loop runs only while the view is on
// screen and the tab is visible (frameLoop); with reduced motion it draws
// only when something moves. Unmounting stops the loop, removes every
// listener and detaches every plugin (the sound plugin closes its context).

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ms } from "../kit/meter";
import { frameLoop, prefersReducedMotion } from "../kit/webgl";
import { Brushes, WorldControls, type Action, type LevelInfo, type PluginInfo, type UiState } from "./Controls";
import { applyBrush } from "./editor";
import { drawPlan, drawPlanLayer } from "./plan";
import type { Plugin } from "./runtime/api";
import { Engine } from "./runtime/engine";
import { formatLevel } from "./runtime/format";
import { parseLevel, type Level, type LevelError } from "./runtime/level";
import { DEFAULT_OPTIONS } from "./runtime/render";
import { Still } from "./Still";
import { Workspace } from "./Workspace";
import "./data-dungeon.css";
import cistern from "./levels/cistern.json";
import lanternHall from "./levels/lantern-hall.json";
import openCourt from "./levels/open-court.json";
import signalAnnex from "./levels/signal-annex.json";
import audio from "./plugins/audio";
import debugRays from "./plugins/debug-rays";
import frameGraph from "./plugins/frame-graph";
import guide from "./plugins/guide";
import minimap from "./plugins/minimap";

const LEVELS: (LevelInfo & { text: string })[] = [
  { id: "cistern", data: cistern },
  { id: "lantern-hall", data: lanternHall },
  { id: "open-court", data: openCourt },
  { id: "signal-annex", data: signalAnnex },
].map(({ id, data }) => ({ id, name: data.name, text: formatLevel(data) }));

const PLUGINS: Plugin[] = [minimap, guide, debugRays, frameGraph, audio];
const ON_AT_START: Record<string, boolean> = { minimap: true, guide: true };

const PAD = 8; // the editor's top padding, px (dungeon.css)

type Stats = { w: number; h: number; frameMs: number; renderMs: number; gems: number; total: number; keys: number };

export default function DataDungeonLive({
  no = "Fig. 1",
  sizes = {},
}: {
  full?: boolean;
  no?: string;
  sizes?: Record<string, number>;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const planRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLPreElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const wakeRef = useRef<() => void>(() => {});
  const planLayerRef = useRef<{ redraw: () => void; draw: () => void } | null>(null);
  const cursorRef = useRef<{ x: number; y: number } | null>(null);

  const [text, setText] = useState(LEVELS[0].text);
  const textNow = useRef(text);
  const [errors, setErrors] = useState<LevelError[]>([]);
  const [level, setLevel] = useState<Level | null>(null);
  const [ready, setReady] = useState(false);
  const [focused, setFocused] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [ui, setUi] = useState<UiState>({
    level: LEVELS[0].id,
    plugins: ON_AT_START,
    options: { ...DEFAULT_OPTIONS },
    pixels: 320,
    brush: { kind: "cell", char: "#" },
  });
  const uiRef = useRef(ui);
  useEffect(() => {
    uiRef.current = ui;
  });
  const [, setFailed] = useState(false);

  const say = useCallback((line: string) => {
    setMessage(line);
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => setMessage(null), 3200);
    return () => window.clearTimeout(t);
  }, [message]);

  /** Hands the runtime a text; keeps the last valid level running if it is refused. */
  const load = useCallback((next: string, keep: boolean) => {
    textNow.current = next;
    setText(next);
    const engine = engineRef.current;
    if (!engine) return;
    const r = engine.load(next, keep);
    setErrors(r.ok ? [] : r.errors);
    if (r.ok) setLevel(engine.world!.level);
    planLayerRef.current?.redraw();
    wakeRef.current();
  }, []);

  // ---- the runtime, its canvases and its loop ----
  useEffect(() => {
    const frame = frameRef.current;
    const host = hostRef.current;
    const planCanvas = planRef.current;
    if (!frame || !host || !planCanvas) return;
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });

    const view = document.createElement("canvas");
    view.className = "dd-canvas";
    view.tabIndex = 0;
    view.setAttribute("role", "application");
    view.setAttribute(
      "aria-label",
      "The dungeon in first person. W A S D walk, arrow keys turn, Space uses a door, Shift runs, Escape leaves.",
    );
    const overlay = document.createElement("canvas");
    overlay.className = "dd-overlay";
    overlay.setAttribute("aria-hidden", "true");
    host.append(view, overlay);

    const engine = new Engine({
      say,
      pluginFailed: (id, error) => {
        console.error(error);
        setUi((u) => ({ ...u, plugins: { ...u.plugins, [id]: false } }));
        setMessage(`The ${id} plugin threw and was switched off. The world goes on.`);
      },
    });
    try {
      engine.attach(view, overlay);
    } catch (error) {
      view.remove();
      overlay.remove();
      fail(error);
      return;
    }
    engineRef.current = engine;
    const first = engine.load(textNow.current, false);
    if (first.ok) setLevel(engine.world!.level);
    for (const p of PLUGINS) engine.setPlugin(p, !!uiRef.current.plugins[p.id]);

    // The plan: a layer redrawn per level, the moving parts per frame.
    const layer = document.createElement("canvas");
    const font = getComputedStyle(frame).getPropertyValue("--mono") || "monospace";
    let planW = 0;
    let planDpr = 1;
    let shown: Level | null = null;
    const plan = {
      redraw() {
        const w = engine.world;
        if (!w || !planW) return;
        const text = parseLevel(textNow.current).ok ? textNow.current : lastValid;
        drawPlanLayer(layer, w.level, text, planW, planDpr, font);
        shown = w.level;
        plan.draw();
      },
      draw() {
        const w = engine.world;
        if (!w || !planW) return;
        if (shown !== w.level) return plan.redraw();
        const stale = textNow.current !== lastValid;
        drawPlan(planCanvas, layer, w, w, document.activeElement === planCanvas ? cursorRef.current : null, stale, planDpr);
      },
    };
    let lastValid = first.ok ? textNow.current : "";
    planLayerRef.current = {
      redraw: () => {
        if (parseLevel(textNow.current).ok) lastValid = textNow.current;
        plan.redraw();
      },
      draw: plan.draw,
    };

    // ---- sizing ----
    const sizeAll = () => {
      const box = frame.getBoundingClientRect();
      engine.width = uiRef.current.pixels;
      engine.resize(Math.round(box.width), Math.round(box.height), window.devicePixelRatio || 1);
      engine.draw();
      planW = Math.round(planCanvas.parentElement!.getBoundingClientRect().width);
      planDpr = Math.min(window.devicePixelRatio || 1, 2);
      plan.redraw();
    };
    const observer = new ResizeObserver(() => {
      sizeAll();
      loop.wake();
    });

    // ---- the loop ----
    const reduced = prefersReducedMotion();
    let lastNow = 0;
    let lastStats = 0;
    let shownReady = false;
    let dragging = false;
    const loop = frameLoop(view, (now) => {
      if (now - lastNow > 200) engine.pause();
      lastNow = now;
      engine.tick(now);
      plan.draw();
      if (!shownReady) {
        shownReady = true;
        host.dataset.ready = "";
        flushSync(() => setReady(true));
      }
      if (now - lastStats > 250) {
        lastStats = now;
        frame.dataset.frameMs = engine.frameMs.toFixed(2);
        frame.dataset.cpuMs = engine.renderMs.toFixed(3);
        frame.dataset.gpuMs = "";
        const w = engine.world!;
        setStats({
          w: engine.frame.w,
          h: engine.frame.h,
          frameMs: engine.frameMs,
          renderMs: engine.renderMs,
          gems: w.gems,
          total: w.things.filter((t) => t.type === "gem").length,
          keys: w.keys,
        });
      }
      return !reduced || engine.busy() || dragging;
    });
    wakeRef.current = () => loop.wake();
    observer.observe(frame);
    sizeAll();

    // ---- keyboard ----
    const keys = new Set<string>();
    const KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"];
    const apply = () => {
      const i = engine.input;
      i.forward = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
      i.strafe = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
      i.turn = (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
      i.run = keys.has("ShiftLeft") || keys.has("ShiftRight");
      loop.wake();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (KEYS.includes(e.code)) {
        e.preventDefault();
        keys.add(e.code);
        apply();
      } else if (e.code === "Space" || e.code === "KeyE" || e.code === "Enter") {
        e.preventDefault();
        if (!e.repeat) engine.use();
        loop.wake();
      } else if (e.code === "Escape") view.blur();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (keys.delete(e.code)) apply();
    };
    const onBlur = () => {
      keys.clear();
      apply();
      setFocused(false);
    };
    const onFocus = () => setFocused(true);

    // ---- pointer: drag to turn (a finger also walks), tap to use ----
    let down: { id: number; x: number; y: number; lastX: number; t: number; moved: number; wasFocused: boolean; touch: boolean } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const wasFocused = document.activeElement === view;
      view.focus({ preventScroll: true });
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, t: performance.now(), moved: 0, wasFocused, touch: e.pointerType !== "mouse" };
      dragging = true;
      try {
        view.setPointerCapture(e.pointerId);
      } catch {
        // A pointer already gone.
      }
      loop.wake();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!down || down.id !== e.pointerId) return;
      const dx = e.clientX - down.lastX;
      down.lastX = e.clientX;
      down.moved = Math.max(down.moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
      engine.look(dx * (down.touch ? 0.009 : 0.0055));
      if (down.touch) engine.input.forward = Math.max(-1, Math.min(1, -(e.clientY - down.y) / 60));
      loop.wake();
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!down || down.id !== e.pointerId) return;
      const tap = down.moved < 8 && performance.now() - down.t < 350;
      if (tap && (down.wasFocused || down.touch)) engine.use();
      if (down.touch) engine.input.forward = 0;
      down = null;
      dragging = false;
      loop.wake();
    };
    view.addEventListener("keydown", onKeyDown);
    view.addEventListener("keyup", onKeyUp);
    view.addEventListener("blur", onBlur);
    view.addEventListener("focus", onFocus);
    view.addEventListener("pointerdown", onPointerDown);
    view.addEventListener("pointermove", onPointerMove);
    view.addEventListener("pointerup", onPointerUp);
    view.addEventListener("pointercancel", onPointerUp);

    return () => {
      loop.dispose();
      observer.disconnect();
      view.removeEventListener("keydown", onKeyDown);
      view.removeEventListener("keyup", onKeyUp);
      view.removeEventListener("blur", onBlur);
      view.removeEventListener("focus", onFocus);
      view.removeEventListener("pointerdown", onPointerDown);
      view.removeEventListener("pointermove", onPointerMove);
      view.removeEventListener("pointerup", onPointerUp);
      view.removeEventListener("pointercancel", onPointerUp);
      engine.dispose();
      engineRef.current = null;
      planLayerRef.current = null;
      wakeRef.current = () => {};
      view.width = view.height = overlay.width = overlay.height = layer.width = layer.height = 0;
      view.remove();
      overlay.remove();
      delete host.dataset.ready;
    };
  }, [say]);

  // ---- the plan: click or drag to paint, arrows and Enter from the keyboard ----
  const paint = useCallback(
    (cx: number, cy: number) => {
      const engine = engineRef.current;
      if (!engine?.world) return;
      if (!parseLevel(textNow.current).ok) {
        say("Fix the error in the text first: the plan paints into valid data.");
        return;
      }
      const next = applyBrush(textNow.current, engine.world.level, uiRef.current.brush, cx, cy);
      if (next !== textNow.current) load(next, true);
      else if (uiRef.current.brush.kind === "thing" && engine.world.level.kind[cy * engine.world.level.w + cx] !== 0)
        say("Things go in open cells.");
    },
    [load, say],
  );

  useEffect(() => {
    const canvas = planRef.current;
    if (!canvas) return;
    let painting: number | null = null;
    let lastCell = "";
    const cellOf = (e: PointerEvent) => {
      const w = engineRef.current?.world;
      if (!w) return null;
      const r = canvas.getBoundingClientRect();
      return { x: Math.floor(((e.clientX - r.left) / r.width) * w.level.w), y: Math.floor(((e.clientY - r.top) / r.height) * w.level.h) };
    };
    const onDown = (e: PointerEvent) => {
      const c = cellOf(e);
      if (!c) return;
      painting = e.pointerId;
      cursorRef.current = c;
      lastCell = `${c.x},${c.y}`;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Gone.
      }
      paint(c.x, c.y);
    };
    const onMove = (e: PointerEvent) => {
      if (painting !== e.pointerId || uiRef.current.brush.kind !== "cell") return;
      const c = cellOf(e);
      if (!c || `${c.x},${c.y}` === lastCell) return;
      lastCell = `${c.x},${c.y}`;
      cursorRef.current = c;
      paint(c.x, c.y);
    };
    const onUp = () => {
      painting = null;
    };
    const onKey = (e: KeyboardEvent) => {
      const w = engineRef.current?.world;
      if (!w) return;
      const c = cursorRef.current ?? { x: Math.floor(w.x), y: Math.floor(w.y) };
      const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (e.key in moves) {
        e.preventDefault();
        const [dx, dy] = moves[e.key];
        cursorRef.current = { x: Math.max(0, Math.min(w.level.w - 1, c.x + dx)), y: Math.max(0, Math.min(w.level.h - 1, c.y + dy)) };
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        cursorRef.current = c;
        paint(c.x, c.y);
      } else return;
      planLayerRef.current?.draw();
    };
    const onFocus = () => {
      const w = engineRef.current?.world;
      if (w && !cursorRef.current) cursorRef.current = { x: Math.floor(w.x), y: Math.floor(w.y) };
      planLayerRef.current?.draw();
    };
    const onBlur = () => planLayerRef.current?.draw();
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("keydown", onKey);
    canvas.addEventListener("focus", onFocus);
    canvas.addEventListener("blur", onBlur);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("keydown", onKey);
      canvas.removeEventListener("focus", onFocus);
      canvas.removeEventListener("blur", onBlur);
    };
  }, [paint]);

  // ---- controls ----
  const on = (action: Action) => {
    const engine = engineRef.current;
    if (!engine) return;
    if ("level" in action) {
      const l = LEVELS.find((x) => x.id === action.level)!;
      setUi((u) => ({ ...u, level: l.id, brush: { kind: "cell", char: "#" } }));
      load(l.text, false);
    } else if ("reset" in action) {
      load(LEVELS.find((x) => x.id === uiRef.current.level)!.text, false);
    } else if ("plugin" in action) {
      const p = PLUGINS.find((x) => x.id === action.plugin)!;
      const next = !uiRef.current.plugins[p.id];
      engine.setPlugin(p, next);
      setUi((u) => ({ ...u, plugins: { ...u.plugins, [p.id]: next } }));
      engine.draw();
    } else if ("option" in action) {
      engine.options[action.option] = !engine.options[action.option];
      setUi((u) => ({ ...u, options: { ...engine.options } }));
      engine.draw();
    } else if ("pixels" in action) {
      engine.width = action.pixels;
      setUi((u) => ({ ...u, pixels: action.pixels }));
      const box = frameRef.current!.getBoundingClientRect();
      engine.resize(Math.round(box.width), Math.round(box.height), window.devicePixelRatio || 1);
      engine.draw();
    } else if ("brush" in action) {
      setUi((u) => ({ ...u, brush: action.brush }));
    } else if ("use" in action) {
      engine.use();
    }
    wakeRef.current();
  };

  // ---- the editor ----
  const error = errors[0] ?? null;
  const syncScroll = () => {
    const ta = textRef.current;
    if (!ta) return;
    if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
    if (bandRef.current && error) {
      const line = parseFloat(getComputedStyle(ta).lineHeight) || 18;
      bandRef.current.style.transform = `translateY(${PAD + (error.line - 1) * line - ta.scrollTop}px)`;
    }
  };
  useEffect(syncScroll);
  const goToError = () => {
    const ta = textRef.current;
    if (!ta || !error) return;
    const lines = text.split("\n");
    const offset = lines.slice(0, error.line - 1).reduce((n, l) => n + l.length + 1, 0) + error.col - 1;
    ta.focus();
    ta.setSelectionRange(offset, offset + 1);
    ta.scrollTop = Math.max(0, (error.line - 6) * (parseFloat(getComputedStyle(ta).lineHeight) || 18));
    syncScroll();
  };

  const lineCount = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  const errorLines = new Set(errors.map((e) => e.line));
  const plugins: PluginInfo[] = PLUGINS.map((p) => ({ id: p.id, name: p.name, lines: sizes[p.id] ?? 0, sound: p.id === "audio" }));
  const file = `levels/${ui.level}.json`;

  const readout = !stats ? (
    "Live figure · Canvas 2D"
  ) : (
    <>
      {`${stats.w}×${stats.h} px · `}
      <span className="ro-opt">Canvas 2D · </span>
      {`frame ${ms(stats.frameMs)} · draw ${ms(stats.renderMs, 2)}`}
    </>
  );

  const status = error ? (
    <span className="dd-bad">
      Error · line {error.line}
      {errors.length > 1 ? ` (+${errors.length - 1})` : ""}
    </span>
  ) : (
    <span className="dd-ok">Valid · running</span>
  );
  const detail = error ? (
    <button type="button" className="dd-error" onClick={goToError}>
      Line {error.line}, col {error.col}: {error.message} <span className="dd-keep">The last valid level keeps running.</span>
    </button>
  ) : (
    <span className="dd-hintline">Type in the text, or paint on the plan below. Invalid data never stops the world.</span>
  );

  return (
    <Workspace
      no={no}
      readout={readout}
      viewProps={{ ref: frameRef, "data-focused": focused ? "" : undefined } as React.HTMLAttributes<HTMLDivElement>}
      view={
        <>
          {!ready && <Still />}
          <div ref={hostRef} className="dd-host" />
          {ready && (
            <div className="dd-hud mono" aria-live="polite">
              {stats && (
                <span className="dd-pockets">
                  Gems {stats.gems}/{stats.total} · Keys {stats.keys}
                </span>
              )}
              {message && <span className="dd-msg">{message}</span>}
            </div>
          )}
          {ready && !focused && (
            <p className="dd-hint mono" aria-hidden="true">
              Click or tap to walk
            </p>
          )}
        </>
      }
      controls={<WorldControls state={ui} levels={LEVELS} plugins={plugins} on={ready ? on : undefined} />}
      file={file}
      status={status}
      detail={detail}
      editor={
        <div className="dd-ed" data-error={error ? "" : undefined}>
          <pre ref={gutterRef} className="dd-gutter" aria-hidden="true">
            {Array.from({ length: lineCount }, (_, i) => (
              <span key={i} className={errorLines.has(i + 1) ? "bad" : undefined}>
                {i + 1}
                {"\n"}
              </span>
            ))}
          </pre>
          {error && <div ref={bandRef} className="dd-band" aria-hidden="true" />}
          <textarea
            ref={textRef}
            className="dd-text"
            value={text}
            onChange={(e) => load(e.target.value, true)}
            onScroll={syncScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            wrap="off"
            aria-label={`The level's data, ${file}`}
            aria-invalid={error ? true : undefined}
          />
        </div>
      }
      plan={<canvas ref={planRef} className="dd-plan-canvas" tabIndex={0} aria-label="The plan: arrow keys move the cursor, Enter paints with the brush" />}
      planSize={level ? [level.w, level.h] : [20, 13]}
      brushes={<Brushes state={ui} legend={level?.legend ?? []} on={ready ? on : undefined} />}
    />
  );
}

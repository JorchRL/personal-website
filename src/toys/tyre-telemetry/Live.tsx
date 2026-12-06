"use client";

// The live toy: the simulation (sim.ts) stepped at a fixed 480 Hz from the
// frame loop, drawn in Canvas 2D (draw.ts) with the car's pose interpolated
// between the last two steps. Before its first frame it runs fourteen
// seconds of the auto-driver, the same every time (the simulation is
// deterministic), so its first frame is the still the face shows, and
// nothing moves when it swaps in.
//
// The loop runs only while the plan is on screen and the tab is visible.
// With reduced motion it draws that first frame and waits: the car moves
// only once the visitor drives it. Each mount makes its own canvases and
// releases everything on unmount.

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { frameLoop, prefersReducedMotion } from "../kit/webgl";
import {
  circuitView,
  drawCar,
  drawCircuit,
  drawGhost,
  drawScale,
  drawTelemetry,
  drawTraces,
  Marks,
  readPalette,
  type Palette,
  type View,
} from "./draw";
import { Controls, INITIAL, Plate, type Action, type ControlState } from "./Plate";
import { bodyVelocity } from "./car";
import { DT, HZ, IDLE, SAMPLE_HZ, Sim, TRACE_SECONDS, type Command } from "./sim";
import { Still } from "./Still";
import "./tyre-telemetry.css";

/** Seconds of auto-driving before the first frame: the still is this moment. */
export const WARM_UP = 14;
/** Seconds without input before the auto-driver takes over again. */
const IDLE_SECONDS = 8;

type Stats = { frameMs: number | null; cpuMs: number | null; driver: "auto" | "you"; running: boolean };

export default function TyreTelemetryLive() {
  const frameRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const teleRef = useRef<HTMLDivElement>(null);
  const tracesRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<HTMLDivElement>(null);
  const toyRef = useRef<ReturnType<typeof createToy> | null>(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<ControlState>(INITIAL);
  const [stats, setStats] = useState<Stats | null>(null);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    const track = trackRef.current;
    const tele = teleRef.current;
    const traces = tracesRef.current;
    const hud = hudRef.current;
    const mode = modeRef.current;
    if (!frame || !track || !tele || !traces || !hud || !mode) return;
    let toy: ReturnType<typeof createToy>;
    try {
      toy = createToy({ frame, track, tele, traces, hud, mode }, {
        onReady: () => flushSync(() => setReady(true)),
        onStats: setStats,
        onState: setState,
      });
    } catch (error) {
      setFailed(() => {
        throw error;
      });
      return;
    }
    toyRef.current = toy;
    return () => {
      toyRef.current = null;
      toy.dispose();
    };
  }, []);

  const on = (action: Action) => toyRef.current?.apply(action);

  const readout = !stats ? (
    "Live figure · Canvas 2D"
  ) : (
    <>
      <span className="ro-opt">{`physics 480 Hz · ${stats.driver === "auto" ? "auto-driver" : "you drive"} · `}</span>
      {stats.running
        ? `frame ${stats.frameMs?.toFixed(1) ?? "—"} ms · main thread ${stats.cpuMs?.toFixed(2) ?? "—"} ms`
        : "paused"}
    </>
  );

  // Touch pads: each button holds its control while pressed.
  const pad = (control: "left" | "right" | "gas" | "brake", text: string, aria: string) => (
    <button
      type="button"
      className={`tt-pad tt-pad-${control}`}
      aria-label={aria}
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // A pointer that is already gone.
        }
        toyRef.current?.touch(control, true);
      }}
      onPointerUp={() => toyRef.current?.touch(control, false)}
      onPointerCancel={() => toyRef.current?.touch(control, false)}
      onLostPointerCapture={() => toyRef.current?.touch(control, false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {text}
    </button>
  );

  return (
    <Plate
      readout={readout}
      controls={<Controls state={state} on={ready ? on : undefined} />}
      frameProps={{ ref: frameRef } as React.HTMLAttributes<HTMLDivElement>}
    >
      {!ready && <Still />}
      <div className="tt-grid" data-ready={ready ? "" : undefined}>
        <div
          ref={trackRef}
          className="tt-track"
          tabIndex={0}
          role="application"
          aria-roledescription="driving view"
          aria-label="The circuit in plan with the car. Drive with the arrow keys or W A S D; R puts the car back on the track; Escape hands it to the auto-driver."
        >
          <div ref={hudRef} className="tt-hud mono" aria-hidden="true" />
          <div ref={modeRef} className="tt-mode mono" aria-hidden="true" />
          <p className="tt-hint mono" aria-hidden="true">
            Select to drive · ↑ ↓ ← → or WASD
          </p>
          <div className="tt-pads">
            {pad("left", "◀", "Steer left")}
            {pad("right", "▶", "Steer right")}
            <span className="tt-pads-gap" />
            {pad("brake", "Brake", "Brake")}
            {pad("gas", "Gas", "Throttle")}
          </div>
        </div>
        <div ref={teleRef} className="tt-tele" />
        <div ref={tracesRef} className="tt-traces" />
      </div>
    </Plate>
  );
}

type Hosts = {
  frame: HTMLDivElement;
  track: HTMLDivElement;
  tele: HTMLDivElement;
  traces: HTMLDivElement;
  hud: HTMLDivElement;
  mode: HTMLDivElement;
};

type Callbacks = {
  onReady: () => void;
  onStats: (stats: Stats) => void;
  onState: (state: ControlState) => void;
};

/** A canvas filling a host element, at the screen's pixel ratio (at most 2). */
function makeCanvas(host: HTMLElement, label?: string) {
  const canvas = document.createElement("canvas");
  if (label) {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", label);
  } else canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("No 2D canvas");
  return { canvas, ctx, w: 0, h: 0 };
}

function lapTime(t: number | null): string {
  if (t === null) return "–:––.––";
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

function createToy(hosts: Hosts, callbacks: Callbacks) {
  const reduced = prefersReducedMotion();
  const sim = new Sim();
  // On a narrow frame the whole circuit leaves the car too small to see: follow it.
  const narrow = hosts.frame.clientWidth <= 528;
  const controls: ControlState = {
    ...INITIAL,
    flags: { ...INITIAL.flags },
    autoIdle: !reduced,
    running: true,
    view: narrow ? "follow" : "circuit",
  };
  const notify = () => callbacks.onState({ ...controls, flags: { ...controls.flags } });

  const trackC = makeCanvas(
    hosts.track,
    "Plan of the circuit with the car, its tyres coloured where they are past their peak, tyre marks, and the best lap's ghost.",
  );
  const teleC = makeCanvas(
    hosts.tele,
    "Telemetry: each tyre's force inside its friction circle with its slip angle, slip ratio and load; the lateral force curves with each tyre's operating point; the g-g diagram; the front-to-rear slip-angle balance.",
  );
  const tracesC = makeCanvas(hosts.traces, "Traces of the last ten seconds: speed, steering, throttle, brake and yaw rate.");
  const marks = new Marks(sim.track);
  const staticLayer = document.createElement("canvas");
  const staticCtx = staticLayer.getContext("2d", { alpha: false });
  if (!staticCtx) throw new Error("No 2D canvas");
  let palette: Palette = readPalette(hosts.frame);
  let dpr = 1;

  // ---- the warm-up: the still's moment ----
  sim.driver = "auto";
  for (let n = 0; n < WARM_UP * HZ; n++) sim.step(IDLE);
  marks.drain(sim.marks, palette.ink);

  // ---- input ----
  const keys = new Set<string>();
  const touch = { left: false, right: false, gas: false, brake: false };
  let lastInput = -Infinity;
  let started = !reduced;
  const takeOver = (now: number) => {
    lastInput = now;
    if (sim.driver !== "you") {
      sim.driver = "you";
      hosts.frame.dataset.driver = "you";
    }
    if (!started || !controls.running) {
      started = true;
      if (!controls.running) {
        controls.running = true;
        notify();
      }
    }
    loop.wake();
  };
  const KEYMAP: Record<string, string> = {
    ArrowUp: "up",
    KeyW: "up",
    ArrowDown: "down",
    KeyS: "down",
    ArrowLeft: "left",
    KeyA: "left",
    ArrowRight: "right",
    KeyD: "right",
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = KEYMAP[e.code];
    if (k) {
      e.preventDefault();
      keys.add(k);
      takeOver(performance.now());
    } else if (e.code === "KeyR") {
      e.preventDefault();
      sim.rescue();
      takeOver(performance.now());
    } else if (e.code === "Escape") {
      keys.clear();
      sim.driver = "auto";
      hosts.frame.dataset.driver = "auto";
      lastInput = -Infinity;
      loop.wake();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = KEYMAP[e.code];
    if (k) keys.delete(k);
  };
  const onBlur = () => keys.clear();
  const onPointerDown = () => hosts.track.focus({ preventScroll: true });
  hosts.track.addEventListener("keydown", onKeyDown);
  hosts.track.addEventListener("keyup", onKeyUp);
  hosts.track.addEventListener("blur", onBlur);
  trackC.canvas.addEventListener("pointerdown", onPointerDown);

  const gamepad = (): Command | null => {
    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    for (const g of pads) {
      if (!g || !g.connected) continue;
      const x = g.axes[0] ?? 0;
      const steer = Math.abs(x) > 0.12 ? -Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) : 0;
      const throttle = g.buttons[7]?.value ?? 0;
      const brake = g.buttons[6]?.value ?? 0;
      if (steer !== 0 || throttle > 0.04 || brake > 0.04) return { steer, throttle, brake, analog: true };
    }
    return null;
  };

  const command = (now: number): Command => {
    const pad = gamepad();
    if (pad) {
      takeOver(now);
      return pad;
    }
    const left = keys.has("left") || touch.left;
    const right = keys.has("right") || touch.right;
    const up = keys.has("up") || touch.gas;
    const down = keys.has("down") || touch.brake;
    if (left || right || up || down) lastInput = now;
    return { steer: (left ? 1 : 0) - (right ? 1 : 0), throttle: up ? 1 : 0, brake: down ? 1 : 0, analog: false };
  };

  // ---- sizing ----
  const size = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const [c, host] of [
      [trackC, hosts.track],
      [teleC, hosts.tele],
      [tracesC, hosts.traces],
    ] as const) {
      const style = getComputedStyle(host);
      const w = Math.max(1, Math.round(host.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)));
      const h = Math.max(1, Math.round(host.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)));
      c.w = w;
      c.h = h;
      c.canvas.width = Math.round(w * dpr);
      c.canvas.height = Math.round(h * dpr);
    }
    staticLayer.width = trackC.canvas.width;
    staticLayer.height = trackC.canvas.height;
    staticCtx.fillStyle = palette.paper;
    staticCtx.fillRect(0, 0, staticLayer.width, staticLayer.height);
    const v = circuitView(sim.track, trackC.w, trackC.h);
    drawCircuit(staticCtx, sim.track, v, dpr, palette);
    drawScale(staticCtx, v, dpr, palette);
  };

  // ---- drawing ----
  let lastHud = "";
  let lastMode = "";
  const draw = (alpha: number) => {
    const { ctx, w, h } = trackC;
    const s = sim.car.state;
    const prev = sim.prev;
    let dh = s.heading - prev.heading;
    if (dh > Math.PI) dh -= 2 * Math.PI;
    else if (dh < -Math.PI) dh += 2 * Math.PI;
    const pose = {
      x: prev.x + (s.x - prev.x) * alpha,
      y: prev.y + (s.y - prev.y) * alpha,
      heading: prev.heading + dh * alpha,
    };
    marks.drain(sim.marks, palette.ink);
    marks.fade(sim.steps * DT);
    let view: View;
    let exaggerate: number;
    if (controls.view === "circuit") {
      view = circuitView(sim.track, w, h);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(staticLayer, 0, 0);
      exaggerate = Math.max(1, Math.min(2.2, 9 / view.scale));
    } else {
      // About 45 m across on a phone, 70 m on a wide plan.
      const scale = Math.min(10, Math.max(7.5, w / 70));
      view = { cx: pose.x, cy: pose.y, scale, w, h };
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = palette.paper;
      ctx.fillRect(0, 0, trackC.canvas.width, trackC.canvas.height);
      const reach = Math.ceil(Math.hypot(w, h) / scale / 2 / sim.track.ds) + 20;
      const from = (sim.where.i - reach + sim.track.n) % sim.track.n;
      drawCircuit(ctx, sim.track, view, dpr, palette, { from, count: Math.min(sim.track.n, 2 * reach) });
      drawScale(ctx, view, dpr, palette, true);
      exaggerate = 1;
    }
    marks.draw(ctx, view, dpr);
    if (controls.ghost) {
      const g = sim.ghostPose(alpha * DT);
      if (g) drawGhost(ctx, g, sim, view, dpr, palette, exaggerate);
    }
    drawCar(ctx, sim, pose, view, dpr, palette, exaggerate, controls.view === "follow");
    drawTelemetry(teleC.ctx, sim, teleC.w, teleC.h, dpr, palette);
    drawTraces(tracesC.ctx, sim, tracesC.w, tracesC.h, dpr, palette, TRACE_SECONDS, SAMPLE_HZ);

    // The HUD: lap, last, best; driver, gear, speed.
    const t = sim.timer;
    const hud = `LAP ${Math.max(1, t.lap)}${t.valid ? "" : " ✕"}\t${lapTime(t.current)}\nLAST\t${lapTime(t.last)}${t.last !== null && !t.lastValid ? " ✕" : ""}\nBEST\t${lapTime(t.best)}${t.bestBy ? ` ${t.bestBy}` : ""}`;
    if (hud !== lastHud) {
      lastHud = hud;
      hosts.hud.replaceChildren(
        ...hud.split("\n").map((line) => {
          const row = document.createElement("div");
          const [k, v] = line.split("\t");
          const b = document.createElement("b");
          b.textContent = k;
          row.append(b, " ", v);
          return row;
        }),
      );
    }
    const [u, v] = bodyVelocity(s);
    const mode = `${sim.driver === "auto" ? "AUTO-DRIVER" : "YOU"}\n${s.gear} · ${Math.round(Math.hypot(u, v) * 3.6)} km/h · ${Math.round(s.rpm / 100) * 100} rpm`;
    if (mode !== lastMode) {
      lastMode = mode;
      const [a, b] = mode.split("\n");
      const head = document.createElement("b");
      head.textContent = a;
      const line = document.createElement("div");
      line.textContent = b;
      hosts.mode.replaceChildren(head, line);
    }
  };

  // ---- the loop: fixed steps, interpolated drawing ----
  let sized = false;
  let ready = false;
  let acc = 0;
  let last = 0;
  let frameMs: number | null = null;
  let cpuMs: number | null = null;
  let lastStats = 0;
  const ema = (prev: number | null, x: number, k = 0.1) => (prev === null ? x : prev + (x - prev) * k);

  const loop = frameLoop(trackC.canvas, (now) => {
    // Nothing is drawn before the fonts are in and the canvases sized.
    if (!sized) return false;
    const started0 = performance.now();
    if (last && now - last < 250) frameMs = ema(frameMs, now - last);
    const elapsed = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    const cmd = command(now);
    if (sim.driver === "you" && controls.autoIdle && now - lastInput > IDLE_SECONDS * 1000) {
      sim.driver = "auto";
      hosts.frame.dataset.driver = "auto";
    }
    const running = controls.running && started && ready;
    if (running) {
      acc += elapsed;
      let n = 0;
      while (acc >= DT && n < 48) {
        sim.step(cmd);
        acc -= DT;
        n++;
      }
      if (n === 48) acc = 0;
    }
    draw(running ? acc / DT : 1);
    cpuMs = ema(cpuMs, performance.now() - started0);
    if (!ready) {
      ready = true;
      callbacks.onReady();
    }
    if (now - lastStats > 250) {
      lastStats = now;
      hosts.frame.dataset.frameMs = running && frameMs !== null ? frameMs.toFixed(2) : "";
      hosts.frame.dataset.cpuMs = cpuMs.toFixed(3);
      hosts.frame.dataset.gpuMs = "";
      callbacks.onStats({ frameMs, cpuMs, driver: sim.driver, running });
    }
    if (!running) {
      last = 0;
      frameMs = null;
    }
    return running;
  });

  let resizeTimer = 0;
  const observer = new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (!sized) return;
      size();
      loop.wake();
    }, 60);
  });
  observer.observe(hosts.frame);
  hosts.frame.dataset.driver = "auto";

  // Fonts first: the canvases print in the site's mono face.
  let disposed = false;
  const fonts = document.fonts?.ready ?? Promise.resolve();
  fonts.then(() => {
    if (disposed) return;
    palette = readPalette(hosts.frame);
    size();
    sized = true;
    notify();
    loop.wake();
  });

  return {
    apply(action: Action) {
      if ("grip" in action) controls.grip = action.grip;
      else if ("slider" in action) controls[action.slider] = action.value;
      else if ("flag" in action) controls.flags = { ...controls.flags, [action.flag]: !controls.flags[action.flag] };
      else if ("autoIdle" in action) controls.autoIdle = !controls.autoIdle;
      else if ("ghost" in action) controls.ghost = !controls.ghost;
      else if ("view" in action) controls.view = action.view;
      else if ("run" in action) {
        controls.running = !controls.running;
        started = true;
      } else if ("reset" in action) {
        sim.reset();
        marks.clear();
        sim.driver = controls.autoIdle ? "auto" : "you";
        lastInput = performance.now();
      }
      sim.apply({
        grip: controls.grip,
        frontWeight: controls.frontWeight,
        brakeBias: controls.brakeBias,
        cgHeight: controls.cgHeight,
        stiffness: controls.stiffness,
        flags: controls.flags,
      });
      notify();
      loop.wake();
    },
    touch(control: keyof typeof touch, down: boolean) {
      touch[control] = down;
      if (down) takeOver(performance.now());
    },
    dispose() {
      disposed = true;
      loop.dispose();
      observer.disconnect();
      window.clearTimeout(resizeTimer);
      hosts.track.removeEventListener("keydown", onKeyDown);
      hosts.track.removeEventListener("keyup", onKeyUp);
      hosts.track.removeEventListener("blur", onBlur);
      trackC.canvas.removeEventListener("pointerdown", onPointerDown);
      for (const c of [trackC, teleC, tracesC]) {
        c.canvas.width = 0;
        c.canvas.height = 0;
        c.canvas.remove();
      }
      staticLayer.width = 0;
      staticLayer.height = 0;
      marks.canvas.width = 0;
      marks.canvas.height = 0;
    },
  };
}

"use client";

// The live lab: the simulation in sim.ts, drawn by draw.ts into five Canvas 2D
// canvases set in the same sheet as the face. It runs the opening (the
// broadband preset for OPENING_MS) before it shows anything, so its first frame
// is the face's still. Then the clock runs in real time (or slower), one
// simulated millisecond a step, decoupled from the display's frame rate.
//
// The loop runs only while the figure is on screen and the tab is visible, and
// only while the clock runs or something changed. With reduced motion the
// clock starts paused. Each mount makes its own canvases and listeners and
// removes them on unmount.

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ms } from "../kit/meter";
import { prefersReducedMotion } from "../kit/webgl";
import { drawClient, drawServer, drawTimeline, fit, readInks, type Inks } from "./draw";
import {
  Controls,
  NetPlate,
  NO_READOUTS,
  Sheet,
  type Action,
  type ControlState,
  type Readouts,
  type Slot,
} from "./Plate";
import { OPENING_PRESET, PRESETS, SEED, configFor, runOpening } from "./presets";
import { STILLS } from "./Still";
import "./netcode-lab.css";
import { Sim, direction, interpDelay, type Config, type Vec } from "./sim";

const SLOTS: Slot[] = ["p1", "server", "p2", "line0", "line1"];

function initialState(): ControlState {
  const c = configFor(OPENING_PRESET);
  return {
    preset: OPENING_PRESET,
    techniques: c.techniques,
    latency: [c.links[0].latency, c.links[1].latency],
    jitter: c.links[0].jitter,
    loss: Math.round(c.links[0].loss * 100),
    tickRate: c.tickRate,
    sendRate: c.sendRate,
    p2: c.p2,
    running: true,
    speed: 1,
  };
}

type Stats = { now: number; running: boolean; speed: number; frameMs: number | null; cpuMs: number | null };

export default function NetcodeLabLive() {
  const frameRef = useRef<HTMLDivElement>(null);
  const p1Ref = useRef<HTMLDivElement>(null);
  const labRef = useRef<ReturnType<typeof createLab> | null>(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<ControlState>(initialState);
  const [readouts, setReadouts] = useState<Readouts>(NO_READOUTS);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    const p1 = p1Ref.current;
    if (!frame || !p1) return;
    const lab = createLab(frame, p1, {
      onReady: () => flushSync(() => setReady(true)),
      onState: setState,
      onReadouts: setReadouts,
      onStats: setStats,
    });
    labRef.current = lab;
    return () => {
      labRef.current = null;
      lab.dispose();
    };
  }, []);

  const on = (action: Action) => labRef.current?.apply(action);

  // The simulated clock is the first to go where the readout is narrow
  // (.ro-opt, a container query in globals.css), so the timings always show.
  const readout = !stats ? (
    "Live figure · Canvas 2D"
  ) : (
    <>
      <span className="ro-opt">{`sim ${(stats.now / 1000).toFixed(1)} s · `}</span>
      {stats.running
        ? `${stats.speed === 1 ? "real time" : `${speedLabel(stats.speed)} speed`} · frame ${ms(stats.frameMs)}`
        : "paused"}
      {` · CPU ${ms(stats.cpuMs, 2)}`}
    </>
  );

  const slots = Object.fromEntries(
    SLOTS.map((slot) => [
      slot,
      <>
        {!ready && STILLS[slot]}
        <div className="nl-host" data-host={slot} data-ready={ready ? "" : undefined} />
      </>,
    ]),
  ) as Record<Slot, React.ReactNode>;

  return (
    <NetPlate
      readout={readout}
      controls={<Controls state={state} on={ready ? on : undefined} />}
      frameProps={{ ref: frameRef }}
    >
      <Sheet
        slots={slots}
        readouts={readouts}
        p2={state.p2}
        onFire={ready ? () => on({ fire: true }) : undefined}
        p1Props={{
          ref: p1Ref,
          tabIndex: 0,
          role: "application",
          "aria-label":
            "Player 1's view. Arrow keys or W A S D move player 1, Space fires at player 2. Drag to steer with a pointer.",
          "aria-describedby": "nl-help",
        }}
      />
      <p id="nl-help" className="nl-sr">
        Player 2 moves with I, J, K and L when its keys are chosen in the controls, and fires with U.
      </p>
    </NetPlate>
  );
}

const speedLabel = (s: number) => (s === 0.25 ? "¼" : s === 0.1 ? "⅒" : `${s}×`);

type Callbacks = {
  onReady: () => void;
  onState: (state: ControlState) => void;
  onReadouts: (r: Readouts) => void;
  onStats: (s: Stats) => void;
};

const KEYS_P1: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
};
const KEYS_P2: Record<string, [number, number]> = {
  KeyI: [0, -1],
  KeyK: [0, 1],
  KeyJ: [-1, 0],
  KeyL: [1, 0],
};

function createLab(frame: HTMLElement, p1Arena: HTMLElement, callbacks: Callbacks) {
  const state = initialState();
  state.running = !prefersReducedMotion();

  const configNow = (): Config => ({
    seed: SEED,
    tickRate: state.tickRate,
    sendRate: state.sendRate,
    links: [0, 1].map((i) => ({ latency: state.latency[i], jitter: state.jitter, loss: state.loss / 100 })) as Config["links"],
    techniques: { ...state.techniques },
    p2: state.p2,
  });

  let sim = new Sim(configFor(OPENING_PRESET));
  runOpening(sim);

  // ---- canvases ----
  const canvases = {} as Record<Slot, HTMLCanvasElement>;
  const contexts = {} as Record<Slot, CanvasRenderingContext2D>;
  for (const slot of SLOTS) {
    const host = frame.querySelector<HTMLElement>(`[data-host="${slot}"]`);
    if (!host) throw new Error(`No host for ${slot}`);
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    host.append(canvas);
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D is not available");
    canvases[slot] = canvas;
    contexts[slot] = ctx;
  }
  const probe = document.createElement("span");
  probe.className = "mono";
  probe.hidden = true;
  frame.append(probe);
  const inks: Inks = readInks(frame, probe);

  const draw = () => {
    for (const slot of SLOTS) {
      const canvas = canvases[slot];
      const ctx = contexts[slot];
      const { w, h, dpr } = fit(canvas);
      if (!w || !h) continue;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (slot === "p1") drawClient(ctx, inks, w, h, sim, 0);
      else if (slot === "p2") drawClient(ctx, inks, w, h, sim, 1);
      else if (slot === "server") drawServer(ctx, inks, w, h, sim);
      else drawTimeline(ctx, inks, w, h, sim, slot === "line0" ? 0 : 1);
    }
  };

  // ---- readouts ----
  const readouts = (): Readouts => {
    const t = sim.techniques;
    const client = (i: 0 | 1) => {
      const c = sim.clients[i];
      const v = sim.view(i);
      return {
        rtt: c.rtt === null ? "—" : `${Math.round(c.rtt)} ms`,
        pending: String(c.pending.length),
        corrections: String(c.correctionsPerSecond(sim.now)),
        error: `${sim.error(i).toFixed(2)} m`,
        interp: t.interpolation ? `${Math.round(interpDelay(sim.config.tickRate))} ms` : "off",
        age: `${Math.round(sim.now - v.renderTime)} ms`,
      };
    };
    const srv = sim.server;
    const last = srv.shots[srv.shots.length - 1];
    return {
      clients: [client(0), client(1)],
      server: {
        tick: `#${srv.tick}`,
        rate: `${sim.config.tickRate} Hz`,
        p1: `#${srv.lastSeq[0]}`,
        p2: `#${srv.lastSeq[1]}`,
        shots: `${srv.hitsTotal}/${srv.shotsTotal}`,
        rewind: !last ? "—" : last.rewound ? `${Math.round(last.time - last.viewTime)} ms` : "none",
      },
    };
  };

  // ---- the meter: frame interval and main-thread time, averaged ----
  let frameMs: number | null = null;
  let cpuMs: number | null = null;
  const ema = (prev: number | null, x: number) => (prev === null ? x : prev + (x - prev) * 0.1);
  let lastStats = 0;
  const report = (now: number, force = false) => {
    if (!force && now - lastStats < 125) return;
    lastStats = now;
    frame.dataset.frameMs = frameMs?.toFixed(2) ?? "";
    frame.dataset.cpuMs = cpuMs?.toFixed(3) ?? "";
    callbacks.onReadouts(readouts());
    callbacks.onStats({ now: sim.now, running: state.running, speed: state.speed, frameMs, cpuMs });
  };

  // ---- input ----
  const held = new Set<string>();
  let pointer: { id: number; at: Vec } | null = null;
  const keyDir = (map: Record<string, [number, number]>) => {
    let x = 0;
    let y = 0;
    for (const code of held) {
      const d = map[code];
      if (d) {
        x += d[0];
        y += d[1];
      }
    }
    return direction(x, y);
  };
  const steer = () => {
    if (pointer) {
      const self = sim.view(0).self;
      const dx = pointer.at.x - self.x;
      const dy = pointer.at.y - self.y;
      sim.setDir(0, Math.hypot(dx, dy) < 0.15 ? direction(0, 0) : direction(dx, dy));
    } else sim.setDir(0, keyDir(KEYS_P1));
    sim.setDir(1, keyDir(KEYS_P2));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const code = e.code;
    const p2Key = state.p2 === "keys" && (code in KEYS_P2 || code === "KeyU");
    if (code in KEYS_P1 || p2Key || code === "Space" || code === "KeyF") e.preventDefault();
    else return;
    if (e.repeat) return;
    if (code === "Space" || code === "KeyF") fire(0);
    else if (code === "KeyU") fire(1);
    else held.add(code);
    steer();
    loop.wake();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (held.delete(e.code)) steer();
  };
  const onBlur = () => {
    held.clear();
    steer();
  };
  const worldAt = (e: PointerEvent): Vec => {
    const r = p1Arena.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 16, y: ((e.clientY - r.top) / r.height) * 10 };
  };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    p1Arena.focus({ preventScroll: true });
    pointer = { id: e.pointerId, at: worldAt(e) };
    try {
      p1Arena.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone.
    }
    steer();
    loop.wake();
  };
  const onMove = (e: PointerEvent) => {
    if (pointer?.id !== e.pointerId) return;
    pointer.at = worldAt(e);
  };
  const onUp = (e: PointerEvent) => {
    if (pointer?.id !== e.pointerId) return;
    pointer = null;
    steer();
  };
  const fire = (i: 0 | 1) => {
    sim.fire(i);
    if (!state.running) {
      // Paused: the shot goes with the next command, so step to it and show it.
      sim.advance(17);
      dirty = true;
    }
  };
  p1Arena.addEventListener("keydown", onKeyDown);
  p1Arena.addEventListener("keyup", onKeyUp);
  p1Arena.addEventListener("blur", onBlur);
  p1Arena.addEventListener("pointerdown", onDown);
  p1Arena.addEventListener("pointermove", onMove);
  p1Arena.addEventListener("pointerup", onUp);
  p1Arena.addEventListener("pointercancel", onUp);

  // ---- the loop: on screen, tab visible, and running or something to redraw ----
  let ready = false;
  let dirty = true;
  let last = 0;
  let acc = 0;
  let onScreen = false;
  let handle = 0;
  // The canvases print in IBM Plex Mono: wait for the page's fonts before the
  // first frame, so it matches the still.
  let fontsReady = !document.fonts || document.fonts.status === "loaded";
  document.fonts?.ready.then(() => {
    fontsReady = true;
    loop.wake();
  });
  const tick = (now: number) => {
    handle = 0;
    if (!fontsReady) return;
    const started = performance.now();
    const dt = last ? Math.min(now - last, 100) : 0;
    last = now;
    if (state.running && ready) {
      frameMs = dt ? ema(frameMs, dt) : frameMs;
      acc += dt * state.speed;
      const n = Math.floor(acc);
      acc -= n;
      for (let i = 0; i < n; i++) {
        if (pointer) steer();
        sim.step();
      }
    }
    draw();
    dirty = false;
    cpuMs = ema(cpuMs, performance.now() - started);
    if (!ready) {
      ready = true;
      callbacks.onReady();
      report(now, true);
    } else report(now);
    schedule();
  };
  let disposed = false;
  const schedule = () => {
    if (disposed || handle || !onScreen || document.hidden) return;
    if (!state.running && !dirty && ready) {
      last = 0;
      return;
    }
    handle = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (handle) cancelAnimationFrame(handle);
    handle = 0;
    last = 0;
  };
  const loop = {
    wake() {
      dirty = true;
      schedule();
    },
  };
  const observer = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    if (onScreen) schedule();
    else stop();
  });
  observer.observe(frame);
  const onVisibility = () => (document.hidden ? stop() : schedule());
  document.addEventListener("visibilitychange", onVisibility);
  const resize = new ResizeObserver(() => loop.wake());
  resize.observe(frame);

  const notify = () => callbacks.onState({ ...state, techniques: { ...state.techniques }, latency: [...state.latency] });
  notify();

  const applyLinks = () => {
    for (const i of [0, 1] as const) sim.setLink(i, { latency: state.latency[i], jitter: state.jitter, loss: state.loss / 100 });
  };

  return {
    apply(action: Action) {
      if ("preset" in action) {
        const p = PRESETS.find((x) => x.name === action.preset)!;
        state.preset = p.name;
        state.techniques = { ...p.techniques };
        state.latency = [p.links[0].latency, p.links[1].latency];
        state.jitter = p.links[0].jitter;
        state.loss = Math.round(p.links[0].loss * 100);
        state.tickRate = p.tickRate;
        state.sendRate = p.sendRate;
        sim.setTechniques(state.techniques);
        sim.setRates(state.tickRate, state.sendRate);
        applyLinks();
      } else if ("technique" in action) {
        state.preset = null;
        state.techniques = { ...state.techniques, [action.technique]: !state.techniques[action.technique] };
        sim.setTechniques(state.techniques);
      } else if ("latency" in action) {
        state.preset = null;
        state.latency[action.latency[0]] = action.latency[1];
        applyLinks();
      } else if ("jitter" in action) {
        state.preset = null;
        state.jitter = action.jitter;
        applyLinks();
      } else if ("loss" in action) {
        state.preset = null;
        state.loss = action.loss;
        applyLinks();
      } else if ("tickRate" in action) {
        state.preset = null;
        state.tickRate = action.tickRate;
        sim.setRates(state.tickRate, state.sendRate);
      } else if ("sendRate" in action) {
        state.preset = null;
        state.sendRate = action.sendRate;
        sim.setRates(state.tickRate, state.sendRate);
      } else if ("p2" in action) {
        state.p2 = action.p2;
        sim.setP2(action.p2);
        if (action.p2 === "keys") p1Arena.focus({ preventScroll: true });
      } else if ("run" in action) {
        state.running = !state.running;
        acc = 0;
      } else if ("step" in action) {
        state.running = false;
        steer();
        sim.stepTick();
      } else if ("speed" in action) {
        state.speed = action.speed;
        if (!state.running) state.running = true;
      } else if ("reset" in action) {
        sim = new Sim(configNow());
        steer();
      } else if ("fire" in action) {
        fire(0);
      }
      notify();
      report(performance.now(), true);
      loop.wake();
    },
    dispose() {
      disposed = true;
      stop();
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      p1Arena.removeEventListener("keydown", onKeyDown);
      p1Arena.removeEventListener("keyup", onKeyUp);
      p1Arena.removeEventListener("blur", onBlur);
      p1Arena.removeEventListener("pointerdown", onDown);
      p1Arena.removeEventListener("pointermove", onMove);
      p1Arena.removeEventListener("pointerup", onUp);
      p1Arena.removeEventListener("pointercancel", onUp);
      for (const slot of SLOTS) {
        canvases[slot].width = canvases[slot].height = 0;
        canvases[slot].remove();
      }
      probe.remove();
    },
  };
}

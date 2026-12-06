// The toy's controller, outside React: it owns the flight (the simulation),
// the views (the renderer), the frame loop and the input, and hands React a
// snapshot of the readouts a few times a second. React's controls call its
// methods.
//
// Each frame: read the keys, gamepad and touch; move simulated time forward
// by the real time times the warp (in fixed steps, or on rails); check the
// scenario's goal; refresh the predicted path when something changed (at most
// four times a second); draw; and every 150 ms, publish the readouts.

import { FrameMeter, Governor, gpuName } from "../../kit/meter";
import { frameLoop, gpuPacer, prefersReducedMotion } from "../../kit/webgl";
import { Flight, HOLDS, type Hold } from "../sim/flight";
import type { GravityModel } from "../sim/gravity";
import type { Integrator } from "../sim/integrators";
import { Lab } from "../sim/lab";
import { divergence, predictNbody, type NbodyPath } from "../sim/nbody";
import { stateAt, type Trajectory } from "../sim/predict";
import { period } from "../sim/elements";
import { SCENARIOS, type Scenario } from "../sim/scenarios";
import { DEFAULT_PARAMS, ONDRA, PELL, makeSystem, type SystemParams } from "../sim/system";
import type { V3 } from "../sim/vec";
import { drawEnergy, drawLab, type EnergySample } from "../render/graphs";
import { CHASE, Views } from "../render/views";
import { WARPS, readouts, type Snapshot } from "./readouts";
import { DEFAULT_TECHNIQUES, type Quality, type Techniques } from "./settings";

export { WARPS };
export type { Snapshot };

/** From this warp up, a coasting craft goes on rails (patched model). */
const RAILS_FROM = 50;
/** Most warp while the engine burns. */
const BURN_WARP_MAX = 10;
/** Most fixed steps in one frame; past it the warp falls behind and says so. */
const MAX_STEPS = 600;
/** Main-thread milliseconds the fixed steps may take in a frame; the step budget adapts to hold it. */
const STEP_MS = 4;

export type Callbacks = {
  onReady: () => void;
  onSnapshot: (s: Snapshot) => void;
  onLost: () => void;
};

export type Elements = {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  overlay: HTMLElement;
  energy: HTMLCanvasElement;
  lab: HTMLCanvasElement;
};

/** A key typed into a field belongs to it, not to the craft. */
function isEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.closest("input, textarea, select, [contenteditable]") !== null;
}

/** A first guess at what this device can draw: phones and small screens start low. */
export function guessQuality(): Quality {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (small || touch) return "low";
  if (cores <= 4) return "medium";
  return "high";
}

export async function createEngine(els: Elements, callbacks: Callbacks, initial: { scenario: string; quality: Quality }) {
  const reduced = prefersReducedMotion();
  let quality = initial.quality;
  let params: SystemParams = { ...DEFAULT_PARAMS };
  let scenario: Scenario = SCENARIOS.find((s) => s.id === initial.scenario) ?? SCENARIOS[4];
  let flight = new Flight(scenario.setup(params));
  const views = new Views(els.canvas, els.overlay, flight.sys, quality);
  const gl = views.renderer.getContext() as WebGL2RenderingContext;
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  const device = gpuName(gl);
  const governor = new Governor(1, 0.5, 1, 11);
  const techniques: Techniques = { ...DEFAULT_TECHNIQUES };

  let view: "flight" | "map" = "flight";
  let warpIndex = 0;
  let warpActual = 1;
  let stepBudget = MAX_STEPS;
  let limited = false;
  let paused = reduced;
  let intro = 0;
  let introHold = 1.0;
  let selected: number | null = null;
  let compare = false;
  let nbody: NbodyPath | null = null;
  let compareResult: Snapshot["compareResult"] = null;
  let lastCompare = -1e9;
  let lastPlan = -1e9;
  let lastSnap = -1e9;
  let lastFrame = 0;
  let clock = 0;
  let doneAt: number | null = null;
  let status = scenario.check(flight);
  let energy: EnergySample[] = [];
  let eBase = { e: flight.energy(), body: flight.s.body, mark: false };
  let lastDvUsed = 0;
  let lab: Lab | null = null;
  let labPerOrbit = 200;
  let disposed = false;
  let lost = false;

  // ---- sizing ----
  const resize = () => {
    const box = els.stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width));
    const h = Math.max(1, Math.round(box.height));
    const cap = { low: 1, medium: 1.5, high: 2 }[quality];
    const ratio = Math.min(window.devicePixelRatio || 1, cap) * (techniques.adaptive ? governor.scale : 1);
    views.resize(w, h, ratio);
    loop.wake();
  };

  // ---- the loop ----
  const keys = new Set<string>();
  let touchInput: V3 = [0, 0, 0];
  const handleDrag: { axis: 0 | 1 | 2; sign: 1 | -1; dx: number; dy: number; px: number } = { axis: 0, sign: 1, dx: 0, dy: 0, px: 0 };
  let handleActive = false;

  const pilotInput = (): V3 => {
    const k = (code: string) => (keys.has(code) ? 1 : 0);
    const kb: V3 = [k("KeyS") - k("KeyW"), k("KeyA") - k("KeyD"), k("KeyE") - k("KeyQ")];
    const pad = gamepad();
    return [
      clamp1(kb[0] + touchInput[0] + pad.pitch),
      clamp1(kb[1] + touchInput[1] + pad.yaw),
      clamp1(kb[2] + touchInput[2] + pad.roll),
    ];
  };

  let padPrev: boolean[] = [];
  const gamepad = () => {
    const out = { pitch: 0, yaw: 0, roll: 0, throttle: 0, camX: 0, camY: 0 };
    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    const p = pads && Array.from(pads).find((x) => x && x.connected);
    if (!p) return out;
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    out.yaw = -dz(p.axes[0] ?? 0);
    out.pitch = dz(p.axes[1] ?? 0);
    out.camX = dz(p.axes[2] ?? 0);
    out.camY = dz(p.axes[3] ?? 0);
    const b = (i: number) => !!p.buttons[i]?.pressed;
    const val = (i: number) => p.buttons[i]?.value ?? 0;
    out.roll = (b(5) ? 1 : 0) - (b(4) ? 1 : 0);
    out.throttle = val(7) - val(6);
    const pressed = (i: number) => b(i) && !padPrev[i];
    if (pressed(0)) api.executeNode();
    if (pressed(1)) api.setHold(nextHold(flight.hold));
    if (pressed(3)) api.toggleView();
    if (pressed(12)) api.setWarp(warpIndex + 1);
    if (pressed(13)) api.setWarp(warpIndex - 1);
    if (pressed(9)) api.togglePause();
    padPrev = p.buttons.map((x) => x.pressed);
    return out;
  };

  let started = false;
  const frame = (now: number) => {
    if (disposed || lost || !started) return false;
    if (gl.isContextLost()) return false;
    const gap = !lastFrame || now - lastFrame > 250;
    if (gap) meter.pause();
    const dtReal = gap ? 1 / 60 : Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    clock += dtReal;
    // The meter's CPU time covers the whole frame: input, simulation, prediction and drawing.
    const drawing = !pacer.behind();
    if (drawing) meter.begin(now);

    // Intro glide.
    if (intro < 1 && !reduced) {
      if (introHold > 0) introHold -= dtReal;
      else intro = Math.min(1, intro + dtReal / 3.4);
    }

    // Input.
    flight.input = pilotInput();
    const pad = gamepad();
    let dThrottle = 0;
    if (keys.has("ShiftLeft") || keys.has("ShiftRight")) dThrottle += dtReal / 1.2;
    if (keys.has("ControlLeft") || keys.has("ControlRight")) dThrottle -= dtReal / 1.2;
    dThrottle += pad.throttle * dtReal;
    if (dThrottle !== 0 && !flight.autopilot) flight.throttle = Math.max(0, Math.min(1, flight.throttle + dThrottle));
    if (pad.camX || pad.camY) orbitCamera(pad.camX * dtReal * 2, pad.camY * dtReal * 1.5);
    if (keys.has("ArrowLeft")) orbitCamera(-dtReal * 1.4, 0);
    if (keys.has("ArrowRight")) orbitCamera(dtReal * 1.4, 0);
    if (keys.has("ArrowUp")) orbitCamera(0, dtReal * 1.1);
    if (keys.has("ArrowDown")) orbitCamera(0, -dtReal * 1.1);
    if (handleActive && selected !== null) nudgeNode(dtReal);

    // Time.
    const burning = flight.throttle > 0 || flight.autopilot?.phase === "burn";
    if (burning && WARPS[warpIndex] > BURN_WARP_MAX) warpIndex = WARPS.indexOf(BURN_WARP_MAX);
    if (!paused && !flight.crashed) {
      const warp = WARPS[warpIndex];
      const t0 = performance.now();
      const r = flight.advance(dtReal * warp, warp >= RAILS_FROM, Math.round(stepBudget));
      // A slow CPU (or the n-body model) gets fewer steps a frame, so the frame rate holds and the warp says it is limited.
      const spent = performance.now() - t0;
      if (!flight.onRails && r.simulated > 0)
        stepBudget = Math.max(40, Math.min(MAX_STEPS, stepBudget * 0.8 + 0.2 * stepBudget * Math.min(2, STEP_MS / Math.max(0.05, spent))));
      warpActual = r.simulated / dtReal;
      limited = r.limited;
      if (r.stopped) warpIndex = 0;
    } else {
      warpActual = 0;
    }

    // The goal.
    status = scenario.check(flight);
    if (status.done && doneAt === null) {
      doneAt = flight.t;
      flight.say(`Goal met: ${status.status}`);
    }

    // The path ahead.
    const wallMs = now;
    if (!flight.onRails && wallMs - lastPlan > 1000) flight.invalidatePlan();
    if (wallMs - lastPlan > 250) {
      flight.plan(true);
      lastPlan = wallMs;
    }
    const plan = flight.plan();
    if (compare && (wallMs - lastCompare > 2000 || !nbody)) {
      lastCompare = wallMs;
      runCompare(plan.base);
    }

    // The energy record.
    const e = flight.energy();
    const thrusted = flight.dvUsed !== lastDvUsed;
    lastDvUsed = flight.dvUsed;
    if (eBase.body !== flight.s.body || thrusted) {
      eBase = { e, body: flight.s.body, mark: true };
    }
    if (!paused) {
      energy.push({ t: flight.t, rel: (e - eBase.e) / Math.abs(eBase.e), mark: eBase.mark });
      eBase.mark = false;
      if (energy.length > 900) energy = energy.slice(-600);
    }

    // The lab.
    if (lab && !lab.done) {
      lab.advance(3000);
      drawLab(els.lab, lab.traces, lab.samplesPerOrbit, lab.orbits);
    }

    // Draw.
    if (drawing) {
      views.render({ flight, plan, nbody: compare ? nbody : null, view, techniques, clock, selectedNode: selected, intro });
      meter.end();
      pacer.fence();
      if (techniques.adaptive && governor.update(meter)) resize();
      if (!readyFired) {
        readyFired = true;
        callbacks.onReady();
      }
    }

    if (now - lastSnap > 150) {
      lastSnap = now;
      drawEnergy(els.energy, energy, energyLabel());
      els.stage.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
      els.stage.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
      els.stage.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
      els.stage.dataset.scale = (techniques.adaptive ? governor.scale : 1).toFixed(3);
      callbacks.onSnapshot(snapshot());
    }
    return !paused || (intro < 1 && !reduced) || dragging || keys.size > 0 || handleActive;
  };
  let readyFired = false;

  const energyLabel = () =>
    flight.onRails
      ? "on rails: exact conic, no drift"
      : `${flight.integrator === "euler" ? "Euler" : flight.integrator === "verlet" ? "Verlet" : "RK4"} · h = 0.02 s · since last burn${flight.model === "nbody" ? " · n-body: other bodies change ε too" : ""}`;

  const runCompare = (base: Trajectory) => {
    const last = base.segments[base.segments.length - 1];
    const span = Math.min(last.t1 - flight.t, 3 * (Number.isFinite(period(base.segments[0].el)) ? period(base.segments[0].el) : 86400));
    nbody = predictNbody(flight.sys, flight.s, flight.t, Math.max(60, span), 2000, 2);
    const patched = stateAt(flight.sys, base, nbody.tEnd);
    compareResult = patched
      ? { km: divergence(flight.sys, nbody.end, patched, flight.s.body === PELL ? ONDRA : flight.s.body, nbody.tEnd) / 1000, after: nbody.tEnd - flight.t }
      : null;
  };

  // ---- readouts ----
  const snapshot = (): Snapshot =>
    readouts(flight, {
      ready: readyFired,
      paused,
      view,
      scenario,
      status,
      doneAt,
      warpIndex,
      warpActual,
      limited,
      onRails: flight.onRails,
      drift: energy.length ? energy[energy.length - 1].rel : 0,
      selected,
      compare,
      compareResult,
      techniques: { ...techniques },
      quality,
      params: { ...params },
      frameMs: meter.frameMs,
      cpuMs: meter.cpuMs,
      gpuMs: meter.gpuMs,
      scale: techniques.adaptive ? governor.scale : 1,
      device,
      lab: {
        running: !!lab && !lab.done,
        perOrbit: labPerOrbit,
        result:
          lab && lab.done
            ? (Object.fromEntries(lab.traces.map((tr) => [tr.id, tr.err[tr.err.length - 1]])) as { euler: number; verlet: number; rk4: number })
            : null,
      },
      reduced,
    });

  // ---- camera and pointer ----
  let dragging = false;
  let moved = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;

  function orbitCamera(dx: number, dy: number) {
    if (view === "flight") {
      views.flightCam.yaw += dx;
      views.flightCam.pitch = Math.max(-1.45, Math.min(1.45, views.flightCam.pitch + dy));
    } else {
      views.mapCam.yaw -= dx;
      views.mapCam.pitch = Math.max(-1.5, Math.min(1.5, views.mapCam.pitch + dy));
    }
    loop.wake();
  }
  function zoom(factor: number) {
    if (view === "flight") views.flightCam.dist = Math.max(0.012, Math.min(4e5, views.flightCam.dist * factor));
    else views.mapCam.dist = Math.max(400, Math.min(1e8, views.mapCam.dist * factor));
    loop.wake();
  }
  const interacted = () => {
    if (intro < 1 && (reduced || introHold > 0 || intro > 0)) intro = 1;
  };

  const onPointerDown = (e: PointerEvent) => {
    interacted();
    els.stage.focus({ preventScroll: true });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    els.canvas.setPointerCapture(e.pointerId);
    dragging = true;
    moved = 0;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
    loop.wake();
  };
  const onPointerMove = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0 && d > 0) zoom(pinch / d);
      pinch = d;
      return;
    }
    orbitCamera(dx * 0.006, dy * 0.005);
  };
  const onPointerUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (pointers.size === 0) dragging = false;
    if (moved < 5 && view === "map") {
      const box = els.canvas.getBoundingClientRect();
      const t = views.pick(e.clientX - box.left, e.clientY - box.top);
      if (t !== null && t > flight.t) {
        const n = flight.addNode(t);
        selected = n.id;
        flight.plan(true);
        loop.wake();
      }
    }
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    interacted();
    zoom(Math.exp(e.deltaY * 0.0015));
  };
  const onDblClick = () => api.resetCamera();

  // Node handles (in the overlay): drag one along its axis; the farther, the faster Δv changes.
  const onHandleDown = (e: PointerEvent) => {
    const el = (e.target as HTMLElement).closest(".handle") as HTMLElement | null;
    if (!el || !views.nodeScreen) return;
    const m = /hk-(pro|retro|normal|anti|rout|rin)/.exec(el.className);
    if (!m) return;
    const map: Record<string, [0 | 1 | 2, 1 | -1]> = { pro: [0, 1], retro: [0, -1], normal: [1, 1], anti: [1, -1], rout: [2, 1], rin: [2, -1] };
    const [axis, sign] = map[m[1]];
    const ax = views.nodeScreen.axes.find((a) => a.axis === axis && a.sign === sign);
    if (!ax) return;
    e.preventDefault();
    e.stopPropagation();
    Object.assign(handleDrag, { axis, sign, dx: ax.dx, dy: ax.dy, px: 0 });
    handleActive = true;
    const start = { x: e.clientX, y: e.clientY };
    const move = (ev: PointerEvent) => {
      handleDrag.px = (ev.clientX - start.x) * handleDrag.dx + (ev.clientY - start.y) * handleDrag.dy;
    };
    const up = () => {
      handleActive = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    loop.wake();
  };
  const nudgeNode = (dt: number) => {
    const n = flight.nodes.find((x) => x.id === selected);
    if (!n) return;
    const px = Math.max(-80, Math.min(80, handleDrag.px));
    const rate = Math.sign(px) * (Math.abs(px) / 30) ** 2 * 25; // m/s per second
    n.dv = [...n.dv] as V3;
    n.dv[handleDrag.axis] += handleDrag.sign * rate * dt;
    flight.plan(true);
  };

  // ---- keys ----
  /**
   * Keys fly the craft while the view has focus, or while nothing else does
   * (focus on the page itself, or on one of the console's own buttons) and the
   * view is mostly on screen. Arrows and Space need the view focused: elsewhere
   * they scroll the page or press a button.
   */
  const consoleRoot = els.stage.closest(".ob-console") ?? els.stage;
  let stageVisible = false;
  const visibility = new IntersectionObserver((entries) => (stageVisible = entries.some((x) => x.intersectionRatio >= 0.5)), {
    threshold: [0, 0.5, 1],
  });
  visibility.observe(els.stage);
  const keysAreOurs = (e: KeyboardEvent) => {
    const a = document.activeElement;
    if (a && els.stage.contains(a)) return true;
    if (e.code.startsWith("Arrow") || e.code === "Space" || e.code === "Enter") return false;
    if (a && a !== document.body && !consoleRoot.contains(a)) return false;
    return stageVisible;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (isEditable(e.target) || e.metaKey || !keysAreOurs(e)) return;
    interacted();
    const code = e.code;
    const handled = () => {
      e.preventDefault();
      loop.wake();
    };
    const flightKeys = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
    if (flightKeys.includes(code)) {
      keys.add(code);
      if (code.startsWith("Key") || code.startsWith("Arrow")) handled();
      else loop.wake();
      return;
    }
    if (e.ctrlKey) return;
    const step = e.altKey ? 10 : e.shiftKey ? 0.1 : 1;
    switch (code) {
      case "KeyZ":
        flight.throttle = 1;
        return handled();
      case "KeyX":
        flight.throttle = 0;
        if (flight.autopilot) flight.autopilot = null;
        return handled();
      case "KeyT":
        api.setHold("stability");
        return handled();
      case "KeyF":
        api.setHold("free");
        return handled();
      case "KeyM":
        api.toggleView();
        return handled();
      case "Comma":
        api.setWarp(warpIndex - 1);
        return handled();
      case "Period":
        api.setWarp(warpIndex + 1);
        return handled();
      case "Slash":
        api.setWarp(0);
        return handled();
      case "Space":
        api.togglePause();
        return handled();
      case "KeyN":
        api.addNode();
        return handled();
      case "KeyB":
        api.executeNode();
        return handled();
      case "Delete":
      case "Backspace":
        if (selected !== null) api.removeNode(selected);
        return handled();
      case "KeyI":
        api.nudge(0, step);
        return handled();
      case "KeyK":
        api.nudge(0, -step);
        return handled();
      case "KeyU":
        api.nudge(1, step);
        return handled();
      case "KeyO":
        api.nudge(1, -step);
        return handled();
      case "KeyL":
        api.nudge(2, step);
        return handled();
      case "KeyJ":
        api.nudge(2, -step);
        return handled();
      case "BracketRight":
        api.shiftNode(e.altKey ? 0.1 : 0.01);
        return handled();
      case "BracketLeft":
        api.shiftNode(e.altKey ? -0.1 : -0.01);
        return handled();
      case "KeyV":
        api.cycleFocus();
        return handled();
      case "KeyC":
        api.resetCamera();
        return handled();
      case "Equal":
      case "NumpadAdd":
        zoom(0.8);
        return handled();
      case "Minus":
      case "NumpadSubtract":
        zoom(1.25);
        return handled();
    }
    const digit = /^Digit([1-9])$/.exec(code);
    if (digit) {
      const h = HOLDS.find((x) => x.key === digit[1]);
      if (h) api.setHold(h.id);
      return handled();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };
  const onBlur = () => keys.clear();

  // ---- wiring ----
  const loop = frameLoop(els.canvas, frame);
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(els.stage);
  els.canvas.addEventListener("pointerdown", onPointerDown);
  els.canvas.addEventListener("pointermove", onPointerMove);
  els.canvas.addEventListener("pointerup", onPointerUp);
  els.canvas.addEventListener("pointercancel", onPointerUp);
  els.canvas.addEventListener("wheel", onWheel, { passive: false });
  els.canvas.addEventListener("dblclick", onDblClick);
  els.overlay.addEventListener("pointerdown", onHandleDown);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    loop.dispose();
    callbacks.onLost();
  };
  els.canvas.addEventListener("webglcontextlost", onLost);
  resize();
  await views.compile();
  if (disposed) return null;
  started = true;
  loop.wake();

  const restartWith = (s: Scenario) => {
    scenario = s;
    flight = new Flight(s.setup(params));
    views.setSystem(flight.sys, quality);
    resize();
    selected = null;
    doneAt = null;
    energy = [];
    eBase = { e: flight.energy(), body: flight.s.body, mark: false };
    lastDvUsed = 0;
    nbody = null;
    compareResult = null;
    warpIndex = 0;
    lastPlan = -1e9;
    mapOpened = false;
    if (view === "map") frameMap();
    loop.wake();
  };

  /** The map's first framing: the craft's body, far enough out to see the whole orbit (or Pell's, for the moon run). */
  let mapOpened = false;
  const frameMap = () => {
    views.mapCam.focus = flight.s.body;
    const el = flight.elements();
    const R = flight.body.radius;
    const reach = el.e < 1 ? el.a * (1 + el.e) : Math.min(flight.body.soi, 4 * R);
    const box = els.stage.getBoundingClientRect();
    const portrait = Math.max(1, box.height / Math.max(1, box.width));
    views.mapCam.dist =
      (Math.max(4 * R, Math.min(reach * 3.4, Number.isFinite(flight.body.soi) ? flight.body.soi * 1.2 : reach * 3.4)) * portrait) / 1000;
  };

  const nextHold = (h: Hold): Hold => {
    const order = HOLDS.map((x) => x.id);
    return order[(order.indexOf(h) + 1) % order.length];
  };

  const api = {
    setScenario(id: string) {
      const s = SCENARIOS.find((x) => x.id === id);
      if (s) restartWith(s);
    },
    restart() {
      restartWith(scenario);
    },
    setWarp(i: number) {
      warpIndex = Math.max(0, Math.min(WARPS.length - 1, i));
      const burning = flight.throttle > 0 || flight.autopilot?.phase === "burn";
      if (burning && WARPS[warpIndex] > BURN_WARP_MAX) warpIndex = WARPS.indexOf(BURN_WARP_MAX);
      if (paused && warpIndex > 0) paused = false;
      loop.wake();
    },
    togglePause() {
      paused = !paused;
      interacted();
      loop.wake();
    },
    setThrottle(x: number) {
      if (flight.autopilot) flight.autopilot = null;
      flight.throttle = Math.max(0, Math.min(1, x));
      loop.wake();
    },
    setHold(h: Hold) {
      if (flight.autopilot && h !== "node") flight.autopilot = null;
      flight.hold = h;
      loop.wake();
    },
    setInput(v: V3) {
      touchInput = v;
      loop.wake();
    },
    toggleView() {
      view = view === "flight" ? "map" : "flight";
      interacted();
      if (view === "map" && !mapOpened) {
        mapOpened = true;
        frameMap();
      }
      loop.wake();
    },
    setView(v: "flight" | "map") {
      if (v !== view) api.toggleView();
    },
    cycleFocus() {
      const order = [flight.s.body, ONDRA, PELL, 0, 3].filter((x, i, a) => a.indexOf(x) === i);
      const i = order.indexOf(views.mapCam.focus);
      views.mapCam.focus = order[(i + 1) % order.length];
      const R = flight.sys.bodies[views.mapCam.focus].radius;
      views.mapCam.dist = views.mapCam.focus === 0 ? 7e7 : views.mapCam.focus === 3 ? R / 1000 * 12 : views.mapCam.focus === PELL ? 6_000 : 30_000;
      loop.wake();
    },
    resetCamera() {
      Object.assign(views.flightCam, CHASE);
      views.mapCam.yaw = -1.2;
      views.mapCam.pitch = 0.75;
      frameMap();
      loop.wake();
    },
    addNode(at?: number) {
      const el = flight.elements();
      let t = at;
      if (t === undefined) {
        const T = period(el);
        const plan = flight.plan(true);
        const ap = plan.base.markers.find((m) => m.kind === "Ap" && m.seg === 0);
        t = ap ? ap.t : flight.t + (Number.isFinite(T) ? T / 4 : 600);
      }
      const last = flight.nodes[flight.nodes.length - 1];
      if (last && t <= last.t) t = last.t + 60;
      const n = flight.addNode(t);
      selected = n.id;
      flight.plan(true);
      loop.wake();
    },
    removeNode(id: number) {
      flight.removeNode(id);
      selected = flight.nodes[0]?.id ?? null;
      flight.plan(true);
      loop.wake();
    },
    selectNode(id: number) {
      selected = id;
      loop.wake();
    },
    nudge(axis: 0 | 1 | 2, delta: number) {
      const n = flight.nodes.find((x) => x.id === selected) ?? flight.nodes[0];
      if (!n) return;
      selected = n.id;
      const dv = [...n.dv] as V3;
      dv[axis] = Math.round((dv[axis] + delta) * 100) / 100;
      n.dv = dv;
      flight.plan(true);
      loop.wake();
    },
    setNodeDv(id: number, dv: V3) {
      const n = flight.nodes.find((x) => x.id === id);
      if (!n) return;
      n.dv = dv;
      flight.plan(true);
      loop.wake();
    },
    /** Moves the selected node by a fraction of its orbit's period (or of ten minutes on an open path). */
    shiftNode(fraction: number) {
      const n = flight.nodes.find((x) => x.id === selected) ?? flight.nodes[0];
      if (!n) return;
      const T = period(flight.elements());
      const step = (Number.isFinite(T) ? T : 600) * fraction;
      n.t = Math.max(flight.t + 1, n.t + step);
      flight.nodes.sort((a, b) => a.t - b.t);
      flight.plan(true);
      loop.wake();
    },
    executeNode() {
      flight.plan(true);
      if (flight.engageAutopilot()) {
        if (paused) paused = false;
      }
      loop.wake();
    },
    cancelAutopilot() {
      flight.autopilot = null;
      flight.throttle = 0;
      flight.hold = "stability";
    },
    setIntegrator(i: Integrator) {
      flight.integrator = i;
      eBase = { e: flight.energy(), body: flight.s.body, mark: true };
      flight.say(`Integrator: ${i === "euler" ? "explicit Euler" : i === "verlet" ? "velocity Verlet" : "RK4"}.`);
      loop.wake();
    },
    setModel(m: GravityModel) {
      flight.model = m;
      flight.invalidatePlan();
      eBase = { e: flight.energy(), body: flight.s.body, mark: true };
      flight.say(m === "nbody" ? "Gravity: every body pulls (n-body). No rails." : "Gravity: patched conics.");
      loop.wake();
    },
    setRails(on: boolean) {
      flight.rails = on;
      loop.wake();
    },
    setCompare(on: boolean) {
      compare = on;
      nbody = null;
      compareResult = null;
      lastCompare = -1e9;
      loop.wake();
    },
    setTechnique(key: keyof Techniques, on: boolean) {
      techniques[key] = on;
      if (key === "adaptive") {
        governor.scale = 1;
        resize();
      }
      loop.wake();
    },
    setQuality(q: Quality) {
      quality = q;
      views.setQuality(q);
      resize();
      void views.compile().then(() => loop.wake());
    },
    setParams(p: SystemParams) {
      params = { ...p };
      const sys = makeSystem(params);
      // The craft keeps its state about Ondra (or whichever body it is in), and its sphere is checked again.
      flight.setSystem(sys);
      views.setSystem(sys, quality);
      resize();
      flight.plan(true);
      loop.wake();
    },
    runLab(perOrbit: number) {
      labPerOrbit = perOrbit;
      const el = flight.elements();
      if (el.e >= 1) {
        flight.say("The lab needs a closed orbit.");
        return;
      }
      lab = new Lab(flight.s.r, flight.s.v, flight.mu, perOrbit, 20);
      drawLab(els.lab, lab.traces, lab.samplesPerOrbit, lab.orbits);
      loop.wake();
    },
    redrawGraphs() {
      drawEnergy(els.energy, energy, energyLabel());
      drawLab(els.lab, lab?.traces ?? null, lab?.samplesPerOrbit ?? 16, lab?.orbits ?? 20);
    },
    dispose() {
      disposed = true;
      loop.dispose();
      resizeObserver.disconnect();
      els.canvas.removeEventListener("pointerdown", onPointerDown);
      els.canvas.removeEventListener("pointermove", onPointerMove);
      els.canvas.removeEventListener("pointerup", onPointerUp);
      els.canvas.removeEventListener("pointercancel", onPointerUp);
      els.canvas.removeEventListener("wheel", onWheel);
      els.canvas.removeEventListener("dblclick", onDblClick);
      els.canvas.removeEventListener("webglcontextlost", onLost);
      els.overlay.removeEventListener("pointerdown", onHandleDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      visibility.disconnect();
      pacer.dispose();
      meter.dispose();
      views.dispose();
    },
  };
  api.redrawGraphs();
  return api;
}

const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));

export type EngineApi = NonNullable<Awaited<ReturnType<typeof createEngine>>>;

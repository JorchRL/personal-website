"use client";

// The live moor: the scene in shader.ts, filling the stage that sticks to the
// screen while the walk section scrolls past. Scrolling (or the Walk slider)
// walks the camera toward the stone and lowers the sun; the pointer turns the
// view; photo mode hides everything but the scene and lets a drag look around.
// It starts at 0.55 of the screen's CSS width and height (about 30% of its CSS
// pixels), capped at 30 frames a second, and adapts that scale to the GPU's time. With reduced motion
// nothing moves by itself: the walk is the slider's, and every change draws one
// frame.
//
// It shows the still until its first frame (the walk's start, which is what the
// still is) has been drawn, then swaps. Each mount makes its own canvas and, on
// unmount, frees every GL object and releases the context. It renders the
// walk and its stage itself (their box is face.css, shared with the face).

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { FrameMeter, Governor, ms } from "../kit/meter";
import { FULLSCREEN_VERTEX, frameLoop, getGL2, gpuPacer, ownedBy, prefersReducedMotion } from "../kit/webgl";
import { MOOR_FRAGMENT } from "./shader";
import { STILL_ALT, Still } from "./Still";
import "./moor.css";

export type Technique = "shadows" | "fog" | "clouds" | "stars" | "grade" | "vignette" | "dither" | "adaptive";
type Techniques = Record<Technique, boolean>;

const TECHNIQUES: { key: Technique; label: string }[] = [
  { key: "shadows", label: "Soft shadows" },
  { key: "fog", label: "Height fog" },
  { key: "clouds", label: "Clouds" },
  { key: "stars", label: "Stars" },
  { key: "grade", label: "Grade" },
  { key: "vignette", label: "Vignette" },
  { key: "dither", label: "Dither" },
  { key: "adaptive", label: "Adaptive res." },
];

type View = {
  walk: number;
  sun: number;
  sunManual: boolean;
  mist: number;
  wind: number;
  techniques: Techniques;
  photo: boolean;
};

const INITIAL_VIEW: View = {
  walk: 0,
  sun: sunFromWalk(0),
  sunManual: false,
  mist: 0.55,
  wind: 0.3,
  techniques: {
    shadows: true,
    fog: true,
    clouds: true,
    stars: true,
    grade: true,
    vignette: true,
    dither: true,
    adaptive: true,
  },
  photo: false,
};

type Stats = {
  width: number;
  height: number;
  scale: number;
  frameMs: number | null;
  gpuMs: number | null;
  reduced: boolean;
};

/** The sun sets as you walk: from +2.3° at the start to −5.7° at the stone (radians). */
function sunFromWalk(p: number) {
  return 0.04 - 0.14 * Math.pow(p, 1.1);
}

const deg = (rad: number) => (rad * 180) / Math.PI;

/** A key typed into a field, a select or editable text belongs to it, not to the scene. */
function isEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.closest("input, textarea, select, [contenteditable]") !== null;
}

/**
 * While photo mode is open, everything outside `keep` (and its ancestors) is
 * made inert, except `pass`: the scene's canvas, which must still take the drag.
 * Returns the undo.
 */
function inertOutside(keep: HTMLElement, pass: HTMLElement | null) {
  const made: HTMLElement[] = [];
  for (let node: HTMLElement = keep; node.parentElement; node = node.parentElement) {
    for (const sibling of node.parentElement.children) {
      if (sibling === node || !(sibling instanceof HTMLElement) || sibling === pass) continue;
      if (sibling.inert || sibling.tagName === "SCRIPT" || sibling.tagName === "STYLE") continue;
      sibling.inert = true;
      made.push(sibling);
    }
  }
  return () => {
    for (const el of made) el.inert = false;
  };
}

export default function MoorLive() {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const exitRef = useRef<HTMLButtonElement>(null);
  const engineRef = useRef<ReturnType<typeof createMoor> | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>(INITIAL_VIEW);
  const [stats, setStats] = useState<Stats | null>(null);
  // The panel is open from the first render where there is room for it beside
  // the scene (it is disabled until the first frame), so opening it later does
  // not push the dock up.
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 701px)").matches);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    const host = hostRef.current;
    if (!root || !host) return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${STILL_ALT} Live: scroll or use the Walk slider to walk toward the stone.`);
    host.append(canvas);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let engine: ReturnType<typeof createMoor>;
    try {
      engine = createMoor(canvas, root, {
        onReady: () => flushSync(() => setReady(true)),
        onView: setView,
        onStats: setStats,
        onLost: () => fail(new Error("WebGL context lost")),
      });
    } catch (error) {
      canvas.remove();
      fail(error);
      return;
    }
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.dispose();
      canvas.remove();
    };
  }, []);

  // Photo mode is a modal dialog: once it is shown, focus moves to its Exit
  // button and the rest of the page goes inert; on leaving, focus returns to
  // where it was.
  const hudRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hud = hudRef.current;
    if (!view.photo || !hud) return;
    const before = document.activeElement;
    const undo = inertOutside(hud, hostRef.current);
    exitRef.current?.focus({ preventScroll: true });
    return () => {
      undo();
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [view.photo]);

  const engine = () => engineRef.current;
  const disabled = !ready;
  const readout = !stats
    ? "Starting the scene"
    : `${stats.width}×${stats.height} · ${Math.round(stats.scale * 100)}% res · ${
        stats.reduced ? "still frame (reduced motion)" : `frame ${ms(stats.frameMs)}, capped at 30 fps`
      }${stats.gpuMs !== null ? ` · GPU ${ms(stats.gpuMs, 2)}` : ""}`;

  return (
    <div className="moor-walk">
      <div className="moor-stage">
        <div className="moor-live" ref={rootRef}>
          {!ready && <Still />}
          <div ref={hostRef} className="moor-canvas-host" data-ready={ready ? "" : undefined} />
          <div className="moor-ui toy-ui">
            <div className="moor-dock">
              <div className="moor-bar">
                <button
                  type="button"
                  className="moor-btn"
                  aria-expanded={open}
                  aria-controls="moor-panel"
                  onClick={() => setOpen(!open)}
                >
                  Controls
                </button>
                <button
                  type="button"
                  className="moor-btn primary"
                  disabled={disabled}
                  onClick={() => engine()?.setPhoto(true)}
                >
                  Photo mode · P
                </button>
              </div>
              <div className="moor-panel" id="moor-panel" hidden={!open}>
                <Slider
                  id="moor-walk"
                  label="Walk"
                  value={Math.round(view.walk * 100)}
                  min={0}
                  max={100}
                  step={1}
                  shown={`${Math.round(view.walk * 100)}%`}
                  disabled={disabled}
                  onInput={(v) => engine()?.setWalk(v / 100)}
                />
                <Slider
                  id="moor-sun"
                  label="Sun"
                  value={Math.round(deg(view.sun) * 10) / 10}
                  min={-10}
                  max={8}
                  step={0.1}
                  shown={`${deg(view.sun) >= 0 ? "+" : "−"}${Math.abs(deg(view.sun)).toFixed(1)}°`}
                  disabled={disabled}
                  onInput={(v) => engine()?.setSun(v)}
                />
                <Slider
                  id="moor-mist"
                  label="Mist"
                  value={Math.round(view.mist * 100)}
                  min={0}
                  max={100}
                  step={1}
                  shown={`${Math.round(view.mist * 100)}%`}
                  disabled={disabled}
                  onInput={(v) => engine()?.setMist(v / 100)}
                />
                <Slider
                  id="moor-wind"
                  label="Wind"
                  value={Math.round(view.wind * 100)}
                  min={0}
                  max={100}
                  step={1}
                  shown={`${Math.round(view.wind * 100)}%`}
                  disabled={disabled}
                  onInput={(v) => engine()?.setWind(v / 100)}
                />
                <div className="moor-techniques" role="group" aria-label="Techniques">
                  {TECHNIQUES.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      className="moor-chip"
                      aria-pressed={view.techniques[t.key]}
                      disabled={disabled}
                      onClick={() => engine()?.toggle(t.key)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="moor-btn"
                  disabled={disabled || !view.sunManual}
                  onClick={() => engine()?.follow()}
                >
                  Sun follows the walk
                </button>
              </div>
            </div>
            <p className="moor-stats" aria-live="off">
              {readout}
            </p>
          </div>
          <div
            className="moor-hud toy-ui"
            role="dialog"
            aria-modal="true"
            aria-label="Photo mode"
            hidden={!view.photo}
            ref={hudRef}
          >
            <span>Photo mode</span>
            <span>Drag · look</span>
            <span>Wheel · sun</span>
            <span>M · mist</span>
            <button type="button" className="moor-btn" ref={exitRef} onClick={() => engine()?.setPhoto(false)}>
              Exit · Esc
            </button>
          </div>
        </div>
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
  disabled: boolean;
  onInput: (value: number) => void;
};

function Slider({ id, label, value, min, max, step, shown, disabled, onInput }: SliderProps) {
  return (
    <label className="moor-ctl" htmlFor={id}>
      <span className="moor-label">{label}</span>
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

type Callbacks = {
  onReady: () => void;
  onView: (view: View) => void;
  onStats: (stats: Stats) => void;
  onLost: () => void;
};

function createMoor(canvas: HTMLCanvasElement, root: HTMLElement, callbacks: Callbacks) {
  const gl = getGL2(canvas);
  const owned = ownedBy(gl);
  try {
    return buildMoor(canvas, root, gl, owned, callbacks);
  } catch (error) {
    owned.release();
    throw error;
  }
}

/** The scene's clock at the first frame, in seconds: where the still was taken. */
const T0 = 24;
/** GPU milliseconds a frame may take while adaptive resolution is on. */
const BUDGET_MS = 12;
/** Most pixels it renders, whatever the screen. */
const PIXEL_CAP = 560_000;

function buildMoor(
  canvas: HTMLCanvasElement,
  root: HTMLElement,
  gl: WebGL2RenderingContext,
  owned: ReturnType<typeof ownedBy>,
  callbacks: Callbacks,
) {
  const program = owned.program(FULLSCREEN_VERTEX, MOOR_FRAGMENT);
  gl.bindVertexArray(owned.vertexArray());
  gl.useProgram(program.program);
  const u = program.uniform;
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);

  const stage = (root.closest(".moor-stage") as HTMLElement | null) ?? root;
  const walkEl = (root.closest(".moor-walk") as HTMLElement | null) ?? root;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = prefersReducedMotion();
  const small = () => window.innerWidth < 700;
  const governor = new Governor(small() ? 0.5 : 0.55, 0.25, small() ? 0.6 : 0.7, BUDGET_MS);

  const view: View = structuredClone(INITIAL_VIEW);
  let prog = 0;
  let progT = 0;
  let sunManual: number | null = null;
  const look: [number, number] = [0, 0];
  const lookT: [number, number] = [0, 0];
  const photoLook: [number, number] = [0, 0];
  let time = T0;
  let ready = false;
  let dirty = true;

  // ---- sizing ----
  let W = 0;
  let H = 0;
  const resize = () => {
    const box = stage.getBoundingClientRect();
    let s = governor.scale;
    const px = box.width * box.height * s * s;
    if (px > PIXEL_CAP) s *= Math.sqrt(PIXEL_CAP / px);
    const w = Math.max(1, Math.round(box.width * s));
    const h = Math.max(1, Math.round(box.height * s));
    if (w === W && h === H) return;
    W = canvas.width = w;
    H = canvas.height = h;
    dirty = true;
  };

  const draw = () => {
    const aspect = W / H;
    // The stone sits right of centre on a wide screen, by a fixed part of the
    // height (so a still cropped to another wide shape still lines up), and
    // lower on a tall one.
    const shiftX = Math.max(0, Math.min(1, (aspect - 0.9) / 0.6)) * 0.5;
    const t = view.techniques;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.uniform2f(u("uRes"), W, H);
    gl.uniform1f(u("uTime"), time);
    gl.uniform2f(u("uLook"), look[0] + photoLook[0], look[1] + photoLook[1]);
    gl.uniform1f(u("uProg"), prog);
    gl.uniform1f(u("uSun"), view.sun);
    gl.uniform1f(u("uMist"), view.mist);
    gl.uniform1f(u("uWind"), view.wind);
    gl.uniform2f(u("uShift"), shiftX, aspect < 0.8 ? 0.42 : 0);
    gl.uniform1f(u("uShadow"), t.shadows ? 1 : 0);
    gl.uniform1f(u("uFog"), t.fog ? 1 : 0);
    gl.uniform1f(u("uClouds"), t.clouds ? 1 : 0);
    gl.uniform1f(u("uStars"), t.stars ? 1 : 0);
    gl.uniform1f(u("uGrade"), t.grade ? 1 : 0);
    gl.uniform1f(u("uVignette"), t.vignette ? 1 : 0);
    gl.uniform1f(u("uDither"), t.dither ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // ---- the walk: how far the page has scrolled through the walk section ----
  const walkRange = () => walkEl.offsetHeight - window.innerHeight;
  /** Lifts the dock above the screen's bottom edge while the stage runs past it. */
  const lift = () => {
    const below = stage.getBoundingClientRect().bottom - window.innerHeight;
    root.style.setProperty("--lift", `${Math.max(0, Math.round(below))}px`);
  };
  const scrollTarget = () => {
    lift();
    const range = walkRange();
    if (range <= 1) return;
    const top = walkEl.getBoundingClientRect().top;
    progT = Math.min(1, Math.max(0, -top / range));
    if (reduced) prog = progT;
    dirty = true;
    loop.wake();
  };

  /** Eases toward the targets (snaps under reduced motion). */
  const update = (dt: number) => {
    if (reduced) {
      prog = progT;
      look[0] = lookT[0];
      look[1] = lookT[1];
    } else {
      const a = 1 - Math.exp(-dt * 2.6);
      const b = 1 - Math.exp(-dt * 2.2);
      prog += (progT - prog) * a;
      look[0] += (lookT[0] - look[0]) * b;
      look[1] += (lookT[1] - look[1]) * b;
    }
    const target = sunManual ?? sunFromWalk(prog);
    view.sun = reduced ? target : view.sun + (target - view.sun) * (1 - Math.exp(-dt * 2.6));
    view.walk = prog;
  };

  let lastView = 0;
  const publish = (now: number, force = false) => {
    if (!force && now - lastView < 120) return;
    lastView = now;
    callbacks.onView(structuredClone(view));
    canvas.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
    canvas.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
    canvas.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
    canvas.dataset.scale = governor.scale.toFixed(3);
    callbacks.onStats({
      width: W,
      height: H,
      scale: governor.scale,
      frameMs: meter.frameMs,
      gpuMs: meter.gpuMs,
      reduced,
    });
  };

  // ---- the loop: 30 frames a second at most ----
  let last = 0;
  const loop = frameLoop(canvas, (now) => {
    if (gl.isContextLost()) return false;
    const animate = !reduced;
    if (animate && last && now - last < 1000 / 30 - 4) return true;
    if (pacer.behind()) return true;
    const gap = !last || now - last > 250;
    if (gap) meter.pause();
    const dt = gap ? 1 / 30 : (now - last) / 1000;
    last = now;
    if (animate && ready) time += dt;
    update(dt);
    if (animate || dirty) {
      meter.begin(now);
      draw();
      meter.end();
      pacer.fence();
      dirty = false;
      if (!ready) {
        ready = true;
        callbacks.onReady();
        publish(now, true);
      }
    }
    if (animate && view.techniques.adaptive && governor.update(meter)) resize();
    publish(now);
    return animate || dirty;
  });

  // ---- input ----
  const onScroll = () => scrollTarget();
  const onPointerMove = (e: PointerEvent) => {
    if (dragging) {
      photoLook[0] = Math.max(-1.4, Math.min(1.4, photoLook[0] + (e.clientX - dragX) * 0.004));
      photoLook[1] = Math.max(-0.35, Math.min(0.5, photoLook[1] - (e.clientY - dragY) * 0.003));
      dragX = e.clientX;
      dragY = e.clientY;
    } else if (e.pointerType === "touch") return;
    const box = stage.getBoundingClientRect();
    lookT[0] = (((e.clientX - box.left) / box.width) * 2 - 1) * 0.22;
    lookT[1] = -(((e.clientY - box.top) / box.height) * 2 - 1) * 0.07;
    dirty = true;
    loop.wake();
  };
  let dragging = false;
  let dragX = 0;
  let dragY = 0;
  const onPointerDown = (e: PointerEvent) => {
    if (!view.photo || (e.target as Element).closest(".moor-hud")) return;
    dragging = true;
    dragX = e.clientX;
    dragY = e.clientY;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add("dragging");
  };
  const onPointerUp = () => {
    dragging = false;
    stage.classList.remove("dragging");
  };
  const onWheel = (e: WheelEvent) => {
    if (!view.photo) return;
    e.preventDefault();
    const current = deg(sunManual ?? view.sun);
    setSun(Math.max(-10, Math.min(8, current - e.deltaY * 0.01)));
  };
  const setPhoto = (on: boolean) => {
    if (on === view.photo) return;
    view.photo = on;
    stage.classList.toggle("photo", on);
    document.documentElement.classList.toggle("moor-photo", on);
    if (!on) photoLook[0] = photoLook[1] = 0;
    requestAnimationFrame(() => {
      resize();
      dirty = true;
      loop.wake();
    });
    publish(performance.now(), true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && view.photo) {
      setPhoto(false);
      return;
    }
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return;
    if (e.key === "p" || e.key === "P") setPhoto(!view.photo);
    else if ((e.key === "m" || e.key === "M") && view.photo) {
      // Steps of 25% up to the slider's 100%, then back to none.
      const now = Math.round(view.mist * 100);
      setMist(now >= 100 ? 0 : Math.min(100, now + 25) / 100);
    }
  };
  const onMotion = () => {
    reduced = reduce.matches;
    dirty = true;
    loop.wake();
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    loop.dispose();
    callbacks.onLost();
  };

  const setSun = (degrees: number) => {
    sunManual = (degrees * Math.PI) / 180;
    view.sunManual = true;
    changed();
  };
  const setMist = (v: number) => {
    view.mist = v;
    changed();
  };
  const changed = () => {
    dirty = true;
    loop.wake();
    publish(performance.now(), true);
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  stage.addEventListener("pointermove", onPointerMove, { passive: true });
  stage.addEventListener("pointerdown", onPointerDown);
  stage.addEventListener("pointerup", onPointerUp);
  stage.addEventListener("pointercancel", onPointerUp);
  stage.addEventListener("wheel", onWheel, { passive: false });
  document.addEventListener("keydown", onKey);
  reduce.addEventListener("change", onMotion);
  canvas.addEventListener("webglcontextlost", onLost);
  const observer = new ResizeObserver(() => {
    resize();
    lift();
    loop.wake();
  });
  observer.observe(stage);
  resize();
  scrollTarget();
  prog = progT;
  view.sun = sunFromWalk(prog);
  view.walk = prog;

  return {
    setWalk(v: number) {
      const range = walkRange();
      if (range > 1) {
        // The slider and the scroll are one control: move the page.
        const top = walkEl.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top + v * range, behavior: "instant" });
      } else {
        progT = v;
        changed();
      }
    },
    setSun,
    setMist,
    setWind(v: number) {
      view.wind = v;
      changed();
    },
    toggle(key: Technique) {
      view.techniques[key] = !view.techniques[key];
      if (key === "adaptive" && !view.techniques.adaptive) {
        governor.scale = small() ? 0.5 : 0.55;
        resize();
      }
      changed();
    },
    follow() {
      sunManual = null;
      view.sunManual = false;
      photoLook[0] = photoLook[1] = 0;
      changed();
    },
    setPhoto,
    dispose() {
      if (view.photo) {
        stage.classList.remove("photo");
        document.documentElement.classList.remove("moor-photo");
      }
      loop.dispose();
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointerup", onPointerUp);
      stage.removeEventListener("pointercancel", onPointerUp);
      stage.removeEventListener("wheel", onWheel);
      document.removeEventListener("keydown", onKey);
      reduce.removeEventListener("change", onMotion);
      canvas.removeEventListener("webglcontextlost", onLost);
      pacer.dispose();
      meter.dispose();
      owned.release();
    },
  };
}

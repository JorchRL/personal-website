"use client";

// The live Watercolour: the simulation in shaders.ts, driven by the pointer,
// set in the same plate as the face. It shows the still (the face) until the
// opening blooms have been simulated and drawn, then swaps to the canvas in the
// same frame. The loop runs only while paint is wet, the canvas is on screen
// and the tab is visible.
//
// Each mount makes its own canvas and, on unmount, frees every GL object and
// releases the context: a browser keeps only about 16 contexts, and each
// mount holds several 480 × 320 float textures. (A fresh canvas per mount
// also means a remount never gets the context the last one released.)

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FrameMeter, ms } from "../kit/meter";
import {
  FULLSCREEN_VERTEX,
  createProgram,
  fitCanvas,
  frameLoop,
  getGL2,
  gpuPacer,
  ownedBy,
  readPigments,
} from "../kit/webgl";
import {
  BRUSH_FRAGMENT,
  DISPLAY_FRAGMENT,
  GRID,
  MAX_SEGMENTS,
  PAPER_FRAGMENT,
  RIM_FRAGMENT,
  STEP_FRAGMENT,
} from "./shaders";
import { SHEET_STYLE, Still } from "./Still";
import "./watercolour.css";
import { INITIAL_TECHNIQUES, TechniqueControls, WatercolourPlate, type Technique, type Techniques } from "./Plate";

const PIGMENT_NAMES = ["Ultramarine", "Burnt sienna", "Quinacridone gold"] as const;

/** Per pigment: how strongly a unit of it absorbs (as a power of its token colour). */
const STRENGTH = [0.42, 0.4, 0.4];
/** Ultramarine granulates strongly, burnt sienna a little, quinacridone gold hardly. */
const GRANULATION = [1.0, 0.55, 0.1];
const NO_GRANULATION = [0, 0, 0];
/** Quinacridone gold stains the paper; the others lift a little when rewetted. */
const STAINING = [0.2, 0.35, 0.9];
/** Pigment the brush carries per unit of water. */
const LOAD = [1.0, 0.95, 1.05];

const BRUSH_RADIUS = 13; // grid texels
const BRUSH_WATER = 1.0;
/** Grid texels a loaded brush travels before it is half dry. */
const BRUSH_REACH = 520;
const STEPS_PER_FRAME = 3;
/** After the last touch, how long the paint keeps the loop running while it dries. */
const DRYING_MS = 11_000;
/** The opening blooms: simulated before the first frame, a few steps a frame. */
const WARM_STEPS = 1500;
/** Warm-up steps in the first frame; then more while the GPU keeps up, fewer when it falls behind. */
const WARM_START = 24;
const WARM_MIN = 6;
const WARM_MAX = 250;
/** Main-thread time a warm-up frame may spend issuing steps. */
const WARM_BUDGET_MS = 6;

type Drop = {
  at: number;
  x: number;
  y: number;
  radius: number;
  pigment: number;
  water: number;
};

/** Three drops dropped wet-in-wet: ultramarine, gold into its edge, sienna apart. Grid texels, y up. */
const OPENING: Drop[] = [
  { at: 0, x: 205, y: 180, radius: 78, pigment: 0, water: 0.8 },
  { at: 0, x: 236, y: 150, radius: 60, pigment: 0, water: 0.8 },
  { at: 30, x: 300, y: 104, radius: 62, pigment: 2, water: 0.85 },
  { at: 30, x: 322, y: 84, radius: 44, pigment: 2, water: 0.8 },
  { at: 60, x: 372, y: 236, radius: 38, pigment: 1, water: 0.75 },
];

type Segment = {
  from: [number, number];
  to: [number, number];
  water: number;
  dry: number;
};

type Stats = {
  steps: number;
  wet: boolean;
  frameMs: number | null;
  gpuMs: number | null;
};

export default function WatercolourLive({ no }: { full?: boolean; no?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [pigment, setPigment] = useState(0);
  const [painted, setPainted] = useState(false);
  const [techniques, setTechniques] = useState<Techniques>(INITIAL_TECHNIQUES);
  const [stats, setStats] = useState<Stats | null>(null);
  const [, setFailed] = useState(false);
  const controls = useRef<ReturnType<typeof createPainter> | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const canvas = document.createElement("canvas");
    canvas.className = "toy-paint toy-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "A sheet of watercolour paper. Drag across it to paint.");
    host.append(canvas);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let painter: ReturnType<typeof createPainter>;
    try {
      painter = createPainter(canvas, {
        onReady: () => flushSync(() => setReady(true)),
        onStrokeEnd: () => {
          const next = (painter.pigment + 1) % 3;
          painter.pigment = next;
          setPigment(next);
          setPainted(true);
        },
        onStats: setStats,
        onLost: () => fail(new Error("WebGL context lost")),
      });
    } catch (error) {
      canvas.remove();
      fail(error);
      return;
    }
    controls.current = painter;
    return () => {
      controls.current = null;
      painter.dispose();
      canvas.remove();
    };
  }, []);

  const choose = (index: number) => {
    if (controls.current) controls.current.pigment = index;
    setPigment(index);
  };
  const toggle = (name: Technique) => {
    const next = { ...techniques, [name]: !techniques[name] };
    controls.current?.setTechniques(next);
    setTechniques(next);
  };

  const readout = !stats
    ? "Live figure · WebGL 2"
    : `${GRID.width} × ${GRID.height} grid · step ${stats.steps} · ${
        stats.wet ? `${ms(stats.frameMs)} a frame` : "dry, idle"
      }${stats.gpuMs !== null ? ` · GPU ${ms(stats.gpuMs, 2)}` : ""}`;

  return (
    <WatercolourPlate
      no={no}
      readout={readout}
      controls={
        <TechniqueControls
          techniques={techniques}
          onToggle={ready ? toggle : undefined}
          onReplay={ready ? () => controls.current?.replay() : undefined}
        />
      }
    >
      <div className="toy-sheet watercolour" style={SHEET_STYLE} data-ready={ready ? "" : undefined}>
        {!ready && <Still />}
        {/* The canvas goes here, made by the effect. */}
        <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />
        {ready && (
          <div className="toy-controls">
            {!painted && <span className="toy-hint">Paint here</span>}
            <span className="toy-swatches" role="group" aria-label="Pigment">
              {PIGMENT_NAMES.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  className={`toy-swatch swatch-${i + 1}`}
                  aria-pressed={pigment === i}
                  aria-label={name}
                  title={name}
                  onClick={() => choose(i)}
                />
              ))}
            </span>
            <button type="button" className="toy-button" onClick={() => controls.current?.clear()}>
              Clear
            </button>
          </div>
        )}
      </div>
    </WatercolourPlate>
  );
}

type Callbacks = {
  onReady: () => void;
  onStrokeEnd: () => void;
  onStats: (stats: Stats) => void;
  onLost: () => void;
};

/**
 * Builds the painter. If any step fails (a shader, a framebuffer), what was
 * already made is freed and the context released before the error goes on.
 */
function createPainter(canvas: HTMLCanvasElement, callbacks: Callbacks) {
  const gl = getGL2(canvas);
  const owned = ownedBy(gl);
  try {
    return buildPainter(canvas, gl, owned, callbacks);
  } catch (error) {
    owned.release();
    throw error;
  }
}

function buildPainter(
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
  owned: ReturnType<typeof ownedBy>,
  callbacks: Callbacks,
) {
  if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("Float render targets are not available");

  const paperProgram = owned.program(FULLSCREEN_VERTEX, PAPER_FRAGMENT);
  const brushProgram = owned.program(FULLSCREEN_VERTEX, BRUSH_FRAGMENT);
  const rimProgram = owned.program(FULLSCREEN_VERTEX, RIM_FRAGMENT);
  const stepProgram = owned.program(FULLSCREEN_VERTEX, STEP_FRAGMENT);
  const displayProgram = owned.program(FULLSCREEN_VERTEX, DISPLAY_FRAGMENT);
  gl.bindVertexArray(owned.vertexArray());

  const texture = (internal: number, format: number, type: number, filter: number) => {
    const t = owned.texture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, GRID.width, GRID.height, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const framebuffer = (...attachments: WebGLTexture[]) => {
    const fb = owned.framebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    attachments.forEach((t, i) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0),
    );
    gl.drawBuffers(attachments.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
      throw new Error("Framebuffer incomplete");
    }
    return fb;
  };
  const stateTexture = () => texture(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);

  const paper = texture(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
  const rim = texture(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
  const rimFb = framebuffer(rim);
  const states = [0, 1].map(() => {
    const wet = stateTexture();
    const dry = stateTexture();
    return { wet, dry, fb: framebuffer(wet, dry) };
  });
  let current = 0;
  let techniques: Techniques = { ...INITIAL_TECHNIQUES };
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);

  // Absorbance per pigment: a unit of pigment lets through its token colour to the power STRENGTH.
  const absorb = readPigments(canvas).flatMap((rgb, i) => rgb.map((c) => -Math.log(Math.max(c, 0.003)) * STRENGTH[i]));

  gl.viewport(0, 0, GRID.width, GRID.height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer(paper));
  gl.useProgram(paperProgram.program);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  const bindState = (program: ReturnType<typeof createProgram>) => {
    gl.useProgram(program.program);
    const src = states[current];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.wet);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, src.dry);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, paper);
    gl.uniform1i(program.uniform("uWet"), 0);
    gl.uniform1i(program.uniform("uDry"), 1);
    gl.uniform1i(program.uniform("uPaper"), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, rim);
    gl.uniform1i(program.uniform("uRim"), 3);
    gl.uniform3fv(program.uniform("uGranulation"), techniques.granulation ? GRANULATION : NO_GRANULATION);
    gl.uniform3fv(program.uniform("uStaining"), STAINING);
    gl.uniform1f(program.uniform("uEdges"), techniques.edges ? 1 : 0);
    gl.uniform1f(program.uniform("uHeight"), techniques.height ? 1 : 0);
    gl.uniform1f(program.uniform("uWetDark"), techniques.wetDark ? 1 : 0);
  };
  const runInto = () => {
    gl.viewport(0, 0, GRID.width, GRID.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, states[1 - current].fb);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    current = 1 - current;
  };

  let stepsTaken = 0;
  const step = (count: number) => {
    stepsTaken += count;
    for (let i = 0; i < count; i++) {
      bindState(rimProgram);
      gl.viewport(0, 0, GRID.width, GRID.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, rimFb);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      bindState(stepProgram);
      runInto();
    }
  };

  const brush = (segments: Segment[], pigment: number, radius = BRUSH_RADIUS) => {
    for (let start = 0; start < segments.length; start += MAX_SEGMENTS) {
      const batch = segments.slice(start, start + MAX_SEGMENTS);
      bindState(brushProgram);
      gl.uniform1i(brushProgram.uniform("uCount"), batch.length);
      gl.uniform4fv(
        brushProgram.uniform("uSegments"),
        batch.flatMap((s) => [...s.from, ...s.to]).concat(pad(4, batch)),
      );
      gl.uniform2fv(brushProgram.uniform("uLoads"), batch.flatMap((s) => [s.water, s.dry]).concat(pad(2, batch)));
      gl.uniform3fv(
        brushProgram.uniform("uPigment"),
        [0, 1, 2].map((i) => (i === pigment ? LOAD[i] : 0)),
      );
      gl.uniform1f(brushProgram.uniform("uRadius"), radius);
      runInto();
    }
  };

  const display = () => {
    fitCanvas(canvas);
    bindState(displayProgram);
    gl.uniform3fv(displayProgram.uniform("uAbsorb"), absorb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const clearState = () => {
    for (const s of states) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    }
  };
  clearState();

  // GPU pacing (gpuPacer in webgl.ts): each frame's work ends with a fence,
  // and the next frame issues nothing until it has passed.
  const gpuBehind = () => pacer.behind();
  const fenceFrame = () => pacer.fence();

  // The opening blooms, simulated before anything shows, spread over frames:
  // more steps a frame while the GPU finishes each frame's share in time, fewer
  // when it does not, and never more than WARM_BUDGET_MS of main-thread time.
  let warmed = 0;
  let warmSteps = WARM_START;
  const warm = () => {
    if (gpuBehind()) {
      warmSteps = Math.max(WARM_MIN, Math.floor(warmSteps * 0.7));
      return;
    }
    warmSteps = Math.min(WARM_MAX, Math.ceil(warmSteps * 1.25));
    const started = performance.now();
    const end = Math.min(warmed + warmSteps, WARM_STEPS);
    while (warmed < end && performance.now() - started < WARM_BUDGET_MS) {
      for (const d of OPENING.filter((drop) => drop.at === warmed)) {
        brush([{ from: [d.x, d.y], to: [d.x, d.y], water: d.water, dry: 0 }], d.pigment, d.radius);
      }
      const next = OPENING.map((d) => d.at).find((at) => at > warmed) ?? end;
      const run = Math.min(next, end, warmed + 4) - warmed;
      step(run);
      warmed += run;
    }
    // A replay runs in view; the opening runs behind the still.
    if (ready) display();
    fenceFrame();
  };

  // Strokes: each pointer-down to pointer-up, its segments laid on the next frame.
  // Each queued segment keeps its stroke's pigment: a stroke can end (and the
  // brush move on to the next pigment) before its last segments are laid.
  let pending: (Segment & { pigment: number })[] = [];
  let stroke: {
    id: number;
    last: [number, number];
    travelled: number;
    pigment: number;
  } | null = null;
  let wetUntil = 0;
  let ready = false;
  let lastFrame = 0;
  let lastStats = 0;
  const stats = (now: number, wet: boolean) => {
    if (wet && now - lastStats < 250) return;
    lastStats = now;
    canvas.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
    canvas.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
    canvas.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
    callbacks.onStats({
      steps: stepsTaken,
      wet,
      frameMs: meter.frameMs,
      gpuMs: meter.gpuMs,
    });
  };

  const toGrid = (event: PointerEvent): [number, number] => {
    const box = canvas.getBoundingClientRect();
    return [
      ((event.clientX - box.left) / box.width) * GRID.width,
      (1 - (event.clientY - box.top) / box.height) * GRID.height,
    ];
  };
  const lay = (to: [number, number]) => {
    if (!stroke) return;
    const from = stroke.last;
    stroke.travelled += Math.hypot(to[0] - from[0], to[1] - from[1]);
    const water = BRUSH_WATER * Math.pow(0.5, stroke.travelled / BRUSH_REACH);
    const dry = Math.min(1, Math.max(0, (0.45 - water) / 0.35));
    pending.push({
      from,
      to,
      water: Math.max(water, 0.12),
      dry,
      pigment: stroke.pigment,
    });
    stroke.last = to;
  };

  const onDown = (event: PointerEvent) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const at = toGrid(event);
    stroke = {
      id: event.pointerId,
      last: at,
      travelled: 0,
      pigment: painter.pigment,
    };
    pending.push({
      from: at,
      to: at,
      water: BRUSH_WATER,
      dry: 0,
      pigment: stroke.pigment,
    });
    loop.wake();
  };
  const onMove = (event: PointerEvent) => {
    if (!stroke || event.pointerId !== stroke.id) return;
    const events = event.getCoalescedEvents?.() ?? [];
    for (const e of events.length ? events : [event]) lay(toGrid(e));
  };
  const onUp = (event: PointerEvent) => {
    if (!stroke || event.pointerId !== stroke.id) return;
    stroke = null;
    callbacks.onStrokeEnd();
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    loop.dispose();
    callbacks.onLost();
  };

  const loop = frameLoop(canvas, (now) => {
    if (gl.isContextLost()) return false;
    if (warmed < WARM_STEPS) {
      warm();
      return true;
    }
    // Show the canvas only once the GPU has finished the warm-up.
    if (gpuBehind()) return true;
    if (!ready) {
      ready = true;
      display();
      fenceFrame();
      callbacks.onReady();
      stats(now, false);
      return false;
    }
    if (now - lastFrame > 200) meter.pause();
    lastFrame = now;
    meter.begin(now);
    if (pending.length) {
      for (const pigment of new Set(pending.map((s) => s.pigment))) {
        brush(
          pending.filter((s) => s.pigment === pigment),
          pigment,
        );
      }
      pending = [];
      wetUntil = now + DRYING_MS;
    }
    if (stroke) wetUntil = now + DRYING_MS;
    step(STEPS_PER_FRAME);
    display();
    meter.end();
    fenceFrame();
    const wet = now < wetUntil;
    stats(now, wet);
    return wet;
  });

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("webglcontextlost", onLost);
  const resize = new ResizeObserver(() => {
    if (ready && !gl.isContextLost()) display();
  });
  resize.observe(canvas);

  const painter = {
    pigment: 0,
    clear() {
      clearState();
      pending = [];
      stepsTaken = 0;
      display();
    },
    /** Switches techniques; a display-only switch shows at once. */
    setTechniques(next: Techniques) {
      techniques = { ...next };
      if (!gl.isContextLost()) display();
    },
    /** Drops the opening blooms again, from clean paper, in view. */
    replay() {
      clearState();
      pending = [];
      stepsTaken = 0;
      warmed = 0;
      warmSteps = WARM_START;
      loop.wake();
    },
    dispose() {
      loop.dispose();
      resize.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("webglcontextlost", onLost);
      pacer.dispose();
      meter.dispose();
      owned.release();
    },
  };
  return painter;
}

/** Zeros that fill a uniform array up to MAX_SEGMENTS entries. */
function pad(size: number, batch: unknown[]): number[] {
  return new Array((MAX_SEGMENTS - batch.length) * size).fill(0);
}

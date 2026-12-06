// The live toy without its React shell: the GL context, the programs
// (compiled in parallel while the still shows), the simulation at the
// chosen quality, the scene, the visitor's input, the fixed-step clock, the
// display, the instruments and the quality governor. The page's component
// (Live.tsx) creates it, hands it the settings and draws what it reports.
//
// The clock: the simulation steps a fixed 1/60 s of simulated time, as many
// times as real time has passed (at most two a frame; past that it slows
// down rather than fall behind), so it runs at the same speed at 60 Hz,
// 120 Hz or a stuttering 45. Each frame's work ends with a GPU fence, and
// the next frame issues nothing until it has passed.

import { FrameMeter, gpuName } from "../kit/meter";
import { frameLoop, getGL2, gpuPacer, ownedBy, prefersReducedMotion } from "../kit/webgl";
import { compileAll } from "./compile";
import { Input } from "./input";
import { paint, rasterize, type Shape } from "./obstacles";
import {
  DT,
  LEVELS,
  buoyancyOf,
  confinementOf,
  decayPerStep,
  gridSize,
  initialLevel,
  inkHalfLife,
  viscosityOf,
  type Level,
  type Settings,
} from "./params";
import { Readback } from "./readback";
import { draw, noiseTexture, palette, type Scales } from "./render";
import { SCENES, type Scene } from "./scenes";
import { HISTORY_SLOT } from "./solver";
import { ADVECT_SCALAR, ADVECT_VELOCITY, RESAMPLE_SCALAR, RESAMPLE_VELOCITY } from "./shaders/advect";
import { DISPLAY } from "./shaders/display";
import { CELL_VELOCITY, CURL, DIFFUSE, FORCES, SOURCES, SPLAT_INK, SPLAT_VELOCITY } from "./shaders/forces";
import { APPLY, COARSE, DIVERGENCE, GRADIENT, LINCOMB, PROLONG, REDUCE, RELAX, RESIDUAL, RESTRICT } from "./shaders/project";
import { Simulation } from "./sim";
import { SPLATS_PER_STEP, strokeSplats, type Splat } from "./splat";
import { levelSizes } from "./reference";
import { detectFormats } from "./targets";

export type Readings = {
  phase: "compiling" | "warming" | "live";
  grid: [number, number];
  ink: [number, number];
  format: string;
  device: string;
  level: Level;
  levels: number;
  frameMs: number | null;
  gpuMs: number | null;
  cpuMs: number | null;
  steps: number;
  /** Largest |∇·u| before and after the projection, in 1/s. */
  divBefore: number | null;
  divAfter: number | null;
  /** The residual after each iteration, over the divergence before. */
  history: number[];
  /** The fastest face velocity, units/s, and the step's CFL number (cells a step). */
  speed: number | null;
  cfl: number | null;
  reynolds: number | null;
  /** The views' scales, for their legends. */
  scales: Scales;
  running: boolean;
  reduced: boolean;
  pen: { x: number; y: number };
};

type Callbacks = {
  onReady: () => void;
  onReadings: (r: Readings) => void;
  onSettings: (s: Settings) => void;
  onLost: () => void;
};

export type Action = "reset" | "step" | "clear-walls" | "drop" | "run";

const FRAGMENTS = {
  advectVelocity: ADVECT_VELOCITY,
  advectScalar: ADVECT_SCALAR,
  resampleVelocity: RESAMPLE_VELOCITY,
  resampleScalar: RESAMPLE_SCALAR,
  splatVelocity: SPLAT_VELOCITY,
  splatInk: SPLAT_INK,
  sources: SOURCES,
  curl: CURL,
  forces: FORCES,
  diffuse: DIFFUSE,
  cellVelocity: CELL_VELOCITY,
  divergence: DIVERGENCE,
  relax: RELAX,
  residual: RESIDUAL,
  apply: APPLY,
  restrict: RESTRICT,
  prolong: PROLONG,
  coarse: COARSE,
  lincomb: LINCOMB,
  gradient: GRADIENT,
  reduce: REDUCE,
  display: DISPLAY,
};

/** Measure every this many steps (the readback takes a frame or two to arrive). */
const MEASURE_EVERY = 8;
/** GPU milliseconds a frame may take before Auto steps the quality down. */
const GPU_BUDGET = 11;
/** Steps a frame while the opening is fast-forwarded. */
const WARM_STEPS = 3;
/** The canvas never draws more pixels than this. */
const MAX_PIXELS = 2_600_000;

export function createFluid(canvas: HTMLCanvasElement, frame: HTMLElement, initial: Settings, callbacks: Callbacks) {
  const gl = getGL2(canvas);
  const owned = ownedBy(gl);
  try {
    return build(canvas, frame, gl, owned, initial, callbacks);
  } catch (error) {
    owned.release();
    throw error;
  }
}

function build(
  canvas: HTMLCanvasElement,
  frame: HTMLElement,
  gl: WebGL2RenderingContext,
  owned: ReturnType<typeof ownedBy>,
  initial: Settings,
  callbacks: Callbacks,
) {
  const formats = detectFormats(gl);
  const compiler = compileAll(gl, FRAGMENTS);
  gl.bindVertexArray(owned.vertexArray());
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  const readback = new Readback(gl, owned.buffer(), formats.full);
  const noise = noiseTexture(gl, owned);
  const style = getComputedStyle(frame);
  const look = palette(style.getPropertyValue("--paper") || "#eef1f2", style.getPropertyValue("--ink") || "#0b0c0e");
  const device = gpuName(gl);
  const reduced = prefersReducedMotion();

  const settings: Settings = { ...initial, running: initial.running && !reduced };
  let level: Level =
    settings.quality === "auto"
      ? initialLevel({
          coarsePointer: window.matchMedia("(pointer: coarse)").matches,
          renderer: device,
          maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
        })
      : settings.quality;

  let programs: ReturnType<typeof compiler.poll> = null;
  let sim: Simulation | null = null;
  let scene: Scene = SCENES[settings.scene];
  /** Obstacles in domain units: the scene's, then the visitor's strokes. */
  let shapes: Shape[] = [];
  let sceneTime = 0;
  let warm = 0;
  let phase: Readings["phase"] = "compiling";
  let ready = false;
  let steps = 0;
  let measuredAt = -1;
  let scriptPrev: { x: number; y: number; t: number } | null = null;
  let kick: Splat[] = [];
  const scales: Scales = { pressure: [0, 1], vorticity: 1, divergence: 1, speed: 1 };
  let measured: Pick<Readings, "divBefore" | "divAfter" | "history" | "speed" | "cfl"> = {
    divBefore: null,
    divAfter: null,
    history: [],
    speed: null,
    cfl: null,
  };

  const width = () => (sim ? sim.N / sim.M : aspect());
  // Any stroke or drop runs the clock again (also under reduced motion: the motion is the visitor's own).
  const input = new Input(canvas, () => width(), () => settings, () => {
    if (!settings.running) {
      settings.running = true;
      callbacks.onSettings({ ...settings });
    }
    loop.wake();
  });

  // ---- sizes ----
  function aspect() {
    const r = canvas.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r.width / r.height : 1.6;
  }
  function fitCanvas() {
    const r = canvas.getBoundingClientRect();
    let ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = r.width * r.height * ratio * ratio;
    if (pixels > MAX_PIXELS) ratio *= Math.sqrt(MAX_PIXELS / pixels);
    canvas.width = Math.max(1, Math.round(r.width * ratio));
    canvas.height = Math.max(1, Math.round(r.height * ratio));
  }

  /** Makes (or remakes, at another quality or shape) the simulation; the old state is resampled onto it. */
  function makeSim(keep: boolean) {
    if (!programs) return;
    const [N, M] = gridSize(level, aspect());
    if (sim && sim.N === N && sim.M === M) return;
    const next = new Simulation(gl, owned, programs, formats, N, M, scene.bounds, shapes);
    if (sim && keep) next.copyFrom(sim);
    sim?.dispose();
    sim = next;
    if (!keep) loadScene(settings.scene);
  }

  function loadScene(name: Settings["scene"]) {
    scene = SCENES[name];
    settings.scene = name;
    Object.assign(settings, scene.settings);
    callbacks.onSettings({ ...settings });
    if (!sim) return;
    const W = sim.N / sim.M;
    shapes = [...scene.obstacles(W)];
    sim.load(scene.bounds, shapes, scene.ink(sim.N * sim.S, sim.M * sim.S, W), scene.flow);
    sceneTime = 0;
    scriptPrev = null;
    input.touched = false;
    input.splats.length = 0;
    const k = scene.kick?.(W);
    kick = k ? [{ x: k.x, y: k.y, r: k.r, vx: k.vx, vy: k.vy, ink: [0, 0, 0, 0], pull: 1 }] : [];
    warm = Math.round(scene.warm / DT);
    judged = -90;
    measured = { divBefore: null, divAfter: null, history: [], speed: null, cfl: null };
  }

  // ---- obstacles drawn by the visitor ----
  let dirty: [number, number] | null = null;
  let coarseAt = 0;
  let coarseTimer = 0;
  function drainShapes() {
    if (!sim || !input.shapes.length) return;
    for (const s of input.shapes) {
      shapes.push(s);
      const rows = paint(sim.solidMask, s, sim.h);
      if (rows) dirty = dirty ? [Math.min(dirty[0], rows[0]), Math.max(dirty[1], rows[1])] : rows;
    }
    input.shapes.length = 0;
    if (dirty) {
      // The coarsest grid's inverse costs a few ms of CPU: refresh it at most
      // every 300 ms while drawing, and once more when the drawing stops.
      const now = performance.now();
      const coarse = now - coarseAt > 300;
      if (coarse) coarseAt = now;
      sim.obstaclesChanged(dirty, coarse);
      window.clearTimeout(coarseTimer);
      if (!coarse) coarseTimer = window.setTimeout(() => sim?.obstaclesChanged(null, true), 320);
    }
    dirty = null;
  }

  function clearWalls() {
    if (!sim) return;
    shapes = [...scene.obstacles(sim.N / sim.M)];
    const fresh = rasterize(shapes, sim.N, sim.M, sim.h);
    sim.solidMask.cells.set(fresh.cells);
    sim.obstaclesChanged(null);
  }

  // ---- one step ----
  function oneStep(measure: boolean) {
    if (!sim) return;
    const W = sim.N / sim.M;
    drainShapes();
    // The scripted pen (the opening's comb) runs until the visitor's own hand.
    const splats: Splat[] = kick;
    kick = [];
    if (scene.script && !input.touched) {
      const at = scene.script(sceneTime, W);
      if (at && scriptPrev) {
        splats.push(...strokeSplats(scriptPrev, { ...at, t: sceneTime }, { radius: 0.05, maxSpeed: 1.6, ink: [0, 0, 0, 0], pull: 0.35 }));
      }
      scriptPrev = at ? { x: at.x, y: at.y, t: sceneTime } : null;
    }
    splats.push(...input.splats.splice(0, SPLATS_PER_STEP));
    const fade = decayPerStep(inkHalfLife(settings.fade));
    const heat = settings.smoke ? decayPerStep(10) : decayPerStep(1.5);
    sim.step({
      advection: settings.advection,
      solver: settings.solver,
      iterations: settings.solver === "jacobi" ? settings.iterations : settings.pcg,
      eps: settings.vorticity ? confinementOf(settings.confinement) : 0,
      beta: settings.smoke ? buoyancyOf(settings.buoyancy) : 0,
      nu: viscosityOf(settings.viscosity),
      decay: [fade, fade, fade, heat],
      splats,
      sources: scene.sources(sceneTime, W),
      measure,
    });
    sceneTime += DT;
    steps++;
  }

  // ---- the instruments ----
  let measurements = 0;
  function readResults() {
    const data = readback.poll();
    if (!data || !sim) return;
    const h = sim.h;
    const before = data[0];
    const after = data[4];
    const speed = data[8];
    if (!Number.isFinite(after) || !Number.isFinite(speed)) {
      // A blow-up (none is known, but a fluid toy should never stay broken): start the scene again.
      loadScene(settings.scene);
      return;
    }
    const n = sim.historyLength;
    const history: number[] = [];
    for (let k = 0; k < n; k++) history.push(before > 0 ? data[(HISTORY_SLOT + k) * 4] / before : 0);
    measured = {
      divBefore: before / h,
      divAfter: after / h,
      history,
      speed,
      cfl: (speed * DT) / h,
    };
    // The views' scales follow what was measured, smoothly.
    const ease = (a: number, b: number) => a + (b - a) * 0.25;
    const pmax = data[13];
    const pmin = -data[14];
    scales.pressure = [ease(scales.pressure[0], (pmax + pmin) / 2), Math.max(1e-9, ease(scales.pressure[1], (pmax - pmin) / 2))];
    scales.vorticity = Math.max(1e-3, ease(scales.vorticity, data[16] * 0.25));
    scales.divergence = Math.max(1e-12, before);
    scales.speed = Math.max(1e-3, ease(scales.speed, speed * 0.6));
    frame.dataset.divBefore = String(measured.divBefore);
    frame.dataset.divAfter = String(measured.divAfter);
    frame.dataset.divRatio = String(before > 0 ? after / before : 0);
    frame.dataset.history = history.map((x) => x.toExponential(2)).join(" ");
    frame.dataset.measured = String(++measurements);
  }

  let lastReport = 0;
  function report(now: number) {
    if (now - lastReport < 250 || !sim) return;
    lastReport = now;
    frame.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
    frame.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
    frame.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
    frame.dataset.grid = `${sim.N}x${sim.M}`;
    frame.dataset.phase = warm > 0 ? "warming" : phase;
    frame.dataset.solver = settings.solver;
    frame.dataset.steps = String(steps);
    const nu = viscosityOf(settings.viscosity);
    callbacks.onReadings({
      phase,
      grid: [sim.N, sim.M],
      ink: [sim.N * sim.S, sim.M * sim.S],
      format: formats.name,
      device,
      level,
      levels: levelSizes(sim.N, sim.M).length,
      frameMs: meter.frameMs,
      gpuMs: meter.gpuMs,
      cpuMs: meter.cpuMs,
      steps,
      ...measured,
      reynolds: scene.name === "street" && nu > 0 ? (scene.bounds.inflow!.speed * 0.14) / nu : null,
      scales: { ...scales },
      running: settings.running,
      reduced,
      pen: { ...input.pen },
    });
  }

  // ---- quality on Auto ----
  let judged = 0;
  let over = 0;
  function governQuality() {
    if (settings.quality !== "auto" || ++judged < 30) return;
    judged = 0;
    const slow = meter.gpuMs !== null ? meter.gpuMs > GPU_BUDGET : (meter.frameMs ?? 0) > 26;
    over = slow ? over + 1 : 0;
    const i = LEVELS.indexOf(level);
    if (over < 3) return;
    over = 0;
    if (i > 0) {
      level = LEVELS[i - 1];
      makeSim(true);
    } else if (settings.solver === "multigrid" && settings.pcg > 1) {
      // Already at the coarsest grid: the solver's passes cost the same at
      // any size, so the next thing to give up is an iteration.
      settings.pcg = 1;
      callbacks.onSettings({ ...settings });
    }
  }

  // ---- the loop ----
  let last = 0;
  let acc = 0;
  let stepOnce = false;
  const loop = frameLoop(canvas, (now) => {
    if (gl.isContextLost()) return false;
    if (!programs) {
      programs = compiler.poll();
      if (!programs) return true;
      fitCanvas();
      makeSim(false);
      phase = "warming";
    }
    if (!sim) return false;
    if (pacer.behind()) return true;
    const interval = last ? Math.min((now - last) / 1000, 0.25) : 0;
    if (now - last > 200) meter.pause();
    last = now;
    meter.begin(now);
    let measuredThisFrame = false;
    if (warm > 0) {
      // Fast-forward the scene's opening: a few steps a frame (each is a hundred-odd GPU
      // passes, and a frame that queued dozens would hold the GPU, and the page's
      // scrolling with it, for a second), at most 6 ms of main thread.
      const started = performance.now();
      for (let k = 0; k < WARM_STEPS && warm > 0 && performance.now() - started < 6; k++) {
        oneStep(false);
        warm--;
      }
    } else {
      if (settings.running) acc += interval;
      if (stepOnce) acc = Math.max(acc, DT);
      stepOnce = false;
      let n = 0;
      while (acc >= DT && n < 2) {
        const measure = !readback.busy && steps - measuredAt >= MEASURE_EVERY;
        oneStep(measure);
        if (measure) {
          measuredAt = steps;
          measuredThisFrame = true;
        }
        acc -= DT;
        n++;
      }
      if (n === 2) acc = Math.min(acc, DT);
      if (!settings.running) acc = 0;
    }
    if (warm === 0 || ready) {
      draw(gl, programs.display, sim, noise, look, settings.view, scales, [canvas.width, canvas.height], canvas.width / Math.max(1, canvas.getBoundingClientRect().width), settings.smoke);
    }
    meter.end();
    if (measuredThisFrame && sim) readback.request(sim.results);
    pacer.fence();
    readResults();
    if (!ready && warm === 0) {
      ready = true;
      // The fast-forward's frames are in the meter's averages: judge the quality only after they fade.
      judged = -90;
      phase = "live";
      callbacks.onReady();
    }
    if (ready && warm === 0) governQuality();
    report(now);
    return settings.running || warm > 0 || !ready || readback.busy || input.splats.length > 0 || input.shapes.length > 0;
  });

  // ---- size and loss ----
  let resizeTimer = 0;
  const observer = new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      fitCanvas();
      makeSim(true);
      loop.wake();
    }, 80);
  });
  observer.observe(canvas);
  const onLost = (e: Event) => {
    e.preventDefault();
    loop.dispose();
    callbacks.onLost();
  };
  canvas.addEventListener("webglcontextlost", onLost);

  return {
    set(patch: Partial<Settings>) {
      const sceneChanged = patch.scene !== undefined && patch.scene !== settings.scene;
      const qualityChanged = patch.quality !== undefined && patch.quality !== settings.quality;
      Object.assign(settings, patch);
      if (sceneChanged) loadScene(settings.scene);
      if (qualityChanged) {
        if (settings.quality !== "auto") level = settings.quality;
        makeSim(true);
      }
      if (patch.running && !settings.running) settings.running = true;
      callbacks.onSettings({ ...settings });
      loop.wake();
    },
    act(action: Action) {
      if (action === "reset") loadScene(settings.scene);
      else if (action === "step") stepOnce = true;
      else if (action === "clear-walls") clearWalls();
      else if (action === "drop") input.dropAtPen();
      else if (action === "run") settings.running = !settings.running;
      callbacks.onSettings({ ...settings });
      loop.wake();
    },
    /** The keyboard's pen: arrows move it (stirring or drawing on the way). */
    pen(dx: number, dy: number) {
      input.movePen(dx, dy);
    },
    dispose() {
      loop.dispose();
      observer.disconnect();
      window.clearTimeout(resizeTimer);
      window.clearTimeout(coarseTimer);
      canvas.removeEventListener("webglcontextlost", onLost);
      input.dispose();
      readback.dispose();
      pacer.dispose();
      meter.dispose();
      sim?.dispose();
      compiler.dispose();
      owned.release();
    },
  };
}

// The engine: the scene being edited, the settings, the camera, and the frame
// loop that turns them into samples. It decides when the sums start again (any
// change), how many samples a frame takes (as many as fit a GPU budget), the
// render scale (lower while the visitor moves something, back up when still),
// and what the readouts say. The renderer does the GL; the page (Live.tsx)
// only calls the methods below and shows what onState and onReadings send.

import { traverse } from "./core/bvh";
import { cameraFrame, clampPitch, primaryRay, type CameraFrame } from "./core/camera";
import { buildEnv, type EnvMap } from "./core/env";
import { packMaterials, packScene, type Packed } from "./core/pack";
import { primObject } from "./core/primitives";
import type { CameraSetup, Material, Scene } from "./core/scene";
import { loadScene } from "./core/scenes";
import { add, cross, mul, normalize, sub, type Vec3 } from "./core/vec";
import { VIEW } from "./gl/glsl/views";
import { INITIAL_STATE, SPP_CAP, type CompareKey, type EngineState, type Quality, type Readings, type Technique, type Tonemap, type View } from "./state";
import { Renderer, type CellStats, type Techniques } from "./gl/renderer";
import { FrameMeter, gpuName } from "../kit/meter";
import { frameLoop, getGL2, gpuPacer, ownedBy, prefersReducedMotion } from "../kit/webgl";

/** Most pixels the image may have, by quality. */
const PIXEL_BUDGET: Record<Quality, number> = { low: 260_000, medium: 640_000, high: 1_500_000 };
/** GPU milliseconds of sampling a frame aims at. */
const FRAME_BUDGET_MS = 14;
/** Samples a pixel before the live image replaces the still. */
const READY_SPP = 16;
const TONEMAP_CODE: Record<Tonemap, number> = { agx: 0, aces: 1, clip: 2 };

type Callbacks = {
  onReady: () => void;
  onState: (s: EngineState) => void;
  onReadings: (r: Readings) => void;
  onLost: () => void;
};

export type Engine = ReturnType<typeof createEngine>;

export function createEngine(canvas: HTMLCanvasElement, stage: HTMLElement, callbacks: Callbacks) {
  const gl = getGL2(canvas);
  const owned = ownedBy(gl);
  let renderer: Renderer;
  try {
    renderer = new Renderer(gl, owned);
  } catch (error) {
    owned.release();
    throw error;
  }
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  const device = gpuName(gl);
  const reduced = prefersReducedMotion();

  const state: EngineState = structuredClone(INITIAL_STATE);
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  state.quality = coarse && Math.min(window.screen.width, window.screen.height) < 700 ? "low" : "medium";
  let scene: Scene = loadScene(state.sceneId);
  let cam: CameraSetup = structuredClone(scene.camera);
  let frame: CameraFrame = cameraFrame(cam);
  let packed: Packed | null = null;
  let env: EnvMap | null = null;

  // What needs redoing before the next sample.
  let needPack = true;
  let needEnv = true;
  let needMaterials = false;
  let needReset = true;
  let interactUntil = 0;
  let ready = false;
  /** Whether the visitor has changed anything yet. */
  let touched = false;
  let calibrated = false;
  let calibrationFrames = 0;
  let judged = 0;

  /** Whole passes a frame, or, on a GPU too slow for one, bands a pass is split into (one a frame). */
  let passes = 1;
  let bands = 1;
  /** GPU milliseconds one full pass is estimated to take, once measured. */
  let perPassMs: number | null = null;
  /** Passes (or bands) from the estimate: as many passes as fit the budget, else as many bands as a pass needs. */
  const plan = () => {
    if (perPassMs === null) return;
    if (perPassMs <= FRAME_BUDGET_MS) {
      bands = 1;
      passes = Math.max(1, Math.min(8, Math.floor(FRAME_BUDGET_MS / Math.max(perPassMs, 0.1))));
    } else {
      passes = 1;
      bands = Math.min(8, Math.ceil(perPassMs / FRAME_BUDGET_MS));
    }
  };
  let lastSpp = 0;
  let sppClock = performance.now();
  let samplesPerSecond = 0;
  let noise: number | null = null;
  let lastStats = 0;
  let lastPublish = 0;
  let presentedAt = 0;

  // ---- sizing ----
  const box = () => stage.getBoundingClientRect();
  const aspect = () => {
    const b = box();
    return b.height > 0 ? b.width / b.height : 1.6;
  };
  const stillScale = () => {
    const b = box();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const css = Math.max(1, b.width * b.height);
    return Math.min(dpr, Math.sqrt(PIXEL_BUDGET[state.quality] / css));
  };
  const renderSize = (interactive: boolean): [number, number] => {
    const b = box();
    const s = stillScale() * (interactive ? 0.5 : 1);
    return [Math.max(2, Math.round(b.width * s)), Math.max(2, Math.round(b.height * s))];
  };

  const publishState = () => {
    const o = scene.objects[state.selected];
    state.inspected = o ? { name: o.name, material: structuredClone(o.material), movable: o.movable } : null;
    state.objects = scene.objects.map((x) => ({ name: x.name, movable: x.movable }));
    callbacks.onState(structuredClone(state));
  };

  const changed = (what: { pack?: boolean; env?: boolean; materials?: boolean } = {}) => {
    touched = true;
    if (what.pack) needPack = true;
    if (what.env) needEnv = true;
    if (what.materials) needMaterials = true;
    needReset = true;
    loop.wake();
  };
  const moved = () => {
    interactUntil = performance.now() + 220;
    frame = cameraFrame(cam, aspect());
    changed();
  };

  const offTechniques = (): Partial<Techniques> | null => (state.compare ? { [state.compare]: false } : null);

  const readings = (status: Readings["status"]): Readings => ({
    status,
    spp: renderer.spp,
    samplesPerSecond,
    frameMs: meter.frameMs,
    gpuMs: meter.gpuMs,
    cpuMs: meter.cpuMs,
    passes: bands > 1 ? 1 / bands : passes,
    scale: renderer.width / Math.max(1, box().width),
    width: renderer.width,
    height: renderer.height,
    noise,
    device,
    gpuTimer: meter.hasGpuTimer,
  });

  const writeData = (stats: CellStats | null) => {
    canvas.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
    canvas.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
    canvas.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
    canvas.dataset.scale = (renderer.width / Math.max(1, box().width)).toFixed(3);
    canvas.dataset.spp = String(renderer.spp);
    if (stats) {
      const n = Math.max(1, stats.objectCount);
      canvas.dataset.objectMean = stats.objectSum.map((v) => (v / n).toFixed(5)).join(" ");
      canvas.dataset.statsSpp = String(stats.spp);
      canvas.dataset.noise = noise === null ? "" : noise.toFixed(5);
    }
  };

  // ---- the loop ----
  const loop = frameLoop(canvas, (now) => {
    if (gl.isContextLost()) return false;
    if (!renderer.poll()) return true;
    if (pacer.behind()) return true;

    // A new sky, then a new scene (its BVH), each in a frame of its own, so neither long task adds to the other.
    if (needEnv) {
      env = buildEnv(scene.environment);
      renderer.setEnv(env, scene.environment.rotation);
      needEnv = false;
      needPack = true;
      return true;
    }
    if (needPack && !packed) {
      packed = packScene(scene, env?.meanLuminance ?? 0);
      renderer.setScene(packed);
      needPack = false;
      needMaterials = false;
      return true;
    }
    meter.begin(now);
    if (needPack) {
      packed = packScene(scene, env?.meanLuminance ?? 0);
      renderer.setScene(packed);
      needPack = false;
      needMaterials = false;
    }
    if (needMaterials) {
      renderer.setMaterials(packMaterials(scene));
      needMaterials = false;
    }
    const interactive = now < interactUntil;
    const [w, h] = renderSize(interactive);
    if (w !== renderer.width || h !== renderer.height) {
      // A pass costs in proportion to its pixels: rescale the estimate now, not after the next measurement.
      if (perPassMs !== null && renderer.width > 0) perPassMs *= (w * h) / (renderer.width * renderer.height);
      plan();
      renderer.resize(w, h);
      frame = cameraFrame(cam, aspect());
      canvas.width = w;
      canvas.height = h;
      needReset = true;
    }
    if (needReset) {
      renderer.reset(frame, state.compare !== null);
      needReset = false;
      canvas.dataset.statsSpp = "0";
      noise = null;
      lastSpp = 0;
      sppClock = now;
    }

    const sampling = renderer.spp < SPP_CAP;
    if (sampling) {
      const params = {
        ...state.techniques,
        maxBounces: state.maxBounces,
        view: VIEW[state.view],
        aperture: state.aperture,
        focus: state.focus,
      };
      if (bands > 1) renderer.sample(frame, params, offTechniques(), bands);
      else for (let i = 0; i < passes; i++) renderer.sample(frame, params, offTechniques());
    }
    // Under reduced motion the image changes only at 1, 2, 4, 8 … samples, and when it stops.
    const spp = renderer.spp;
    const show = !reduced || spp <= 1 || (spp & (spp - 1)) === 0 || !sampling || spp - presentedAt >= 256;
    if (show) {
      renderer.present({
        view: VIEW[state.view],
        exposure: state.exposure,
        tonemap: TONEMAP_CODE[state.tonemap],
        maxBounces: state.maxBounces,
        denoise: state.techniques.denoise && state.view === "beauty",
        compare: state.compare !== null,
        split: state.split,
        selected: state.selected,
      });
      presentedAt = spp;
    }
    if (now - lastStats > 400) {
      renderer.requestStats(state.selected);
      lastStats = now;
    }
    meter.end();
    pacer.fence();

    const stats = renderer.collectStats();
    if (stats && stats.count > 0 && stats.lumSum > 0) noise = Math.sqrt(stats.varSum / stats.count) / (stats.lumSum / stats.count);

    // As many passes as fit the budget, or a pass split into as many bands as it needs, from the
    // GPU's own time where it can be timed; else from the frame interval, a step at a time.
    // Judged every 15 frames, so the averaged GPU time has settled after the last change.
    if (sampling && renderer.spp > 2 && ++judged % 15 === 0) {
      if (meter.gpuMs !== null) {
        perPassMs = bands > 1 ? meter.gpuMs * bands : meter.gpuMs / passes;
        plan();
      } else if (meter.frameMs !== null) {
        if (meter.frameMs > 40) {
          if (passes > 1) passes--;
          else bands = Math.min(8, bands + 1);
        } else if (meter.frameMs < 24) {
          if (bands > 1) bands--;
          else passes = Math.min(4, passes + 1);
        }
      }
    }
    // Once, early: a GPU that takes far too long per pass at this quality steps down a level.
    if (!calibrated && !interactive && sampling && renderer.spp > 8 && ++calibrationFrames > 30) {
      calibrated = true;
      const slow = perPassMs !== null ? perPassMs > 90 : (meter.frameMs ?? 0) > 120;
      if (slow && state.quality !== "low") {
        state.quality = state.quality === "high" ? "medium" : "low";
        needReset = true;
        publishState();
      }
    }

    if (now - sppClock > 500) {
      samplesPerSecond = ((renderer.spp - lastSpp) * renderer.width * renderer.height) / ((now - sppClock) / 1000);
      lastSpp = renderer.spp;
      sppClock = now;
    }
    // The still stays until the image has a few samples (or the visitor has changed something).
    if (!ready && (renderer.spp >= READY_SPP || (touched && renderer.spp > 0) || !sampling)) {
      ready = true;
      callbacks.onReady();
    }
    if (now - lastPublish > 250 || !sampling) {
      lastPublish = now;
      writeData(stats);
      callbacks.onReadings(readings(interactive ? "moving" : sampling ? "rendering" : "converged"));
    } else if (stats) writeData(stats);
    // Keep going while sampling, while a move may still end (to return to full scale), or while stats are in flight.
    return sampling || interactive || now - lastStats < 500;
  });

  // ---- picking and moving ----
  const rayAt = (x: number, y: number) => {
    const b = box();
    return primaryRay(frame, b.width / b.height, (x - b.left) / b.width, 1 - (y - b.top) / b.height);
  };
  const pick = (x: number, y: number): { object: number; point: Vec3; t: number } | null => {
    if (!packed) return null;
    const ray = rayAt(x, y);
    const hit = traverse(packed.bvh, ray);
    if (hit.prim < 0) return null;
    return { object: primObject(packed.bvh.prims, hit.prim), point: add(ray.o, mul(ray.d, hit.t)), t: hit.t };
  };
  let drag: { object: number; planeY: number; last: Vec3 } | null = null;
  const onPlane = (x: number, y: number, planeY: number): Vec3 | null => {
    const r = rayAt(x, y);
    if (Math.abs(r.d[1]) < 1e-4) return null;
    const t = (planeY - r.o[1]) / r.d[1];
    if (t <= 0 || t > 60) return null;
    return add(r.o, mul(r.d, t));
  };
  const translate = (i: number, d: Vec3) => {
    const o = scene.objects[i];
    o.position = add(o.position, d);
    interactUntil = performance.now() + 220;
    changed({ pack: true });
  };

  /** Selecting changes only what is drawn over the image (the outline) and what the statistics count: the samples stay. */
  const select = (i: number) => {
    state.selected = i;
    touched = true;
    publishState();
    canvas.dataset.statsSpp = "0";
    loop.wake();
  };

  const applyScene = (id: string) => {
    scene = loadScene(id);
    cam = structuredClone(scene.camera);
    frame = cameraFrame(cam, aspect());
    state.sceneId = scene.id;
    state.selected = -1;
    state.exposure = scene.exposure;
    state.aperture = cam.aperture;
    state.focus = cam.focus;
    publishState();
    changed({ env: true, pack: true });
  };

  const onLost = (event: Event) => {
    event.preventDefault();
    loop.dispose();
    callbacks.onLost();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  const observer = new ResizeObserver(() => loop.wake());
  observer.observe(stage);
  publishState();

  return {
    get camera() {
      return cam;
    },
    get selected() {
      return state.selected;
    },
    canMove: (i: number) => !!scene.objects[i]?.movable,
    /** Focuses the lens on the selected object's centre. */
    focusOnSelected() {
      const o = scene.objects[state.selected];
      if (!o) return;
      const d = sub(o.position, frame.position);
      state.focus = Math.max(0.1, d[0] * frame.forward[0] + d[1] * frame.forward[1] + d[2] * frame.forward[2]);
      publishState();
      changed();
    },
    pick,
    select,
    /** Orbits by radians. */
    orbit(dYaw: number, dPitch: number) {
      cam.yaw += dYaw;
      cam.pitch = clampPitch(cam.pitch + dPitch);
      moved();
    },
    /** Pans by fractions of the view's height. */
    pan(dx: number, dy: number) {
      const f = frame;
      const k = cam.distance * f.tanHalf * 2;
      cam.target = add(cam.target, add(mul(f.right, -dx * k), mul(f.up, dy * k)));
      moved();
    },
    dolly(factor: number) {
      const before = cam.distance;
      cam.distance = Math.max(0.4, Math.min(30, cam.distance * factor));
      // Keep the focus where it was relative to the camera's move.
      state.focus = Math.max(0.1, state.focus + (cam.distance - before));
      publishState();
      moved();
    },
    /** Focuses the lens on whatever is under the pointer. */
    focusAt(x: number, y: number) {
      const hit = pick(x, y);
      if (!hit) return;
      // The lens focuses on a plane: distance along the view axis.
      const d = sub(hit.point, frame.position);
      state.focus = Math.max(0.1, d[0] * frame.forward[0] + d[1] * frame.forward[1] + d[2] * frame.forward[2]);
      publishState();
      changed();
    },
    beginDrag(x: number, y: number): boolean {
      const hit = pick(x, y);
      if (!hit || !scene.objects[hit.object].movable) return false;
      if (state.selected !== hit.object) select(hit.object);
      drag = { object: hit.object, planeY: hit.point[1], last: hit.point };
      return true;
    },
    dragTo(x: number, y: number) {
      if (!drag) return;
      const p = onPlane(x, y, drag.planeY);
      if (!p) return;
      const d = sub(p, drag.last);
      drag.last = p;
      translate(drag.object, [d[0], 0, d[2]]);
    },
    endDrag() {
      drag = null;
    },
    /** Moves the selection: right/forward along the ground relative to the view, and up. */
    nudge(right: number, forward: number, up: number) {
      const i = state.selected;
      if (i < 0 || !scene.objects[i].movable) return;
      const r = normalize([frame.right[0], 0, frame.right[2]]);
      const f = normalize(cross([0, 1, 0], r));
      translate(i, add(add(mul(r, right), mul(f, -forward)), [0, up, 0]));
    },
    selectNext(step: number) {
      const movable = scene.objects.map((o, i) => (o.movable ? i : -1)).filter((i) => i >= 0);
      if (!movable.length) return;
      const k = movable.indexOf(state.selected);
      select(movable[(k + step + movable.length) % movable.length]);
    },
    resetCamera() {
      cam = structuredClone(scene.camera);
      frame = cameraFrame(cam, aspect());
      state.focus = cam.focus;
      publishState();
      changed();
    },
    setScene: applyScene,
    toggle(key: Technique) {
      state.techniques[key] = !state.techniques[key];
      publishState();
      // The denoiser filters what is already summed: no new samples needed.
      if (key === "denoise") loop.wake();
      else changed();
    },
    set<K extends "maxBounces" | "exposure" | "aperture" | "focus" | "split">(key: K, value: number) {
      state[key] = value;
      publishState();
      // Exposure and the split only change the display.
      if (key === "exposure" || key === "split") loop.wake();
      else changed();
    },
    setTonemap(t: Tonemap) {
      state.tonemap = t;
      publishState();
      loop.wake();
    },
    setView(v: View) {
      state.view = v;
      publishState();
      changed();
    },
    setCompare(c: CompareKey | null) {
      state.compare = c;
      publishState();
      changed();
    },
    setQuality(q: Quality) {
      state.quality = q;
      calibrated = true;
      publishState();
      changed();
    },
    setMaterial(patch: Partial<Material>) {
      const o = scene.objects[state.selected];
      if (!o) return;
      const before = o.material;
      o.material = { ...o.material, ...patch };
      if (patch.kind === "emissive" && o.material.power === 0) o.material.power = 4;
      // A change that adds, removes or re-weights a light repacks the light list; others rewrite the materials only.
      const lightChange = before.kind === "emissive" || o.material.kind === "emissive";
      publishState();
      changed(lightChange ? { pack: true } : { materials: true });
    },
    dispose() {
      loop.dispose();
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      renderer.dispose();
      pacer.dispose();
      meter.dispose();
      owned.release();
    },
  };
}

// The live toy without its React shell: builds the moor a slice at a time
// (so the page never freezes; the still shows meanwhile), runs the fixed-step
// simulation from the frame loop, draws it with three.js, and turns keys and
// pointers into steering, grabs and camera moves. Live.tsx owns the controls
// and calls into what this returns.

import * as THREE from "three";
import { FrameMeter, gpuName } from "../kit/meter";
import { gpuPacer, frameLoop } from "../kit/webgl";
import type { FixedPattern } from "./core/gait";
import { clamp, v3, type V3 } from "./core/math";
import { Sim, STEP, type Input } from "./core/sim";
import type { Mode } from "./core/steering";
import { buildTerrainSteps, heightAt, type Terrain } from "./core/terrain";
import { DEFAULT_SETTINGS, type Grab, type WalkerSettings } from "./core/walker";
import { CameraRig } from "./render/cameraRig";
import { buildCreature, type CreatureMesh } from "./render/creatureMesh";
import { GaitHistory, drawGaitChart } from "./render/gaitChart";
import { buildOverlays, type OverlayFlags } from "./render/overlays";
import { dragPoint, groundUnder, pickCreature, pointerRay } from "./render/picking";
import { createStage, type Quality, type Stage } from "./render/stage";
import { buildDistantMesh, buildGroundMesh } from "./render/terrainMesh";
import { VEGETATION_SHARE, buildVegetation } from "./render/vegetation";

export type Settings = WalkerSettings & { roughness: number };
export type Flags = OverlayFlags & { chart: boolean };
export type QualityChoice = Quality | "auto";

export const INITIAL_SETTINGS: Settings = { ...DEFAULT_SETTINGS, roughness: 0.55 };
export const INITIAL_FLAGS: Flags = {
  targets: false,
  zones: false,
  ik: false,
  support: false,
  skeleton: false,
  chart: true,
};
/** The moor the toy opens on; "New moor" counts up from it. */
export const FIRST_SEED = 20261121;
/** Seconds walked before the first frame (the still is this frame). */
const PRE_WALK = 3.5;

export type Stats = {
  frameMs: number | null;
  cpuMs: number | null;
  gpuMs: number | null;
  gpu: string;
  quality: Quality;
  width: number;
  height: number;
  pattern: FixedPattern;
  duty: number;
  rate: number;
  speed: number;
  topSpeed: number;
  margin: number;
  airborne: number;
  limit: number;
  mode: Mode;
  paused: boolean;
  building: boolean;
};

export type Callbacks = {
  onReady: () => void;
  onStats: (s: Stats) => void;
  onLost: () => void;
};

const yieldToPage = () => new Promise<void>((r) => setTimeout(r, 0));

/** A first guess at what this device can draw smoothly. */
function guessQuality(gl: WebGL2RenderingContext): Quality {
  const name = gpuName(gl);
  if (/software|SwiftShader|llvmpipe/i.test(name)) return "low";
  const phone = window.matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
  if (phone || /Mali|Adreno|PowerVR|Intel\(R\) (HD|UHD) Graphics|Intel HD/i.test(name)) return "medium";
  return "high";
}

/** Pixels the canvas may have at each quality, whatever the screen. */
const PIXEL_CAP: Record<Quality, number> = { low: 0.9e6, medium: 2.0e6, high: 4.2e6 };

export function startWalker(opts: {
  canvas: HTMLCanvasElement;
  /** The element the canvas fills: its size is the canvas's size; it takes the keys. */
  stageEl: HTMLElement;
  chart: () => HTMLCanvasElement | null;
  reduced: boolean;
  callbacks: Callbacks;
}) {
  const { canvas, callbacks } = opts;
  let disposed = false;
  let cleanup: (() => void) | null = null;
  let api: ReturnType<typeof wire> | null = null;

  const ready = (async () => {
    // 1. The moor, a band of rows at a time.
    const terrain = await buildTerrainAsync(FIRST_SEED, INITIAL_SETTINGS.roughness, () => disposed);
    if (!terrain || disposed) return;
    // 2. The renderer and the scene.
    const probe = canvas.getContext("webgl2");
    if (!probe) throw new Error("WebGL2 is not available");
    const guess = guessQuality(probe);
    const stage = createStage(canvas, guess, guess === "high");
    cleanup = () => stage.dispose();
    await yieldToPage();
    if (disposed) return;
    api = wire(stage, terrain, guess, opts);
    cleanup = () => api?.dispose();
    // 3. Shaders compiled off the main thread where the browser can, then the first frame.
    await stage.renderer.compileAsync(stage.scene, stage.camera);
    if (disposed) return;
    api.first();
    callbacks.onReady();
  })();

  return {
    ready,
    get api() {
      return api;
    },
    dispose() {
      disposed = true;
      cleanup?.();
      cleanup = null;
    },
  };
}

async function buildTerrainAsync(seed: number, roughness: number, cancelled: () => boolean): Promise<Terrain | null> {
  const steps = buildTerrainSteps({ seed, roughness });
  let t = performance.now();
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
    if (performance.now() - t > 8) {
      await yieldToPage();
      if (cancelled()) return null;
      t = performance.now();
    }
  }
}

function wire(
  stage: Stage,
  firstTerrain: Terrain,
  firstQuality: Quality,
  opts: { canvas: HTMLCanvasElement; stageEl: HTMLElement; chart: () => HTMLCanvasElement | null; reduced: boolean; callbacks: Callbacks },
) {
  const { canvas, stageEl, callbacks } = opts;
  const { renderer, scene, camera } = stage;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  const gpu = gpuName(gl);

  let settings: Settings = { ...INITIAL_SETTINGS };
  const flags: Flags = { ...INITIAL_FLAGS };
  let qualityChoice: QualityChoice = "auto";
  let quality: Quality = firstQuality;
  let seed = FIRST_SEED;
  let terrain = firstTerrain;
  let paused = opts.reduced;
  let building = false;
  let dirty = true;

  // ---- scene ----
  /** The ground's meshes: the walkable grid, the distant ring, the heather and grass. */
  const buildLand = (t: Terrain) => {
    const near = buildGroundMesh(t);
    const far = buildDistantMesh(t);
    const plants = buildVegetation(t);
    plants.setShare(VEGETATION_SHARE[quality]);
    const group = new THREE.Group();
    group.add(near, far, plants.group);
    return {
      group,
      plants,
      dispose() {
        near.geometry.dispose();
        near.material.dispose();
        far.geometry.dispose();
        (far.material as THREE.Material).dispose();
        plants.dispose();
      },
    };
  };
  let land = buildLand(terrain);
  const creature: CreatureMesh = buildCreature();
  const overlays = buildOverlays();
  scene.add(land.group, creature.group, overlays.group);

  let sim = makeSim();
  let history = new GaitHistory(sim.walker.legs.length);
  const phone = () => stageEl.clientWidth < 700;
  const rig = new CameraRig(sim.walker.body.yaw, phone() ? 7.6 : 5.8);

  function makeSim(start?: { x: number; z: number; yaw: number }) {
    return new Sim(terrain, settings, seed, start);
  }

  /** Walks a little before the first frame, so it opens mid-stride (and the gait diagram has a history). */
  function preWalk() {
    for (let k = 0; k < PRE_WALK / STEP; k++) {
      sim.step({ manual: null, grab: null });
      record();
    }
    rig.aim(sim.walker.body.yaw);
  }

  // ---- sizing ----
  let W = 1;
  let H = 1;
  const resize = () => {
    const box = stageEl.getBoundingClientRect();
    W = Math.max(1, Math.round(box.width));
    H = Math.max(1, Math.round(box.height));
    stage.setQuality(quality);
    // Cap the pixels the quality allows.
    const pr = renderer.getPixelRatio();
    const cap = Math.sqrt(PIXEL_CAP[quality] / (W * H));
    if (pr > cap) renderer.setPixelRatio(Math.max(0.5, cap));
    stage.resize(W, H);
    land.plants.setShare(VEGETATION_SHARE[quality]);
    rig.setBaseDistance(W < 700 ? 7.6 : 5.8);
    dirty = true;
    loop?.wake();
  };

  // ---- input ----
  const keys = new Set<string>();
  let stick: { x: number; y: number } | null = null;
  let grab: Grab = null;
  let grabOffset = v3();
  let bumpUntil = 0;
  let keyFoot: number | null = null;

  const manual = (): Input["manual"] => {
    let forward = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
    let turn = (keys.has("a") || keys.has("arrowleft") ? 1 : 0) - (keys.has("d") || keys.has("arrowright") ? 1 : 0);
    if (stick) {
      forward += -stick.y;
      turn += -stick.x;
    }
    if (forward === 0 && turn === 0) return null;
    return { forward: clamp(forward, -1, 1), turn: clamp(turn, -1, 1) };
  };

  const input = (): Input => ({ manual: manual(), grab });

  const isEditable = (t: EventTarget | null) =>
    t instanceof HTMLElement && (t.isContentEditable || t.closest("input, textarea, select") !== null);

  const STEER_KEYS = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return;
    const k = e.key.toLowerCase();
    const now = performance.now() / 1000;
    if (STEER_KEYS.has(k)) {
      keys.add(k);
      e.preventDefault();
      wakeUp();
      return;
    }
    if (e.repeat) return;
    if (k === "q") rig.orbit(0.35, 0, now);
    else if (k === "e") rig.orbit(-0.35, 0, now);
    else if (k === "z" || k === "+" || k === "=") rig.zoom(0.85, now);
    else if (k === "x" || k === "-") rig.zoom(1.18, now);
    else if (k === "b") bump();
    else if (k === "p" || k === " ") {
      e.preventDefault();
      setPaused(!paused);
    } else if (/^[1-8]$/.test(k)) liftFoot(Number(k) - 1);
    else return;
    wakeUp();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (/^[1-8]$/.test(k) && keyFoot === Number(k) - 1) dropFoot();
  };
  const onBlur = () => {
    keys.clear();
    if (keyFoot !== null) dropFoot();
  };

  /** Lifts a foot off the ground and holds it up (keys 1–8, or the button), until dropFoot. */
  function liftFoot(leg: number) {
    const w = sim.walker;
    if (leg < 0 || leg >= w.legs.length) return;
    const f = w.feet[leg];
    const out = v3(f.pos.x - w.body.pos.x, 0, f.pos.z - w.body.pos.z);
    const l = Math.hypot(out.x, out.z) || 1;
    keyFoot = leg;
    grab = { kind: "foot", leg, at: v3(f.pos.x + (out.x / l) * 0.15, f.pos.y + 0.45, f.pos.z + (out.z / l) * 0.15) };
  }
  function dropFoot() {
    keyFoot = null;
    if (grab?.kind === "foot") grab = null;
  }
  /** A shove: the body pushed sideways and up for half a second. */
  function bump() {
    const b = sim.walker.body;
    const side = sim.tick % 2 === 0 ? 1 : -1;
    grab = {
      kind: "body",
      at: v3(b.pos.x + b.basis.right.x * 0.55 * side, b.pos.y + 0.2, b.pos.z + b.basis.right.z * 0.55 * side),
    };
    bumpUntil = performance.now() + 500;
  }

  // Pointer: grab a foot or the body, orbit the camera, click to walk, pinch to zoom.
  const pointers = new Map<number, { x: number; y: number }>();
  let drag: { kind: "orbit" | "grab"; id: number; x: number; y: number; t: number; moved: number } | null = null;
  let pinch: number | null = null;

  const local = (e: PointerEvent | WheelEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, ndcX: ((e.clientX - r.left) / r.width) * 2 - 1, ndcY: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };
  const toScreen = (p: V3) => {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
    return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, behind: v.z > 1 };
  };
  const pxPerMetre = () => {
    const d = camera.position.distanceTo(new THREE.Vector3(sim.walker.body.pos.x, sim.walker.body.pos.y, sim.walker.body.pos.z));
    return H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(d, 0.1));
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, { x: p.x, y: p.y });
    if (pointers.size === 2) {
      // Two fingers: pinch to zoom; whatever one finger was doing stops.
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      if (drag?.kind === "grab") release();
      drag = null;
      return;
    }
    const hit = pickCreature(sim.walker, p.x, p.y, toScreen, pxPerMetre());
    if (hit) {
      const ray = pointerRay(camera, p.ndcX, p.ndcY);
      const at = dragPoint(camera, ray, hit.at);
      grabOffset = at ? v3(hit.at.x - at.x, hit.at.y - at.y, hit.at.z - at.z) : v3();
      grab = hit.kind === "foot" ? { kind: "foot", leg: hit.leg, at: hit.at } : { kind: "body", at: hit.at };
      drag = { kind: "grab", id: e.pointerId, x: p.x, y: p.y, t: performance.now(), moved: 0 };
      // Picking it up is a request to see it move.
      if (paused) setPaused(false);
      stageEl.classList.add("wk-grabbing");
    } else {
      drag = { kind: "orbit", id: e.pointerId, x: p.x, y: p.y, t: performance.now(), moved: 0 };
    }
    wakeUp();
  };

  const onPointerMove = (e: PointerEvent) => {
    const p = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: p.x, y: p.y });
    if (pinch !== null && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 0 && pinch > 0) rig.zoom(pinch / d, performance.now() / 1000);
      pinch = d;
      wakeUp();
      return;
    }
    if (!drag || drag.id !== e.pointerId) {
      // Hover: show what a press would do.
      if (e.pointerType === "mouse") {
        const over = pickCreature(sim.walker, p.x, p.y, toScreen, pxPerMetre());
        canvas.style.cursor = over ? "grab" : "crosshair";
      }
      return;
    }
    const dx = p.x - drag.x;
    const dy = p.y - drag.y;
    drag.moved += Math.hypot(dx, dy);
    drag.x = p.x;
    drag.y = p.y;
    if (drag.kind === "orbit") {
      rig.orbit(-dx * 0.008, dy * 0.006, performance.now() / 1000);
    } else if (grab) {
      const ray = pointerRay(camera, p.ndcX, p.ndcY);
      const at = dragPoint(camera, ray, grab.at);
      if (at) {
        const target = v3(at.x + grabOffset.x, at.y + grabOffset.y, at.z + grabOffset.z);
        const floor = heightAt(terrain, target.x, target.z);
        // The body may be lifted up to a metre and a half; a foot, about a leg's reach.
        target.y = clamp(target.y, floor + (grab.kind === "body" ? 0.3 : 0.02), floor + (grab.kind === "body" ? 1.5 : 1.6));
        grab = grab.kind === "body" ? { kind: "body", at: target } : { kind: "foot", leg: grab.leg, at: target };
      }
    }
    wakeUp();
  };

  const release = () => {
    if (keyFoot === null) grab = null;
    stageEl.classList.remove("wk-grabbing");
  };

  const onPointerUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (d.kind === "grab") {
      release();
      return;
    }
    // A click, not a drag: walk there (shift adds a point to the path).
    if (d.moved < 6 && performance.now() - d.t < 450 && e.type === "pointerup") {
      const p = local(e);
      const at = groundUnder(terrain, pointerRay(camera, p.ndcX, p.ndcY));
      if (at) {
        const m = terrain.size / 2 - 3;
        const point = v3(clamp(at.x, -m, m), at.y, clamp(at.z, -m, m));
        if (e.shiftKey) sim.steering.append(point);
        else sim.steering.follow([point]);
        if (paused && !opts.reduced) setPaused(false);
        wakeUp();
      }
    }
  };

  const onWheel = (e: WheelEvent) => {
    // A plain wheel scrolls the page; a pinch on a trackpad (or ctrl/⌘ + wheel) zooms.
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    rig.zoom(Math.exp(e.deltaY * 0.01), performance.now() / 1000);
    wakeUp();
  };

  const onLost = (event: Event) => {
    event.preventDefault();
    loop?.dispose();
    callbacks.onLost();
  };

  // ---- the loop ----
  let last = 0;
  let time = 0;
  let lastStats = 0;
  let lastChart = 0;
  let slowSince = 0;
  let startedAt = Infinity;
  const loopFrame = (now: number) => {
    if (gl.isContextLost()) return false;
    if (pacer.behind()) return true;
    const gap = !last || now - last > 250;
    if (gap) meter.pause();
    const dt = gap ? 1 / 60 : (now - last) / 1000;
    last = now;
    if (grab?.kind === "body" && bumpUntil && now > bumpUntil) {
      bumpUntil = 0;
      grab = null;
    }
    const running = !paused && !building;
    if (running) {
      time += dt;
      sim.advance(dt, input(), record);
    }
    rig.update(dt, now / 1000, sim.walker.body.pos, sim.walker.body.yaw);
    const moving = rig.isMoving();
    if (running || dirty || moving) {
      draw();
      dirty = false;
    }
    if (flags.chart && now - lastChart > 33) {
      lastChart = now;
      const c = opts.chart();
      if (c) drawGaitChart(c, history, chartNames(), c.clientWidth < 320 ? 3 : 4);
    }
    if (now - lastStats > 250) {
      lastStats = now;
      publish();
      governor(now);
    }
    return running || moving;
  };

  function draw() {
    const w = sim.walker;
    rig.apply(camera, terrain);
    creature.update(w, time);
    creature.setVisible(!flags.skeleton);
    overlays.update(w, flags, sim.steering.mode === "path" ? sim.steering.path : []);
    stage.followSun(new THREE.Vector3(w.body.pos.x, w.body.pos.y, w.body.pos.z));
    meter.begin(performance.now());
    renderer.render(scene, camera);
    meter.end();
    pacer.fence();
  }

  /** The gait chart's rows: left legs front to back, then right. */
  const chartOrder = () => {
    const legs = sim.walker.legs;
    return [...legs.keys()].sort((a, b) => legs[a].side - legs[b].side || legs[a].pair - legs[b].pair);
  };
  let order = chartOrder();
  const chartNames = () => order.map((i) => sim.walker.legs[i].name);
  function record() {
    const w = sim.walker;
    history.push(
      order.map((i) => w.feet[i].contact),
      order.map((i) => w.feet[i].outOfTurn),
      w.gait.pattern,
    );
  }

  function publish() {
    const w = sim.walker;
    const pr = renderer.getPixelRatio();
    canvas.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
    canvas.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
    canvas.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
    canvas.dataset.scale = pr.toFixed(3);
    canvas.dataset.quality = quality;
    callbacks.onStats({
      frameMs: meter.frameMs,
      cpuMs: meter.cpuMs,
      gpuMs: meter.gpuMs,
      gpu,
      quality,
      width: Math.round(W * pr),
      height: Math.round(H * pr),
      pattern: w.gait.pattern,
      duty: w.gait.duty,
      rate: w.gait.rate,
      speed: Math.hypot(w.body.vel.x, w.body.vel.z),
      topSpeed: w.topSpeed(),
      margin: w.support.margin,
      airborne: w.feet.filter((f) => !f.contact).length,
      limit: w.gait.limit,
      mode: sim.steering.mode,
      paused,
      building,
    });
  }

  /** Auto quality: a step down after two slow seconds in a row; never back up by itself. */
  function governor(now: number) {
    // Not in the first four seconds: loading and the first frames are slow anywhere.
    if (qualityChoice !== "auto" || paused || quality === "low" || now - startedAt < 4000) return;
    const slow = (meter.frameMs !== null && meter.frameMs > 26) || (meter.gpuMs !== null && meter.gpuMs > 14);
    if (!slow) {
      slowSince = 0;
      return;
    }
    if (!slowSince) slowSince = now;
    if (now - slowSince > 2000) {
      quality = quality === "high" ? "medium" : "low";
      slowSince = 0;
      resize();
    }
  }

  function wakeUp() {
    dirty = true;
    loop.wake();
  }

  function setPaused(p: boolean) {
    paused = p;
    meter.pause();
    last = 0;
    wakeUp();
    publish();
  }

  const loop = frameLoop(canvas, loopFrame);
  stageEl.addEventListener("keydown", onKeyDown);
  stageEl.addEventListener("keyup", onKeyUp);
  stageEl.addEventListener("focusout", onBlur);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("webglcontextlost", onLost);
  const observer = new ResizeObserver(resize);
  observer.observe(stageEl);
  resize();

  async function rebuildTerrain(nextSeed: number, roughness: number) {
    building = true;
    publish();
    const next = await buildTerrainAsync(nextSeed, roughness, () => disposedFlag);
    if (!next || disposedFlag) return;
    const b = sim.walker.body;
    const keep = nextSeed === seed ? { x: b.pos.x, z: b.pos.z, yaw: b.yaw } : undefined;
    terrain = next;
    seed = nextSeed;
    scene.remove(land.group);
    land.dispose();
    land = buildLand(terrain);
    scene.add(land.group);
    replaceSim(keep);
    building = false;
    wakeUp();
    publish();
  }

  function replaceSim(start?: { x: number; z: number; yaw: number }) {
    sim = makeSim(start);
    history = new GaitHistory(sim.walker.legs.length);
    order = chartOrder();
    grab = null;
    keyFoot = null;
    if (!start) preWalk();
  }

  let disposedFlag = false;

  return {
    first() {
      startedAt = performance.now();
      preWalk();
      rig.update(1 / 60, 0, sim.walker.body.pos, sim.walker.body.yaw);
      draw();
      publish();
    },
    setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
      settings = { ...settings, [key]: value };
      if (key === "roughness") {
        void rebuildTerrain(seed, value as number);
        return;
      }
      if (key === "pairs") {
        sim.walker.setPairs(value as number);
        history = new GaitHistory(sim.walker.legs.length);
        order = chartOrder();
        grab = null;
        keyFoot = null;
      } else {
        sim.walker.settings = { ...sim.walker.settings, [key]: value };
        if (key === "bodyHeight") sim.walker.settings.bodyHeight = value as number;
      }
      wakeUp();
      publish();
    },
    setFlag(key: keyof Flags, on: boolean) {
      flags[key] = on;
      wakeUp();
    },
    setQuality(q: QualityChoice) {
      qualityChoice = q;
      quality = q === "auto" ? guessQuality(gl) : q;
      resize();
      publish();
    },
    setPaused,
    get paused() {
      return paused;
    },
    reset() {
      replaceSim();
      wakeUp();
      publish();
    },
    newMoor() {
      void rebuildTerrain(seed + 1, settings.roughness);
    },
    wander() {
      sim.steering.wander();
      if (paused && !opts.reduced) setPaused(false);
      wakeUp();
    },
    setStick(s: { x: number; y: number } | null) {
      stick = s;
      if (s && paused && !opts.reduced) setPaused(false);
      wakeUp();
    },
    liftFoot(leg: number | null) {
      if (leg === null) dropFoot();
      else liftFoot(leg);
      wakeUp();
    },
    bump() {
      bump();
      wakeUp();
    },
    zoom(f: number) {
      rig.zoom(f, performance.now() / 1000);
      wakeUp();
    },
    orbit(d: number) {
      rig.orbit(d, 0, performance.now() / 1000);
      wakeUp();
    },
    dispose() {
      disposedFlag = true;
      loop.dispose();
      observer.disconnect();
      stageEl.removeEventListener("keydown", onKeyDown);
      stageEl.removeEventListener("keyup", onKeyUp);
      stageEl.removeEventListener("focusout", onBlur);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onLost);
      stageEl.classList.remove("wk-grabbing");
      scene.remove(land.group, creature.group, overlays.group);
      land.dispose();
      creature.dispose();
      overlays.dispose();
      pacer.dispose();
      meter.dispose();
      stage.dispose();
    },
  };
}

export type WalkerApi = ReturnType<typeof wire>;

// The renderer: three.js scene management around the shaders in this
// folder. It owns the GPU side of a world (textures, bakes, meshes), the
// camera rig and its input, and the frame: select LOD patches and visible
// scatter tiles, re-bake lighting if the ground or sun changed, draw the
// mirrored scene for the sea's reflection, then draw the scene (twice, under
// a scissor, for the before-and-after split). It measures itself (frame,
// CPU and GPU time, triangles, draw calls, instances) and holds a GPU budget
// by changing the render scale. The UI drives it through the returned API.

import * as THREE from "three";
import type { ClimateResult } from "../core/climate";
import { detailAt } from "../core/detail";
import { CELL, type Grid, N, WORLD, sampleBilinear } from "../core/field";
import { Lod, heightBounds, type Bounds } from "../core/lod";
import type { ScatterResult } from "../core/scatter";
import type { WaterResult } from "../core/water";
import { FrameMeter, Governor } from "../../kit/meter";
import { frameLoop, gpuPacer } from "../../kit/webgl";
import { Baker } from "./bake";
import { CameraRig, type Fly, type Mode, type Orbit } from "./camera";
import { DETAIL_AMPLITUDE, LOD_CONFIG, QUALITY, type Quality } from "./config";
import { Scatter } from "./scatter";
import { Sky } from "./sky";
import { TerrainMesh, type SharedUniforms } from "./terrain";
import { type Erosion, biomeBytes, byteTexture, floatTexture, setBytes, setFloat, surfaceBytes } from "./textures";
import { Water } from "./water";

export type Technique = "detail" | "shadows" | "ao" | "aerial" | "reflections" | "wire" | "contours" | "drape" | "split" | "adaptive";
export type Techniques = Record<Technique, boolean>;

export type Readings = {
  frameMs: number | null;
  cpuMs: number | null;
  gpuMs: number | null;
  triangles: number;
  calls: number;
  patches: number;
  instances: number;
  scale: number;
  width: number;
  height: number;
  /** Where the camera is over the map (metres) and which way it faces (radians from north, clockwise). */
  camera: { x: number; z: number; heading: number };
  /** Instances drawn last frame, per kind. */
  drawn: Record<"conifer" | "broadleaf" | "bush" | "rock" | "grass", number>;
};

export type Callbacks = {
  onFirstFrame: () => void;
  onReadings: (r: Readings) => void;
  onLost: () => void;
  onMode: (mode: Mode) => void;
};

export type View = { mode: Mode; orbit: Orbit; fly: Fly };

/** GPU milliseconds a frame may take before the render scale drops. */
const BUDGET_MS = 11;

export function createEngine(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  options: { quality: Quality; reduced: boolean; view: View; sun: [number, number]; antialias: boolean },
  callbacks: Callbacks,
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: options.antialias,
    alpha: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  renderer.info.autoReset = false;
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 1);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  let quality = QUALITY[options.quality];
  let reduced = options.reduced;
  const governor = new Governor(1, 0.5, 1, BUDGET_MS);

  // ---- shared state ----
  const shared: SharedUniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uHaze: { value: 1 },
    uAerial: { value: 1 },
    uExposure: { value: 1.3 },
    uHeightScale: { value: 1 },
    uTime: { value: 0 },
    uClipY: { value: -1e9 },
    uRawOut: { value: 0 },
  };
  const tex = {
    height: floatTexture(N),
    heightPre: floatTexture(N),
    biome: byteTexture(N, 128),
    surface: byteTexture(N, 0),
    map: byteTexture(N, 200),
  };
  const baker = new Baker(renderer, quality.bake, shared);
  const reflection = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });

  const lod = new Lod(LOD_CONFIG);
  const terrain = new TerrainMesh(lod, shared, {
    ...tex,
    normalAO: baker.normalAO.texture,
    normalAOPre: baker.normalAOPre.texture,
    shadow: baker.shadow.texture,
    shadowPre: baker.shadowPre.texture,
  });
  terrain.material.side = THREE.DoubleSide;
  const water = new Water(shared, tex.height, baker.shadow.texture, reflection.texture);
  const sky = new Sky(shared);
  const scatter = new Scatter(shared, {
    height: tex.height,
    shadow: baker.shadow.texture,
    normalAO: baker.normalAO.texture,
    surface: tex.surface,
  });

  const scene = new THREE.Scene();
  scene.add(terrain.group, water.group, sky.mesh, scatter.group);
  const camera = new THREE.PerspectiveCamera(55, 1, 1, 90_000);
  const mirror = new THREE.PerspectiveCamera(55, 1, 1, 90_000);
  mirror.matrixAutoUpdate = false;

  // ---- the ground on the CPU (camera height, grass cut-off) ----
  let heights: Grid = new Float32Array(N * N);
  let heightScale = 1;
  let detailOn = true;
  const ground = (x: number, z: number) => {
    const h = sampleBilinear(heights, N, x / CELL, z / CELL) * heightScale;
    const inside = x >= 0 && z >= 0 && x <= WORLD && z <= WORLD;
    return inside ? h + (detailOn ? detailAt(x, z) : 0) : -320;
  };
  scatter.groundBelow = ground;
  let bounds: Bounds = heightBounds(heights, N, CELL, DETAIL_AMPLITUDE);

  const rig = new CameraRig(camera, ground, options.view.orbit, options.view.fly);
  rig.mode = options.view.mode;

  // ---- what to show ----
  const techniques: Techniques = {
    detail: true,
    shadows: true,
    ao: true,
    aerial: true,
    reflections: quality.reflections,
    wire: false,
    contours: false,
    drape: false,
    split: false,
    adaptive: true,
  };
  let stage = 6;
  let split = 0.5;
  let hasPre = false;
  let groundDirty = true;
  let shadowDirty = true;
  let preDirty = false;
  let grow = 1;
  let growing = false;
  let first = true;
  let waterNow: WaterResult | null = null;
  let afterFrame: (() => void) | null = null;
  let started = false;
  let loop: ReturnType<typeof frameLoop> | null = null;
  let scatterDensity: Grid | null = null;
  let erosionNow: Erosion = null;
  const writeSurface = () => setBytes(tex.surface, surfaceBytes(waterNow, scatterDensity, erosionNow, N));

  const applyStage = () => {
    terrain.uniforms.uStage.value = stage;
    water.seaVisible = stage >= 1;
    scatter.group.visible = stage >= 6;
  };

  const setSun = (azimuth: number, elevation: number) => {
    const a = (azimuth * Math.PI) / 180;
    const e = (elevation * Math.PI) / 180;
    shared.uSunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
    shadowDirty = true;
    preDirty = hasPre;
    wake();
  };
  setSun(options.sun[0], options.sun[1]);

  // ---- sizing ----
  let width = 0;
  let height = 0;
  const resize = () => {
    const box = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width));
    const h = Math.max(1, Math.round(box.height));
    const ratio = Math.min(window.devicePixelRatio || 1, quality.pixelRatio) * (techniques.adaptive ? governor.scale : 1);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    width = w;
    height = h;
    camera.aspect = w / h;
    // Keep the vertical field of view, but widen it on a tall screen so the island still fits.
    camera.fov = w / h < 0.8 ? 68 : 55;
    camera.updateProjectionMatrix();
    reflection.setSize(Math.max(4, Math.round((w * ratio) / 2)), Math.max(4, Math.round((h * ratio) / 2)));
    wake();
  };

  // ---- input ----
  const keys = new Set<string>();
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let interacted = false;
  const onPointerDown = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
    host.classList.add("dragging");
    interacted = true;
    wake();
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 1) {
      const k = rig.mode === "table" ? 0.005 : 0.003;
      rig.turn(-dx * k, (rig.mode === "table" ? -dy : -dy) * k);
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) rig.zoom(rig.mode === "table" ? -Math.log(d / pinch) : (d - pinch) * 0.01);
      pinch = d;
    }
    wake();
  };
  const onPointerUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    pinch = 0;
    if (!pointers.size) host.classList.remove("dragging");
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    rig.zoom(rig.mode === "table" ? d * 0.0012 : -d * 0.004);
    interacted = true;
    wake();
  };
  const MOVE_KEYS = new Set(["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift", "+", "=", "-"]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (!MOVE_KEYS.has(k)) return;
    e.preventDefault();
    keys.add(k);
    interacted = true;
    wake();
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const onBlur = () => keys.clear();

  const applyKeys = (dt: number) => {
    if (!keys.size) return false;
    const fast = keys.has("shift") ? 4 : 1;
    const has = (...k: string[]) => k.some((x) => keys.has(x));
    const turn = 1.4 * dt;
    if (rig.mode === "world") {
      const v = new THREE.Vector3();
      const speed = rig.speed * fast * dt * Math.max(1, (camera.position.y - Math.max(0, ground(camera.position.x, camera.position.z))) / 200);
      if (has("w")) v.z -= speed;
      if (has("s")) v.z += speed;
      if (has("a")) v.x -= speed;
      if (has("d")) v.x += speed;
      rig.move(v);
      if (has("e")) rig.rise(speed);
      if (has("q")) rig.rise(-speed);
      if (has("arrowleft")) rig.turn(turn, 0);
      if (has("arrowright")) rig.turn(-turn, 0);
      if (has("arrowup")) rig.turn(0, turn * 0.6);
      if (has("arrowdown")) rig.turn(0, -turn * 0.6);
    } else {
      if (has("a", "arrowleft")) rig.turn(turn, 0);
      if (has("d", "arrowright")) rig.turn(-turn, 0);
      if (has("w", "arrowup")) rig.move(new THREE.Vector3(0, 0, -600 * dt * fast));
      if (has("s", "arrowdown")) rig.move(new THREE.Vector3(0, 0, 600 * dt * fast));
      if (has("e", "+", "=")) rig.zoom(-1.2 * dt);
      if (has("q", "-")) rig.zoom(1.2 * dt);
    }
    return true;
  };

  // ---- the frame ----
  const frustum = new THREE.Frustum();
  const projView = new THREE.Matrix4();
  const R = new THREE.Matrix4().makeScale(1, -1, 1);
  let last = 0;
  let lastReadings = 0;

  const drawScene = (cam: THREE.Camera) => {
    sky.update(cam);
    renderer.render(scene, cam);
  };

  const frame = (now: number): boolean => {
    if (gl.isContextLost()) return false;
    if (pacer.behind()) return true;
    const gap = !last || now - last > 250;
    if (gap) meter.pause();
    const dt = gap ? 1 / 60 : Math.min(0.1, (now - last) / 1000);
    last = now;
    meter.begin(now);
    renderer.info.reset();

    if (!reduced) shared.uTime.value += dt;
    const keyed = applyKeys(dt);
    rig.update(dt);
    if (growing) {
      grow = Math.min(1, grow + dt / 1.4);
      scatter.uniforms.uGrow.value = reduced ? 1 : grow * grow * (3 - 2 * grow);
      if (grow >= 1) growing = false;
    }

    projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projView);
    terrain.update(camera, bounds, frustum);
    if (stage >= 6) scatter.update(camera, frustum, quality.scatterDistance, WORLD);

    // Bakes, at most one of each a frame.
    if (groundDirty) {
      baker.bakeGround(tex.height);
      groundDirty = false;
      shadowDirty = true;
    }
    if (shadowDirty) {
      baker.bakeShadow(tex.height);
      shadowDirty = false;
    }
    if (preDirty && hasPre) {
      baker.bakeGround(tex.heightPre, true);
      baker.bakeShadow(tex.heightPre, true);
      preDirty = false;
    }

    // The sea's mirror image: the scene reflected in y = 0, clipped at the water.
    const reflect = techniques.reflections && stage >= 1 && camera.position.y > 0.5 && !techniques.split;
    water.uniforms.uReflect.value = reflect ? 1 : 0;
    if (reflect) {
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      mirror.matrixWorld.multiplyMatrices(R, camera.matrixWorld);
      mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
      water.group.visible = false;
      const trees = scatter.group.visible;
      scatter.group.visible = false; // the mirror shows ground and sky only
      shared.uClipY.value = 0;
      shared.uRawOut.value = 1;
      renderer.setRenderTarget(reflection);
      drawScene(mirror);
      renderer.setRenderTarget(null);
      shared.uClipY.value = -1e9;
      shared.uRawOut.value = 0;
      water.group.visible = true;
      scatter.group.visible = trees;
    }

    if (techniques.split && hasPre) {
      const cut = Math.round(width * split);
      renderer.setScissorTest(true);
      // Left: the ground before erosion (stage 2), bare.
      renderer.setScissor(0, 0, cut, height);
      renderer.setViewport(0, 0, width, height);
      terrain.uniforms.uUsePre.value = 1;
      const scatterShown = scatter.group.visible;
      scatter.group.visible = false;
      water.setLakesVisible(false);
      drawScene(camera);
      terrain.uniforms.uUsePre.value = 0;
      scatter.group.visible = scatterShown;
      water.setLakesVisible(stage >= 4);
      renderer.setScissor(cut, 0, width - cut, height);
      drawScene(camera);
      renderer.setScissorTest(false);
    } else drawScene(camera);

    meter.end();
    pacer.fence();
    if (first) {
      first = false;
      callbacks.onFirstFrame();
    }
    if (afterFrame) {
      const cb = afterFrame;
      afterFrame = null;
      cb();
    }
    if (techniques.adaptive && !reduced && governor.update(meter)) resize();
    if (now - lastReadings > 250) {
      lastReadings = now;
      const r: Readings = {
        frameMs: meter.frameMs,
        cpuMs: meter.cpuMs,
        gpuMs: meter.gpuMs,
        triangles: renderer.info.render.triangles,
        calls: renderer.info.render.calls,
        patches: terrain.patches.length,
        instances: stage >= 6 ? scatter.instances : 0,
        scale: techniques.adaptive ? governor.scale : 1,
        width: canvas.width,
        height: canvas.height,
        camera: {
          x: camera.position.x,
          z: camera.position.z,
          heading: (() => {
            const d = new THREE.Vector3();
            camera.getWorldDirection(d);
            return Math.atan2(d.x, -d.z);
          })(),
        },
        drawn: { ...scatter.drawn },
      };
      canvas.dataset.frameMs = r.frameMs?.toFixed(2) ?? "";
      canvas.dataset.cpuMs = r.cpuMs?.toFixed(3) ?? "";
      canvas.dataset.gpuMs = r.gpuMs?.toFixed(3) ?? "";
      canvas.dataset.scale = r.scale.toFixed(3);
      callbacks.onReadings(r);
    }
    // Keep going while anything moves; with reduced motion, only while input or a transition runs.
    return !reduced || keyed || rig.moving || growing || pointers.size > 0;
  };

  // Compile every program off the main thread's critical path first (where
  // the browser can: KHR_parallel_shader_compile), then start drawing.
  loop = frameLoop(canvas, (now) => (started ? frame(now) : true));
  renderer.compileAsync(scene, camera).then(
    () => {
      started = true;
      wake();
    },
    () => {
      started = true;
      wake();
    },
  );
  function wake() {
    loop?.wake();
  }

  const onLost = (event: Event) => {
    event.preventDefault();
    loop?.dispose();
    callbacks.onLost();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  host.addEventListener("keydown", onKeyDown);
  host.addEventListener("keyup", onKeyUp);
  host.addEventListener("focusout", onBlur);
  canvas.addEventListener("webglcontextlost", onLost);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  applyStage();

  return {
    /** The heightfield to draw; `scale` turns stage 1's unitless fractal into metres. */
    setHeight(h: Grid, scale = 1) {
      heights = h;
      heightScale = scale;
      shared.uHeightScale.value = scale;
      setFloat(tex.height, h);
      const scaled = scale === 1 ? h : h.map((v) => v * scale);
      bounds = heightBounds(scaled, N, CELL, DETAIL_AMPLITUDE);
      groundDirty = true;
      wake();
    },
    /** The ground before erosion, for the split view. */
    setPre(h: Grid | null) {
      hasPre = !!h;
      if (h) setFloat(tex.heightPre, h);
      preDirty = !!h;
      wake();
    },
    setWater(w: WaterResult | null) {
      water.setLakes(w?.level ?? null, w?.lake ?? null, N);
      water.setLakesVisible(stage >= 4);
      waterNow = w;
      writeSurface();
      wake();
    },
    /** Where erosion cut and where it laid down (the ground's colour shows both). */
    setErosion(e: Erosion) {
      erosionNow = e;
      writeSurface();
      wake();
    },
    setClimate(c: ClimateResult | null) {
      if (c) setBytes(tex.biome, biomeBytes(c, N));
      wake();
    },
    setScatter(s: ScatterResult | null, h: Grid, animate: boolean) {
      scatter.set(s, h, N);
      scatterDensity = s?.grassDensity ?? null;
      writeSurface();
      grow = animate && !reduced ? 0 : 1;
      growing = animate && !reduced;
      scatter.uniforms.uGrow.value = growing ? 0 : 1;
      wake();
    },
    setStage(k: number) {
      stage = k;
      applyStage();
      water.setLakesVisible(stage >= 4);
      wake();
    },
    setMap(image: Uint8ClampedArray | null) {
      if (image) setBytes(tex.map, image);
      wake();
    },
    setSun,
    setHaze(v: number) {
      shared.uHaze.value = v;
      wake();
    },
    setTechnique(key: Technique, on: boolean) {
      techniques[key] = on;
      if (key === "detail") {
        detailOn = on;
        terrain.uniforms.uDetail.value = on ? 1 : 0;
        scatter.uniforms.uDetail.value = on ? 1 : 0;
      }
      if (key === "shadows") {
        terrain.uniforms.uShadowOn.value = on ? 1 : 0;
        scatter.uniforms.uShadowOn.value = on ? 1 : 0;
      }
      if (key === "ao") {
        terrain.uniforms.uAOOn.value = on ? 1 : 0;
        scatter.uniforms.uAOOn.value = on ? 1 : 0;
      }
      if (key === "aerial") shared.uAerial.value = on ? 1 : 0;
      if (key === "wire") terrain.uniforms.uWire.value = on ? 1 : 0;
      if (key === "contours") terrain.uniforms.uContours.value = on ? 1 : 0;
      if (key === "drape") terrain.uniforms.uDrape.value = on ? 1 : 0;
      if (key === "adaptive") {
        if (!on) governor.scale = 1;
        resize();
      }
      wake();
    },
    setSplit(fraction: number) {
      split = Math.min(0.95, Math.max(0.05, fraction));
      wake();
    },
    setQuality(q: Quality) {
      quality = QUALITY[q];
      scatter.grassTiles = quality.grassTiles;
      governor.scale = 1;
      resize();
    },
    setMode(mode: Mode, animate: boolean) {
      rig.setMode(mode, animate && !reduced);
      callbacks.onMode(mode);
      wake();
    },
    get mode() {
      return rig.mode;
    },
    view(): View {
      return { mode: rig.mode, orbit: structuredClone(rig.orbit), fly: structuredClone(rig.fly) };
    },
    setView(v: View) {
      rig.orbit = { ...v.orbit, target: v.orbit.target.clone() };
      rig.fly = { ...v.fly, position: v.fly.position.clone() };
      rig.mode = v.mode;
      callbacks.onMode(v.mode);
      wake();
    },
    get interacted() {
      return interacted;
    },
    setReduced(on: boolean) {
      reduced = on;
      wake();
    },
    wake,
    /** Calls back once the next frame has been drawn. */
    afterFrame(cb: () => void) {
      afterFrame = cb;
      wake();
    },
    dispose() {
      loop?.dispose();
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      host.removeEventListener("keydown", onKeyDown);
      host.removeEventListener("keyup", onKeyUp);
      host.removeEventListener("focusout", onBlur);
      canvas.removeEventListener("webglcontextlost", onLost);
      pacer.dispose();
      meter.dispose();
      terrain.dispose();
      water.dispose();
      sky.dispose();
      scatter.dispose();
      baker.dispose();
      reflection.dispose();
      for (const t of Object.values(tex)) t.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;

// The live toy's engine: it starts the solver's worker and the renderer, keeps
// the clock, and turns pointer and keys into what the solver understands.
//
// The clock: the page asks the worker for whole steps of 1/60 s, as many as
// real time has gone by (at most three at once; if the solver cannot keep up,
// the simulation runs slower than real time rather than falling apart). Each
// answer carries the positions before and after its last step, and each frame
// draws the moment one step behind real time, interpolated between them, so
// the motion is smooth at any refresh rate.

import * as THREE from "three";
import { FrameMeter, Governor, gpuName } from "../kit/meter";
import { frameLoop, gpuPacer } from "../kit/webgl";
import type { FromWorker, Stats, Topology, ToWorker } from "./sim/protocol";
import type { SceneId, SceneInfo } from "./sim/scenes";
import type { Params } from "./sim/solver";
import type { Vec3 } from "./sim/colliders";
import { createMaterials } from "./render/fabric";
import { BodyMesh, Markers, ShapeMeshes } from "./render/bodies";
import { GrabLine, StrainLines } from "./render/overlays";
import { particlesNearStroke, pickTriangle } from "./render/pick";
import { QUALITY, createStage, type Quality } from "./render/stage";

export type Tool = "grab" | "pin" | "cut" | "throw";
export type Views = { strain: boolean; shapes: boolean; shadows: boolean };

export type Readout = {
  frameMs: number | null;
  cpuMs: number | null;
  gpuMs: number | null;
  stats: Stats | null;
  /** Simulated seconds per real second. */
  speed: number;
  /** Kinetic plus gravitational energy, kinetic alone, and elastic, J, a sample every quarter second. */
  energy: { total: number[]; kinetic: number[]; elastic: number[] };
  pixelRatio: number;
  width: number;
  height: number;
  gpu: string;
  paused: boolean;
};

type Callbacks = {
  onReady: (info: SceneInfo, params: Params) => void;
  onFirstFrame: () => void;
  onReadout: (r: Readout) => void;
  onParams: (p: Params) => void;
  onTool: (t: Tool) => void;
  onError: (e: Error) => void;
};

const H = 1 / 60;
const MAX_STEPS = 3;

export function createEngine(canvas: HTMLCanvasElement, host: HTMLElement, reticle: HTMLElement, options: { quality: Quality; reduced: boolean; scene: SceneId } & Callbacks) {
  let quality = options.quality;
  const stage = createStage(canvas, quality);
  const { renderer, scene, camera } = stage;
  const materials = createMaterials();
  materials.setAnisotropy(renderer.capabilities.getMaxAnisotropy());
  const bodies = new BodyMesh(materials);
  const shapes = new ShapeMeshes();
  const markers = new Markers();
  const strain = new StrainLines();
  const grabLine = new GrabLine();
  shapes.wire.visible = false;
  scene.add(bodies.mesh, shapes.group, shapes.wire, markers.balls, markers.pins, strain.lines, grabLine.line, grabLine.target);

  const gl = renderer.getContext() as WebGL2RenderingContext;
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  const governor = new Governor(1, 0.5, 1, 10);
  const gpu = gpuName(gl);

  const worker = new Worker(new URL("./sim/sim.worker.ts", import.meta.url), { type: "module" });
  const send = (m: ToWorker) => worker.postMessage(m);

  // --- State from the worker ---------------------------------------------
  let topology: Topology | null = null;
  let prev: Float32Array = new Float32Array(0);
  let curr: Float32Array = new Float32Array(0);
  let drawn: Float32Array = new Float32Array(0);
  let pins: Uint32Array = new Uint32Array(0);
  let ballsPrev: Float32Array = new Float32Array(0);
  let balls: Float32Array = new Float32Array(0);
  let stats: Stats | null = null;
  let stateTime = 0;
  let params: Params | null = null;
  let views: Views = { strain: false, shapes: false, shadows: true };
  let tool: Tool = "grab";
  let res = QUALITY[quality].res;
  let sceneId = options.scene;
  let firstFrame = false;
  let compiled = false;
  let compiling = false;
  let dirty = true;

  // --- The clock ---------------------------------------------------------
  let wall = 0;
  let requested = 0;
  let busy = false;
  let paused = options.reduced;
  let last = 0;
  const speedWindow: { wall: number; sim: number }[] = [];
  let speed = 1;

  let resync = false;
  /** Builds scene `id`: with the quality's substeps, or with every current setting kept (a new mesh resolution). */
  const init = (id: SceneId, preroll: boolean, keep?: Params) => {
    sceneId = id;
    busy = true;
    topology = null;
    resync = true;
    send({ t: "init", scene: id, res, params: keep ?? { substeps: QUALITY[quality].substeps }, preroll });
  };

  worker.onmessage = (event: MessageEvent<FromWorker>) => {
    const m = event.data;
    if (m.t === "error") {
      options.onError(new Error(m.message));
      return;
    }
    if (m.t === "ready") {

      params = m.params;
      stage.setScene(m.info);
      shapes.set(m.shapes);
      options.onReady(m.info, m.params);
      return;
    }
    if (m.t === "topology") {
      topology = m;
      bodies.setTopology(m, views.strain);
      strain.setTopology(m);
      if (drawn.length < m.particles * 3) drawn = new Float32Array(m.particles * 3 * 1.25);
      dirty = true;
      return;
    }
    prev = m.prev;
    curr = m.curr;
    pins = m.pins;
    ballsPrev = m.ballsPrev;
    balls = m.balls;
    stats = m.stats;
    stateTime = m.time;
    if (resync) {
      // A new scene starts the clock at its own time (after its run-on).
      wall = requested = stateTime;
      speedWindow.length = 0;
      resync = false;
    }
    if (drawn.length < curr.length) drawn = new Float32Array(curr.length * 1.25);
    busy = false;
    dirty = true;
    loop.wake();
  };
  worker.onerror = (e) => options.onError(new Error(e.message || "The solver's worker failed"));

  // --- Sizing ------------------------------------------------------------
  let width = 1;
  let height = 1;
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, QUALITY[quality].pixelRatio) * governor.scale;
  const resize = () => {
    const box = host.getBoundingClientRect();
    width = Math.max(1, Math.round(box.width));
    height = Math.max(1, Math.round(box.height));
    stage.resize(width, height, pixelRatio());
    dirty = true;
    loop.wake();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  // --- Drawing -----------------------------------------------------------
  const heldFrom = new THREE.Vector3();
  const heldTo = new THREE.Vector3();
  let grabbing: { tri: number; bary: [number, number, number]; plane: THREE.Plane; target: THREE.Vector3 } | null = null;

  const interpolate = (alpha: number) => {
    const n = curr.length;
    if (prev.length !== n) {
      drawn.set(curr);
      return;
    }
    for (let i = 0; i < n; i++) drawn[i] = prev[i] + (curr[i] - prev[i]) * alpha;
  };

  let readoutAt = 0;
  const energy = { total: [] as number[], kinetic: [] as number[], elastic: [] as number[] };

  const frame = (now: number) => {
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    if (!paused) wall += dt;
    // Ask for the steps that real time has run past.
    if (!busy && topology && !paused) {
      let n = Math.floor((wall - requested) / H + 1e-9);
      if (n > MAX_STEPS) {
        requested = wall - MAX_STEPS * H;
        n = MAX_STEPS;
      }
      if (n > 0) {
        requested += n * H;
        busy = true;
        send({ t: "step", n, h: H, target: grabbing ? (grabbing.target.toArray() as Vec3) : null });
      }
    }
    speedWindow.push({ wall, sim: stateTime });
    while (speedWindow.length > 2 && speedWindow[speedWindow.length - 1].wall - speedWindow[0].wall > 1) speedWindow.shift();
    const first = speedWindow[0], latest = speedWindow[speedWindow.length - 1];
    if (latest.wall - first.wall > 0.5) speed = Math.max(0, (latest.sim - first.sim) / (latest.wall - first.wall));

    if (!topology || !curr.length) return true;
    // Compile the shaders where the browser can do it off the main thread
    // (KHR_parallel_shader_compile) before the first frame, so the page never stalls.
    if (!compiled) {
      if (!compiling) {
        compiling = true;
        bodies.update(curr);
        renderer.compileAsync(scene, camera).then(
          () => {
            compiled = true;
            loop.wake();
          },
          () => (compiled = true),
        );
      }
      return true;
    }
    if (pacer.behind()) return true;
    if (!dirty && paused) {
      meter.pause();
      return grabbing !== null;
    }
    meter.begin(now);
    const alpha = paused ? 1 : Math.max(0, Math.min(1, (wall - stateTime) / H));
    interpolate(alpha);
    bodies.update(drawn);
    strain.update(drawn, params?.tearStrain ?? 0.5);
    markers.setBalls(ballsPrev, balls, alpha);
    markers.setPins(pins, drawn, tool === "pin");
    if (grabbing) {
      const t = topology.indices;
      heldFrom.set(0, 0, 0);
      for (let c = 0; c < 3; c++) {
        const k = t[grabbing.tri * 3 + c] * 3;
        heldFrom.x += grabbing.bary[c] * drawn[k];
        heldFrom.y += grabbing.bary[c] * drawn[k + 1];
        heldFrom.z += grabbing.bary[c] * drawn[k + 2];
      }
      heldTo.copy(grabbing.target);
      grabLine.show(heldFrom, heldTo);
    } else grabLine.hide();
    renderer.render(scene, camera);
    meter.end();
    pacer.fence();
    dirty = false;
    if (!firstFrame) {
      firstFrame = true;
      options.onFirstFrame();
    }
    if (governor.update(meter)) resize();
    if (now - readoutAt > 250) {
      readoutAt = now;
      if (stats && !paused) {
        energy.total.push(stats.kinetic + stats.potential);
        energy.kinetic.push(stats.kinetic);
        energy.elastic.push(stats.elastic);
        for (const k of ["total", "kinetic", "elastic"] as const) if (energy[k].length > 120) energy[k].shift();
      }
      host.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
      host.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
      host.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
      host.dataset.solverMs = stats?.solverMs.toFixed(2) ?? "";
      host.dataset.scale = governor.scale.toFixed(2);
      options.onReadout({
        frameMs: meter.frameMs,
        cpuMs: meter.cpuMs,
        gpuMs: meter.gpuMs,
        stats,
        speed,
        energy,
        pixelRatio: pixelRatio(),
        width: Math.round(width * pixelRatio()),
        height: Math.round(height * pixelRatio()),
        gpu,
        paused,
      });
    }
    return true;
  };
  const loop = frameLoop(canvas, frame);

  // --- Pointer and keys --------------------------------------------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const rayAt = (x: number, y: number) => {
    ndc.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray;
  };
  const local = (e: { clientX: number; clientY: number }) => {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top] as const;
  };
  const viewNormal = () => camera.getWorldDirection(new THREE.Vector3());

  const startGrab = (x: number, y: number): boolean => {
    if (!topology) return false;
    const hit = pickTriangle(rayAt(x, y), drawn, topology.indices);
    if (!hit) return false;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(viewNormal(), hit.point);
    grabbing = { tri: hit.tri, bary: hit.bary, plane, target: hit.point.clone() };
    send({ t: "grab", tri: hit.tri, bary: hit.bary, target: hit.point.toArray() as Vec3 });
    return true;
  };
  const moveGrab = (x: number, y: number) => {
    if (!grabbing) return;
    const p = rayAt(x, y).intersectPlane(grabbing.plane, new THREE.Vector3());
    if (p) {
      p.y = Math.max(p.y, 0.02);
      grabbing.target.copy(p);
    }
    dirty = true;
    loop.wake();
  };
  const pushGrab = (metres: number) => {
    if (!grabbing) return;
    const n = viewNormal();
    grabbing.plane.translate(n.clone().multiplyScalar(-metres));
    grabbing.target.addScaledVector(n, metres);
  };
  const release = () => {
    if (!grabbing) return;
    grabbing = null;
    send({ t: "release" });
    dirty = true;
  };

  const togglePin = (x: number, y: number) => {
    if (!topology) return;
    const hit = pickTriangle(rayAt(x, y), drawn, topology.indices);
    if (!hit) return;
    const corner = hit.bary.indexOf(Math.max(...hit.bary));
    send({ t: "pin", particle: topology.indices[hit.tri * 3 + corner] });
  };

  const throwAt = (x: number, y: number) => {
    const r = rayAt(x, y);
    const hit = topology ? pickTriangle(r, drawn, topology.indices) : null;
    const target = hit ? hit.point : r.at(3, new THREE.Vector3());
    const from = camera.position.clone().add(new THREE.Vector3(0, -0.25, 0)).addScaledVector(r.direction, 0.4);
    const d = target.clone().sub(from);
    const T = d.length() / 8;
    const v = d.divideScalar(T).add(new THREE.Vector3(0, 0.5 * 9.81 * T, 0));
    send({ t: "throw", from: from.toArray() as Vec3, velocity: v.toArray() as Vec3 });
  };

  // Cutting: each stretch of the stroke splits the particles near it across
  // the plane through the eye and the stroke.
  let cutFrom: [number, number] | null = null;
  const cutTo = (x: number, y: number) => {
    if (!cutFrom || !topology) return;
    const [ax, ay] = cutFrom;
    if (Math.hypot(x - ax, y - ay) < 3) return;
    const hit = pickTriangle(rayAt(x, y), drawn, topology.indices) ?? pickTriangle(rayAt(ax, ay), drawn, topology.indices);
    if (hit) {
      // Pixels per metre at the cloth's depth, and the rest spacing, set the reach.
      const spacing = topology.rest.length ? topology.rest[0] : 0.03;
      const perMetre = height / 2 / Math.tan((camera.fov * Math.PI) / 360) / hit.distance;
      const radius = Math.max(3, 0.8 * spacing * perMetre);
      const list = particlesNearStroke(drawn, topology.particles, camera, width, height, ax, ay, x, y, radius);
      const eye = camera.position;
      const p1 = rayAt(ax, ay).at(hit.distance, new THREE.Vector3()).sub(eye);
      const p2 = rayAt(x, y).at(hit.distance, new THREE.Vector3()).sub(eye);
      const normal = p1.cross(p2).normalize();
      if (list.length && normal.lengthSq() > 0) send({ t: "cut", particles: Int32Array.from(list), normal: normal.toArray() as Vec3, point: eye.toArray() as Vec3 });
    }
    cutFrom = [x, y];
  };

  // Wind by dragging the empty air: the drag's direction on screen, laid on the ground, and its length.
  let windFrom: [number, number] | null = null;
  const windTo = (x: number, y: number) => {
    if (!windFrom || !params) return;
    const dx = x - windFrom[0], dy = y - windFrom[1];
    const len = Math.hypot(dx, dy);
    if (len < 6) return;
    const fwd = viewNormal().setY(0).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const dir = right.multiplyScalar(dx).addScaledVector(fwd, -dy);
    const wind = { ...params.wind, azimuth: Math.atan2(dir.z, dir.x), speed: Math.min(12, len / 40) };
    setParams({ wind });
  };

  let pointer: number | null = null;
  const onDown = (e: PointerEvent) => {
    if (pointer !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
    const [x, y] = local(e);
    reticle.hidden = true;
    pointer = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    if (tool === "grab") {
      if (!startGrab(x, y)) windFrom = [x, y];
    } else if (tool === "pin") togglePin(x, y);
    else if (tool === "throw") throwAt(x, y);
    else cutFrom = [x, y];
    canvas.dataset.dragging = grabbing ? "grab" : windFrom ? "wind" : "";
    loop.wake();
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    const [x, y] = local(e);
    if (grabbing) moveGrab(x, y);
    else if (windFrom) windTo(x, y);
    else if (cutFrom) cutTo(x, y);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    release();
    windFrom = null;
    cutFrom = null;
    canvas.dataset.dragging = "";
  };
  const onWheel = (e: WheelEvent) => {
    if (!grabbing) return;
    e.preventDefault();
    pushGrab(Math.sign(e.deltaY) * -0.04);
  };

  // Keys: a reticle stands in for the pointer.
  let rx = 0.5, ry = 0.45;
  let keyGrab = false;
  let keyCut = false;
  const placeReticle = () => {
    reticle.hidden = false;
    reticle.style.transform = `translate(${rx * width}px, ${ry * height}px)`;
    reticle.dataset.tool = tool;
    reticle.dataset.active = keyGrab || keyCut ? "true" : "false";
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.06 : 0.015;
    const x = () => rx * width, y = () => ry * height;
    const toolKeys: Record<string, Tool> = { g: "grab", p: "pin", x: "cut", t: "throw" };
    const k = e.key.toLowerCase();
    if (toolKeys[k] && !e.metaKey && !e.ctrlKey) {
      setTool(toolKeys[k]);
      options.onTool(toolKeys[k]);
      placeReticle();
      return;
    }
    let handled = true;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown": {
        rx = Math.min(0.98, Math.max(0.02, rx + (e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0)));
        ry = Math.min(0.98, Math.max(0.02, ry + (e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0)));
        if (keyGrab) moveGrab(x(), y());
        if (keyCut) cutTo(x(), y());
        break;
      }
      case " ":
      case "Enter":
        if (tool === "grab") {
          if (keyGrab) {
            release();
            keyGrab = false;
          } else keyGrab = startGrab(x(), y());
        } else if (tool === "pin") togglePin(x(), y());
        else if (tool === "throw") throwAt(x(), y());
        else {
          keyCut = !keyCut;
          cutFrom = keyCut ? [x(), y()] : null;
        }
        break;
      case "PageUp":
      case "]":
        pushGrab(-0.05);
        break;
      case "PageDown":
      case "[":
        pushGrab(0.05);
        break;
      case "Escape":
        release();
        keyGrab = keyCut = false;
        cutFrom = null;
        break;
      default:
        handled = false;
    }
    if (handled) {
      e.preventDefault();
      placeReticle();
      loop.wake();
    }
  };
  const onFocus = () => {
    if (canvas.matches(":focus-visible")) placeReticle();
  };
  const onBlur = () => {
    reticle.hidden = true;
    if (keyGrab) release();
    keyGrab = keyCut = false;
    cutFrom = null;
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKey);
  canvas.addEventListener("focus", onFocus);
  canvas.addEventListener("blur", onBlur);
  const onLost = (e: Event) => {
    e.preventDefault();
    options.onError(new Error("WebGL context lost"));
  };
  canvas.addEventListener("webglcontextlost", onLost);

  // --- What the panel changes -------------------------------------------
  const setParams = (patch: Partial<Params>) => {
    if (!params) return;
    params = { ...params, ...patch };
    send({ t: "params", params });
    options.onParams(params);
  };
  const setTool = (t: Tool) => {
    tool = t;
    release();
    keyGrab = keyCut = false;
    cutFrom = null;
    canvas.dataset.tool = t;
  };

  resize();
  init(sceneId, true);

  return {
    setScene(id: SceneId) {
      release();
      init(id, true);
    },
    reset() {
      release();
      init(sceneId, false);
    },
    setParams,
    setRes(n: number) {
      res = n;
      release();
      init(sceneId, false, params ?? undefined);
    },
    setTool,
    setViews(next: Views) {
      views = next;
      strain.lines.visible = next.strain;
      bodies.setPlain(next.strain);
      shapes.wire.visible = next.shapes;
      stage.setShadows(next.shadows);
      dirty = true;
      loop.wake();
    },
    setPaused(next: boolean) {
      paused = next;
      requested = wall;
      dirty = true;
      loop.wake();
    },
    setYaw(value: number) {
      stage.setYaw(value);
      dirty = true;
      loop.wake();
    },
    setQuality(next: Quality) {
      quality = next;
      res = QUALITY[next].res;
      governor.scale = 1;
      resize();
      init(sceneId, false);
    },
    get res() {
      return res;
    },
    dispose() {
      loop.dispose();
      observer.disconnect();
      worker.terminate();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKey);
      canvas.removeEventListener("focus", onFocus);
      canvas.removeEventListener("blur", onBlur);
      canvas.removeEventListener("webglcontextlost", onLost);
      meter.dispose();
      pacer.dispose();
      bodies.dispose();
      shapes.dispose();
      markers.dispose();
      strain.dispose();
      grabLine.dispose();
      materials.dispose();
      stage.dispose();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;

/** A first guess at the device's power: phones and software renderers start low. */
export function guessQuality(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.screen.width, window.screen.height) < 560;
  if (coarse && small) return "low";
  if ((navigator.hardwareConcurrency ?? 4) <= 4) return "medium";
  return "high";
}

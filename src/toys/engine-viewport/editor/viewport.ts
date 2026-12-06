// The live viewport: the GL context and renderer, the frame loop, and the
// pointer, wheel, touch and keyboard input over the canvas. Each frame it
// compares what the editor holds with what the GPU has: a new structure is
// compiled (in the background, the old shader drawing meanwhile), new values
// are packed into the uniform block, and any change to the view, the scene or
// the settings starts the accumulation again. When nothing moves and the
// accumulation has finished, the loop stops until the next change.

import { frameLoop, getGL2, gpuPacer, ownedBy, prefersReducedMotion } from "../../kit/webgl";
import { gpuName } from "../../kit/meter";
import { dolly, fly, look, orbit, pan, viewOf } from "../core/camera";
import { compile, type Compiled, type Layout } from "../core/compile";
import { buildField, march } from "../core/field";
import { dragTransform, gizmoFrame, hitHandle, rayAt, type Drag, type Handle } from "../core/gizmo";
import { pixelRay, type Vec3 } from "../core/math";
import { pack } from "../core/pack";
import { find, parentWorld, worldTransform, type Scene } from "../core/scene";
import { errorExcerpt } from "../render/compiler";
import { sceneSource } from "../render/glsl";
import { createRenderer, ACCUMULATE_FRAMES } from "../render/renderer";
import { ResolutionGovernor } from "../render/profiler";
import type { Editor } from "./editor";
import type { Settings } from "./state";
import type { RenderSettings } from "../render/renderer";
import { drawOverlay, icons, triad } from "./overlay";

/** The renderer's switches, from the editor's settings. */
function renderSettings(s: Settings): RenderSettings {
  return { ...s.toggles, mode: s.mode, steps: s.steps, sliceAxis: s.sliceAxis, sliceOffset: s.sliceOffset, bloomStrength: s.bloomStrength };
}

type Elements = { canvas: HTMLCanvasElement; overlay: HTMLCanvasElement; box: HTMLElement; graph: () => HTMLCanvasElement | null };

export function createViewport(editor: Editor, el: Elements, onReady: () => void, onLost: () => void) {
  const gl = getGL2(el.canvas);
  const owned = ownedBy(gl);
  try {
    return build(editor, el, gl, owned, onReady, onLost);
  } catch (e) {
    owned.release();
    throw e;
  }
}

function build(
  editor: Editor,
  el: Elements,
  gl: WebGL2RenderingContext,
  owned: ReturnType<typeof ownedBy>,
  onReady: () => void,
  onLost: () => void,
) {
  const { canvas, overlay, box } = el;
  const renderer = createRenderer(gl, owned);
  const pacer = gpuPacer(gl);
  const device = gpuName(gl);
  const reduced = prefersReducedMotion();
  const octx = overlay.getContext("2d")!;
  const governor = new ResolutionGovernor(editor.state.settings.scale, 0.3, 1, editor.state.settings.budget);
  editor.log(`WebGL 2 on ${device}. ${renderer.compiler.parallel ? "Shaders compile in the background (KHR_parallel_shader_compile)." : "No parallel shader compile: a compile pauses this tab briefly."}`);
  editor.log(renderer.profiler.hasGpuTimer ? "GPU timer queries available: each pass is timed." : "No GPU timer in this browser: the profiler shows CPU and frame times only.");
  editor.setCompile({ parallel: renderer.compiler.parallel });

  // ---- what the GPU has ----
  let docScene: Scene | null = null;
  let submitted = "";
  let submittedCompiled: Compiled | null = null;
  let activeLayout: Layout | null = null;
  let packedScene: Scene | null = null;
  let packedSel: string | null | undefined;
  let packedLayout: Layout | null = null;
  let settingsSeen = editor.state.settings;
  let cameraSeen = -1;
  let ready = false;
  let W = 0;
  let H = 0;
  let cssW = 0;
  let cssH = 0;
  let dpr = 1;

  // ---- sizing ----
  /**
   * Once the view holds still, the accumulation restarts at up to this many times the render
   * scale, as far as twice the GPU budget allows (cost goes with the scale squared).
   */
  const REFINE = 1.6;
  let refining = false;
  let refineBy = 1;
  const resize = () => {
    const r = box.getBoundingClientRect();
    cssW = r.width;
    cssH = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Refining (the view has held still): render finer than the moving scale while frames accumulate.
    const s = refining ? Math.min(1, editor.state.settings.scale * refineBy) : editor.state.settings.scale;
    const w = Math.max(2, Math.round(r.width * dpr * s));
    const h = Math.max(2, Math.round(r.height * dpr * s));
    const ow = Math.max(2, Math.round(r.width * dpr));
    const oh = Math.max(2, Math.round(r.height * dpr));
    if (overlay.width !== ow || overlay.height !== oh) {
      overlay.width = ow;
      overlay.height = oh;
      overlayDirty = true;
    }
    if (w === W && h === H) return;
    W = canvas.width = w;
    H = canvas.height = h;
    renderer.setSize(w, h);
    loop.wake();
  };

  // ---- interaction state ----
  let overlayDirty = true;
  let hot: Handle | null = null;
  let drag: Drag | null = null;
  let flying = false;
  const keys = new Set<string>();
  let lastFrame = 0;
  let lastPublish = 0;
  let lastTimePublish = 0;
  let field: { scene: Scene; f: ReturnType<typeof buildField> } | null = null;

  const view = () => viewOf(editor.camera, cssW / Math.max(cssH, 1));

  const frame = (now: number): boolean => {
    if (gl.isContextLost()) return false;
    const gap = !lastFrame || now - lastFrame > 200;
    if (gap) renderer.profiler.pause();
    const dt = gap ? 16.7 : now - lastFrame;
    lastFrame = now;
    const st = editor.state;

    // The camera: an eased move, or flying.
    let moving = editor.stepCamera(dt);
    if (flying && keys.size) {
      const sp = (keys.has("shift") ? 6 : 2) * (dt / 1000) * Math.max(1, editor.camera.distance / 6);
      const m: Vec3 = [
        (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0),
        (keys.has("e") ? 1 : 0) - (keys.has("q") ? 1 : 0),
        (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0),
      ];
      if (m[0] || m[1] || m[2]) {
        editor.setCamera(fly(editor.camera, [m[0] * sp, m[1] * sp, m[2] * sp]));
        moving = true;
      }
    }
    if (st.playing) {
      editor.advance(dt / 1000);
      if (now - lastTimePublish > 100) {
        lastTimePublish = now;
        editor.publishTime();
      }
    }

    // Structure: compile when it changed.
    if (st.scene !== docScene) {
      docScene = st.scene;
      const c = compile(st.scene);
      if (c.source !== submitted) {
        submitted = c.source;
        submittedCompiled = c;
        renderer.compiler.submit(sceneSource(c.source), c.layout);
        editor.setCompile({ status: "compiling" });
      }
    }
    const outcome = renderer.compiler.poll();
    if (outcome?.kind === "linked") {
      activeLayout = outcome.linked.tag as Layout;
      const c = submittedCompiled!;
      const lines = outcome.linked.source.split("\n").length;
      editor.setCompile({ status: "ready", ms: outcome.linked.ms, lines, shapes: c.shapes, containers: c.containers });
      editor.log(`Scene shader compiled: ${c.shapes} shapes, ${c.containers} containers, ${lines} lines, ${outcome.linked.ms.toFixed(0)} ms.`);
      packedLayout = null;
    } else if (outcome?.kind === "failed") {
      editor.setCompile({ status: "error", ms: outcome.ms });
      const where = errorExcerpt(outcome.log, outcome.source);
      editor.log("Scene shader failed to compile; the last good shader keeps drawing.", "error", where ? `${outcome.log}\n> ${where}` : outcome.log);
    }
    if (!renderer.compiler.active || !activeLayout) return true;

    // Values: pack when the drawn scene, the selection or the layout changed.
    const drawn = editor.drawnScene();
    let changed = false;
    if (drawn !== packedScene || st.selection !== packedSel || activeLayout !== packedLayout) {
      renderer.upload(pack(drawn, activeLayout, st.selection));
      packedScene = drawn;
      packedSel = st.selection;
      packedLayout = activeLayout;
      changed = true;
      overlayDirty = true;
    }
    if (st.settings !== settingsSeen) {
      if (st.settings.scale !== settingsSeen.scale) {
        governor.scale = st.settings.scale;
        resize();
      }
      governor.budgetMs = st.settings.budget;
      settingsSeen = st.settings;
      changed = true;
    }
    if (editor.cameraVersion !== cameraSeen) {
      cameraSeen = editor.cameraVersion;
      changed = true;
      overlayDirty = true;
    }
    if (changed) {
      renderer.reset();
      // Something moved: back to the governed scale while it moves.
      if (refining) {
        refining = false;
        resize();
      }
    } else if (!refining && st.settings.toggles.taa && renderer.accumulated >= 6 && st.settings.scale < 0.99) {
      // Held still for a few frames: restart the accumulation at a finer scale, if the budget allows.
      const g = renderer.profiler.gpu.get("scene");
      refineBy = g ? Math.min(REFINE, Math.sqrt((2 * st.settings.budget) / Math.max(g, 0.1))) : REFINE;
      refining = true;
      if (refineBy > 1.1) {
        resize();
        renderer.reset();
      } else refineBy = 1;
    }

    // Draw, unless the GPU is still on the last frame.
    const animating = st.playing || moving || !!drag;
    if (renderer.wantsFrame && !pacer.behind()) {
      const v = view();
      renderer.draw(v, renderSettings(st.settings), drawn.environment, !!st.selection && st.settings.toggles.outline, now);
      pacer.fence();
      if (!ready) {
        ready = true;
        onReady();
        editor.log(`First frame at ${W} × ${H}.`);
      }
      // Dynamic resolution, only while frames are being made back to back.
      if (st.settings.toggles.adaptive && renderer.accumulated <= 2 && governor.update(renderer.profiler.gpu.get("scene") ?? null, renderer.profiler.frameMs)) {
        const before = st.settings.scale;
        editor.setSetting("scale", Math.round(governor.scale * 100) / 100, true);
        editor.log(`Render scale ${before.toFixed(2)} → ${governor.scale.toFixed(2)} (scene pass ${renderer.profiler.gpu.get("scene")?.toFixed(1) ?? "?"} ms, budget ${st.settings.budget} ms).`);
      }
      drawGraph();
    }
    if (overlayDirty) {
      overlayDirty = false;
      drawOverlay(octx, {
        scene: drawn,
        view: view(),
        w: cssW,
        h: cssH,
        dpr,
        selection: st.selection,
        gizmo: st.gizmo,
        space: st.space,
        hot,
        active: drag?.handle ?? null,
        showGizmo: !!st.selection && !find(st.scene, st.selection)?.node.hidden,
      });
    }
    const more = animating || renderer.wantsFrame || renderer.compiler.busy || (flying && keys.size > 0);
    // The last frame before the loop sleeps always reports, so the panels show where it stopped.
    if (!more || now - lastPublish > 250) publish(now);
    return more;
  };

  // ---- the profiler's graph ----
  const intervals = new Float32Array(150);
  const gpuHist = new Float32Array(150);
  let head = 0;
  const drawGraph = () => {
    intervals[head] = renderer.profiler.frameMs ?? 0;
    gpuHist[head] = renderer.profiler.gpuMs ?? 0;
    head = (head + 1) % intervals.length;
    const g = el.graph();
    const g2 = g?.getContext("2d");
    if (!g || !g2) return;
    const r = g.getBoundingClientRect();
    const d = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(r.width * d);
    const h = Math.round(r.height * d);
    if (!w || !h) return;
    if (g.width !== w || g.height !== h) {
      g.width = w;
      g.height = h;
    }
    g2.clearRect(0, 0, w, h);
    const k = h / 40;
    g2.fillStyle = "rgba(255,255,255,.08)";
    for (const m of [8.33, 16.67, 33.3]) g2.fillRect(0, Math.round(h - m * k), w, d);
    g2.font = `${9 * d}px ui-monospace, monospace`;
    g2.fillStyle = "rgba(255,255,255,.4)";
    g2.fillText("16.7 ms", 3 * d, h - 16.67 * k - 3 * d);
    g2.fillText("33.3", 3 * d, h - 33.3 * k - 3 * d);
    const n = intervals.length;
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      const v = intervals[(head + i) % n];
      if (!v) continue;
      g2.fillStyle = v > 20 ? "#ff6a1f" : "rgba(46,242,160,.55)";
      g2.fillRect(i * bw, h - Math.min(v * k, h), Math.max(1, bw - d), Math.min(v * k, h));
      const gv = gpuHist[(head + i) % n];
      if (gv) {
        g2.fillStyle = "#e6e8eb";
        g2.fillRect(i * bw, h - Math.min(gv * k, h), Math.max(1, bw - d), d);
      }
    }
  };

  const publish = (now: number) => {
    lastPublish = now;
    const p = renderer.profiler;
    box.dataset.frameMs = p.frameMs?.toFixed(2) ?? "";
    box.dataset.gpuMs = p.gpuMs?.toFixed(3) ?? "";
    box.dataset.cpuMs = p.cpuMs?.toFixed(3) ?? "";
    box.dataset.scale = editor.state.settings.scale.toFixed(3);
    const acc = renderer.accumulated;
    editor.setReadings({
      frameMs: p.frameMs,
      gpuMs: p.gpuMs,
      cpuMs: p.cpuMs,
      worstMs: p.worstMs,
      gpuTimer: p.hasGpuTimer,
      scopes: [...p.gpu.entries()],
      wholeFrameTimer: p.cumulative,
      width: W,
      height: H,
      accumulated: Math.min(acc, ACCUMULATE_FRAMES),
      device,
      state: !onScreen ? "paused · off screen" : acc >= ACCUMULATE_FRAMES ? "converged · idle" : editor.state.playing ? "playing" : "rendering",
    });
  };

  const loop = frameLoop(canvas, frame);
  editor.wake = () => {
    overlayDirty = true;
    loop.wake();
  };
  let onScreen = true;
  const visibility = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    if (!onScreen) {
      lastFrame = 0;
      publish(performance.now());
    }
  });
  visibility.observe(canvas);

  // ---- picking ----
  const fieldFor = (scene: Scene) => {
    if (field?.scene !== scene) field = { scene, f: buildField(scene) };
    return field.f;
  };

  const pick = (x: number, y: number) => {
    const scene = editor.drawnScene();
    // Icons first: lights and the camera have no surface.
    const ic = icons(scene, view(), cssW, cssH).find((i) => Math.hypot(i.x - x, i.y - y) < 12);
    if (ic) return editor.select(ic.id);
    const hit = march(fieldFor(scene), pixelRay(view(), x, y, cssW, cssH));
    editor.select(hit?.id ?? null);
    if (hit) editor.log(`Picked ${find(scene, hit.id)?.node.name} at (${hit.point.map((v) => v.toFixed(2)).join(", ")}), ${hit.steps} steps.`);
  };

  // ---- pointer ----
  type Gesture = { id: number; x: number; y: number; x0: number; y0: number; kind: "pending" | "orbit" | "pan" | "look" | "gizmo"; button: number };
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture: Gesture | null = null;
  let pinch: { d: number; cx: number; cy: number } | null = null;

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const gizmoHit = (x: number, y: number, touch: boolean): Handle | null => {
    const st = editor.state;
    if (!st.selection) return null;
    const scene = editor.drawnScene();
    const loc = find(scene, st.selection);
    if (!loc || loc.node.hidden) return null;
    const f = gizmoFrame(worldTransform(scene, st.selection), st.space, st.gizmo, view(), cssH);
    return hitHandle(f, st.gizmo, view(), cssW, cssH, x, y, touch ? 16 : 8);
  };

  const triadHit = (x: number, y: number): number | null => {
    const t = triad(view(), cssH);
    const a = t.axes.find((p) => Math.hypot(p.x - x, p.y - y) < 9);
    return a ? a.i : null;
  };

  const onDown = (e: PointerEvent) => {
    if (!ready) return;
    // Focus for the keyboard, without the focus ring a pointer does not need.
    canvas.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    const { x, y } = local(e);
    pointers.set(e.pointerId, { x, y });
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      // Two fingers: pinch to dolly, move together to pan. Whatever one finger began is dropped.
      if (gesture?.kind === "gizmo") editor.cancelGesture();
      gesture = null;
      drag = null;
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    if (pointers.size > 2) return;
    const touch = e.pointerType === "touch";
    let kind: Gesture["kind"] = "pending";
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) kind = "pan";
    else if (e.button === 2) {
      kind = "look";
      flying = true;
    } else if (e.button === 0 && !e.altKey) {
      const h = gizmoHit(x, y, touch);
      if (h) {
        const st = editor.state;
        const scene = editor.drawnScene();
        const id = st.selection!;
        const world = worldTransform(scene, id);
        drag = {
          mode: st.gizmo,
          handle: h,
          frame: gizmoFrame(world, st.space, st.gizmo, view(), cssH),
          start: rayAt(view(), x, y, cssW, cssH),
          transform: structuredClone(find(st.scene, id)!.node.transform),
          parent: parentWorld(scene, id),
          world,
          view: view(),
          w: cssW,
          h: cssH,
          x0: x,
          y0: y,
        };
        kind = "gizmo";
        overlayDirty = true;
      }
    } else if (e.button === 0 && e.altKey) kind = "orbit";
    gesture = { id: e.pointerId, x, y, x0: x, y0: y, kind, button: e.button };
    loop.wake();
  };

  const onMove = (e: PointerEvent) => {
    const { x, y } = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x, y });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      let c = dolly(editor.camera, pinch.d / Math.max(d, 1));
      c = pan(c, cx - pinch.cx, cy - pinch.cy, cssH);
      editor.setCamera(c);
      pinch = { d, cx, cy };
      return;
    }
    if (!gesture || e.pointerId !== gesture.id) {
      // Hover: light up the gizmo handle under a mouse.
      if (e.pointerType === "mouse" && !gesture) {
        const h = gizmoHit(x, y, false);
        if (h !== hot) {
          hot = h;
          overlayDirty = true;
          canvas.style.cursor = h ? "grab" : "";
          loop.wake();
        }
      }
      return;
    }
    const dx = x - gesture.x;
    const dy = y - gesture.y;
    if (gesture.kind === "pending" && Math.hypot(x - gesture.x0, y - gesture.y0) > 4) gesture.kind = "orbit";
    switch (gesture.kind) {
      case "orbit":
        editor.setCamera(orbit(editor.camera, -dx * 0.008, dy * 0.008));
        break;
      case "pan":
        editor.setCamera(pan(editor.camera, dx, dy, cssH));
        break;
      case "look":
        editor.setCamera(look(editor.camera, -dx * 0.004, -dy * 0.004));
        break;
      case "gizmo": {
        if (!drag) break;
        const t = dragTransform(drag, rayAt(drag.view, x, y, cssW, cssH), x, y, editor.state.snapping !== (e.ctrlKey || e.metaKey));
        if (t) editor.setValue(editor.state.selection!, "transform", t, "gizmo");
        break;
      }
    }
    gesture.x = x;
    gesture.y = y;
  };

  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!gesture || e.pointerId !== gesture.id) return;
    const g = gesture;
    gesture = null;
    if (g.kind === "pending" && g.button === 0) {
      const t = triadHit(g.x0, g.y0);
      if (t !== null) alignToAxis(t);
      else pick(g.x0, g.y0);
    }
    if (g.kind === "gizmo") {
      drag = null;
      editor.endGesture();
      overlayDirty = true;
    }
    if (g.kind === "look") {
      flying = false;
      keys.clear();
    }
    loop.wake();
  };

  /** Views the scene down an axis (a click on the corner triad). */
  const alignToAxis = (i: number) => {
    const c = editor.camera;
    const yaw = i === 0 ? Math.PI / 2 : i === 2 ? 0 : c.yaw;
    const pitch = i === 1 ? Math.PI / 2 - 0.01 : 0;
    editor.moveCameraTo({ ...c, yaw, pitch });
    editor.log(`View along ${"XYZ"[i]}.`);
  };

  const onWheel = (e: WheelEvent) => {
    if (!ready) return;
    e.preventDefault();
    const k = e.ctrlKey ? 0.01 : 0.0015;
    const amount = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    editor.setCamera(dolly(editor.camera, Math.exp(amount * k)));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!ready) return;
    const k = e.key.toLowerCase();
    if (flying && "wasdqe".includes(k) && k.length === 1) {
      keys.add(k);
      e.preventDefault();
      e.stopPropagation();
      loop.wake();
      return;
    }
    if (e.key === "Shift") keys.add("shift");
    if (e.key === "Escape" && drag) {
      drag = null;
      gesture = null;
      editor.cancelGesture();
      e.stopPropagation();
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const s = e.shiftKey ? 4 : 1;
    if (e.key === "ArrowLeft") editor.setCamera(orbit(editor.camera, 0.08 * s, 0));
    else if (e.key === "ArrowRight") editor.setCamera(orbit(editor.camera, -0.08 * s, 0));
    else if (e.key === "ArrowUp") editor.setCamera(orbit(editor.camera, 0, -0.06 * s));
    else if (e.key === "ArrowDown") editor.setCamera(orbit(editor.camera, 0, 0.06 * s));
    else if (e.key === "PageUp" || e.key === "=" || e.key === "+") editor.setCamera(dolly(editor.camera, 0.85));
    else if (e.key === "PageDown" || e.key === "-") editor.setCamera(dolly(editor.camera, 1.18));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.key.toLowerCase());
    if (e.key === "Shift") keys.delete("shift");
  };
  const onBlur = () => keys.clear();
  const onContext = (e: Event) => e.preventDefault();
  const onDouble = () => editor.focusSelection();
  const onLostCtx = (e: Event) => {
    e.preventDefault();
    loop.dispose();
    onLost();
  };

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("blur", onBlur);
  canvas.addEventListener("contextmenu", onContext);
  canvas.addEventListener("dblclick", onDouble);
  canvas.addEventListener("webglcontextlost", onLostCtx);
  const observer = new ResizeObserver(resize);
  observer.observe(box);
  resize();
  editor.reducedMotion = reduced;
  if (reduced) editor.log("Reduced motion: camera moves jump instead of easing.");

  return {
    dispose() {
      loop.dispose();
      visibility.disconnect();
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("blur", onBlur);
      canvas.removeEventListener("contextmenu", onContext);
      canvas.removeEventListener("dblclick", onDouble);
      canvas.removeEventListener("webglcontextlost", onLostCtx);
      editor.wake = () => {};
      pacer.dispose();
      renderer.dispose();
      owned.release();
    },
  };
}

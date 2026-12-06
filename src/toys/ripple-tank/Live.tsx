"use client";

// The live ripple tank: the simulation in shaders.ts, its scenes in scenes.ts,
// set in the same plate as the face. It shows the still until the opening has
// been simulated (the first wave has crossed the plate) and drawn, then swaps
// to the canvas; the still is a capture of that first frame, so nothing moves.
// The loop runs only while the frame is on screen and the tab is visible.
// With reduced motion it draws that one frame and waits for the viewer.
//
// Each mount makes its own canvas and, on unmount, frees every GL object and
// releases the context.

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FrameMeter, Governor, ms } from "../kit/meter";
import { FULLSCREEN_VERTEX, frameLoop, getGL2, gpuPacer, ownedBy, prefersReducedMotion } from "../kit/webgl";
import { Controls, INITIAL, Plate, type Action, type ControlState } from "./Plate";
import { makeScene, type Callout, type Kick, type Scene, type SceneName, type Source } from "./scenes";
import { PRINT_FRAGMENT, STEP_FRAGMENT } from "./shaders";
import { Still } from "./Still";
import "./ripple-tank.css";

type Stats = {
  W: number;
  H: number;
  format: string;
  steps: number;
  warming: boolean;
  running: boolean;
  frameMs: number | null;
  gpuMs: number | null;
};

export default function RippleTankLive() {
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tankRef = useRef<ReturnType<typeof createTank> | null>(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<ControlState>(INITIAL);
  const [stats, setStats] = useState<Stats | null>(null);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    const host = hostRef.current;
    const svg = svgRef.current;
    if (!frame || !host || !svg) return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "A live simulation of waves in a ripple tank, printed as a halftone. Click or tap to strike the water, or use the Strike centre button.",
    );
    host.append(canvas);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let tank: ReturnType<typeof createTank>;
    try {
      tank = createTank(canvas, svg, frame, {
        onReady: () => flushSync(() => setReady(true)),
        onStats: setStats,
        onState: setState,
        onLost: () => fail(new Error("WebGL context lost")),
      });
    } catch (error) {
      canvas.remove();
      fail(error);
      return;
    }
    tankRef.current = tank;
    return () => {
      tankRef.current = null;
      tank.dispose();
      canvas.remove();
    };
  }, []);

  const on = (action: Action) => tankRef.current?.apply(action);

  // A phone's plate (a grid under 300 cells wide) has room for less.
  const long = stats ? stats.W >= 300 : true;
  // The format and step count are the first to go where the readout is narrow
  // (.ro-opt, a container query in kit/plate.css), so the timings always show.
  const readout = !stats ? (
    "Live figure · WebGL 2"
  ) : (
    <>
      {`${stats.W}×${stats.H} cells · `}
      {long && <span className="ro-opt">{`${stats.format} · step ${group(stats.steps)} · `}</span>}
      {`${stats.warming ? "warming" : stats.running ? `frame ${ms(stats.frameMs)}` : "paused"}${
        stats.gpuMs !== null ? ` · GPU ${ms(stats.gpuMs, 2)}` : ""
      }`}
    </>
  );

  return (
    <Plate
      readout={readout}
      controls={<Controls state={state} on={ready ? on : undefined} />}
      frameProps={
        {
          ref: frameRef,
          "data-tool": state.tool,
        } as React.HTMLAttributes<HTMLDivElement>
      }
    >
      {!ready && <Still />}
      <div ref={hostRef} className="tank-host" data-ready={ready ? "" : undefined} />
      <svg ref={svgRef} className="callouts" aria-hidden="true" />
    </Plate>
  );
}

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

type Callbacks = {
  onReady: () => void;
  onStats: (stats: Stats) => void;
  onState: (state: ControlState) => void;
  onLost: () => void;
};

/**
 * Builds the tank. If any step fails (no float targets, a shader), what was
 * already made is freed and the context released before the error goes on.
 */
function createTank(canvas: HTMLCanvasElement, svg: SVGSVGElement, frame: HTMLElement, callbacks: Callbacks) {
  const gl = getGL2(canvas);
  const owned = ownedBy(gl);
  try {
    return buildTank(canvas, svg, frame, gl, owned, callbacks);
  } catch (error) {
    owned.release();
    throw error;
  }
}

/** The sponge layer's width, in cells. */
const spongeFor = (W: number) => Math.round(Math.max(14, Math.min(24, W * 0.035)));
const STEPS_PER_FRAME = 6;

function buildTank(
  canvas: HTMLCanvasElement,
  svg: SVGSVGElement,
  frame: HTMLElement,
  gl: WebGL2RenderingContext,
  owned: ReturnType<typeof ownedBy>,
  callbacks: Callbacks,
) {
  let format: { internal: number; type: number; name: string };
  if (gl.getExtension("EXT_color_buffer_float")) format = { internal: gl.RG32F, type: gl.FLOAT, name: "fp32" };
  else if (gl.getExtension("EXT_color_buffer_half_float"))
    format = { internal: gl.RG16F, type: gl.HALF_FLOAT, name: "fp16" };
  else throw new Error("Float render targets are not available");

  const stepProgram = owned.program(FULLSCREEN_VERTEX, STEP_FRAGMENT);
  const printProgram = owned.program(FULLSCREEN_VERTEX, PRINT_FRAGMENT);
  gl.bindVertexArray(owned.vertexArray());
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  // The print's resolution: the capped pixel ratio, lowered if printing runs over budget.
  const governor = new Governor(1, 0.5, 1, 4);

  const style = getComputedStyle(frame);
  const PAPER = hexToRgb(style.getPropertyValue("--paper"));
  const INK = hexToRgb(style.getPropertyValue("--ink"));

  const state: ControlState = { ...INITIAL, running: !prefersReducedMotion() };
  const notify = () => callbacks.onState({ ...state });
  let omega = Math.PI / state.lambda; // the wave moves 0.5 cell a step: ω = 2π·0.5/λ

  // ---- grid and textures ----
  let W = 0;
  let H = 0;
  let cssW = 0;
  let cssH = 0;
  let textures: WebGLTexture[] = [];
  let framebuffers: WebGLFramebuffer[] = [];
  let current = 0;
  const mediumTexture = owned.texture();
  const medium = document.createElement("canvas");
  const mctx = medium.getContext("2d", { willReadFrequently: false });
  if (!mctx) throw new Error("No 2D canvas for the medium");

  const parameters = (t: WebGLTexture) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  parameters(mediumTexture);

  const makeState = () => {
    textures.forEach((t) => owned.dropTexture(t));
    framebuffers.forEach((f) => owned.dropFramebuffer(f));
    textures = [];
    framebuffers = [];
    for (let i = 0; i < 2; i++) {
      const t = owned.texture();
      parameters(t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format.internal, W, H);
      const f = owned.framebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
        throw new Error("Float framebuffer incomplete");
      }
      textures.push(t);
      framebuffers.push(f);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    medium.width = W;
    medium.height = H;
    current = 0;
  };
  const uploadMedium = () => {
    gl.bindTexture(gl.TEXTURE_2D, mediumTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, medium);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  };
  const clearField = () => {
    for (const f of framebuffers) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  // ---- scenes ----
  const kicks: Kick[] = [];
  const tank = {
    get W() {
      return W;
    },
    get H() {
      return H;
    },
    get cssH() {
      return cssH;
    },
    get lambda() {
      return state.lambda;
    },
    sponge: 22,
    steps: 0,
    kicks,
    medium: mctx,
  };
  let scene: Scene;
  let phase = 0;
  let warm = 0;
  let sources: Source[] = [];
  const sourceArray = new Float32Array(64);
  const packSources = () => {
    sources = scene.src();
    for (let i = 0; i < 16; i++) {
      const s = sources[i];
      sourceArray[i * 4] = s ? s.x : 0;
      sourceArray[i * 4 + 1] = s ? H - s.y : 0;
      sourceArray[i * 4 + 2] = s ? s.line : 0;
      sourceArray[i * 4 + 3] = s ? s.ph : 0;
    }
  };
  const loadScene = (name: SceneName) => {
    state.scene = name;
    mctx.fillStyle = "#fff";
    mctx.fillRect(0, 0, W, H);
    scene = makeScene(name, tank, Math.random);
    uploadMedium();
    clearField();
    tank.steps = 0;
    phase = 0;
    kicks.length = 0;
    // Fast-forward until the first wave has crossed the plate.
    warm = Math.round((W * 1.15) / 0.5);
    scene.tick?.();
    packSources();
    drawCallouts(true);
  };

  // ---- callouts: SVG annotations over the plate ----
  const NS = "http://www.w3.org/2000/svg";
  type Parts = {
    line: SVGPolylineElement;
    dot: SVGCircleElement;
    text: SVGTextElement;
    k: SVGTSpanElement;
    t: SVGTSpanElement;
    bg: SVGRectElement;
  };
  let liveLabel: Parts | null = null;
  const toCss = (x: number, y: number) => [(x / W) * cssW, (y / H) * cssH];
  const el = <K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}) => {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };
  const drawCallouts = (rebuild: boolean) => {
    const list = scene.callouts();
    if (!rebuild && liveLabel) {
      const c = list.find((c) => c.live);
      if (c) placeCallout(liveLabel, c);
      return;
    }
    svg.replaceChildren();
    liveLabel = null;
    for (const s of sources) {
      if (s.line) {
        const x = (s.x / W) * cssW;
        svg.append(
          el("line", {
            x1: x,
            x2: x,
            y1: (tank.sponge / H) * cssH,
            y2: ((H - tank.sponge) / H) * cssH,
            class: "source-line",
          }),
        );
      } else {
        const [x, y] = toCss(s.x, s.y);
        svg.append(
          el("rect", {
            class: "emit",
            x: x - 2,
            y: y - 2,
            width: 4,
            height: 4,
          }),
        );
      }
    }
    for (const c of list) {
      if (c.hide) continue;
      const g = el("g", { class: "callout" });
      const parts: Parts = {
        line: el("polyline"),
        dot: el("circle", { r: 3.5 }),
        bg: el("rect"),
        text: el("text"),
        k: el("tspan", { class: "k" }),
        t: el("tspan"),
      };
      parts.text.append(parts.k, parts.t);
      g.append(parts.line, parts.dot, parts.bg, parts.text);
      svg.append(g);
      placeCallout(parts, c);
      if (c.live) liveLabel = parts;
    }
  };
  const placeCallout = (p: Parts, c: Callout) => {
    const [ax, ay] = toCss(c.x, c.y);
    const small = cssW < 560;
    const dx = c.dx * (small ? 0.7 : 1);
    const dy = c.dy * (small ? 0.8 : 1);
    let bx = ax + dx;
    const by = ay + dy;
    const len = small ? 12 : 18;
    const tx = c.left ? bx - len : bx + len;
    p.dot.setAttribute("cx", String(ax));
    p.dot.setAttribute("cy", String(ay));
    p.line.setAttribute("points", `${ax},${ay} ${bx},${by} ${tx},${by}`);
    p.text.setAttribute("x", String(c.left ? tx - 5 : tx + 5));
    p.text.setAttribute("y", String(by + 4));
    p.text.setAttribute("text-anchor", c.left ? "end" : "start");
    p.k.textContent = c.k + " ";
    p.t.textContent = c.t;
    // Keep labels inside the plate.
    const estimate = (c.t.length + 3) * (small ? 6.2 : 6.8);
    if (!c.left && tx + 5 + estimate > cssW - 6) {
      bx = ax - dx;
      p.text.setAttribute("text-anchor", "end");
      p.text.setAttribute("x", String(bx - len - 5));
      p.line.setAttribute("points", `${ax},${ay} ${bx},${by} ${bx - len},${by}`);
    }
    try {
      let bb = p.text.getBBox();
      // Still outside the plate (a short plate, a long label): slide the
      // label in along its shelf, and run the shelf to it.
      const shift = bb.x < 6 ? 6 - bb.x : bb.x + bb.width > cssW - 6 ? cssW - 6 - (bb.x + bb.width) : 0;
      if (shift) {
        p.text.setAttribute("x", String(Number(p.text.getAttribute("x")) + shift));
        bb = p.text.getBBox();
        const edge = shift > 0 ? bb.x - 5 : bb.x + bb.width + 5;
        p.line.setAttribute("points", `${ax},${ay} ${bx},${by} ${edge},${by}`);
      }
      p.bg.setAttribute("x", String(bb.x - 4));
      p.bg.setAttribute("y", String(bb.y - 2));
      p.bg.setAttribute("width", String(bb.width + 8));
      p.bg.setAttribute("height", String(bb.height + 4));
    } catch {
      // Not laid out yet: the next placement sizes it.
    }
  };

  // ---- simulation ----
  const kick = new Float32Array(4);
  const step = () => {
    const u = stepProgram.uniform;
    gl.useProgram(stepProgram.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffers[1 - current]);
    gl.viewport(0, 0, W, H);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures[current]);
    gl.uniform1i(u("uState"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, mediumTexture);
    gl.uniform1i(u("uMedium"), 1);
    gl.uniform2f(u("uSize"), W, H);
    gl.uniform1f(u("uPhase"), phase);
    gl.uniform1f(u("uAmp"), scene.amp);
    gl.uniform1f(u("uSponge"), tank.sponge);
    gl.uniform1f(u("uAbsorb"), state.absorb ? 1 : 0);
    gl.uniform4fv(u("uSrc"), sourceArray);
    gl.uniform1i(u("uSrcN"), Math.min(16, sources.length));
    const k = kicks.shift();
    if (k) {
      kick[0] = k[0];
      kick[1] = H - k[1];
      kick[2] = k[2];
      kick[3] = k[3];
    } else kick[3] = 0;
    gl.uniform4fv(u("uKick"), kick);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    current = 1 - current;
    tank.steps++;
    phase = (phase + omega) % (Math.PI * 2);
  };
  const advance = (n: number) => {
    for (let i = 0; i < n; i++) {
      if (scene.tick) {
        scene.tick();
        if (scene.moving) packSources();
      }
      step();
    }
  };
  const print = () => {
    const u = printProgram.uniform;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(printProgram.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures[current]);
    gl.uniform1i(u("uState"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, mediumTexture);
    gl.uniform1i(u("uMedium"), 1);
    gl.uniform2f(u("uSize"), W, H);
    gl.uniform2f(u("uRes"), canvas.width, canvas.height);
    gl.uniform1f(u("uDpr"), canvas.width / cssW);
    gl.uniform1i(u("uMode"), state.mode);
    gl.uniform1f(u("uGain"), scene.gain);
    gl.uniform3fv(u("uPaper"), PAPER);
    gl.uniform3fv(u("uInk"), INK);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // ---- sizing ----
  const sizeCanvas = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * governor.scale;
    canvas.width = Math.max(1, Math.round(cssW * ratio));
    canvas.height = Math.max(1, Math.round(cssH * ratio));
  };
  const resize = (force: boolean) => {
    const box = canvas.getBoundingClientRect();
    const w = Math.round(box.width);
    const h = Math.round(box.height);
    if (!w || !h) return;
    const changed = force || w !== cssW;
    cssW = w;
    cssH = h;
    sizeCanvas();
    if (changed) {
      // About two cells a CSS pixel: fine enough for the halftone's 4.6 px screen.
      W = Math.max(150, Math.min(720, Math.round(w / 2)));
      H = Math.round((W * h) / w);
      tank.sponge = spongeFor(W);
      makeState();
      loadScene(state.scene);
    } else {
      drawCallouts(true);
    }
    if (ready) print();
    loop.wake();
  };

  // ---- the loop ----
  let ready = false;
  let warmChunk = 48;
  let lastFrame = 0;
  let lastStats = 0;
  const stats = (now: number) => {
    if (now - lastStats < 250) return;
    lastStats = now;
    frame.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
    frame.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
    frame.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
    callbacks.onStats({
      W,
      H,
      format: format.name,
      steps: tank.steps,
      warming: warm > 0,
      running: state.running,
      frameMs: meter.frameMs,
      gpuMs: meter.gpuMs,
    });
  };

  const loop = frameLoop(canvas, (now) => {
    if (gl.isContextLost()) return false;
    if (now - lastFrame > 200) meter.pause();
    lastFrame = now;
    // Issue nothing while the GPU is still on the last frame.
    if (pacer.behind()) {
      if (warm > 0) warmChunk = Math.max(6, Math.floor(warmChunk * 0.7));
      return true;
    }
    meter.begin(now);
    if (warm > 0) {
      // The fast-forward: as many steps as the GPU keeps up with, at most 6 ms
      // of main-thread time a frame.
      warmChunk = Math.min(240, Math.ceil(warmChunk * 1.25));
      const started = performance.now();
      let done = 0;
      while (done < Math.min(warm, warmChunk) && performance.now() - started < 6) {
        const n = Math.min(8, warm - done);
        advance(n);
        done += n;
      }
      warm -= done;
      // Printed while it runs once the tank is showing; before that, only
      // the first frame, once the fast-forward is done.
      if (ready || warm === 0) print();
    } else {
      if (state.running) advance(STEPS_PER_FRAME);
      print();
    }
    meter.end();
    pacer.fence();
    if (!ready && warm === 0) {
      ready = true;
      drawCallouts(true);
      callbacks.onReady();
    } else if (warm === 0 && state.running) drawCallouts(false);
    if (ready && governor.update(meter)) sizeCanvas();
    stats(now);
    return warm > 0 || state.running || !ready;
  });

  // ---- pointer: strike, wake, walls ----
  let down: { p: [number, number]; id: number } | null = null;
  const cellAt = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const paint = (a: [number, number], b: [number, number]) => {
    mctx.strokeStyle = state.tool === "wall" ? "#000" : "#fff";
    mctx.lineWidth = state.tool === "wall" ? 3 : 10;
    mctx.lineCap = "round";
    mctx.beginPath();
    mctx.moveTo(a[0], a[1]);
    mctx.lineTo(b[0], b[1]);
    mctx.stroke();
    uploadMedium();
    if (!state.running) loop.wake();
  };
  const onDown = (e: PointerEvent) => {
    if (!ready || e.button !== 0) return;
    const p = cellAt(e);
    down = { p, id: e.pointerId };
    if (state.tool === "strike") {
      kicks.push([p[0], p[1], 3, 1.4]);
      if (!state.running) {
        state.running = true;
        notify();
      }
    } else {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // A pointer that is already gone.
      }
      paint(p, p);
    }
    loop.wake();
  };
  const onMove = (e: PointerEvent) => {
    if (!down || down.id !== e.pointerId) return;
    const p = cellAt(e);
    const q = down.p;
    const dist = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (state.tool === "strike") {
      if (dist > 1.2) {
        kicks.push([p[0], p[1], 2.4, Math.min(0.9, 0.12 * dist)]);
        if (kicks.length > 12) kicks.splice(0, kicks.length - 12);
        down.p = p;
      }
    } else {
      paint(q, p);
      down.p = p;
    }
  };
  const onUp = () => {
    down = null;
  };
  const onLeave = () => {
    if (state.tool === "strike") down = null;
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    loop.dispose();
    callbacks.onLost();
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("webglcontextlost", onLost);

  let resizeTimer = 0;
  const observer = new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => resize(false), 60);
  });
  observer.observe(frame);
  resize(true);
  notify();

  return {
    apply(action: Action) {
      if ("scene" in action) loadScene(action.scene);
      else if ("mode" in action) state.mode = action.mode;
      else if ("tool" in action) state.tool = action.tool;
      else if ("absorb" in action) state.absorb = action.absorb;
      else if ("lambda" in action) {
        state.lambda = Math.max(12, Math.min(40, state.lambda + 4 * action.lambda));
        omega = Math.PI / state.lambda;
        packSources();
        drawCallouts(true);
      } else if ("run" in action) state.running = !state.running;
      else if ("strike" in action) {
        kicks.push([W / 2, H / 2, 3, 1.4]);
        state.running = true;
      }
      else if ("reset" in action) loadScene(state.scene);
      notify();
      loop.wake();
    },
    dispose() {
      loop.dispose();
      observer.disconnect();
      window.clearTimeout(resizeTimer);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("webglcontextlost", onLost);
      pacer.dispose();
      meter.dispose();
      owned.release();
    },
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.trim().replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

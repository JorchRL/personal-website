// The frame: the scene pass into a half-float target (one ray per pixel,
// jittered by a sub-pixel Halton offset once the view holds still), a
// running average into the accumulation target, bloom, and the composite to
// the canvas. While the camera and the scene hold still the average keeps
// improving (anti-aliasing, and the noise in shadows and occlusion averages
// out) until 64 frames, and then the renderer has nothing left to do.
//
// Every GL object comes from `owned` (released with the context on unmount);
// the scene program comes from the async compiler; its uniform block holds
// the packed scene (core/pack.ts) for the layout that program was built for.

import type { Environment } from "../core/scene";
import { focal, hexToLinear, type View } from "../core/math";
import type { Owned } from "../../kit/webgl";
import { FULLSCREEN_VERTEX } from "../../kit/webgl";
import { shaderCompiler } from "./compiler";
import { ACCUMULATE, BLOOM_DOWN, BLOOM_UP, COMPOSITE } from "./post";
import { Profiler } from "./profiler";
import type { ViewMode } from "./glsl";

export type RenderSettings = {
  mode: ViewMode;
  steps: number;
  shadows: boolean;
  ao: boolean;
  reflections: boolean;
  fog: boolean;
  outline: boolean;
  grid: boolean;
  bounds: boolean;
  slice: boolean;
  sliceAxis: 0 | 1 | 2;
  sliceOffset: number;
  cull: boolean;
  relax: boolean;
  aces: boolean;
  bloom: boolean;
  bloomStrength: number;
  vignette: boolean;
  grain: boolean;
  taa: boolean;
};

export const ACCUMULATE_FRAMES = 64;
const BLOOM_LEVELS = 5;

type Target = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };

/** Halton(2, 3): low-discrepancy sub-pixel offsets in [-0.5, 0.5]. */
function halton(i: number, base: number): number {
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

export function createRenderer(gl: WebGL2RenderingContext, owned: Owned) {
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float"))
    throw new Error("No renderable half-float textures");
  const compiler = shaderCompiler(gl, FULLSCREEN_VERTEX);
  const accumulate = owned.program(FULLSCREEN_VERTEX, ACCUMULATE);
  const down = owned.program(FULLSCREEN_VERTEX, BLOOM_DOWN);
  const up = owned.program(FULLSCREEN_VERTEX, BLOOM_UP);
  const composite = owned.program(FULLSCREEN_VERTEX, COMPOSITE);
  const profiler = new Profiler(gl);
  const vao = owned.vertexArray();
  // The packed scene goes into one of three uniform buffers in turn: rewriting the buffer the GPU
  // may still be reading (the timeline changes it every frame) would make the driver wait or copy.
  const ubos = [owned.buffer(), owned.buffer(), owned.buffer()];
  const uboSizes = [0, 0, 0];
  let uboIndex = 0;
  let ubo = ubos[0];
  gl.bindVertexArray(vao);

  const makeTarget = (w: number, h: number): Target => {
    const tex = owned.texture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = owned.framebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  };
  const dropTarget = (t: Target) => {
    owned.dropTexture(t.tex);
    owned.dropFramebuffer(t.fb);
  };

  let W = 0;
  let H = 0;
  let cur: Target | null = null;
  let acc: [Target, Target] | null = null;
  let downs: Target[] = [];
  let ups: Target[] = [];
  let n = 0;

  const setSize = (w: number, h: number) => {
    if (w === W && h === H) return;
    W = w;
    H = h;
    [cur, ...(acc ?? []), ...downs, ...ups].forEach((t) => t && dropTarget(t));
    cur = makeTarget(w, h);
    acc = [makeTarget(w, h), makeTarget(w, h)];
    downs = [];
    ups = [];
    let bw = w;
    let bh = h;
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      bw = Math.max(1, Math.floor(bw / 2));
      bh = Math.max(1, Math.floor(bh / 2));
      downs.push(makeTarget(bw, bh));
      ups.push(makeTarget(bw, bh));
    }
    n = 0;
  };

  const bind = (t: Target | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, t ? t.w : W, t ? t.h : H);
  };
  const tex = (unit: number, t: Target) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
  };
  const tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  let frameIndex = 0;

  return {
    compiler,
    profiler,
    get size() {
      return { w: W, h: H };
    },
    /** Frames averaged so far (0 after a reset). */
    get accumulated() {
      return n;
    },
    setSize,
    /** Starts the average again: the view or the scene changed. */
    reset() {
      n = 0;
    },
    upload(data: Float32Array) {
      uboIndex = (uboIndex + 1) % ubos.length;
      ubo = ubos[uboIndex];
      gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
      if (data.byteLength !== uboSizes[uboIndex]) {
        gl.bufferData(gl.UNIFORM_BUFFER, data, gl.DYNAMIC_DRAW);
        uboSizes[uboIndex] = data.byteLength;
      } else gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
    },
    /** True when another frame would change the picture. */
    get wantsFrame() {
      return n < ACCUMULATE_FRAMES;
    },
    draw(view: View, s: RenderSettings, env: Environment, selected: boolean, now: number) {
      const prog = compiler.active;
      if (!prog || !cur || !acc) return;
      frameIndex++;
      const still = s.taa && n > 0;
      const jitter = still ? [halton(n, 2) - 0.5, halton(n, 3) - 0.5] : [0, 0];
      profiler.beginFrame(now);
      gl.bindVertexArray(vao);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);

      // ---- the scene ----
      profiler.scope("scene", () => {
        bind(cur);
        gl.useProgram(prog.program);
        const u = prog.uniform;
        const sky = env.sky;
        const lin = (hex: string) => hexToLinear(hex).map((c) => c * sky) as [number, number, number];
        gl.uniform2f(u("uRes"), W, H);
        gl.uniform2f(u("uJitter"), jitter[0], jitter[1]);
        gl.uniform3fv(u("uEye"), view.eye);
        gl.uniform3fv(u("uTarget"), view.target);
        gl.uniform1f(u("uFocal"), focal(view.fov));
        gl.uniform1i(u("uMode"), s.mode);
        gl.uniform1f(u("uSteps"), s.steps);
        gl.uniform1i(u("uCull"), s.cull ? 1 : 0);
        gl.uniform1i(u("uRelax"), s.relax ? 1 : 0);
        gl.uniform1i(u("uShadows"), s.shadows ? 1 : 0);
        gl.uniform1i(u("uAO"), s.ao ? 1 : 0);
        gl.uniform1i(u("uFog"), s.fog ? 1 : 0);
        gl.uniform1i(u("uReflect"), s.reflections ? 1 : 0);
        gl.uniform1i(u("uOutline"), s.outline ? 1 : 0);
        gl.uniform1i(u("uGrid"), s.grid ? 1 : 0);
        gl.uniform1i(u("uBounds"), s.bounds ? 1 : 0);
        gl.uniform1i(u("uSlice"), s.slice ? 1 : 0);
        gl.uniform1i(u("uSelOn"), selected ? 1 : 0);
        const sn = [0, 0, 0];
        sn[s.sliceAxis] = 1;
        gl.uniform4f(u("uSlicePlane"), sn[0], sn[1], sn[2], s.sliceOffset);
        gl.uniform3fv(u("uZenith"), lin(env.zenith));
        gl.uniform3fv(u("uHorizon"), lin(env.horizon));
        gl.uniform3fv(u("uGround"), lin(env.ground));
        gl.uniform1f(u("uFogDensity"), env.fog);
        gl.uniform1f(u("uFrame"), still ? (frameIndex % 1024) + 1 : 0);
        tri();
      });

      // ---- the running average ----
      const [prev, next] = acc;
      profiler.scope("accumulate", () => {
        bind(next);
        gl.useProgram(accumulate.program);
        tex(0, cur!);
        tex(1, prev);
        gl.uniform1i(accumulate.uniform("uCur"), 0);
        gl.uniform1i(accumulate.uniform("uPrev"), 1);
        gl.uniform1f(accumulate.uniform("uWeight"), still ? 1 / (n + 1) : 1);
      tri();
      });
      acc = [next, prev];
      n = s.taa ? n + 1 : ACCUMULATE_FRAMES;

      // ---- bloom ----
      const bloomOn = s.bloom && (s.mode === 0 || s.mode === 1);
      if (bloomOn) {
        profiler.scope("bloom", () => {
          gl.useProgram(down.program);
          gl.uniform1i(down.uniform("uSrc"), 0);
          let src = next;
          downs.forEach((d, i) => {
            bind(d);
            tex(0, src);
            gl.uniform2f(down.uniform("uTexel"), 1 / src.w, 1 / src.h);
            gl.uniform1i(down.uniform("uFirst"), i === 0 ? 1 : 0);
            tri();
            src = d;
          });
          gl.useProgram(up.program);
          gl.uniform1i(up.uniform("uLow"), 0);
          gl.uniform1i(up.uniform("uHigh"), 1);
          let low = downs[downs.length - 1];
          for (let i = downs.length - 2; i >= 0; i--) {
            bind(ups[i]);
            tex(0, low);
            tex(1, downs[i]);
            gl.uniform2f(up.uniform("uTexel"), 1 / low.w, 1 / low.h);
            tri();
            low = ups[i];
          }
        });
      } else profiler.drop("bloom");

      // ---- to the canvas ----
      profiler.scope("composite", () => {
        bind(null);
        gl.useProgram(composite.program);
        tex(0, next);
        tex(1, ups[0] ?? next);
        const u = composite.uniform;
        gl.uniform1i(u("uAcc"), 0);
        gl.uniform1i(u("uBloom"), 1);
        gl.uniform1f(u("uExposure"), env.exposure);
        gl.uniform1f(u("uBloomStrength"), s.bloomStrength / (BLOOM_LEVELS - 1));
        gl.uniform1f(u("uSeed"), still ? 0 : (frameIndex % 97) * 7.13);
        gl.uniform1i(u("uAces"), s.aces ? 1 : 0);
        gl.uniform1i(u("uBloomOn"), bloomOn ? 1 : 0);
        gl.uniform1i(u("uVignette"), s.vignette ? 1 : 0);
        gl.uniform1i(u("uGrain"), s.grain ? 1 : 0);
        gl.uniform2f(u("uRes"), W, H);
        tri();
      });
      profiler.endFrame();
    },
    dispose() {
      compiler.dispose();
      profiler.dispose();
    },
  };
}

export type Renderer = ReturnType<typeof createRenderer>;

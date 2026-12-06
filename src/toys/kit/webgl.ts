// What the WebGL toys share (copied from the with-toys branch's
// src/widgets/webgl.ts, without the featured toy's hold): a context that gives
// up loudly, program linking, the full-screen triangle, a capped pixel ratio,
// the pigment tokens read from CSS, a frame loop that only runs while its
// canvas is on screen and the tab is visible, the record of every GL object a
// toy makes (freed with the context on unmount), and GPU-fence pacing.

/** Draws past this pixel ratio cost fill rate and add little a viewer can see. */
const MAX_PIXEL_RATIO = 2;

export function getGL2(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: "low-power",
  });
  if (!gl) throw new Error("WebGL2 is not available");
  return gl;
}

/** Every pass draws one triangle that covers the viewport; it needs no buffers. */
export const FULLSCREEN_VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

type Program = {
  program: WebGLProgram;
  uniform: (name: string) => WebGLUniformLocation | null;
};

export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Could not create a shader");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(`Shader did not compile: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`Program did not link: ${gl.getProgramInfoLog(program)}`);
  }
  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    uniform: (name) => {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
      return locations.get(name) ?? null;
    },
  };
}

/** Sizes the canvas's drawing buffer to its CSS box at a capped pixel ratio. Returns true if it changed. */
export function fitCanvas(canvas: HTMLCanvasElement, maxSide = 2400): boolean {
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  const box = canvas.getBoundingClientRect();
  const scale = Math.min(ratio, maxSide / Math.max(box.width, box.height, 1));
  const width = Math.max(1, Math.round(box.width * scale));
  const height = Math.max(1, Math.round(box.height * scale));
  if (canvas.width === width && canvas.height === height) return false;
  canvas.width = width;
  canvas.height = height;
  return true;
}

/** The three pigment tokens (--pigment-1/2/3 in globals.css) as linear RGB. */
export function readPigments(element: Element): [number, number, number][] {
  const style = getComputedStyle(element);
  return ["--pigment-1", "--pigment-2", "--pigment-3"].map((name) => hexToLinear(style.getPropertyValue(name).trim()));
}

function hexToLinear(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Not a hex colour: "${hex}"`);
  const n = parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A requestAnimationFrame loop that runs only while `canvas` is on screen and
 * the tab is visible, and only while `frame` asks for another frame (returns
 * true). `wake()` starts it again after it stopped by itself.
 */
export function frameLoop(canvas: HTMLCanvasElement, frame: (now: number) => boolean) {
  let onScreen = false;
  let wanted = true;
  let handle = 0;

  const tick = (now: number) => {
    handle = 0;
    wanted = frame(now);
    schedule();
  };
  const schedule = () => {
    if (handle || !wanted || !onScreen || document.hidden) return;
    handle = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (handle) cancelAnimationFrame(handle);
    handle = 0;
  };

  const observer = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    if (onScreen) schedule();
    else stop();
  });
  observer.observe(canvas);
  const onVisibility = () => (document.hidden ? stop() : schedule());
  document.addEventListener("visibilitychange", onVisibility);

  return {
    wake() {
      wanted = true;
      schedule();
    },
    dispose() {
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}

/**
 * Every GL object a toy makes, so it can free them all and release its
 * context when it unmounts: a browser keeps only about 16 contexts.
 */
export function ownedBy(gl: WebGL2RenderingContext) {
  const programs: WebGLProgram[] = [];
  const textures: WebGLTexture[] = [];
  const framebuffers: WebGLFramebuffer[] = [];
  const arrays: WebGLVertexArrayObject[] = [];
  const buffers: WebGLBuffer[] = [];
  return {
    program(vertex: string, fragment: string) {
      // A program that fails to compile throws before it is returned; losing
      // the context in release() frees its shaders too.
      const p = createProgram(gl, vertex, fragment);
      programs.push(p.program);
      return p;
    },
    texture() {
      const t = gl.createTexture();
      textures.push(t);
      return t;
    },
    framebuffer() {
      const f = gl.createFramebuffer();
      framebuffers.push(f);
      return f;
    },
    vertexArray() {
      const v = gl.createVertexArray();
      arrays.push(v);
      return v;
    },
    buffer() {
      const b = gl.createBuffer();
      buffers.push(b);
      return b;
    },
    /** Frees one texture now (a resize replaces the state textures). */
    dropTexture(t: WebGLTexture) {
      const i = textures.indexOf(t);
      if (i >= 0) textures.splice(i, 1);
      if (!gl.isContextLost()) gl.deleteTexture(t);
    },
    dropFramebuffer(f: WebGLFramebuffer) {
      const i = framebuffers.indexOf(f);
      if (i >= 0) framebuffers.splice(i, 1);
      if (!gl.isContextLost()) gl.deleteFramebuffer(f);
    },
    release() {
      if (!gl.isContextLost()) {
        for (const p of programs) {
          for (const shader of gl.getAttachedShaders(p) ?? []) gl.deleteShader(shader);
          gl.deleteProgram(p);
        }
        textures.forEach((t) => gl.deleteTexture(t));
        framebuffers.forEach((f) => gl.deleteFramebuffer(f));
        arrays.forEach((v) => gl.deleteVertexArray(v));
        buffers.forEach((b) => gl.deleteBuffer(b));
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      programs.length = textures.length = framebuffers.length = arrays.length = buffers.length = 0;
    },
  };
}

export type Owned = ReturnType<typeof ownedBy>;

/**
 * GPU pacing. GL calls return at once and the GPU works through them later;
 * queue too much and the browser blocks the main thread until it catches up
 * (a 160 ms freeze at 4x CPU throttling, measured on the watercolour). So each
 * frame's work ends with a fence, and the next frame issues nothing until that
 * fence has passed.
 */
export function gpuPacer(gl: WebGL2RenderingContext) {
  let fence: WebGLSync | null = null;
  return {
    /** True while the GPU is still on the last frame's work. */
    behind(): boolean {
      if (!fence) return false;
      if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
      gl.deleteSync(fence);
      fence = null;
      return false;
    },
    /** Marks the end of this frame's work. */
    fence() {
      if (fence) gl.deleteSync(fence);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
    dispose() {
      if (fence && !gl.isContextLost()) gl.deleteSync(fence);
      fence = null;
    },
  };
}

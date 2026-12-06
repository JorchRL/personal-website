// Small WebGL2 helpers for this toy: textures and render targets (made
// through the shared `ownedBy` record, so unmount frees them), programs
// compiled without blocking the page (KHR_parallel_shader_compile where the
// browser has it, else one program per task), and the full-screen draw.

import type { Owned } from "../kit/webgl";

export type Gl = WebGL2RenderingContext;

export type Format = "rgba32f" | "rgba16f" | "rg32f" | "r32f" | "rgba8";

const FORMATS: Record<Format, (gl: Gl) => [number, number, number]> = {
  rgba32f: (gl) => [gl.RGBA32F, gl.RGBA, gl.FLOAT],
  rgba16f: (gl) => [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
  rg32f: (gl) => [gl.RG32F, gl.RG, gl.FLOAT],
  r32f: (gl) => [gl.R32F, gl.RED, gl.FLOAT],
  rgba8: (gl) => [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
};

export type TextureOptions = {
  filter?: "nearest" | "linear" | "mipmap";
  wrap?: "repeat" | "clamp";
  data?: ArrayBufferView | null;
  anisotropy?: number;
};

export function texture(gl: Gl, owned: Owned, w: number, h: number, format: Format, o: TextureOptions = {}) {
  const t = owned.texture();
  const [internal, fmt, type] = FORMATS[format](gl);
  gl.bindTexture(gl.TEXTURE_2D, t);
  const levels = o.filter === "mipmap" ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
  gl.texStorage2D(gl.TEXTURE_2D, levels, internal, w, h);
  if (o.data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, fmt, type, o.data);
  const min = o.filter === "mipmap" ? gl.LINEAR_MIPMAP_LINEAR : o.filter === "linear" ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.filter && o.filter !== "nearest" ? gl.LINEAR : gl.NEAREST);
  const wrap = o.wrap === "repeat" ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (o.anisotropy && o.anisotropy > 1) {
    const ext = gl.getExtension("EXT_texture_filter_anisotropic");
    if (ext) {
      const max = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(max, o.anisotropy));
    }
  }
  return t;
}

/** A framebuffer drawing into `colors` (in order), with an optional depth texture. */
export function target(gl: Gl, owned: Owned, colors: WebGLTexture[], depth?: WebGLTexture) {
  const fb = owned.framebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  colors.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0));
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers(colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
    throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
  }
  return fb;
}

export function depthTexture(gl: Gl, owned: Owned, w: number, h: number) {
  const t = owned.texture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/** Binds `tex` to texture unit `unit` and points the sampler uniform at it. */
export function bindTexture(gl: Gl, location: WebGLUniformLocation | null, unit: number, tex: WebGLTexture | null) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(location, unit);
}

export type Program = {
  program: WebGLProgram;
  u: (name: string) => WebGLUniformLocation | null;
};

export type ProgramSpec = { vertex: string; fragment: string };

/**
 * Compiles and links every program without holding the main thread for
 * long: with KHR_parallel_shader_compile the driver works in the
 * background and the promise waits on its completion status; without it,
 * each program is linked in its own task. Rejects with the info log.
 */
export async function buildPrograms<K extends string>(
  gl: Gl,
  specs: Record<K, ProgramSpec>,
  cancelled: () => boolean,
): Promise<Record<K, Program>> {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const made: { key: K; program: WebGLProgram; shaders: WebGLShader[] }[] = [];
  const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  for (const key of Object.keys(specs) as K[]) {
    const program = gl.createProgram();
    const shaders: WebGLShader[] = [];
    for (const [type, source] of [
      [gl.VERTEX_SHADER, specs[key].vertex],
      [gl.FRAGMENT_SHADER, specs[key].fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Could not create a shader");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      shaders.push(shader);
    }
    gl.linkProgram(program);
    made.push({ key, program, shaders });
    if (!parallel) await nextTask();
    if (cancelled()) break;
  }
  if (parallel) {
    while (!cancelled() && !made.every((m) => gl.getProgramParameter(m.program, parallel.COMPLETION_STATUS_KHR))) {
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
  }
  const out = {} as Record<K, Program>;
  for (const { key, program, shaders } of made) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost() && !cancelled()) {
      const logs = shaders.map((s) => gl.getShaderInfoLog(s)).join("\n");
      throw new Error(`Program "${key}" did not link: ${gl.getProgramInfoLog(program)}\n${logs}`);
    }
    for (const s of shaders) {
      gl.detachShader(program, s);
      gl.deleteShader(s);
    }
    const cache = new Map<string, WebGLUniformLocation | null>();
    out[key] = {
      program,
      u: (name) => {
        if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
        return cache.get(name) ?? null;
      },
    };
  }
  return out;
}

export function deletePrograms(gl: Gl, programs: Record<string, Program> | null) {
  if (!programs || gl.isContextLost()) return;
  for (const p of Object.values(programs)) gl.deleteProgram(p.program);
}

/** Draws the full-screen triangle (the vertex shader makes it from gl_VertexID). */
export function fullscreen(gl: Gl) {
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

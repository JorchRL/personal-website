// Render targets: a texture with its framebuffer, a pair of them to
// ping-pong (a pass reads one and writes the other), and the float formats
// this GPU can render to. 32-bit floats where the GPU can render them
// (EXT_color_buffer_float); else 16-bit, with which the pressure solve
// cannot reach a small residual and the multigrid solver is turned off;
// else no simulation (the still stays). The ink is always half float: it
// needs no more, and half floats filter in hardware everywhere.

import type { Owned } from "../kit/webgl";

export type Formats = {
  /** "fp32" or "fp16". */
  name: string;
  full: boolean;
  r: number;
  rg: number;
  rgba: number;
  type: number;
};

export function detectFormats(gl: WebGL2RenderingContext): Formats {
  if (gl.getExtension("EXT_color_buffer_float")) {
    return { name: "fp32", full: true, r: gl.R32F, rg: gl.RG32F, rgba: gl.RGBA32F, type: gl.FLOAT };
  }
  if (gl.getExtension("EXT_color_buffer_half_float")) {
    return { name: "fp16", full: false, r: gl.R16F, rg: gl.RG16F, rgba: gl.RGBA16F, type: gl.HALF_FLOAT };
  }
  throw new Error("Float render targets are not available");
}

export type Target = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };

export type Pair = {
  /** The one to read. */
  read: Target;
  /** The one to write. */
  write: Target;
  swap(): void;
};

type Options = { filter?: number; wrap?: number };

/** Makes a target: an immutable texture of this size and format, and a framebuffer drawing into it. */
export function target(gl: WebGL2RenderingContext, owned: Owned, w: number, h: number, internal: number, o: Options = {}): Target {
  const tex = owned.texture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
  const filter = o.filter ?? gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.wrap ?? gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.wrap ?? gl.CLAMP_TO_EDGE);
  const fb = owned.framebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
    throw new Error("Framebuffer incomplete");
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

export function pair(gl: WebGL2RenderingContext, owned: Owned, w: number, h: number, internal: number, o: Options = {}): Pair {
  const p = {
    read: target(gl, owned, w, h, internal, o),
    write: target(gl, owned, w, h, internal, o),
    swap() {
      [p.read, p.write] = [p.write, p.read];
    },
  };
  return p;
}

/** Frees a target's texture and framebuffer now (a change of quality replaces the grid). */
export function drop(owned: Owned, t: Target) {
  owned.dropTexture(t.tex);
  owned.dropFramebuffer(t.fb);
}

export function clear(gl: WebGL2RenderingContext, t: Target, value: [number, number, number, number] = [0, 0, 0, 0]) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.viewport(0, 0, t.w, t.h);
  gl.clearBufferfv(gl.COLOR, 0, value);
}

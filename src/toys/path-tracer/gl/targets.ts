// Float render targets and the scene's data textures. An accumulation target
// is a pair of RGBA32F textures read and written in turn (ping-pong): a pass
// reads the running sum from one and writes sum + sample into the other.

import type { Owned } from "../../kit/webgl";

export type Target = { texture: WebGLTexture; fbo: WebGLFramebuffer };

export function floatTexture(
  gl: WebGL2RenderingContext,
  owned: Owned,
  width: number,
  height: number,
  internal: number = gl.RGBA32F,
  data: Float32Array | null = null,
): WebGLTexture {
  const t = owned.texture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  const format = internal === gl.R32F ? gl.RED : gl.RGBA;
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, gl.FLOAT, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/** A framebuffer over one or more textures (MRT), checked complete. */
export function framebuffer(gl: WebGL2RenderingContext, owned: Owned, textures: WebGLTexture[]): WebGLFramebuffer {
  const f = owned.framebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
    throw new Error(`Float render target incomplete (0x${status.toString(16)})`);
  }
  return f;
}

export function target(gl: WebGL2RenderingContext, owned: Owned, w: number, h: number, internal: number = gl.RGBA32F): Target {
  const texture = floatTexture(gl, owned, w, h, internal);
  return { texture, fbo: framebuffer(gl, owned, [texture]) };
}

export function dropTarget(owned: Owned, t: Target) {
  owned.dropFramebuffer(t.fbo);
  owned.dropTexture(t.texture);
}

/** A ping-pong pair: `read` holds the sum so far, `write` receives the next one; `swap` after each pass. */
export class PingPong {
  read: Target;
  write: Target;
  constructor(
    private gl: WebGL2RenderingContext,
    private owned: Owned,
    w: number,
    h: number,
    internal: number = gl.RGBA32F,
  ) {
    this.read = target(gl, owned, w, h, internal);
    this.write = target(gl, owned, w, h, internal);
  }
  swap() {
    [this.read, this.write] = [this.write, this.read];
  }
  clear() {
    const gl = this.gl;
    for (const t of [this.read, this.write]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    }
  }
  dispose() {
    dropTarget(this.owned, this.read);
    dropTarget(this.owned, this.write);
  }
}

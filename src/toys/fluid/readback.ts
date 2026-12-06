// Reading the instruments back without stalling: the results row (16
// texels) is copied into a pixel buffer on the GPU, a fence marks the copy,
// and a later frame reads the buffer once the fence has passed. A plain
// readPixels would make the CPU wait for every queued pass first.
//
// The row's slots: 0 the largest |divergence| before the projection, 1 after
// it, 2 the largest velocity component, 3 the pressure's (|max|, max, −min),
// 4 the vorticity's, 5–15 the residual after each iteration.
//
// The buffer's usage is DYNAMIC_COPY, not STREAM_READ: with a READ usage,
// Chrome keeps a shadow copy of the buffer for readback and logs a
// performance warning on every request of this cycle. The read still waits
// for the fence, so it does not stall.

import type { Target } from "./targets";

export const SLOTS = 16;

export class Readback {
  private buffer: WebGLBuffer;
  private fence: WebGLSync | null = null;
  private data = new Float32Array(SLOTS * 4);

  /**
   * `works`: the results row is 32-bit float, from which reading RGBA as
   * FLOAT is always allowed. With only half floats there are no readings.
   */
  constructor(
    private gl: WebGL2RenderingContext,
    buffer: WebGLBuffer,
    readonly works: boolean,
  ) {
    this.buffer = buffer;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, SLOTS * 16, gl.DYNAMIC_COPY);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  }

  get busy(): boolean {
    return this.fence !== null;
  }

  /** Starts copying the results row; call after the passes that fill it. */
  request(results: Target) {
    if (this.fence || !this.works) return;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, results.fb);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.readPixels(0, 0, SLOTS, 1, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }

  /** The row, once the copy has finished; null until then. */
  poll(): Float32Array | null {
    const gl = this.gl;
    if (!this.fence) return null;
    if (gl.getSyncParameter(this.fence, gl.SYNC_STATUS) !== gl.SIGNALED) return null;
    gl.deleteSync(this.fence);
    this.fence = null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.data);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return this.data;
  }

  dispose() {
    if (this.fence && !this.gl.isContextLost()) this.gl.deleteSync(this.fence);
    this.fence = null;
  }
}

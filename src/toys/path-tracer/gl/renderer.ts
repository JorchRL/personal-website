// The renderer: owns the GL programs, the scene textures and the render
// targets, and runs the passes. It knows nothing of the page: engine.ts
// decides when to sample, present, reset and resize.
//
//   sample()   one path per pixel into the accumulation target (and, in a
//              comparison, one more into the second target with one
//              technique switched off)
//   present()  à-trous levels if denoising, then the display pass to the canvas
//   stats()    the 16 × 16 cell sums, read back without stalling (a pixel
//              buffer and a fence, collected a frame or more later)

import type { CameraFrame } from "../core/camera";
import type { EnvMap } from "../core/env";
import { rowsFor, TEX_W, type Packed } from "../core/pack";
import { SPECTRAL_MEAN } from "../core/spectral";
import type { Owned } from "../../kit/webgl";
import { INTEGRATOR_FRAGMENT } from "./glsl/integrator";
import { ATROUS_FRAGMENT, DISPLAY_FRAGMENT, GBUFFER_FRAGMENT, STATS_FRAGMENT } from "./glsl/passes";
import { compileAsync, type PendingProgram, type Program } from "./programs";
import { floatTexture, framebuffer, PingPong } from "./targets";

/** The switches a sample pass reads. */
export type Techniques = {
  nee: boolean;
  mis: boolean;
  rr: boolean;
  sobol: boolean;
  envIS: boolean;
  dispersion: boolean;
};

export type SampleParams = Techniques & {
  maxBounces: number;
  view: number;
  aperture: number;
  focus: number;
};

export type DisplayParams = {
  view: number;
  exposure: number;
  tonemap: number;
  maxBounces: number;
  denoise: boolean;
  compare: boolean;
  split: number;
  selected: number;
};

export type CellStats = {
  /** Σ radiance over pixels whose centre sees an object, and how many. */
  objectSum: [number, number, number];
  objectCount: number;
  /** Σ luminance of the mean, Σ variance of the mean, pixels counted. */
  lumSum: number;
  varSum: number;
  count: number;
  spp: number;
};

const ACCENT: [number, number, number] = [1, 0.247, 0.059];

export class Renderer {
  private pending: Record<string, PendingProgram>;
  private programs: Record<string, Program> | null = null;
  private prims: WebGLTexture | null = null;
  private nodes: WebGLTexture | null = null;
  private materials: WebGLTexture | null = null;
  private env: WebGLTexture | null = null;
  private envCdf: WebGLTexture | null = null;
  private envSize: [number, number] = [1, 1];
  private envRot = 0;
  private lights: Float32Array = new Float32Array(64);
  private lightCount = 0;
  private envProb = 0;

  private a: PingPong | null = null;
  private b: PingPong | null = null;
  private g: { normal: WebGLTexture; albedo: WebGLTexture; fbo: WebGLFramebuffer } | null = null;
  private den: PingPong | null = null;
  private statsFbo: WebGLFramebuffer | null = null;
  /** One pixel buffer per statistics target, read back after a fence. */
  private pbos: [WebGLBuffer, WebGLBuffer];
  private statsFence: WebGLSync | null = null;
  /** A read in flight when the sums restarted: its numbers are thrown away. */
  private statsStale = false;
  private statsSpp = 0;

  width = 0;
  height = 0;
  /** Samples in the main and the comparison targets. */
  spp = 0;
  sppB = 0;

  constructor(
    private gl: WebGL2RenderingContext,
    private owned: Owned,
  ) {
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("Float render targets are not available");
    this.pending = {
      integrator: compileAsync(gl, INTEGRATOR_FRAGMENT),
      gbuffer: compileAsync(gl, GBUFFER_FRAGMENT),
      atrous: compileAsync(gl, ATROUS_FRAGMENT),
      stats: compileAsync(gl, STATS_FRAGMENT),
      display: compileAsync(gl, DISPLAY_FRAGMENT),
    };
    gl.bindVertexArray(owned.vertexArray());
    this.pbos = [owned.buffer(), owned.buffer()];
    for (const b of this.pbos) {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
      // DYNAMIC_COPY, not STREAM_READ: with a READ usage Chrome keeps a shadow
      // copy for readback and logs a performance warning on every read. The
      // read still waits for its fence, so it does not stall.
      gl.bufferData(gl.PIXEL_PACK_BUFFER, 16 * 16 * 4 * 4, gl.DYNAMIC_COPY);
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  }

  /** True once every program has compiled and linked; call each frame until then. */
  poll(): boolean {
    if (this.programs) return true;
    if (!Object.values(this.pending).every((p) => p.done())) return false;
    this.programs = Object.fromEntries(Object.entries(this.pending).map(([k, p]) => [k, p.finish()]));
    return true;
  }

  // ---- scene data ----

  setScene(packed: Packed) {
    const gl = this.gl;
    const replace = (old: WebGLTexture | null, data: Float32Array) => {
      if (old) this.owned.dropTexture(old);
      return floatTexture(gl, this.owned, TEX_W, data.length / 4 / TEX_W, gl.RGBA32F, data);
    };
    this.prims = replace(this.prims, packed.prims);
    this.nodes = replace(this.nodes, packed.nodes);
    this.materials = replace(this.materials, packed.materials);
    this.lights = packed.lights;
    this.lightCount = packed.lightCount;
    this.envProb = packed.envProb;
  }

  setMaterials(data: Float32Array) {
    const gl = this.gl;
    if (!this.materials) return;
    gl.bindTexture(gl.TEXTURE_2D, this.materials);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_W, rowsFor(data.length / 4), gl.RGBA, gl.FLOAT, data);
  }

  setEnv(map: EnvMap, rotation: number) {
    const gl = this.gl;
    if (this.env) this.owned.dropTexture(this.env);
    if (this.envCdf) this.owned.dropTexture(this.envCdf);
    this.env = floatTexture(gl, this.owned, map.width, map.height, gl.RGBA32F, map.texels);
    this.envCdf = floatTexture(gl, this.owned, map.width + 1, map.height + 1, gl.R32F, map.cdf);
    this.envSize = [map.width, map.height];
    this.envRot = rotation;
  }

  // ---- targets ----

  resize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    const gl = this.gl;
    this.width = width;
    this.height = height;
    this.a?.dispose();
    this.b?.dispose();
    this.den?.dispose();
    if (this.g) {
      this.owned.dropFramebuffer(this.g.fbo);
      this.owned.dropTexture(this.g.normal);
      this.owned.dropTexture(this.g.albedo);
    }
    this.a = new PingPong(gl, this.owned, width, height);
    this.b = null;
    this.den = new PingPong(gl, this.owned, width, height);
    const normal = floatTexture(gl, this.owned, width, height, gl.RGBA16F);
    const albedo = floatTexture(gl, this.owned, width, height, gl.RGBA16F);
    this.g = { normal, albedo, fbo: framebuffer(gl, this.owned, [normal, albedo]) };
    if (!this.statsFbo) {
      this.statsFbo = framebuffer(gl, this.owned, [floatTexture(gl, this.owned, 16, 16), floatTexture(gl, this.owned, 16, 16)]);
    }
    this.spp = this.sppB = 0;
  }

  /** Starts the sums again (and the comparison's, if any); the G-buffer is drawn for this camera. */
  reset(cam: CameraFrame, compare: boolean) {
    const gl = this.gl;
    this.a?.clear();
    if (compare && !this.b) this.b = new PingPong(gl, this.owned, this.width, this.height);
    if (!compare && this.b) {
      this.b.dispose();
      this.b = null;
    }
    this.b?.clear();
    this.spp = this.sppB = 0;
    this.band = 0;
    this.statsStale = this.statsFence !== null;
    this.gbuffer(cam);
  }

  private bindScene(p: Program, first: number) {
    const gl = this.gl;
    const bind = (name: string, t: WebGLTexture | null, unit: number) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(p.u(name), unit);
    };
    bind("uPrims", this.prims, first);
    bind("uNodes", this.nodes, first + 1);
    bind("uMaterials", this.materials, first + 2);
    bind("uEnv", this.env, first + 3);
    bind("uEnvCdf", this.envCdf, first + 4);
  }

  private camera(p: Program, cam: CameraFrame) {
    const gl = this.gl;
    gl.uniform2f(p.u("uRes"), this.width, this.height);
    gl.uniform3fv(p.u("uCamPos"), cam.position);
    gl.uniform3fv(p.u("uCamRight"), cam.right);
    gl.uniform3fv(p.u("uCamUp"), cam.up);
    gl.uniform3fv(p.u("uCamFwd"), cam.forward);
    gl.uniform1f(p.u("uTanHalf"), cam.tanHalf);
  }

  private gbuffer(cam: CameraFrame) {
    const gl = this.gl;
    const p = this.programs!.gbuffer;
    gl.useProgram(p.program);
    this.bindScene(p, 0);
    this.camera(p, cam);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.g!.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * One path per pixel into the main target; with `off`, another into the
   * comparison target with those switches. With `bands` > 1 the pass is split
   * into horizontal bands, one per call: each band writes its rows of the
   * next sum, and only after the last band do the sums swap and the count go
   * up, so what is shown in between is always a whole sample count. Returns
   * true when a pass completed.
   */
  sample(cam: CameraFrame, params: SampleParams, off: Partial<Techniques> | null, bands = 1): boolean {
    const gl = this.gl;
    if (this.band >= bands) this.band = 0;
    const y0 = Math.floor((this.band * this.height) / bands);
    const y1 = Math.floor(((this.band + 1) * this.height) / bands);
    const last = this.band === bands - 1;
    if (bands > 1) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, y0, this.width, y1 - y0);
    }
    const p = this.programs!.integrator;
    gl.useProgram(p.program);
    this.bindScene(p, 1);
    this.camera(p, cam);
    gl.uniform1f(p.u("uAperture"), params.aperture);
    gl.uniform1f(p.u("uFocus"), params.focus);
    gl.uniform1i(p.u("uMaxBounces"), params.maxBounces);
    gl.uniform1i(p.u("uView"), params.view);
    gl.uniform3fv(p.u("uSpectralMean"), SPECTRAL_MEAN);
    gl.uniform2i(p.u("uEnvSize"), this.envSize[0], this.envSize[1]);
    gl.uniform1f(p.u("uEnvRot"), this.envRot);
    gl.uniform4fv(p.u("uLights"), this.lights);
    gl.uniform1i(p.u("uLightCount"), this.lightCount);
    gl.uniform1f(p.u("uEnvProb"), this.envProb);
    gl.viewport(0, 0, this.width, this.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u("uAccum"), 0);
    const run = (target: PingPong, t: Techniques, index: number) => {
      gl.uniform1ui(p.u("uSampleIndex"), index);
      gl.uniform1i(p.u("uNee"), t.nee ? 1 : 0);
      gl.uniform1i(p.u("uMis"), t.mis ? 1 : 0);
      gl.uniform1i(p.u("uRR"), t.rr ? 1 : 0);
      gl.uniform1i(p.u("uSobol"), t.sobol ? 1 : 0);
      gl.uniform1i(p.u("uEnvIS"), t.envIS ? 1 : 0);
      gl.uniform1i(p.u("uDispersion"), t.dispersion ? 1 : 0);
      gl.bindTexture(gl.TEXTURE_2D, target.read.texture);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.write.fbo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (last) target.swap();
    };
    run(this.a!, params, this.spp);
    if (off && this.b) run(this.b, { ...params, ...off }, this.sppB);
    gl.disable(gl.SCISSOR_TEST);
    this.band++;
    if (!last) return false;
    this.spp++;
    if (off && this.b) this.sppB++;
    return true;
  }

  /** Which band of a split pass comes next (0 when none is under way). */
  private band = 0;

  present(d: DisplayParams) {
    const gl = this.gl;
    const P = this.programs!;
    let denoised: WebGLTexture | null = null;
    if (d.denoise && this.spp > 0) {
      const p = P.atrous;
      gl.useProgram(p.program);
      gl.viewport(0, 0, this.width, this.height);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.g!.normal);
      gl.uniform1i(p.u("uNormalDepth"), 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.g!.albedo);
      gl.uniform1i(p.u("uAlbedoId"), 2);
      gl.uniform1f(p.u("uSpp"), this.spp);
      gl.uniform1i(p.u("uInput"), 0);
      gl.activeTexture(gl.TEXTURE0);
      for (let level = 0; level < 5; level++) {
        gl.uniform1i(p.u("uFirst"), level === 0 ? 1 : 0);
        gl.uniform1i(p.u("uStep"), 1 << level);
        gl.bindTexture(gl.TEXTURE_2D, level === 0 ? this.a!.read.texture : this.den!.read.texture);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.den!.write.fbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.den!.swap();
      }
      denoised = this.den!.read.texture;
    }
    const p = P.display;
    gl.useProgram(p.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    const bind = (name: string, t: WebGLTexture | null, unit: number) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(p.u(name), unit);
    };
    bind("uAccum", this.a!.read.texture, 0);
    bind("uAccumB", (this.b ?? this.a!).read.texture, 1);
    bind("uDenoised", denoised ?? this.a!.read.texture, 2);
    bind("uAlbedoId", this.g!.albedo, 3);
    gl.uniform1f(p.u("uSpp"), this.spp);
    gl.uniform1f(p.u("uSppB"), this.sppB);
    gl.uniform1i(p.u("uCompare"), d.compare && this.b ? 1 : 0);
    gl.uniform1f(p.u("uSplit"), d.split);
    gl.uniform1i(p.u("uUseDenoised"), denoised ? 1 : 0);
    gl.uniform1i(p.u("uView"), d.view);
    gl.uniform1f(p.u("uExposure"), d.exposure);
    gl.uniform1i(p.u("uTonemap"), d.tonemap);
    gl.uniform1i(p.u("uMaxBounces"), d.maxBounces);
    gl.uniform1i(p.u("uSelected"), d.selected);
    gl.uniform3fv(p.u("uAccent"), ACCENT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Starts a read of the cell sums, unless one is in flight. */
  requestStats(object = -1) {
    const gl = this.gl;
    if (this.statsFence || !this.statsFbo || this.spp === 0) return;
    const p = this.programs!.stats;
    gl.useProgram(p.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.a!.read.texture);
    gl.uniform1i(p.u("uAccum"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.g!.albedo);
    gl.uniform1i(p.u("uAlbedoId"), 1);
    gl.uniform1f(p.u("uSpp"), this.spp);
    gl.uniform1i(p.u("uObject"), object);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.statsFbo);
    gl.viewport(0, 0, 16, 16);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.pbos.forEach((b, i) => {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
      gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.FLOAT, 0);
    });
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.statsFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.statsSpp = this.spp;
  }

  /** The cell sums, once the read has landed; null until then. */
  collectStats(): CellStats | null {
    const gl = this.gl;
    if (!this.statsFence) return null;
    if (gl.getSyncParameter(this.statsFence, gl.SYNC_STATUS) !== gl.SIGNALED) return null;
    gl.deleteSync(this.statsFence);
    this.statsFence = null;
    const data = new Float32Array(16 * 16 * 4 * 2);
    this.pbos.forEach((b, i) => {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data, i * 1024, 1024);
    });
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    // Read even when stale (the buffers must be read before they are written again), then drop it.
    if (this.statsStale) {
      this.statsStale = false;
      return null;
    }
    const s: CellStats = { objectSum: [0, 0, 0], objectCount: 0, lumSum: 0, varSum: 0, count: 0, spp: this.statsSpp };
    for (let i = 0; i < 256; i++) {
      s.objectSum[0] += data[i * 4];
      s.objectSum[1] += data[i * 4 + 1];
      s.objectSum[2] += data[i * 4 + 2];
      s.objectCount += data[i * 4 + 3];
      const j = 1024 + i * 4;
      s.lumSum += data[j];
      s.varSum += data[j + 1];
      s.count += data[j + 2];
    }
    return s;
  }

  dispose() {
    const gl = this.gl;
    if (this.statsFence && !gl.isContextLost()) gl.deleteSync(this.statsFence);
    if (!gl.isContextLost()) for (const p of Object.values(this.pending)) gl.deleteProgram(p.program);
  }
}

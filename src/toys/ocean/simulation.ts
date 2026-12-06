// The FFT ocean on the GPU. The three cascades share an atlas: n texels
// wide, n rows per cascade, stacked. When the sea changes, the spectrum
// pass writes each cascade's h0 into its block. Every frame, one evolve
// pass fills the atlas with the packed spectra at time t, 2·log2(n)
// butterfly passes (rows, then each block's columns) turn them into the
// fields in space, ping-ponging between two pairs of RGBA32F textures, and
// one assemble pass per cascade writes that cascade's displacement,
// derivatives and foam into its own textures (half floats, wrapping, with
// mipmaps: the water samples them at every distance).
//
// One atlas instead of a texture per cascade cuts the passes a frame from
// 3 × 18 to 18 + 3 at n = 256; each pass has a fixed cost on a tiled GPU.

import type { Owned } from "../kit/webgl";
import type { Band, SeaParams } from "./spectrum";
import { REPEAT_S, gaussianNoise, jonswapAlpha, jonswapPeak, omegaSteps, waveNumber } from "./spectrum";
import { butterflyTable, butterflyTexels, log2Int } from "./fft";
import { bindTexture, fullscreen, target, texture, type Gl, type Program } from "./gpu";

export type SimPrograms = { spectrum: Program; evolve: Program; fft: Program; assemble: Program };

type Cascade = {
  band: Band;
  disp: WebGLTexture;
  deriv: WebGLTexture;
  foam: [WebGLTexture, WebGLTexture];
  out: [WebGLFramebuffer, WebGLFramebuffer];
  /** Which foam texture holds the latest. */
  current: 0 | 1;
};

export class FftOcean {
  readonly n: number;
  cascades: Cascade[] = [];
  /** The initial spectra, all cascades: (h0(k), conj h0(−k)). */
  h0: WebGLTexture;
  private h0Target: WebGLFramebuffer;
  private noise: WebGLTexture;
  private steps: WebGLTexture;
  private work: { a: WebGLTexture; b: WebGLTexture; target: WebGLFramebuffer }[] = [];
  private table: WebGLTexture;
  private dirty = true;
  private sea: SeaParams | null = null;
  private textures: WebGLTexture[] = [];
  private framebuffers: WebGLFramebuffer[] = [];

  constructor(
    private gl: Gl,
    private owned: Owned,
    private programs: SimPrograms,
    n: number,
    bands: Band[],
    seed = 1,
  ) {
    this.n = n;
    const rows = n * bands.length;
    const tex: typeof texture = (...args) => {
      const t = texture(...args);
      this.textures.push(t);
      return t;
    };
    const fb: typeof target = (...args) => {
      const f = target(...args);
      this.framebuffers.push(f);
      return f;
    };
    const table = butterflyTable(n, 1);
    this.table = tex(gl, owned, n, log2Int(n), "rgba32f", { data: butterflyTexels(table) });
    const noise = new Float32Array(n * rows * 2);
    bands.forEach((_, i) => noise.set(gaussianNoise(n, seed * 101 + i * 7919), i * n * n * 2));
    this.noise = tex(gl, owned, n, rows, "rg32f", { data: noise });
    // Each wave's frequency, in whole steps of 2π / REPEAT_S (the dispersion relation).
    const steps = new Float32Array(n * rows);
    bands.forEach((band, i) => {
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const k = Math.hypot(waveNumber(x, n, band.L), waveNumber(y, n, band.L));
          steps[(i * n + y) * n + x] = omegaSteps(k);
        }
    });
    this.steps = tex(gl, owned, n, rows, "r32f", { data: steps });
    this.h0 = tex(gl, owned, n, rows, "rgba32f");
    this.h0Target = fb(gl, owned, [this.h0]);
    for (let i = 0; i < 2; i++) {
      const a = tex(gl, owned, n, rows, "rgba32f");
      const b = tex(gl, owned, n, rows, "rgba32f");
      this.work.push({ a, b, target: fb(gl, owned, [a, b]) });
    }
    const opt = { filter: "mipmap" as const, wrap: "repeat" as const, anisotropy: 8 };
    this.cascades = bands.map((band) => {
      const disp = tex(gl, owned, n, n, "rgba16f", opt);
      const deriv = tex(gl, owned, n, n, "rgba16f", opt);
      const foam: [WebGLTexture, WebGLTexture] = [tex(gl, owned, n, n, "rgba16f", opt), tex(gl, owned, n, n, "rgba16f", opt)];
      return {
        band,
        disp,
        deriv,
        foam,
        out: [fb(gl, owned, [disp, deriv, foam[0]]), fb(gl, owned, [disp, deriv, foam[1]])],
        current: 0,
      };
    });
    // Foam starts at zero.
    for (const c of this.cascades) {
      for (const f of c.out) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  setSea(sea: SeaParams) {
    const s = this.sea;
    if (s && s.kind === sea.kind && s.wind === sea.wind && s.windDir === sea.windDir && s.fetch === sea.fetch && s.swell === sea.swell) return;
    this.sea = { ...sea };
    this.dirty = true;
  }

  /** The foam texture holding the latest foam for cascade i. */
  foam(i: number) {
    const c = this.cascades[i];
    return c.foam[c.current];
  }

  private spectrum() {
    const { gl, n } = this;
    const sea = this.sea!;
    const p = this.programs.spectrum;
    gl.useProgram(p.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.h0Target);
    bindTexture(gl, p.u("uNoise"), 0, this.noise);
    gl.uniform1f(p.u("uN"), n);
    gl.uniform1i(p.u("uKind"), sea.kind === "phillips" ? 0 : 1);
    gl.uniform1f(p.u("uWind"), sea.wind);
    gl.uniform1f(p.u("uWindDir"), sea.windDir);
    gl.uniform1f(p.u("uSwell"), sea.swell);
    gl.uniform1f(p.u("uAlpha"), jonswapAlpha(sea.wind, sea.fetch));
    gl.uniform1f(p.u("uPeak"), jonswapPeak(sea.wind, sea.fetch));
    this.cascades.forEach((c, i) => {
      gl.viewport(0, i * n, n, n);
      gl.uniform1i(p.u("uOffset"), i * n);
      gl.uniform1f(p.u("uL"), c.band.L);
      gl.uniform1f(p.u("uKLow"), c.band.kLow);
      gl.uniform1f(p.u("uKHigh"), Number.isFinite(c.band.kHigh) ? c.band.kHigh : 1e9);
      fullscreen(gl);
    });
    this.dirty = false;
  }

  /** The evolve pass and the FFT, for every cascade at once: the fields in space end up in work[result]. */
  private transform(t: number): number {
    const { gl, n } = this;
    const passes = log2Int(n);
    gl.viewport(0, 0, n, n * this.cascades.length);
    const ev = this.programs.evolve;
    gl.useProgram(ev.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.work[0].target);
    bindTexture(gl, ev.u("uH0"), 0, this.h0);
    bindTexture(gl, ev.u("uSteps"), 1, this.steps);
    gl.uniform1f(ev.u("uN"), n);
    gl.uniform1fv(ev.u("uPatch"), this.cascades.map((c) => c.band.L));
    // The CPU takes fract(t / REPEAT_S) in double precision; the shader only multiplies.
    gl.uniform1f(ev.u("uTau"), (((t / REPEAT_S) % 1) + 1) % 1);
    fullscreen(gl);

    const fft = this.programs.fft;
    gl.useProgram(fft.program);
    bindTexture(gl, fft.u("uTable"), 2, this.table);
    gl.uniform1i(fft.u("uN"), n);
    let src = 0;
    for (const vertical of [0, 1]) {
      gl.uniform1i(fft.u("uVertical"), vertical);
      for (let s = 0; s < passes; s++) {
        const dst = 1 - src;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.work[dst].target);
        bindTexture(gl, fft.u("uA"), 0, this.work[src].a);
        bindTexture(gl, fft.u("uB"), 1, this.work[src].b);
        gl.uniform1i(fft.u("uPass"), s);
        fullscreen(gl);
        src = dst;
      }
    }
    return src;
  }

  /** Steps the sea to time t (dt since the last step, for the foam); writes the enabled cascades. */
  update(t: number, dt: number, chop: number, enabled: boolean[], foamBias: number[] = [0.6, 0.6, 0.6]) {
    const { gl, n } = this;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    if (this.dirty && this.sea) this.spectrum();
    const src = this.transform(t);
    const as = this.programs.assemble;
    gl.useProgram(as.program);
    gl.viewport(0, 0, n, n);
    bindTexture(gl, as.u("uA"), 0, this.work[src].a);
    bindTexture(gl, as.u("uB"), 1, this.work[src].b);
    gl.uniform1f(as.u("uChop"), chop);
    gl.uniform1f(as.u("uDt"), Math.min(dt, 0.1));
    gl.uniform1f(as.u("uFoamDecay"), 2.6);
    this.cascades.forEach((c, i) => {
      if (!enabled[i]) return;
      const next = (1 - c.current) as 0 | 1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.out[next]);
      bindTexture(gl, as.u("uFoamPrev"), 2, c.foam[c.current]);
      gl.uniform1i(as.u("uOffset"), i * n);
      gl.uniform1f(as.u("uFoamBias"), foamBias[i]);
      fullscreen(gl);
      c.current = next;
    });
    this.cascades.forEach((c, i) => {
      if (!enabled[i]) return;
      for (const tex of [c.disp, c.deriv, c.foam[c.current]]) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Waits for the GPU to finish the last update, by reading back one texel it wrote. */
  finish() {
    const { gl } = this;
    const c = this.cascades[this.cascades.length - 1];
    gl.bindFramebuffer(gl.FRAMEBUFFER, c.out[c.current]);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, this.texel);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  private texel = new Float32Array(4);

  /** For the GPU check: the h0 atlas and the atlas holding the fields in space at time t. */
  debugTargets(t: number) {
    if (this.dirty && this.sea) this.spectrum();
    const src = this.transform(t);
    return { h0: this.h0Target, fields: this.work[src].target };
  }

  /** Frees every texture and framebuffer this simulation made (a new FFT size replaces it). */
  dispose() {
    for (const t of this.textures) this.owned.dropTexture(t);
    for (const f of this.framebuffers) this.owned.dropFramebuffer(f);
    this.textures = [];
    this.framebuffers = [];
  }
}

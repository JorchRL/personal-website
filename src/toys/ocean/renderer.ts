// The frame, pass by pass. Given a camera, a sun and a surface (the FFT
// cascades or the Gerstner waves), it draws:
//   1. the sky-view table, when the sun has moved;
//   2. the wake, the buoyancy probe (read back without stalling: a pixel
//      buffer and a fence, picked up a frame or two later);
//   3. into an HDR target: the sky, then the boat, then a copy of colour
//      and depth (what lies under the water), then the water over them;
//   4. the tone-mapped frame onto the canvas, and the inspection thumbnails.
// Where the GPU cannot render to float textures, the HDR targets are 8-bit
// with an invertible curve (HDR8) and only the Gerstner surface runs.

import { FULLSCREEN_VERTEX, type Owned } from "../kit/webgl";
import { boatMesh } from "./boat";
import { project, type Mat4 } from "./camera";
import { GERSTNER_WAVES, type Wave } from "./gerstner";
import {
  bindTexture,
  buildPrograms,
  deletePrograms,
  depthTexture,
  fullscreen,
  target,
  texture,
  type Gl,
  type Program,
  type ProgramSpec,
} from "./gpu";
import { BOAT_FRAG, BOAT_VERT, PROBE_FRAG, WAKE_FRAG } from "./shaders/scene";
import { COMPOSITE_FRAG, INSPECT_FRAG } from "./shaders/post";
import { ASSEMBLE_FRAG, EVOLVE_FRAG, FFT_FRAG, SPECTRUM_FRAG } from "./shaders/sim";
import { SKY_FRAG, SKY_LUT_FRAG } from "./shaders/sky";
import { WATER_FRAG, WATER_VERT } from "./shaders/water";
import type { FftOcean } from "./simulation";

type V3 = [number, number, number];

export const PROBE_POINTS = 32;
const WAKE_RES = 256;
const WAKE_SIZE = 128;
const SKY_W = 256;
const SKY_H = 128;

export type InspectMode = "spectrum" | "displacement" | "normals" | "jacobian" | "foam";
const INSPECT_INDEX: Record<InspectMode, number> = { spectrum: 0, displacement: 1, normals: 2, jacobian: 3, foam: 4 };

export type FrameInputs = {
  viewProj: Mat4;
  invViewProj: Mat4;
  eye: V3;
  /** The direction the camera faces. */
  forward: V3;
  near: number;
  far: number;
  fovY: number;
  sun: V3;
  sunLight: V3;
  night: number;
  exposure: number;
  toneMap: "agx" | "aces";
  time: number;
  /** FFT cascades, or null for the Gerstner sum. */
  sim: FftOcean | null;
  waves: Wave[];
  chop: number;
  cascadesOn: boolean[];
  toggles: { foam: boolean; sss: boolean; refraction: boolean; wake: boolean; wire: boolean };
  waveScale: number;
  /** Per cascade, then for the whole surface: the Jacobian below which foam forms. */
  foamBias: number[];
  foamTotal: number;
  fogDensity: number;
  boatModel: Mat4;
  lamp: number;
  inspect: { mode: InspectMode; rects: { x: number; y: number; w: number; h: number }[] } | null;
};

export type WakeInputs = { boat: [number, number]; forward: [number, number]; speed: number; slam: number; dt: number };

function programSpecs(hdr8: boolean): Record<string, ProgramSpec> {
  const base = hdr8 ? ["HDR8"] : [];
  const g = [...base, "GERSTNER"];
  const specs = {
    skyLut: { vertex: FULLSCREEN_VERTEX, fragment: withDefines(SKY_LUT_FRAG, base) },
    sky: { vertex: FULLSCREEN_VERTEX, fragment: withDefines(SKY_FRAG, base) },
    boat: { vertex: BOAT_VERT, fragment: withDefines(BOAT_FRAG, base) },
    waterG: { vertex: WATER_VERT(g), fragment: WATER_FRAG(g) },
    probeG: { vertex: FULLSCREEN_VERTEX, fragment: PROBE_FRAG(g) },
    wake: { vertex: FULLSCREEN_VERTEX, fragment: WAKE_FRAG },
    composite: { vertex: FULLSCREEN_VERTEX, fragment: withDefines(COMPOSITE_FRAG, base) },
    inspect: { vertex: FULLSCREEN_VERTEX, fragment: INSPECT_FRAG },
  };
  if (hdr8) return specs;
  return {
    ...specs,
    water: { vertex: WATER_VERT(base), fragment: WATER_FRAG(base) },
    probe: { vertex: FULLSCREEN_VERTEX, fragment: PROBE_FRAG(base) },
    spectrum: { vertex: FULLSCREEN_VERTEX, fragment: SPECTRUM_FRAG },
    evolve: { vertex: FULLSCREEN_VERTEX, fragment: EVOLVE_FRAG },
    fft: { vertex: FULLSCREEN_VERTEX, fragment: FFT_FRAG },
    assemble: { vertex: FULLSCREEN_VERTEX, fragment: ASSEMBLE_FRAG },
  };
}

/** Adds #define lines after the #version line of a shader written with header(). */
function withDefines(source: string, defines: string[]) {
  return source.replace("#version 300 es\n", `#version 300 es\n${defines.map((d) => `#define ${d}\n`).join("")}`);
}

export type Programs = Record<string, Program>;

export async function loadPrograms(gl: Gl, hdr8: boolean, cancelled: () => boolean): Promise<Programs> {
  return buildPrograms(gl, programSpecs(hdr8), cancelled) as Promise<Programs>;
}

export class Renderer {
  private hdr8: boolean;
  private empty: WebGLVertexArrayObject;
  private grid: { vao: WebGLVertexArrayObject; count: number; size: [number, number] } | null = null;
  private boat: { vao: WebGLVertexArrayObject; count: number };
  private skyLut: WebGLTexture;
  private skyTarget: WebGLFramebuffer;
  private skySun: V3 | null = null;
  private scene: {
    w: number;
    h: number;
    color: WebGLTexture;
    depth: WebGLTexture;
    fb: WebGLFramebuffer;
    refrColor: WebGLTexture;
    refrDepth: WebGLTexture;
    refrFb: WebGLFramebuffer;
  } | null = null;
  private wake: { tex: WebGLTexture[]; fb: WebGLFramebuffer[]; current: number; centre: [number, number] };
  private probe: { tex: WebGLTexture; fb: WebGLFramebuffer; pbo: WebGLBuffer; fence: WebGLSync | null; data: Float32Array };
  /** The latest probe results: height, nx, ny, nz per point; and when they were taken. */
  probeResult: Float32Array = new Float32Array(PROBE_POINTS * 4);
  probeFresh = false;

  constructor(
    private gl: Gl,
    private owned: Owned,
    private programs: Programs,
    hdr8: boolean,
  ) {
    this.hdr8 = hdr8;
    this.empty = owned.vertexArray();
    const fmt = hdr8 ? "rgba8" : "rgba16f";
    this.skyLut = texture(gl, owned, SKY_W, SKY_H, fmt, { filter: "mipmap" });
    gl.bindTexture(gl.TEXTURE_2D, this.skyLut);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    this.skyTarget = target(gl, owned, [this.skyLut]);

    // The boat's mesh.
    const mesh = boatMesh();
    const vao = owned.vertexArray();
    gl.bindVertexArray(vao);
    const attrib = (name: string, data: Float32Array, size: number) => {
      const loc = gl.getAttribLocation(programs.boat.program, name);
      const buf = owned.buffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      if (loc < 0) return;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attrib("aPos", mesh.positions, 3);
    attrib("aNormal", mesh.normals, 3);
    attrib("aColor", mesh.colors, 4);
    this.boat = { vao, count: mesh.positions.length / 3 };
    gl.bindVertexArray(null);

    // The wake.
    const wakeTex = [0, 1].map(() => texture(gl, owned, WAKE_RES, WAKE_RES, fmt, { filter: "linear" }));
    const wakeFb = wakeTex.map((t) => target(gl, owned, [t]));
    for (const fb of wakeFb) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    this.wake = { tex: wakeTex, fb: wakeFb, current: 0, centre: [0, 0] };

    // The probe: 32 × 1 floats where floats can be rendered; else unused (Gerstner floats on the CPU).
    const probeTex = texture(gl, owned, PROBE_POINTS, 1, hdr8 ? "rgba8" : "rgba32f");
    const pbo = owned.buffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    // DYNAMIC_COPY, not STREAM_READ: with a READ usage Chrome keeps a shadow
    // copy for readback and logs a performance warning on every
    // probe. The read still waits for its fence, so it does not stall.
    gl.bufferData(gl.PIXEL_PACK_BUFFER, PROBE_POINTS * 16, gl.DYNAMIC_COPY);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.probe = {
      tex: probeTex,
      fb: target(gl, owned, [probeTex]),
      pbo,
      fence: null,
      data: new Float32Array(PROBE_POINTS * 4),
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** The projected grid's mesh: cols × rows quads. */
  setGrid(cols: number, rows: number) {
    const { gl, owned } = this;
    if (this.grid && this.grid.size[0] === cols && this.grid.size[1] === rows) return;
    const verts = new Float32Array((cols + 1) * (rows + 1) * 2);
    for (let y = 0; y <= rows; y++)
      for (let x = 0; x <= cols; x++) {
        const i = 2 * (y * (cols + 1) + x);
        verts[i] = x / cols;
        verts[i + 1] = y / rows;
      }
    const idx = new Uint32Array(cols * rows * 6);
    let k = 0;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const a = y * (cols + 1) + x;
        const b = a + 1;
        const c = a + cols + 2;
        const d = a + cols + 1;
        idx.set([a, b, c, a, c, d], k);
        k += 6;
      }
    const vao = owned.vertexArray();
    gl.bindVertexArray(vao);
    const vb = owned.buffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    for (const p of [this.programs.water, this.programs.waterG]) {
      if (!p) continue;
      const loc = gl.getAttribLocation(p.program, "aGrid");
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      }
    }
    const ib = owned.buffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.grid = { vao, count: idx.length, size: [cols, rows] };
  }

  /** The HDR target at w × h (and its copy for what lies under the water). */
  setSize(w: number, h: number) {
    const { gl, owned } = this;
    if (this.scene && this.scene.w === w && this.scene.h === h) return;
    if (this.scene) {
      for (const t of [this.scene.color, this.scene.depth, this.scene.refrColor, this.scene.refrDepth]) owned.dropTexture(t);
      owned.dropFramebuffer(this.scene.fb);
      owned.dropFramebuffer(this.scene.refrFb);
    }
    const fmt = this.hdr8 ? "rgba8" : "rgba16f";
    const color = texture(gl, owned, w, h, fmt, { filter: "linear" });
    const depth = depthTexture(gl, owned, w, h);
    const refrColor = texture(gl, owned, w, h, fmt, { filter: "linear" });
    const refrDepth = depthTexture(gl, owned, w, h);
    this.scene = {
      w,
      h,
      color,
      depth,
      fb: target(gl, owned, [color], depth),
      refrColor,
      refrDepth,
      refrFb: target(gl, owned, [refrColor], refrDepth),
    };
  }

  private surfaceUniforms(p: Program, f: FrameInputs, units: number) {
    const { gl } = this;
    gl.uniform1f(p.u("uChop"), f.chop);
    gl.uniform1f(p.u("uTime"), f.time);
    if (f.sim) {
      const sim = f.sim;
      const L = sim.cascades.map((c) => c.band.L);
      gl.uniform3f(p.u("uPatch"), L[0], L[1], L[2]);
      gl.uniform3f(p.u("uTexel"), L[0] / sim.n, L[1] / sim.n, L[2] / sim.n);
      gl.uniform3f(p.u("uOn"), ...(f.cascadesOn.map((on) => (on ? 1 : 0)) as V3));
      let unit = units;
      for (let i = 0; i < 3; i++) {
        bindTexture(gl, p.u(`uDisp${i}`), unit++, sim.cascades[i].disp);
        bindTexture(gl, p.u(`uDeriv${i}`), unit++, sim.cascades[i].deriv);
        bindTexture(gl, p.u(`uFoam${i}`), unit++, sim.foam(i));
      }
      return unit;
    }
    const a = new Float32Array(GERSTNER_WAVES * 4);
    const b = new Float32Array(GERSTNER_WAVES * 2);
    f.waves.slice(0, GERSTNER_WAVES).forEach((w, i) => {
      a.set([w.dx, w.dz, w.k, w.w], 4 * i);
      b.set([w.amp, w.phase], 2 * i);
    });
    gl.uniform4fv(p.u("uWaveA"), a);
    gl.uniform2fv(p.u("uWaveB"), b);
    gl.uniform1i(p.u("uWaveCount"), Math.min(f.waves.length, GERSTNER_WAVES));
    return units;
  }

  private skyUniforms(p: Program, f: FrameInputs, unit: number) {
    const { gl } = this;
    bindTexture(gl, p.u("uSkyLut"), unit, this.skyLut);
    gl.uniform3f(p.u("uSun"), ...f.sun);
    gl.uniform3f(p.u("uSunLight"), ...f.sunLight);
    gl.uniform1f(p.u("uFogDensity"), f.fogDensity);
    gl.uniform3f(p.u("uCam"), ...f.eye);
  }

  /** Re-integrates the sky when the sun has moved. */
  updateSky(sun: V3) {
    const { gl } = this;
    const s = this.skySun;
    if (s && Math.abs(s[0] - sun[0]) + Math.abs(s[1] - sun[1]) + Math.abs(s[2] - sun[2]) < 1e-5) return false;
    this.skySun = [...sun];
    const p = this.programs.skyLut;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.empty);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyTarget);
    gl.viewport(0, 0, SKY_W, SKY_H);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.uniform3f(p.u("uSun"), ...sun);
    fullscreen(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.skyLut);
    gl.generateMipmap(gl.TEXTURE_2D);
    return true;
  }

  /** Moves the wake's square with the boat and adds this frame's foam. */
  updateWake(w: WakeInputs) {
    const { gl } = this;
    const texel = WAKE_SIZE / WAKE_RES;
    const centre: [number, number] = [Math.round(w.boat[0] / texel) * texel, Math.round(w.boat[1] / texel) * texel];
    const shift = [(centre[0] - this.wake.centre[0]) / texel, (centre[1] - this.wake.centre[1]) / texel];
    this.wake.centre = centre;
    const p = this.programs.wake;
    const next = 1 - this.wake.current;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.empty);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.wake.fb[next]);
    gl.viewport(0, 0, WAKE_RES, WAKE_RES);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    bindTexture(gl, p.u("uPrev"), 0, this.wake.tex[this.wake.current]);
    gl.uniform2f(p.u("uShift"), shift[0], shift[1]);
    gl.uniform1f(p.u("uSize"), WAKE_SIZE);
    gl.uniform2f(p.u("uCentre"), centre[0], centre[1]);
    gl.uniform2f(p.u("uBoat"), w.boat[0], w.boat[1]);
    gl.uniform2f(p.u("uForward"), w.forward[0], w.forward[1]);
    gl.uniform1f(p.u("uSpeed"), w.speed);
    gl.uniform1f(p.u("uSlam"), w.slam);
    gl.uniform1f(p.u("uDt"), Math.min(w.dt, 0.1));
    fullscreen(gl);
    this.wake.current = next;
  }

  /**
   * Asks for the surface under each query point (x, z) and collects the
   * answer to the previous ask if the GPU has finished it. Floats only.
   */
  runProbe(points: Float32Array, f: FrameInputs) {
    const { gl } = this;
    if (this.hdr8) return;
    const pr = this.probe;
    this.probeFresh = false;
    if (pr.fence) {
      if (gl.getSyncParameter(pr.fence, gl.SYNC_STATUS) !== gl.SIGNALED) return;
      // Read before deleting the fence: the browser checks it to serve the read from its copy.
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pr.pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pr.data);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteSync(pr.fence);
      pr.fence = null;
      this.probeResult.set(pr.data);
      this.probeFresh = true;
    }
    this.drawProbe(points, f);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pr.pbo);
    gl.readPixels(0, 0, PROBE_POINTS, 1, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    pr.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  private drawProbe(points: Float32Array, f: FrameInputs) {
    const { gl } = this;
    const p = f.sim ? this.programs.probe : this.programs.probeG;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.empty);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.probe.fb);
    gl.viewport(0, 0, PROBE_POINTS, 1);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    this.surfaceUniforms(p, f, 0);
    gl.uniform4fv(p.u("uQuery"), points);
    fullscreen(gl);
  }

  /** Runs the probe and reads it back at once. It waits for the GPU: startup and resets only. */
  probeNow(points: Float32Array, f: FrameInputs): Float32Array {
    const { gl } = this;
    const out = new Float32Array(PROBE_POINTS * 4);
    if (this.hdr8) return out;
    this.drawProbe(points, f);
    gl.readPixels(0, 0, PROBE_POINTS, 1, gl.RGBA, gl.FLOAT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }

  /** The scene into the HDR target, then tone-mapped onto the canvas (width × height). */
  draw(f: FrameInputs, width: number, height: number) {
    const { gl, scene, grid } = this;
    if (!scene || !grid) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
    gl.viewport(0, 0, scene.w, scene.h);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    // The sky, behind everything.
    gl.disable(gl.DEPTH_TEST);
    let p = this.programs.sky;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.empty);
    this.skyUniforms(p, f, 0);
    gl.uniformMatrix4fv(p.u("uInvViewProj"), false, f.invViewProj);
    gl.uniform1f(p.u("uNight"), f.night);
    fullscreen(gl);

    // The boat.
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    p = this.programs.boat;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.boat.vao);
    this.skyUniforms(p, f, 0);
    gl.uniformMatrix4fv(p.u("uViewProj"), false, f.viewProj);
    gl.uniformMatrix4fv(p.u("uModel"), false, f.boatModel);
    gl.uniform1f(p.u("uLamp"), f.lamp);
    gl.drawArrays(gl.TRIANGLES, 0, this.boat.count);

    // What lies under the water: a copy of colour and depth for the water to read.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.refrFb);
    gl.blitFramebuffer(0, 0, scene.w, scene.h, 0, 0, scene.w, scene.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);

    // The water.
    this.drawWater(f, scene);

    // Onto the canvas.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    p = this.programs.composite;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.empty);
    bindTexture(gl, p.u("uHdr"), 0, scene.color);
    gl.uniform1f(p.u("uExposure"), f.exposure);
    gl.uniform1i(p.u("uToneMap"), f.toneMap === "agx" ? 0 : 1);
    // The glare follows the sun on screen, fading as the disc sinks below the horizon.
    const s = project(f.viewProj, [f.eye[0] + f.sun[0] * 1e5, f.eye[1] + f.sun[1] * 1e5, f.eye[2] + f.sun[2] * 1e5]);
    const ahead = f.forward[0] * f.sun[0] + f.forward[1] * f.sun[1] + f.forward[2] * f.sun[2] > 0;
    const up = Math.max(0, Math.min(1, (f.sun[1] + 0.006) / 0.012));
    const g = ahead ? up : 0;
    gl.uniform3f(p.u("uGlareAt"), s[0] * 0.5 + 0.5, s[1] * 0.5 + 0.5, width / height);
    gl.uniform3f(p.u("uGlare"), f.sunLight[0] * g, f.sunLight[1] * g, f.sunLight[2] * g);
    fullscreen(gl);

    if (f.inspect && f.sim) this.drawInspect(f, height);
  }

  private drawWater(f: FrameInputs, scene: NonNullable<Renderer["scene"]>) {
    const { gl, grid } = this;
    if (!grid) return;
    const p = f.sim ? this.programs.water : this.programs.waterG;
    // The grid spans the screen from below its bottom edge to just above the horizon.
    const horizonY = horizonNdc(f.viewProj, f.eye, f.forward);
    const y0 = -1.3;
    const y1 = Math.min(horizonY + 0.04, 1.2);
    if (y1 <= y0) return;
    const [cols, rows] = grid.size;
    gl.useProgram(p.program);
    gl.bindVertexArray(grid.vao);
    let unit = this.surfaceUniforms(p, f, 0);
    this.skyUniforms(p, f, unit++);
    gl.uniformMatrix4fv(p.u("uViewProj"), false, f.viewProj);
    gl.uniformMatrix4fv(p.u("uInvViewProj"), false, f.invViewProj);
    gl.uniform4f(p.u("uGridNdc"), -1.2, 1.2, y0, y1);
    gl.uniform1f(p.u("uPlaneY"), Math.min(0, f.eye[1] - 2));
    gl.uniform1f(p.u("uMaxDist"), f.far * 0.8);
    gl.uniform1f(p.u("uRowAngle"), ((y1 - y0) / rows) * Math.tan(f.fovY / 2));
    gl.uniform2f(p.u("uGridSize"), cols, rows);
    gl.uniform2f(p.u("uScreen"), scene.w, scene.h);
    gl.uniform2f(p.u("uNearFar"), f.near, f.far);
    bindTexture(gl, p.u("uRefr"), unit++, scene.refrColor);
    bindTexture(gl, p.u("uRefrDepth"), unit++, scene.refrDepth);
    bindTexture(gl, p.u("uWake"), unit++, this.wake.tex[this.wake.current]);
    gl.uniform3f(p.u("uWakeArea"), this.wake.centre[0], this.wake.centre[1], WAKE_SIZE);
    gl.uniform1f(p.u("uWaveScale"), f.waveScale);
    gl.uniform1f(p.u("uFoamT"), f.foamTotal);
    const t = f.toggles;
    gl.uniform4f(p.u("uToggles"), +t.foam, +t.sss, +t.refraction, +t.wake);
    gl.uniform1f(p.u("uWire"), +t.wire);
    gl.drawElements(gl.TRIANGLES, grid.count, gl.UNSIGNED_INT, 0);
  }

  private drawInspect(f: FrameInputs, canvasHeight: number) {
    const { gl } = this;
    const sim = f.sim!;
    const p = this.programs.inspect;
    gl.useProgram(p.program);
    gl.bindVertexArray(this.empty);
    gl.enable(gl.SCISSOR_TEST);
    const mode = f.inspect!.mode;
    f.inspect!.rects.forEach((r, i) => {
      if (i >= sim.cascades.length) return;
      const c = sim.cascades[i];
      const y = canvasHeight - r.y - r.h;
      gl.viewport(r.x, y, r.w, r.h);
      gl.scissor(r.x, y, r.w, r.h);
      const tex =
        mode === "spectrum" ? sim.h0 : mode === "normals" ? c.deriv : mode === "foam" ? sim.foam(i) : c.disp;
      bindTexture(gl, p.u("uTex"), 0, tex);
      gl.uniform1i(p.u("uMode"), INSPECT_INDEX[mode]);
      gl.uniform1f(p.u("uScale"), mode === "displacement" ? [0.35, 1.2, 4][i] : 1);
      gl.uniform1f(p.u("uChop"), f.chop);
      gl.uniform2f(p.u("uBlock"), i, 1 / sim.cascades.length);
      fullscreen(gl);
    });
    gl.disable(gl.SCISSOR_TEST);
  }

  dispose() {
    const pr = this.probe;
    if (pr.fence && !this.gl.isContextLost()) this.gl.deleteSync(pr.fence);
    pr.fence = null;
    deletePrograms(this.gl, this.programs);
  }
}

/** Where the horizon (straight ahead, level, far away) lands on screen, in clip-space y. */
function horizonNdc(viewProj: Mat4, eye: V3, forward: V3): number {
  // The camera never rolls, so the horizon is a level line across the screen.
  const l = Math.hypot(forward[0], forward[2]) || 1;
  const far = 1e6;
  return project(viewProj, [eye[0] + (forward[0] / l) * far, eye[1], eye[2] + (forward[2] / l) * far])[1];
}

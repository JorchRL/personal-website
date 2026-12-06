// The GPU side: programs, buffers and the frame. A frame renders the sky,
// the stars, the planets and the Sun and Moon into a floating-point target
// (light adds up there without clipping), tone-maps it to the screen, then
// draws the lines over it. Where the browser cannot render to a float target,
// the same passes go to an 8-bit one and bright stars clip.
//
// Every GL object comes from `owned` (../../webgl.ts), so unmounting frees them all.

import type { Owned } from "../../kit/webgl";
import { FULLSCREEN_VERTEX } from "../../kit/webgl";
import type { Catalogue } from "../sky/catalogue";
import { bvToColour } from "../sky/colour";
import type { Mat3, Vec3 } from "../sky/spherical";
import {
  SEGMENT_FLOATS,
  STAR_FLOATS,
  boundarySegments,
  circle,
  figureSegments,
  horizonGrid,
  sphereGrid,
  starRecords,
  writeStar,
} from "./geometry";
import {
  DISC_FRAGMENT,
  DISC_VERTEX,
  LINES_FRAGMENT,
  LINES_VERTEX,
  MILKY_WAY_BAKE,
  SKY,
  STARS_FRAGMENT,
  STARS_VERTEX,
  TONEMAP,
} from "./shaders";
import { splitDouble } from "./camera";

export type LineLayer = {
  /** Which segment set. */
  set: "figures" | "boundaries" | "equatorial" | "ecliptic" | "horizonGrid" | "horizon" | "path" | "uncertainty";
  colour: Vec3;
  alpha: number;
  width: number;
  dash?: number;
  trim?: number;
  /** Frame → J2000 for direction sets. */
  frame?: Mat3;
  refract?: boolean;
  /** Per-constellation alphas (figures, boundaries). */
  groups?: Float32Array;
  /** How much shows below the horizon on the ground. */
  below?: number;
};

export type Frame = {
  width: number;
  height: number;
  focal: number;
  px: number;
  view: Mat3;
  horizon: Mat3;
  galactic: Mat3;
  cam: Vec3;
  ground: number;
  atmos: boolean;
  refract: boolean;
  twinkle: boolean;
  halo: boolean;
  tonemap: boolean;
  milky: number;
  light: number;
  limit: number;
  starCount: number;
  time: number;
  sunH: Vec3;
  moonH: Vec3;
  moonPhase: number;
  sun: { dir: Vec3; radius: number } | null;
  moon: { dir: Vec3; radius: number } | null;
  planets: { dir: Vec3; mag: number; bv: number }[];
  lines: LineLayer[];
  frameNo: number;
};

const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function createRenderer(gl: WebGL2RenderingContext, owned: Owned, cat: Catalogue, milkyOctaves: number) {
  const floatTarget = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
  gl.getExtension("OES_texture_float_linear");

  const skyProgram = owned.program(FULLSCREEN_VERTEX, SKY);
  const starProgram = owned.program(STARS_VERTEX, STARS_FRAGMENT);
  const discProgram = owned.program(DISC_VERTEX, DISC_FRAGMENT);
  const toneProgram = owned.program(FULLSCREEN_VERTEX, TONEMAP);
  const lineProgram = owned.program(LINES_VERTEX, LINES_FRAGMENT);
  const emptyVao = owned.vertexArray();

  // ---- the Milky Way, baked once ----
  const milkyTex = owned.texture();
  {
    const bake = owned.program(FULLSCREEN_VERTEX, MILKY_WAY_BAKE);
    const w = milkyOctaves > 4 ? 2048 : 1024;
    gl.bindTexture(gl.TEXTURE_2D, milkyTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, w / 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = owned.framebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, milkyTex, 0);
    gl.viewport(0, 0, w, w / 2);
    gl.useProgram(bake.program);
    gl.uniform1i(bake.uniform("uOctaves"), milkyOctaves);
    gl.bindVertexArray(emptyVao);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    owned.dropFramebuffer(fbo);
    gl.bindTexture(gl.TEXTURE_2D, milkyTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  // ---- stars ----
  const starVao = owned.vertexArray();
  const starBuf = owned.buffer();
  const stars = starRecords(cat);
  const instancedStars = (vao: WebGLVertexArrayObject, buf: WebGLBuffer, data: Float32Array, usage: number) => {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    const stride = STAR_FLOATS * 4;
    const attrs: [number, number, number][] = [
      [0, 3, 0],
      [1, 3, 3],
      [2, 4, 6],
      [3, 1, 10],
    ];
    for (const [loc, size, off] of attrs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off * 4);
      gl.vertexAttribDivisor(loc, 1);
    }
  };
  instancedStars(starVao, starBuf, stars, gl.STATIC_DRAW);
  const planetVao = owned.vertexArray();
  const planetBuf = owned.buffer();
  const planetData = new Float32Array(5 * STAR_FLOATS);
  instancedStars(planetVao, planetBuf, planetData, gl.DYNAMIC_DRAW);

  // ---- lines ----
  type Segments = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; count: number; infinite: boolean };
  const segments = (data: Float32Array, infinite: boolean, usage: number = gl.STATIC_DRAW): Segments => {
    const vao = owned.vertexArray();
    const buf = owned.buffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    const stride = SEGMENT_FLOATS * 4;
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 3, gl.FLOAT, false, stride, k * 12);
      gl.vertexAttribDivisor(k, 1);
    }
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(4, 1);
    return { vao, buf, count: data.length / SEGMENT_FLOATS, infinite };
  };
  const sets: Record<LineLayer["set"], Segments> = {
    figures: segments(figureSegments(cat), false),
    boundaries: segments(boundarySegments(cat), true),
    equatorial: segments(sphereGrid(15, 10, 80, 0), true),
    ecliptic: segments(sphereGrid(30, 20, 60, 0), true),
    horizonGrid: segments(horizonGrid(), true),
    horizon: segments(circle(0), true),
    path: segments(new Float32Array(0), false, gl.DYNAMIC_DRAW),
    uncertainty: segments(new Float32Array(0), false, gl.DYNAMIC_DRAW),
  };
  gl.bindVertexArray(null);

  // ---- the float target ----
  let target: { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number } | null = null;
  const ensureTarget = (w: number, h: number) => {
    if (target && target.w === w && target.h === h) return;
    if (target) {
      owned.dropTexture(target.tex);
      owned.dropFramebuffer(target.fbo);
    }
    const tex = owned.texture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (floatTarget) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = owned.framebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    target = { tex, fbo, w, h };
  };

  const mat = (loc: WebGLUniformLocation | null, m: Mat3) => gl.uniformMatrix3fv(loc, true, m);

  function draw(f: Frame) {
    ensureTarget(f.width, f.height);
    const t = target!;
    const ground = f.ground;
    const [camH, camL] = [f.cam.map((x) => splitDouble(x)[0]), f.cam.map((x) => splitDouble(x)[1])];

    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.viewport(0, 0, f.width, f.height);
    gl.disable(gl.BLEND);

    // Sky.
    gl.useProgram(skyProgram.program);
    const su = skyProgram.uniform;
    mat(su("uView"), f.view);
    mat(su("uHorizon"), f.horizon);
    mat(su("uGalactic"), f.galactic);
    gl.uniform2f(su("uViewport"), f.width, f.height);
    gl.uniform1f(su("uFocal"), f.focal);
    gl.uniform1f(su("uGround"), ground);
    gl.uniform3fv(su("uSunH"), f.sunH);
    gl.uniform3fv(su("uMoonH"), f.moonH);
    gl.uniform1f(su("uMoonPhase"), f.moonPhase);
    gl.uniform1f(su("uLight"), f.light);
    gl.uniform1f(su("uMilky"), f.milky);
    gl.uniform1f(su("uAtmos"), f.atmos ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, milkyTex);
    gl.uniform1i(su("uMilkyTex"), 0);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Stars and planets, added up.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(starProgram.program);
    const u = starProgram.uniform;
    mat(u("uView"), f.view);
    mat(u("uHorizon"), f.horizon);
    gl.uniform3fv(u("uCamHigh"), camH);
    gl.uniform3fv(u("uCamLow"), camL);
    gl.uniform2f(u("uViewport"), f.width, f.height);
    gl.uniform1f(u("uFocal"), f.focal);
    gl.uniform1f(u("uPx"), f.px);
    gl.uniform1f(u("uLimit"), f.limit);
    gl.uniform1f(u("uGround"), ground);
    gl.uniform1f(u("uRefract"), f.refract ? 1 : 0);
    gl.uniform1f(u("uExtinct"), f.atmos ? 1 : 0);
    gl.uniform1f(u("uTwinkle"), f.twinkle ? 1 : 0);
    gl.uniform1f(u("uTime"), f.time);
    gl.uniform1f(u("uHalo"), f.halo ? 1 : 0);
    gl.uniform1f(u("uEnergyScale"), floatTarget || !f.tonemap ? 1 : 0.5);
    gl.bindVertexArray(starVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, f.starCount);

    if (ground > 0.001 && f.planets.length) {
      f.planets.forEach((p, k) => {
        // Placed 1 pc away in their direction, so the absolute magnitude that gives their magnitude is m + 5.
        writeStar(planetData, k, p.dir, bvToColour(p.bv, 0.8), p.mag + 5, 0.3 + k * 0.1);
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, planetBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, planetData);
      gl.uniform3f(u("uCamHigh"), 0, 0, 0);
      gl.uniform3f(u("uCamLow"), 0, 0, 0);
      gl.uniform1f(u("uEnergyScale"), ground * (floatTarget || !f.tonemap ? 1 : 0.5));
      gl.bindVertexArray(planetVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, f.planets.length);
    }

    // The Sun and the Moon.
    if (ground > 0.001) {
      gl.useProgram(discProgram.program);
      const d = discProgram.uniform;
      mat(d("uView"), f.view);
      mat(d("uHorizon"), f.horizon);
      gl.uniform2f(d("uViewport"), f.width, f.height);
      gl.uniform1f(d("uFocal"), f.focal);
      gl.uniform1f(d("uGround"), ground);
      gl.uniform1f(d("uRefract"), f.refract ? 1 : 0);
      gl.bindVertexArray(emptyVao);
      if (f.sun) {
        gl.uniform3fv(d("uDir"), f.sun.dir);
        gl.uniform1f(d("uRadius"), (f.sun.radius * Math.PI) / 180);
        gl.uniform1f(d("uExtent"), 9);
        gl.uniform1i(d("uKind"), 0);
        gl.uniform1f(d("uIntensity"), ground);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      if (f.moon && f.sun) {
        gl.uniform3fv(d("uDir"), f.moon.dir);
        gl.uniform1f(d("uRadius"), (f.moon.radius * Math.PI) / 180);
        gl.uniform1f(d("uExtent"), 2.5);
        gl.uniform1i(d("uKind"), 1);
        const v = f.view;
        const s = f.sun.dir;
        gl.uniform3f(
          d("uSunView"),
          v[0] * s[0] + v[1] * s[1] + v[2] * s[2],
          v[3] * s[0] + v[4] * s[1] + v[5] * s[2],
          v[6] * s[0] + v[7] * s[1] + v[8] * s[2],
        );
        gl.uniform1f(d("uIntensity"), ground * 2.2);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }

    // To the screen.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, f.width, f.height);
    gl.disable(gl.BLEND);
    gl.useProgram(toneProgram.program);
    const tu = toneProgram.uniform;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.uniform1i(tu("uHdr"), 0);
    gl.uniform1f(tu("uTonemap"), f.tonemap ? 1 : 0);
    gl.uniform1f(tu("uExposure"), 1);
    gl.uniform1f(tu("uFrame"), (f.frameNo % 64) * 7.3);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Lines over the picture.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(lineProgram.program);
    const lu = lineProgram.uniform;
    mat(lu("uView"), f.view);
    mat(lu("uHorizon"), f.horizon);
    gl.uniform3fv(lu("uCamHigh"), camH);
    gl.uniform3fv(lu("uCamLow"), camL);
    gl.uniform2f(lu("uViewport"), f.width, f.height);
    gl.uniform1f(lu("uFocal"), f.focal);
    gl.uniform1f(lu("uGround"), ground);
    const ones = new Float32Array(90).fill(1);
    for (const layer of f.lines) {
      const set = sets[layer.set];
      if (!set.count || layer.alpha <= 0.002) continue;
      mat(lu("uFrame"), layer.frame ?? IDENTITY);
      gl.uniform1f(lu("uInfinite"), set.infinite ? 1 : 0);
      gl.uniform1f(lu("uRefract"), layer.refract && f.refract ? 1 : 0);
      gl.uniform1f(lu("uWidth"), layer.width * f.px);
      gl.uniform1f(lu("uTrim"), (layer.trim ?? 0) * f.px);
      gl.uniform1fv(lu("uGroupAlpha"), layer.groups ?? ones);
      gl.uniform1f(lu("uAlpha"), layer.alpha);
      gl.uniform3fv(lu("uColour"), layer.colour);
      gl.uniform1f(lu("uDash"), (layer.dash ?? 0) * f.px);
      gl.uniform1f(lu("uBelow"), layer.below ?? 0);
      gl.bindVertexArray(set.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, set.count);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  return {
    draw,
    floatTarget,
    /** Replaces a set that changes as the visitor moves: the path back to the Sun, or a distance's uncertainty. */
    setDynamic(name: "path" | "uncertainty", data: Float32Array) {
      const s = sets[name];
      gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      s.count = data.length / SEGMENT_FLOATS;
    },
  };
}

export type Renderer = ReturnType<typeof createRenderer>;

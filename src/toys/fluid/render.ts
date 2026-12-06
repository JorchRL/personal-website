// The display pass's inputs: the palette (the paper read from the page's
// own --paper token, three inks as absorbances against it, the lead of the
// obstacles and the ink of lines), the noise the flow view convolves, and
// the scales the instruments measured. The shader is shaders/display.ts.

import type { View } from "./params";
import { int, ivec, pass } from "./pass";
import type { Simulation } from "./sim";
import type { Owned } from "../kit/webgl";

type Program = { program: WebGLProgram; uniform: (name: string) => WebGLUniformLocation | null };

export const VIEWS: View[] = ["ink", "flow", "pressure", "vorticity", "divergence"];

/** sRGB hex to linear RGB. */
export function linear(hex: string): [number, number, number] {
  const n = parseInt(hex.trim().replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
}

/**
 * Each ink's colour at a concentration of 1 on the paper, as an absorbance:
 * K = −ln(colour / paper), per channel. Concentrations add absorbances.
 */
export const INKS = {
  sumi: "#2a2b31",
  prussian: "#1f426f",
  vermilion: "#cf4520",
};

function absorbance(ink: string, paper: [number, number, number]): [number, number, number] {
  const c = linear(ink);
  return c.map((v, i) => -Math.log(Math.max(v, 1e-4) / paper[i])) as [number, number, number];
}

export type Palette = {
  paper: [number, number, number];
  k: [number, number, number][];
  lead: [number, number, number];
  line: [number, number, number];
};

export function palette(paperHex: string, inkHex: string): Palette {
  const paper = linear(paperHex);
  return {
    paper,
    k: [INKS.sumi, INKS.prussian, INKS.vermilion].map((c) => absorbance(c, paper)),
    lead: linear("#3b3f46"),
    line: linear(inkHex),
  };
}

/** 256 × 256 white noise for the flow view, from a fixed seed so every visit draws the same strokes. */
export function noiseTexture(gl: WebGL2RenderingContext, owned: Owned): WebGLTexture {
  const data = new Uint8Array(256 * 256);
  let seed = 0x9e3779b9;
  for (let i = 0; i < data.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = (seed >>> 0) & 255;
  }
  const tex = owned.texture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

/** What the instruments measured, to scale the views. */
export type Scales = {
  pressure: [number, number];
  vorticity: number;
  divergence: number;
  speed: number;
};

export function draw(
  gl: WebGL2RenderingContext,
  prog: Program,
  sim: Simulation,
  noise: WebGLTexture,
  look: Palette,
  view: View,
  scales: Scales,
  canvas: [number, number],
  dpr: number,
  heat: boolean,
) {
  if (view === "flow") sim.updateCellVelocity();
  pass(gl, prog, { canvas }, {
    uInk: sim.ink.read.tex,
    uCellVel: sim.cellVel.tex,
    uP: sim.solver.x.read.tex,
    uCurl: sim.curl.tex,
    uDiv: sim.divAfter.tex,
    uMask: sim.mask.tex,
    uNoise: noise,
    uRes: canvas,
    uDpr: dpr,
    uN: ivec(sim.N, sim.M),
    uView: int(VIEWS.indexOf(view)),
    uPaper: look.paper,
    uK0: look.k[0],
    uK1: look.k[1],
    uK2: look.k[2],
    uLead: look.lead,
    uInkLine: look.line,
    uPRange: scales.pressure,
    uWScale: scales.vorticity,
    uDivRef: scales.divergence,
    uSpeedRef: scales.speed,
    uHeat: heat ? 1 : 0,
  });
}

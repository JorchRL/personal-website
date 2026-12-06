// Running a pass: one program drawn over a target (one full-screen
// triangle, so every texel runs the fragment shader once), with its
// uniforms given by name. Plain numbers are floats, arrays are float
// vectors, `int(n)` and `ivec(a, b)` are integers, `vec4s(...)` a uniform
// array, and a texture is bound to the next texture unit.

import type { Target } from "./targets";

type Program = { program: WebGLProgram; uniform: (name: string) => WebGLUniformLocation | null };

export type Value =
  | number
  | number[]
  | { int: number }
  | { ivec: [number, number] }
  | { vec4s: Float32Array }
  | { vec2s: Float32Array }
  | WebGLTexture;

export const int = (n: number): Value => ({ int: n });
export const ivec = (a: number, b: number): Value => ({ ivec: [a, b] });
export const vec4s = (a: Float32Array): Value => ({ vec4s: a });
export const vec2s = (a: Float32Array): Value => ({ vec2s: a });

/**
 * Texture units a pass left bound. A program keeps its sampler uniforms
 * between draws, so a sampler this pass does not set may still name a unit;
 * if that unit held the texture being drawn into, the draw would read and
 * write the same texture, which WebGL refuses. Units past this pass's own are
 * emptied.
 */
const bound = new WeakMap<WebGL2RenderingContext, number>();

export function setUniforms(gl: WebGL2RenderingContext, p: Program, uniforms: Record<string, Value>) {
  let unit = 0;
  for (const [name, v] of Object.entries(uniforms)) {
    const at = p.uniform(name);
    if (at === null) continue;
    if (typeof v === "number") gl.uniform1f(at, v);
    else if (Array.isArray(v)) {
      if (v.length === 2) gl.uniform2f(at, v[0], v[1]);
      else if (v.length === 3) gl.uniform3f(at, v[0], v[1], v[2]);
      else gl.uniform4f(at, v[0], v[1], v[2], v[3]);
    } else if ("int" in v) gl.uniform1i(at, v.int);
    else if ("ivec" in v) gl.uniform2i(at, v.ivec[0], v.ivec[1]);
    else if ("vec4s" in v) gl.uniform4fv(at, v.vec4s);
    else if ("vec2s" in v) gl.uniform2fv(at, v.vec2s);
    else {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, v as WebGLTexture);
      gl.uniform1i(at, unit++);
    }
  }
  for (let u = unit; u < (bound.get(gl) ?? 16); u++) {
    gl.activeTexture(gl.TEXTURE0 + u);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  bound.set(gl, unit);
}

/**
 * Draws `p` into `to` (or the canvas, with `canvas` as its size). `at`
 * draws into one texel only (a slot of a results row).
 */
export function pass(
  gl: WebGL2RenderingContext,
  p: Program,
  to: Target | { canvas: [number, number] },
  uniforms: Record<string, Value>,
  at?: [number, number],
) {
  gl.useProgram(p.program);
  if ("canvas" in to) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, to.canvas[0], to.canvas[1]);
  } else {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    if (at) gl.viewport(at[0], at[1], 1, 1);
    else gl.viewport(0, 0, to.w, to.h);
  }
  setUniforms(gl, p, uniforms);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

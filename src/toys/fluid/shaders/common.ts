// GLSL shared by the simulation's passes: the header, sampling the MAC
// grid's staggered velocity (u on vertical faces, v on horizontal ones) with
// a bilinear filter written out by hand (four texelFetch: exact in 32-bit
// floats, where the hardware filter's weights have 8 bits and some GPUs
// cannot filter float textures at all), the backtrace used by advection,
// and the boundary condition every pass that writes velocity applies.
//
// Coordinates are in cells: cell (i, j) spans [i, i+1] × [j, j+1], u(i, j)
// sits at (i, j + ½), v(i, j) at (i + ½, j). The velocity texture is
// (N+1) × (M+1) texels: red is u (valid for j < M), green is v (valid for
// i < N). The fine face-weight texture W holds, per texel, the weight of the
// face left of cell (i, j) in red and below it in green (0 = fixed by a
// wall, an obstacle or an inflow), and whether the cell is solved for in
// blue; see reference.ts.

export const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/** Bilinear sampling of any texture by texel coordinates, clamped to [0, hi]; also the four corners' min and max. */
export const BILERP = `
vec4 bilerp(sampler2D s, vec2 g, ivec2 hi, out vec4 mn, out vec4 mx) {
  g = clamp(g, vec2(0.0), vec2(hi));
  ivec2 a = ivec2(floor(g));
  ivec2 b = min(a + 1, hi);
  vec2 f = g - vec2(a);
  vec4 c00 = texelFetch(s, a, 0);
  vec4 c10 = texelFetch(s, ivec2(b.x, a.y), 0);
  vec4 c01 = texelFetch(s, ivec2(a.x, b.y), 0);
  vec4 c11 = texelFetch(s, b, 0);
  mn = min(min(c00, c10), min(c01, c11));
  mx = max(max(c00, c10), max(c01, c11));
  return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}
vec4 bilerp(sampler2D s, vec2 g, ivec2 hi) {
  vec4 mn, mx;
  return bilerp(s, g, hi, mn, mx);
}
`;

/** The velocity at any point, and the RK2 backtrace: where the fluid at p was k = dt/h seconds·cells⁻¹·units ago. */
export const VELOCITY = `
uniform sampler2D uVel;
uniform ivec2 uN;
float sampleU(sampler2D s, vec2 p) { return bilerp(s, p - vec2(0.0, 0.5), ivec2(uN.x, uN.y - 1)).r; }
float sampleV(sampler2D s, vec2 p) { return bilerp(s, p - vec2(0.5, 0.0), ivec2(uN.x - 1, uN.y)).g; }
vec2 velAt(vec2 p) { return vec2(sampleU(uVel, p), sampleV(uVel, p)); }
vec2 backtrace(vec2 p, float k) {
  vec2 mid = p - 0.5 * k * velAt(p);
  return p - k * velAt(mid);
}
`;

/**
 * The boundary condition: a fixed face (weight 0) takes the inflow's speed
 * if it is on the left wall within the inflow's rows, else zero; the
 * texture's unused texels (u in row M, v in column N) are zero.
 */
export const ENFORCE = `
uniform sampler2D uW;
uniform vec3 uInflow; // speed (units/s), first row, last row + 1 (cells)
vec2 enforce(ivec2 t, vec2 vel) {
  vec2 w = texelFetch(uW, t, 0).rg;
  float y = float(t.y) + 0.5;
  if (t.y >= uN.y) vel.x = 0.0;
  else if (w.r == 0.0) vel.x = (t.x == 0 && y > uInflow.y && y < uInflow.z) ? uInflow.x : 0.0;
  if (t.x >= uN.x) vel.y = 0.0;
  else if (w.g == 0.0) vel.y = 0.0;
  return vel;
}
`;

/** Whether a simulation cell is solid, from the obstacle mask (R8, N × M). */
export const SOLID = `
uniform sampler2D uMask;
bool solidAt(ivec2 c) {
  c = clamp(c, ivec2(0), uN - 1);
  return texelFetch(uMask, c, 0).r > 0.5;
}
`;

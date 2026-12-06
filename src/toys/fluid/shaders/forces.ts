// Forces and sources: what changes the flow other than its own motion.
// Splats from the pointer (velocity pulled toward the stroke's, ink added),
// the scenes' inflowing ink and heaters, vorticity confinement (Fedkiw,
// Stam and Jensen 2001: a force that spins up existing vortices, giving
// back some of the swirl numerical diffusion takes), buoyancy (Boussinesq:
// an upward force proportional to temperature), and viscosity, solved
// implicitly with Jacobi iterations so any viscosity is stable.
// Splat positions and radii are in simulation cells, velocities in units/s.

import { BILERP, ENFORCE, HEADER, VELOCITY } from "./common";

export const MAX_SPLATS = 16;

/** Pulls the velocity toward each splat's velocity, by its pull times a Gaussian of the distance. */
export const SPLAT_VELOCITY = `${HEADER}${BILERP}${VELOCITY}${ENFORCE}
uniform vec4 uS[${MAX_SPLATS}]; // x, y, radius (cells), pull
uniform vec2 uV[${MAX_SPLATS}]; // velocity (units/s)
uniform int uCount;
out vec4 outColor;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec2 vel = texelFetch(uVel, t, 0).rg;
  vec2 pu = vec2(float(t.x), float(t.y) + 0.5);
  vec2 pv = vec2(float(t.x) + 0.5, float(t.y));
  for (int k = 0; k < ${MAX_SPLATS}; k++) {
    if (k >= uCount) break;
    vec4 s = uS[k];
    vec2 du = pu - s.xy;
    vec2 dv = pv - s.xy;
    float r2 = s.z * s.z;
    vel.x = mix(vel.x, uV[k].x, s.w * exp(-dot(du, du) / r2));
    vel.y = mix(vel.y, uV[k].y, s.w * exp(-dot(dv, dv) / r2));
  }
  outColor = vec4(enforce(t, vel), 0.0, 0.0);
}
`;

/** Adds each splat's ink (and heat) by a Gaussian, on the ink's finer grid. */
export const SPLAT_INK = `${HEADER}
uniform sampler2D uInk;
uniform float uScale;
uniform vec4 uS[${MAX_SPLATS}];
uniform vec4 uC[${MAX_SPLATS}];
uniform int uCount;
out vec4 outColor;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uInk, t, 0);
  vec2 p = (vec2(t) + 0.5) / uScale;
  for (int k = 0; k < ${MAX_SPLATS}; k++) {
    if (k >= uCount) break;
    vec2 d = p - uS[k].xy;
    c += uC[k] * exp(-dot(d, d) / (uS[k].z * uS[k].z));
  }
  outColor = clamp(c, 0.0, 3.0);
}
`;

export const MAX_SOURCES = 4;

/**
 * The scenes' sources: rectangles (in cells) where ink and heat are set or
 * added every step. A striped source inks 35% of each band, clearing the
 * rest, so an inflow carries crisp streaklines.
 */
export const SOURCES = `${HEADER}
uniform sampler2D uInk;
uniform float uScale;
uniform float uRows; // cells per unit of height
uniform vec4 uRect[${MAX_SOURCES}];
uniform vec4 uC[${MAX_SOURCES}];
uniform vec2 uMode[${MAX_SOURCES}]; // add (1) or set (0), stripes per unit
uniform int uCount;
out vec4 outColor;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uInk, t, 0);
  vec2 p = (vec2(t) + 0.5) / uScale;
  for (int k = 0; k < ${MAX_SOURCES}; k++) {
    if (k >= uCount) break;
    vec4 r = uRect[k];
    if (p.x < r.x || p.x > r.z || p.y < r.y || p.y > r.w) continue;
    float on = uMode[k].y > 0.0 ? step(fract(p.y / uRows * uMode[k].y), 0.35) : 1.0;
    c = uMode[k].x > 0.5 ? c + uC[k] : uC[k] * on;
  }
  outColor = c;
}
`;

/**
 * The vorticity ω = ∂v/∂x − ∂u/∂y (1/s) at cell centres: the mean of the
 * circulation round the cell's four corners, where the MAC grid gives it
 * exactly from the faces that meet there.
 */
export const CURL = `${HEADER}
uniform sampler2D uVel;
uniform ivec2 uN;
uniform float uInvH;
out vec4 outColor;
float corner(ivec2 c) {
  // Circulation at the corner (i, j): v right minus v left, minus u above minus u below.
  ivec2 lo = max(c - 1, ivec2(0));
  ivec2 vr = ivec2(min(c.x, uN.x - 1), c.y);
  ivec2 vl = ivec2(lo.x, c.y);
  ivec2 ua = ivec2(c.x, min(c.y, uN.y - 1));
  ivec2 ub = ivec2(c.x, lo.y);
  return (texelFetch(uVel, vr, 0).g - texelFetch(uVel, vl, 0).g) - (texelFetch(uVel, ua, 0).r - texelFetch(uVel, ub, 0).r);
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float w = corner(c) + corner(c + ivec2(1, 0)) + corner(c + ivec2(0, 1)) + corner(c + ivec2(1, 1));
  outColor = vec4(0.25 * w * uInvH, 0.0, 0.0, 0.0);
}
`;

/**
 * Body forces on the faces: vorticity confinement, f = ε h (N × ω) with
 * N = ∇|ω| / |∇|ω||, evaluated at the two cells beside each face and
 * averaged; and buoyancy, f_y = β T, with the temperature T read from the
 * ink's alpha at the face.
 */
export const FORCES = `${HEADER}${BILERP}${VELOCITY}${ENFORCE}
uniform sampler2D uCurl;
uniform sampler2D uInk;
uniform float uScale;
uniform float uEps;
uniform float uBeta;
uniform float uH;
uniform float uDt;
out vec4 outColor;
float w(ivec2 c) { return texelFetch(uCurl, clamp(c, ivec2(0), uN - 1), 0).r; }
vec2 confine(ivec2 c) {
  c = clamp(c, ivec2(0), uN - 1);
  vec2 g = 0.5 * vec2(abs(w(c + ivec2(1, 0))) - abs(w(c - ivec2(1, 0))), abs(w(c + ivec2(0, 1))) - abs(w(c - ivec2(0, 1))));
  vec2 n = g / (length(g) + 1e-5);
  float o = w(c);
  return uEps * uH * vec2(n.y * o, -n.x * o);
}
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec2 vel = texelFetch(uVel, t, 0).rg;
  vec2 f = vec2(0.0);
  if (uEps > 0.0) {
    f.x = 0.5 * (confine(t - ivec2(1, 0)).x + confine(t).x);
    f.y = 0.5 * (confine(t - ivec2(0, 1)).y + confine(t).y);
  }
  if (uBeta > 0.0) {
    vec2 pv = vec2(float(t.x) + 0.5, float(t.y));
    float temp = bilerp(uInk, pv * uScale - 0.5, ivec2(uN) * int(uScale) - 1).a;
    f.y += uBeta * temp;
  }
  outColor = vec4(enforce(t, vel + uDt * f), 0.0, 0.0);
}
`;

/**
 * One Jacobi iteration of implicit viscosity, (1 + 4α) u − α Σ u_neighbour = u₀
 * with α = ν dt / h², per component on its own grid. A neighbour past the
 * grid's edge mirrors the face itself (no flux of momentum through the
 * domain's edge); fixed faces (zero at a wall) act as Dirichlet values.
 */
export const DIFFUSE = `${HEADER}${BILERP}${VELOCITY}${ENFORCE}
uniform sampler2D uU0;
uniform float uAlpha;
out vec4 outColor;
vec2 at(ivec2 c, ivec2 t) {
  vec2 self = texelFetch(uVel, t, 0).rg;
  vec2 v = texelFetch(uVel, clamp(c, ivec2(0), uN), 0).rg;
  bool outU = c.x < 0 || c.x > uN.x || c.y < 0 || c.y >= uN.y;
  bool outV = c.x < 0 || c.x >= uN.x || c.y < 0 || c.y > uN.y;
  return vec2(outU ? self.x : v.x, outV ? self.y : v.y);
}
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec2 s = at(t + ivec2(1, 0), t) + at(t - ivec2(1, 0), t) + at(t + ivec2(0, 1), t) + at(t - ivec2(0, 1), t);
  vec2 u0 = texelFetch(uU0, t, 0).rg;
  outColor = vec4(enforce(t, (u0 + uAlpha * s) / (1.0 + 4.0 * uAlpha)), 0.0, 0.0);
}
`;

/** The velocity at cell centres (the mean of opposite faces), for the display: half floats filter in hardware. */
export const CELL_VELOCITY = `${HEADER}
uniform sampler2D uVel;
out vec4 outColor;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 a = texelFetch(uVel, c, 0).rg;
  float u = 0.5 * (a.x + texelFetch(uVel, c + ivec2(1, 0), 0).r);
  float v = 0.5 * (a.y + texelFetch(uVel, c + ivec2(0, 1), 0).g);
  outColor = vec4(u, v, 0.0, 0.0);
}
`;

// Advection: carrying a field along the flow for one step. Semi-Lagrangian
// (Stam 1999): for each sample, trace back along the velocity (two-stage
// Runge–Kutta) and read the field there, bilinearly. Stable at any step, but
// each read averages four neighbours, which smears the field: numerical
// diffusion. The two corrections estimate that error by advecting forward
// and then backward, and remove it:
//   MacCormack (Selle et al. 2008): φ̂ = A(φ), φ̄ = A⁻¹(φ̂),
//     φ = φ̂ + ½(φ − φ̄);
//   BFECC (Kim et al. 2005): φ̄ = A⁻¹(A(φ)), φ̃ = φ + ½(φ − φ̄), φ = A(φ̃).
// Both can overshoot where the field is sharp, so each value is limited to
// the four samples it was interpolated from; outside them it falls back to
// the plain semi-Lagrangian value (Selle's limiter).
//
// uMode: 0 plain (read uSrc at the departure point; the backward pass is the
// same with uK negated), 1 MacCormack's final pass, 2 BFECC's final pass
// (uSrc is φ̃). uOrig is φ itself, uFwd the plain forward result, uBack the
// backward one. The caller passes a decay (dissipation) of 1 to every pass
// but the last.

import { BILERP, ENFORCE, HEADER, SOLID, VELOCITY } from "./common";

/** The velocity, both components; each from its own face position. */
export const ADVECT_VELOCITY = `${HEADER}${BILERP}${VELOCITY}${ENFORCE}
uniform sampler2D uSrc;
uniform sampler2D uOrig;
uniform sampler2D uFwd;
uniform sampler2D uBack;
uniform int uMode;
uniform float uK;
uniform float uDecay;
out vec4 outColor;

float limited(float c, float fallback, float lo, float hi) {
  return (c < lo || c > hi) ? fallback : c;
}

void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  ivec2 hiU = ivec2(uN.x, uN.y - 1);
  ivec2 hiV = ivec2(uN.x - 1, uN.y);
  vec2 gu = backtrace(vec2(float(t.x), float(t.y) + 0.5), uK) - vec2(0.0, 0.5);
  vec2 gv = backtrace(vec2(float(t.x) + 0.5, float(t.y)), uK) - vec2(0.5, 0.0);
  vec2 r;
  if (uMode == 0) {
    r = vec2(bilerp(uSrc, gu, hiU).r, bilerp(uSrc, gv, hiV).g);
  } else {
    vec4 loU, hiUc, loV, hiVc;
    bilerp(uOrig, gu, hiU, loU, hiUc);
    bilerp(uOrig, gv, hiV, loV, hiVc);
    vec2 f = texelFetch(uFwd, t, 0).rg;
    vec2 c = uMode == 1
      ? f + 0.5 * (texelFetch(uOrig, t, 0).rg - texelFetch(uBack, t, 0).rg)
      : vec2(bilerp(uSrc, gu, hiU).r, bilerp(uSrc, gv, hiV).g);
    r = vec2(limited(c.x, f.x, loU.r, hiUc.r), limited(c.y, f.y, loV.g, hiVc.g));
  }
  outColor = vec4(enforce(t, r * uDecay), 0.0, 0.0);
}
`;

/**
 * A cell-centred field (the ink: three pigments and temperature) on a grid
 * uScale times finer than the simulation's. Zero inside solid cells.
 */
export const ADVECT_SCALAR = `${HEADER}${BILERP}${VELOCITY}${SOLID}
uniform sampler2D uSrc;
uniform sampler2D uOrig;
uniform sampler2D uFwd;
uniform sampler2D uBack;
uniform int uMode;
uniform float uK;
uniform float uScale;
uniform vec4 uDecay;
out vec4 outColor;

void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  ivec2 hi = ivec2(uN) * int(uScale) - 1;
  vec2 p = (vec2(t) + 0.5) / uScale;
  vec2 g = backtrace(p, uK) * uScale - 0.5;
  vec4 r;
  if (uMode == 0) {
    r = bilerp(uSrc, g, hi);
  } else {
    vec4 lo, up;
    bilerp(uOrig, g, hi, lo, up);
    vec4 f = texelFetch(uFwd, t, 0);
    vec4 c = uMode == 1 ? f + 0.5 * (texelFetch(uOrig, t, 0) - texelFetch(uBack, t, 0)) : bilerp(uSrc, g, hi);
    r = mix(c, f, vec4(lessThan(c, lo)) + vec4(greaterThan(c, up)));
    r = max(r, vec4(0.0));
  }
  if (solidAt(ivec2(floor(p)))) r = vec4(0.0);
  outColor = r * uDecay;
}
`;

/** Resampling a velocity field from another grid (a change of quality): uRatio = old cells / new cells. */
export const RESAMPLE_VELOCITY = `${HEADER}${BILERP}
uniform ivec2 uN;
${ENFORCE}
uniform sampler2D uOld;
uniform ivec2 uOldN;
uniform float uRatio;
out vec4 outColor;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy);
  vec2 pu = vec2(float(t.x), float(t.y) + 0.5) * uRatio;
  vec2 pv = vec2(float(t.x) + 0.5, float(t.y)) * uRatio;
  float u = bilerp(uOld, pu - vec2(0.0, 0.5), ivec2(uOldN.x, uOldN.y - 1)).r;
  float v = bilerp(uOld, pv - vec2(0.5, 0.0), ivec2(uOldN.x - 1, uOldN.y)).g;
  outColor = vec4(enforce(t, vec2(u, v)), 0.0, 0.0);
}
`;

/** Resampling the ink (half floats filter in hardware). */
export const RESAMPLE_SCALAR = `${HEADER}
uniform sampler2D uOld;
uniform vec2 uSize;
out vec4 outColor;
void main() {
  outColor = texture(uOld, gl_FragCoord.xy / uSize);
}
`;

// The ripple tank, in two GLSL ES 3.0 passes over a grid of cells about half
// the frame's CSS width (RG32F, or RG16F where 32-bit float targets are
// missing; ping-ponged):
//
//   state  texture: r = u(t), g = u(t − 1)   (the wave's height now and one step ago)
//   medium texture: r = the local wave speed c, 0..1 (made on a 2D canvas: 0 is
//                   a wall, 0.6 the lens, 1 open water)
//
// step  → one leapfrog step of the scalar wave equation u_tt = c² ∇²u with a
//         five-point Laplacian: u(t+1) = 2u − u(t−1) + (c·0.5)² ∇²u. The 0.5 is
//         the Courant number (the wave moves half a cell a step), safely under
//         the 2D limit of 1/√2. Near the edges a sponge layer damps the wave
//         (quadratically in depth), so it leaves instead of reflecting back.
//         Sources add a sine at their phase; a strike adds one Mexican-hat kick.
// print → the field printed in ink: a 45° halftone screen (one dot per screen
//         cell, its area the local height through tanh), contour lines (dashed
//         where the height is negative), or five stepped tones. Walls print
//         solid; the lens is hatched with a ruled outline.

export const STEP_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uState;
uniform sampler2D uMedium;
uniform vec2 uSize;
uniform float uPhase;
uniform float uAmp;
uniform vec4 uSrc[16];   // x, y (cells), line source (1) or point (0), phase offset
uniform int uSrcN;
uniform vec4 uKick;      // x, y, radius, strength (0: none)
uniform float uSponge;   // the sponge layer's width in cells
uniform float uAbsorb;   // 1: the sponge damps; 0: the edges reflect
out vec4 outState;

float U(ivec2 p, ivec2 last) { return texelFetch(uState, clamp(p, ivec2(0), last), 0).r; }

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 last = ivec2(uSize) - 1;
  float c = texelFetch(uMedium, p, 0).r;
  if (c < 0.3) { outState = vec4(0.0); return; }   // a wall: u stays 0 (it reflects)
  vec2 s = texelFetch(uState, p, 0).rg;
  float u = s.r, up = s.g;
  float lap = U(p + ivec2(1, 0), last) + U(p - ivec2(1, 0), last) + U(p + ivec2(0, 1), last) + U(p - ivec2(0, 1), last) - 4.0 * u;
  vec2 q = vec2(p);
  float d = min(min(q.x, uSize.x - 1.0 - q.x), min(q.y, uSize.y - 1.0 - q.y));
  float sp = clamp(1.0 - d / uSponge, 0.0, 1.0) * uAbsorb;
  float damp = 0.0006 + 0.16 * sp * sp;
  float un = u + (u - up) * (1.0 - damp) + 0.25 * c * c * lap;
  for (int i = 0; i < 16; i++) {
    if (i >= uSrcN) break;
    vec4 S = uSrc[i];
    vec2 dd = q - S.xy;
    float w = S.z < 0.5 ? exp(-dot(dd, dd) / 2.25) : exp(-dd.x * dd.x / 2.25);
    un += uAmp * w * sin(uPhase + S.w);
  }
  if (uKick.w != 0.0) {
    vec2 dk = q - uKick.xy;
    float r2 = dot(dk, dk) / (uKick.z * uKick.z);
    un += uKick.w * (1.0 - r2) * exp(-r2);
  }
  un -= 0.02 * sp * sp * u;
  outState = vec4(un, u, 0.0, 1.0);
}
`;

export const PRINT_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uState;
uniform sampler2D uMedium;
uniform vec2 uSize;
uniform vec2 uRes;
uniform float uDpr;
uniform int uMode;       // 0 halftone, 1 contour, 2 tone
uniform float uGain;
uniform vec3 uPaper;
uniform vec3 uInk;
out vec4 outColor;

// The state is a float texture, not filterable everywhere: filter by hand.
float bil(sampler2D t, vec2 g) {
  vec2 f = g - 0.5;
  vec2 i = floor(f);
  vec2 w = f - i;
  ivec2 a = ivec2(i);
  ivec2 last = ivec2(uSize) - 1;
  float v00 = texelFetch(t, clamp(a, ivec2(0), last), 0).r;
  float v10 = texelFetch(t, clamp(a + ivec2(1, 0), ivec2(0), last), 0).r;
  float v01 = texelFetch(t, clamp(a + ivec2(0, 1), ivec2(0), last), 0).r;
  float v11 = texelFetch(t, clamp(a + ivec2(1, 1), ivec2(0), last), 0).r;
  return mix(mix(v00, v10, w.x), mix(v01, v11, w.x), w.y);
}

float tanh_(float x) { float e = exp(-2.0 * abs(x)); return sign(x) * (1.0 - e) / (1.0 + e); }

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 css = px / uDpr;
  vec2 toG = uSize / uRes * uDpr;
  vec2 g = css * toG;
  float aa = 0.75 / uDpr;
  float ink = 0.0;
  if (uMode == 0) {
    // One dot per cell of a screen turned 45°; the dot's area is the tone.
    const float cell = 4.6;
    const float A = 0.7853982;
    mat2 R = mat2(cos(A), sin(A), -sin(A), cos(A));
    vec2 r = R * css;
    vec2 cc = (floor(r / cell) + 0.5) * cell;
    vec2 cen = transpose(R) * cc;
    float u = bil(uState, cen * toG) * uGain;
    float tone = u > 0.0 ? 0.16 + 0.84 * tanh_(u) : 0.16 * (1.0 + tanh_(1.6 * u));
    float rad = cell * sqrt(tone / 3.14159) * 1.04;
    ink = 1.0 - smoothstep(rad - aa, rad + aa, length(r - cc));
  } else if (uMode == 1) {
    float u = bil(uState, g) * uGain;
    float f = u * 3.0;
    float fw = max(fwidth(f), 1e-5);
    float lv = floor(f + 0.5);
    float dl = abs(f - lv) / fw;
    float wpx = (lv == 0.0 ? 0.0 : (abs(lv) == 1.0 ? 0.9 : 1.25)) * uDpr;
    ink = 1.0 - smoothstep(wpx * 0.5 - 0.5, wpx * 0.5 + 0.5, dl);
    if (lv < 0.0) ink *= step(0.45, fract((css.x + css.y) / 7.0));
    ink *= 1.0 - smoothstep(0.35, 0.7, fw);   // lines closer than a pixel fade out
  } else {
    float u = bil(uState, g) * uGain;
    float v = tanh_(abs(u));
    ink = floor(v * 5.0 + 0.35) / 5.0;
    ink *= u > 0.0 ? 0.95 : 0.42;
  }
  float m = bil(uMedium, g);
  float fm = max(fwidth(m), 1e-4);
  float wall = 1.0 - smoothstep(0.3 - fm * 0.6, 0.3 + fm * 0.6, m);
  float glass = (1.0 - smoothstep(0.85, 0.95, m)) * (1.0 - wall);
  float h = abs(fract((css.x - css.y) / 5.0) - 0.5) * 5.0;
  float hatch = 1.0 - smoothstep(0.45 - aa, 0.45 + aa, h);
  float edge = (1.0 - smoothstep(0.5, 1.5, abs(m - 0.8) / fm)) * step(0.45, m);
  ink = max(ink * (1.0 - glass * 0.25), glass * hatch * 0.5);
  ink = max(ink, edge);
  ink = max(ink, wall);
  outColor = vec4(mix(uPaper, uInk, ink), 1.0);
}
`;

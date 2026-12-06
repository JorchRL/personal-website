// The simulation's passes on the GPU. The cascades share an atlas, n texels
// wide with n rows per cascade, stacked, so each pass transforms all of them
// at once (on a tiled GPU every pass has a fixed cost, so fewer is faster):
//   spectrum  h0(k) and conj(h0(−k)) from the noise and the sea's spectrum
//             (run only when the sea's parameters change);
//   evolve    the four packed spectra at time t;
//   fft       one butterfly pass, along rows or within each cascade's
//             columns, for both textures;
//   assemble  one cascade's fields, the Jacobian and the foam it leaves,
//             into that cascade's own wrapping, mipmapped textures.
// The formulas mirror spectrum.ts line for line; the tests check the CPU
// copy, and test/ocean-gpu.mjs checks this one against it on a real GPU.

import { COMPLEX, header } from "./common";


/** h0 for every texel: (h0(k), conj(h0(−k))). */
export const SPECTRUM_FRAG = `${header()}
uniform sampler2D uNoise;
uniform float uN;
uniform float uL;
uniform float uKLow;
uniform float uKHigh;
uniform int uKind;       // 0 Phillips, 1 JONSWAP
uniform float uWind;
uniform float uWindDir;
uniform float uSwell;
uniform float uAlpha;    // JONSWAP's α (from spectrum.ts)
uniform float uPeak;     // JONSWAP's ωp
uniform int uOffset;     // this cascade's first row in the atlas
out vec4 oH0;

const float ALPHA_PM = 0.0081;
const float SMALL_WAVE_M = 0.01;

float lnGamma(float x) {
  x -= 1.0;
  float a = 0.99999999999980993;
  a += 676.5203681218851 / (x + 1.0);
  a += -1259.1392167224028 / (x + 2.0);
  a += 771.32342877765313 / (x + 3.0);
  a += -176.61502916214059 / (x + 4.0);
  a += 12.507343278686905 / (x + 5.0);
  a += -0.13857109526572012 / (x + 6.0);
  a += 9.9843695780195716e-6 / (x + 7.0);
  a += 1.5056327351493116e-7 / (x + 8.0);
  float t = x + 7.5;
  return 0.5 * log(2.0 * PI) + (x + 0.5) * log(t) - t + log(a);
}

float jonswap(float w) {
  float sigma = w <= uPeak ? 0.07 : 0.09;
  float r = exp(-(w - uPeak) * (w - uPeak) / (2.0 * sigma * sigma * uPeak * uPeak));
  float q = uPeak / w;
  return uAlpha * G * G / pow(w, 5.0) * exp(-1.25 * q * q * q * q) * pow(3.3, r);
}

float spreadExponent(float w) {
  float sp = 11.5 * pow(G / (uPeak * uWind), 2.5);
  float s = w <= uPeak ? sp * pow(w / uPeak, 5.0) : sp * pow(w / uPeak, -2.5);
  return s + 16.0 * tanh(uPeak / w) * uSwell * uSwell;
}

float spread(float theta, float s) {
  float q = exp(lnGamma(s + 1.0) - lnGamma(s + 0.5)) / (2.0 * sqrt(PI));
  return q * pow(abs(cos(theta * 0.5)), 2.0 * s);
}

float waveSpectrum(vec2 kv) {
  float k = length(kv);
  if (k == 0.0) return 0.0;
  float theta = atan(kv.y, kv.x) - uWindDir;
  theta = mod(theta + PI, 2.0 * PI) - PI;
  float damp = exp(-k * k * SMALL_WAVE_M * SMALL_WAVE_M);
  if (uKind == 0) {
    float L = uWind * uWind / G;
    float c = cos(theta);
    float d = c > 0.0 ? (2.0 / PI) * c * c : 0.0;
    float kl = k * L;
    return (ALPHA_PM / 2.0) / (k * k * k * k) * exp(-1.0 / (kl * kl)) * d * damp;
  }
  float w = sqrt(G * k);
  float dwdk = G / (2.0 * w);
  return jonswap(w) * dwdk / k * spread(theta, spreadExponent(w)) * damp;
}

vec2 amplitude(ivec2 p) {
  int n = int(uN);
  if (p.x == n / 2 || p.y == n / 2) return vec2(0.0);
  vec2 m = vec2(p);
  m = mix(m, m - uN, step(uN * 0.5, m));
  vec2 kv = 2.0 * PI * m / uL;
  float k = length(kv);
  if (k < uKLow || k >= uKHigh) return vec2(0.0);
  float dk = 2.0 * PI / uL;
  return texelFetch(uNoise, p + ivec2(0, uOffset), 0).xy * dk * sqrt(waveSpectrum(kv) / 4.0);
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) - ivec2(0, uOffset);
  int n = int(uN);
  ivec2 q = ivec2((n - p.x) % n, (n - p.y) % n);
  vec2 h = amplitude(p);
  vec2 m = amplitude(q);
  oH0 = vec4(h, m.x, -m.y);
}
`;

/** The packed spectra at time t: A = (Dx + i Dz, h + i Dxz), B = (hx + i hz, Dxx + i Dzz). */
export const EVOLVE_FRAG = `${header()}
${COMPLEX}
uniform sampler2D uH0;
uniform sampler2D uSteps; // ω / OMEGA_0 for each texel, a whole number, from spectrum.ts
uniform float uN;
uniform float uPatch[3]; // each cascade's size: the atlas stacks them, n rows each
uniform float uTau;      // fract(t / REPEAT_S), from the CPU in double precision
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int n = int(uN);
  int cascade = p.y / n;
  vec2 m = vec2(p.x, p.y - cascade * n);
  m = mix(m, m - uN, step(uN * 0.5, m));
  vec2 k = 2.0 * PI * m / uPatch[cascade];
  float kl = length(k);
  if (kl == 0.0) {
    oA = vec4(0.0);
    oB = vec4(0.0);
    return;
  }
  // The dispersion relation, ω = √(g k) rounded to whole steps, is computed once on
  // the CPU (omegaSteps in spectrum.ts): one source, and no rounding that differs.
  float steps = texelFetch(uSteps, p, 0).x;
  float phase = 2.0 * PI * fract(steps * uTau);
  vec2 e = vec2(cos(phase), sin(phase));
  vec4 h0 = texelFetch(uH0, p, 0);
  vec2 h = cmul(h0.xy, vec2(e.x, -e.y)) + cmul(h0.zw, e);
  vec2 ih = vec2(-h.y, h.x);
  vec2 u = k / kl;
  float dxx = -k.x * k.x / kl;
  float dzz = -k.y * k.y / kl;
  float dxz = -k.x * k.y / kl;
  oA = vec4(pack(u.x * ih, u.y * ih), pack(h, dxz * h));
  oB = vec4(pack(k.x * ih, k.y * ih), pack(dxx * h, dzz * h));
}
`;

/** One butterfly pass: out[j] = in[a] + w · in[b], from the table's texel (j, pass). */
export const FFT_FRAG = `${header()}
${COMPLEX}
uniform sampler2D uA;
uniform sampler2D uB;
uniform sampler2D uTable;
uniform int uPass;
uniform int uVertical;
uniform int uN;
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  // Columns run within one cascade's block of the atlas.
  int base = (p.y / uN) * uN;
  int j = uVertical == 1 ? p.y - base : p.x;
  vec4 t = texelFetch(uTable, ivec2(j, uPass), 0);
  ivec2 pa = uVertical == 1 ? ivec2(p.x, base + int(t.z)) : ivec2(int(t.z), p.y);
  ivec2 pb = uVertical == 1 ? ivec2(p.x, base + int(t.w)) : ivec2(int(t.w), p.y);
  vec4 a = texelFetch(uA, pa, 0);
  vec4 b = texelFetch(uA, pb, 0);
  oA = vec4(a.xy + cmul(t.xy, b.xy), a.zw + cmul(t.xy, b.zw));
  a = texelFetch(uB, pa, 0);
  b = texelFetch(uB, pb, 0);
  oB = vec4(a.xy + cmul(t.xy, b.xy), a.zw + cmul(t.xy, b.zw));
}
`;

/**
 * The fields in space, and the foam. The Jacobian of the horizontal map
 * x → x + λD(x), J = (1 + λDxx)(1 + λDzz) − (λDxz)², falls below 1 where
 * the surface is squeezed toward a crest and below 0 where it folds over:
 * foam is injected there and decays over a few seconds.
 */
export const ASSEMBLE_FRAG = `${header()}
uniform sampler2D uA;
uniform sampler2D uB;
uniform sampler2D uFoamPrev;
uniform float uChop;
uniform float uDt;
uniform float uFoamBias;
uniform float uFoamDecay;
uniform int uOffset;     // this cascade's first row in the atlas
layout(location = 0) out vec4 oDisp;   // Dx, h, Dz, J
layout(location = 1) out vec4 oDeriv;  // hx, hz, Dxx, Dzz
layout(location = 2) out vec4 oFoam;   // foam, Dxz

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uA, p + ivec2(0, uOffset), 0);
  vec4 b = texelFetch(uB, p + ivec2(0, uOffset), 0);
  float dxz = a.w;
  float J = (1.0 + uChop * b.z) * (1.0 + uChop * b.w) - uChop * uChop * dxz * dxz;
  float foam = texelFetch(uFoamPrev, p, 0).x * exp(-uDt / uFoamDecay);
  foam += clamp((uFoamBias - J) * 8.0, 0.0, 1.0) * uDt * 3.0;
  oDisp = vec4(a.x, a.z, a.y, J);
  oDeriv = b;
  oFoam = vec4(min(foam, 1.5), dxz, 0.0, 1.0);
}
`;

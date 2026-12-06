// GLSL shared by the terrain, water, sky and instance shaders: reading the
// heightfield, the detail noise (the same as core/noise.ts and
// core/detail.ts, bit for bit in the hash), the sky and the aerial
// perspective, and the tone map. Every material writes final display
// colour itself: linear light, exposure, ACES, sRGB.

import { CELL, N } from "../core/field";
import { DETAIL_OCTAVES, DETAIL_SEED } from "../core/detail";

const f = (x: number) => (Number.isInteger(x) ? `${x}.0` : `${x}`);

/** The heightfield: point samples every CELL metres from (0, 0); read bilinearly by hand (R32F has no filtering). */
export const HEIGHT_GLSL = /* glsl */ `
uniform highp sampler2D uHeight;
uniform float uHeightScale;   // stage 1 shows the unitless fractal at this many metres
const float CELL = ${f(CELL)};
const float NCELLS = ${f(N)};
const float EXTENT = ${f((N - 1) * CELL)};

float heightAt(highp sampler2D tex, vec2 p) {
  vec2 g = clamp(p / CELL, vec2(0.0), vec2(NCELLS - 1.001));
  ivec2 i = ivec2(floor(g));
  vec2 t = g - vec2(i);
  float a = texelFetch(tex, i, 0).r;
  float b = texelFetch(tex, i + ivec2(1, 0), 0).r;
  float c = texelFetch(tex, i + ivec2(0, 1), 0).r;
  float d = texelFetch(tex, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y) * uHeightScale;
}
`;

/** Gradient noise: the hash, the 16 directions and the quintic fade of core/noise.ts. */
export const NOISE_GLSL = /* glsl */ `
const float GS = 0.9238795325112867;
const float GC = 0.3826834323650898;
const float GR = 0.7071067811865476;
const vec2 GRAD[16] = vec2[16](
  vec2(1.0, 0.0), vec2(GS, GC), vec2(GR, GR), vec2(GC, GS), vec2(0.0, 1.0), vec2(-GC, GS), vec2(-GR, GR), vec2(-GS, GC),
  vec2(-1.0, 0.0), vec2(-GS, -GC), vec2(-GR, -GR), vec2(-GC, -GS), vec2(0.0, -1.0), vec2(GC, -GS), vec2(GR, -GR), vec2(GS, -GC));

uint hash2(int ix, int iy, uint seed) {
  uint h = (uint(ix) * 0x27d4eb2du) ^ (uint(iy) * 0x165667b1u) ^ seed;
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return h ^ (h >> 15u);
}

float gnoise(vec2 p, uint seed) {
  vec2 c = floor(p);
  vec2 f = p - c;
  ivec2 i = ivec2(c);
  vec2 g00 = GRAD[int(hash2(i.x, i.y, seed) & 15u)];
  vec2 g10 = GRAD[int(hash2(i.x + 1, i.y, seed) & 15u)];
  vec2 g01 = GRAD[int(hash2(i.x, i.y + 1, seed) & 15u)];
  vec2 g11 = GRAD[int(hash2(i.x + 1, i.y + 1, seed) & 15u)];
  float n00 = dot(g00, f);
  float n10 = dot(g10, f - vec2(1.0, 0.0));
  float n01 = dot(g01, f - vec2(0.0, 1.0));
  float n11 = dot(g11, f - vec2(1.0));
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y) * 1.4142135623730951;
}

/** The ground's fine detail, metres (core/detail.ts). */
float detailAt(vec2 p) {
  float s = 0.0;
${DETAIL_OCTAVES.map(([w, a], o) => `  s += ${f(a)} * gnoise(p / ${f(w)}, ${DETAIL_SEED + o}u);`).join("\n")}
  return s;
}

/** Cheap value noise in 3D, for rock strata and mottling (not shared with the CPU). */
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1, 0, 0)), u.x), mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), u.x), mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
`;

/**
 * The sky and the air. Single scattering in closed form: light from the sun
 * is scattered toward the eye by air (Rayleigh: blue, scattered both ways)
 * and haze (Mie: grey, scattered forward, the glow round the sun), and dimmed
 * on its way through both. Optical depth along a direction comes from an
 * air-mass formula (Kasten and Young) instead of an integral. The ground uses
 * the same terms over its distance for aerial perspective, with the air
 * thinning exponentially with height.
 */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform float uHaze;      // scales the haze (Mie) density
uniform float uAerial;    // 1: aerial perspective on, 0: off

const vec3 BETA_R = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const float BETA_M0 = 8.0e-6;
const float SUN_POWER = 22.0;

float airmass(float y) {
  // Kasten & Young (1989), in terms of the sine of the elevation.
  float e = max(degrees(asin(clamp(y, -1.0, 1.0))), -2.0);
  return 1.0 / (max(y, 0.0) + 0.50572 * pow(e + 6.07995, -1.6364));
}

vec3 betaM() { return vec3(BETA_M0 * uHaze); }

/** Sunlight after crossing the air toward a point at sea level. */
vec3 sunLight() {
  float m = airmass(uSunDir.y) * 8000.0;
  return SUN_POWER * exp(-(BETA_R + betaM() * 1.4) * m);
}

float phaseR(float mu) { return 0.0596831 * (1.0 + mu * mu); }
float phaseM(float mu) {
  const float g = 0.76;
  return 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
}

/** Light scattered toward the eye per unit extinction, from a direction: the sky's limit. */
vec3 inscatterColor(vec3 d) {
  float mu = dot(d, uSunDir);
  vec3 bm = betaM();
  vec3 ext = BETA_R + bm;
  vec3 s = (BETA_R * phaseR(mu) + bm * phaseM(mu)) / ext;
  // Light reaching the scattering air has crossed some atmosphere already.
  float sunMass = airmass(max(uSunDir.y, -0.02)) * 8000.0 * 0.5;
  vec3 lit = exp(-ext * sunMass);
  // Twilight: below the horizon the sun only lights the air above.
  float day = smoothstep(-0.12, 0.02, uSunDir.y);
  return SUN_POWER * s * lit * day + vec3(0.002, 0.003, 0.006);
}

vec3 skyColor(vec3 d) {
  vec3 dir = d;
  dir.y = max(dir.y, 0.0);
  dir = normalize(dir + vec3(0.0, 0.001, 0.0));
  float m = airmass(dir.y) * 8000.0;
  vec3 ext = BETA_R + betaM();
  vec3 col = inscatterColor(dir) * (1.0 - exp(-ext * m));
  // Below the horizon: the haze over the sea, a little darker.
  col *= mix(0.82, 1.0, smoothstep(-0.25, 0.0, d.y));
  return col;
}

vec3 sunDisc(vec3 d) {
  float mu = dot(d, uSunDir);
  float disc = smoothstep(0.99985, 0.99993, mu);
  return sunLight() * disc * 40.0;
}

/**
 * Aerial perspective: the colour seen through \`dist\` metres of air from the
 * eye at height \`y0\` toward a point at height \`y1\`. Air density falls with
 * height (scale height 1.6 km here, so the 10 km island has visible depth).
 */
vec3 aerial(vec3 col, vec3 d, float dist, float y0, float y1) {
  if (uAerial < 0.5) return col;
  const float H = 1600.0;
  const float DENSITY = 2.2;   // the island is small: thicken the air to show its depth
  float a = max(y0, 0.0) / H;
  float b = max(y1, 0.0) / H;
  float k = abs(a - b) < 1e-3 ? exp(-a) : (exp(-b) - exp(-a)) / (a - b);
  float depth = dist * k * DENSITY;
  vec3 ext = BETA_R + betaM();
  vec3 t = exp(-ext * depth);
  return col * t + inscatterColor(d) * (1.0 - t);
}
`;

/** Exposure, Narkowicz's ACES fit, and sRGB encoding. */
export const TONE_GLSL = /* glsl */ `
uniform float uExposure;
uniform float uRawOut;     // 1 in the reflection pass: linear light out, toned by the water later
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 display(vec3 c) { return uRawOut > 0.5 ? c : toSRGB(aces(c * uExposure)); }
vec3 fromSRGB(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
`;

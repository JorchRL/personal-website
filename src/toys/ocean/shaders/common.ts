// GLSL shared by several passes: the header, complex multiplication, how HDR
// colour is stored (half floats, or 8 bits with an invertible curve where the
// GPU cannot render to floats), the sky lookup, and fog.

/** Every shader starts with this; `defines` are lines such as "#define HDR8". */
export function header(defines: string[] = []) {
  return `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
${defines.map((d) => `#define ${d}`).join("\n")}
const float PI = 3.14159265358979;
const float G = 9.81;
`;
}

export const COMPLEX = `
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
// a + i b, for two complex values a and b: two real fields in one transform.
vec2 pack(vec2 a, vec2 b) { return vec2(a.x - b.y, a.y + b.x); }
`;

/** HDR colour in an 8-bit target: x / (1 + x) and back. */
export const HDR_IO = `
vec4 encodeHdr(vec3 c) {
#ifdef HDR8
  return vec4(c / (1.0 + c), 1.0);
#else
  return vec4(c, 1.0);
#endif
}
vec3 decodeHdr(vec4 c) {
#ifdef HDR8
  return c.rgb / max(1.0 - c.rgb, 1e-3);
#else
  return c.rgb;
#endif
}
`;

/**
 * The sky-view table: azimuth across, elevation up, with more rows near the
 * horizon (v = √(elevation / 90°)). Directions below the horizon read the
 * horizon's row: the sea hides them, and fog blends into them.
 */
export const SKY_LOOKUP = `
uniform sampler2D uSkyLut;
vec2 skyUv(vec3 d) {
  float az = atan(d.z, d.x);
  float el = asin(clamp(d.y, 0.0, 1.0));
  return vec2(az / (2.0 * PI) + 0.5, sqrt(el / (0.5 * PI)) * (126.0 / 128.0) + 1.0 / 128.0);
}
vec3 sky(vec3 d) { return decodeHdr(textureLod(uSkyLut, skyUv(d), 0.0)); }
/** The sky's average over the table: light from the whole sky, for ambient. */
vec3 skyAmbient() { return decodeHdr(textureLod(uSkyLut, vec2(0.5, 0.6), 8.0)); }
/**
 * Sky light on a surface facing n, roughly: the sky a third of the way up in
 * n's direction, the zenith, and below the horizon the sea's dim reflection of it.
 */
vec3 skyIrradiance(vec3 n) {
  vec3 side = sky(normalize(vec3(n.x, 0.6, n.z) + 1e-4));
  vec3 top = sky(vec3(0.0, 1.0, 0.0));
  float up = n.y * 0.5 + 0.5;
  return mix(side * 0.08, mix(side, top, 0.5), up);
}
/** The haze at the horizon in the direction of d: what distance fades into. */
vec3 horizon(vec3 d) { return sky(normalize(vec3(d.x, 0.012, d.z))); }
`;

/** Distance fog toward the horizon's colour: it matches the sky where the sea ends. */
export const FOG = `
uniform float uFogDensity;
vec3 fog(vec3 col, vec3 toPoint) {
  float d = length(toPoint);
  float f = 1.0 - exp(-d * uFogDensity);
  return mix(col, horizon(toPoint), f);
}
`;

/** Cheap hash for stars and dithering. */
export const HASH = `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

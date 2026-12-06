// The displaced surface, as GLSL: what the water's vertex and fragment
// shaders and the buoyancy probe all read, so the boat floats on exactly
// the surface that is drawn. Two sources behind one interface: the FFT
// cascades' textures, or (with GERSTNER defined) the sum of Gerstner waves.
//
//   displacement(rest, footprint)  (λDx, h, λDz) at a rest position,
//                                  filtered to a footprint in metres
//   surfaceDerivs(rest, ...)       hx, hz and the Jacobian's terms, for the normal
//
// The normal of the displaced surface comes from its two tangents (the same
// cross product as surfaceNormal in gerstner.ts).

import { GERSTNER_WAVES } from "../gerstner";

export const SURFACE = `
uniform float uChop;
uniform float uTime;
#ifdef GERSTNER
uniform vec4 uWaveA[${GERSTNER_WAVES}];   // direction x, z; k; ω
uniform vec2 uWaveB[${GERSTNER_WAVES}];   // amplitude, phase
uniform int uWaveCount;

/** Each wave fades out as its wavelength nears the footprint, so far waves do not alias. */
float waveFade(float k, float footprint) {
  return 1.0 - smoothstep(0.35, 0.9, footprint * k / PI);
}

vec3 displacement(vec2 p, float footprint) {
  vec3 d = vec3(0.0);
  for (int i = 0; i < ${GERSTNER_WAVES}; i++) {
    if (i >= uWaveCount) break;
    vec4 a = uWaveA[i];
    float amp = uWaveB[i].x * waveFade(a.z, footprint);
    float th = a.z * dot(a.xy, p) - a.w * uTime + uWaveB[i].y;
    float s = sin(th);
    d += vec3(-a.x * amp * s * uChop, amp * cos(th), -a.y * amp * s * uChop);
  }
  return d;
}

/** hx, hz; Jxx − 1, Jzz − 1, Jxz (λ applied); and a foam measure. */
void surfaceDerivs(vec2 p, float footprint, out vec2 slope, out vec3 jac, out float foam, out float detail) {
  slope = vec2(0.0);
  jac = vec3(0.0);
  for (int i = 0; i < ${GERSTNER_WAVES}; i++) {
    if (i >= uWaveCount) break;
    vec4 a = uWaveA[i];
    float amp = uWaveB[i].x * waveFade(a.z, footprint);
    float th = a.z * dot(a.xy, p) - a.w * uTime + uWaveB[i].y;
    float s = sin(th);
    float c = cos(th);
    slope -= amp * a.z * a.xy * s;
    jac -= uChop * amp * a.z * c * vec3(a.x * a.x, a.y * a.y, a.x * a.y);
  }
  // No foam that lasts: the whitecaps come from the Jacobian in the water shader.
  foam = 0.0;
  detail = 0.5;
}
#else
uniform sampler2D uDisp0;
uniform sampler2D uDisp1;
uniform sampler2D uDisp2;
uniform sampler2D uDeriv0;
uniform sampler2D uDeriv1;
uniform sampler2D uDeriv2;
uniform sampler2D uFoam0;
uniform sampler2D uFoam1;
uniform sampler2D uFoam2;
uniform vec3 uPatch;     // each cascade's size, m
uniform vec3 uTexel;     // each cascade's texel, m
uniform vec3 uOn;        // 1 for a cascade that is switched on

float lodFor(float footprint, float texel) { return log2(max(footprint / texel, 1.0)); }

vec3 displacement(vec2 p, float footprint) {
  vec3 d = vec3(0.0);
  vec4 s;
  s = textureLod(uDisp0, p / uPatch.x, lodFor(footprint, uTexel.x)); d += uOn.x * s.xyz;
  s = textureLod(uDisp1, p / uPatch.y, lodFor(footprint, uTexel.y)); d += uOn.y * s.xyz;
  s = textureLod(uDisp2, p / uPatch.z, lodFor(footprint, uTexel.z)); d += uOn.z * s.xyz;
  return vec3(d.x * uChop, d.y, d.z * uChop);
}

#ifdef FRAGMENT
#define SAMPLE(t, uv) texture(t, uv)
#else
#define SAMPLE(t, uv) textureLod(t, uv, 0.0)
#endif

void surfaceDerivs(vec2 p, float footprint, out vec2 slope, out vec3 jac, out float foam, out float detail) {
  vec4 d0 = SAMPLE(uDeriv0, p / uPatch.x) * uOn.x;
  vec4 d1 = SAMPLE(uDeriv1, p / uPatch.y) * uOn.y;
  vec4 d2 = SAMPLE(uDeriv2, p / uPatch.z) * uOn.z;
  vec2 f0 = SAMPLE(uFoam0, p / uPatch.x).xy * uOn.x;
  vec2 f1 = SAMPLE(uFoam1, p / uPatch.y).xy * uOn.y;
  vec2 f2 = SAMPLE(uFoam2, p / uPatch.z).xy * uOn.z;
  vec4 d = d0 + d1 + d2;
  slope = d.xy;
  jac = uChop * vec3(d.z, d.w, f0.y + f1.y + f2.y);
  foam = f0.x + 0.8 * f1.x + 0.45 * f2.x;
  detail = clamp(length(d2.xy) * 2.5, 0.0, 1.0);
}
#endif

vec3 surfaceNormal(vec2 slope, vec3 jac) {
  float ax = 1.0 + jac.x;
  float az = 1.0 + jac.y;
  return normalize(vec3(slope.y * jac.z - slope.x * az, az * ax - jac.z * jac.z, jac.z * slope.x - slope.y * ax));
}
`;

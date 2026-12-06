// The sky. SKY_LUT_FRAG fills the sky-view table (256 × 128, azimuth by
// elevation) by marching single scattering through the atmosphere in
// atmosphere.ts: 32 steps along the view ray, and at each a 12-step march
// toward the sun for the light that reaches it. It runs only when the sun
// moves. SKY_FRAG draws the background from the table, with the sun's disc
// (limb-darkened, dimmed by the air it crosses) and, after sunset, stars.

import { atmosphereGlsl } from "../atmosphere";
import { HASH, HDR_IO, SKY_LOOKUP, header } from "./common";

const ATMOSPHERE = `
${atmosphereGlsl()}
vec2 sphere(vec3 o, vec3 d, float r) {
  float b = dot(o, d);
  float c = dot(o, o) - r * r;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(-1.0);
  float s = sqrt(disc);
  return vec2(-b - s, -b + s);
}
vec3 extinctionAt(float h, out float rho, out float mie) {
  rho = exp(-h / RAYLEIGH_H);
  mie = exp(-h / MIE_H);
  float ozone = max(0.0, 1.0 - abs(h - OZONE_CENTRE) / OZONE_HALF_WIDTH);
  return RAYLEIGH * rho + MIE_EXT * mie + OZONE * ozone;
}
/** Transmittance from point p toward the sun, or 0 if the Earth is in the way. */
vec3 toSun(vec3 p, vec3 s) {
  if (sphere(p, s, EARTH_R).x > 0.0) return vec3(0.0);
  float len = sphere(p, s, ATMOSPHERE_R).y;
  float ds = len / 12.0;
  vec3 depth = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    vec3 q = p + s * (float(i) + 0.5) * ds;
    float rho, mie;
    depth += extinctionAt(length(q) - EARTH_R, rho, mie) * ds;
  }
  return exp(-depth);
}
`;

export const SKY_LUT_FRAG = `${header()}
${ATMOSPHERE}
${HDR_IO}
uniform vec3 uSun;
in vec2 vUv;
out vec4 oColor;

void main() {
  float az = (vUv.x - 0.5) * 2.0 * PI;
  float v = clamp((vUv.y - 1.0 / 128.0) * (128.0 / 126.0), 0.0, 1.0);
  float el = v * v * 0.5 * PI;
  vec3 d = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  vec3 o = vec3(0.0, EARTH_R + EYE_H, 0.0);
  float len = sphere(o, d, ATMOSPHERE_R).y;
  float mu = dot(d, uSun);
  float rayleighPhase = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  float g = MIE_G;
  // Cornette–Shanks.
  float miePhase = 3.0 / (8.0 * PI) * (1.0 - g * g) * (1.0 + mu * mu) /
    ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  const int STEPS = 32;
  vec3 sum = vec3(0.0);
  vec3 trans = vec3(1.0);
  float t = 0.0;
  for (int i = 0; i < STEPS; i++) {
    // Steps grow along the ray: short near the eye, where the air is dense.
    float t1 = len * pow(float(i + 1) / float(STEPS), 2.0);
    float ds = t1 - t;
    vec3 p = o + d * (t + 0.5 * ds);
    float rho, mie;
    vec3 ext = extinctionAt(length(p) - EARTH_R, rho, mie);
    vec3 scatter = RAYLEIGH * rho * rayleighPhase + MIE_SCATTER * mie * miePhase;
    vec3 stepT = exp(-ext * ds);
    // Integrate the in-scattering over the step analytically (Hillaire's form).
    vec3 inScatter = scatter * toSun(p, uSun) * SUN_E;
    sum += trans * (inScatter - inScatter * stepT) / max(ext, vec3(1e-12));
    trans *= stepT;
    t = t1;
  }
  oColor = encodeHdr(sum);
}
`;

export const SKY_FRAG = `${header()}
${HDR_IO}
${SKY_LOOKUP}
${HASH}
uniform mat4 uInvViewProj;
uniform vec3 uSun;
uniform vec3 uSunLight;     // the sun's light at the sea (transmittance × E)
uniform float uNight;       // 0 by day, 1 when the sun is well down: stars
in vec2 vUv;
out vec4 oColor;

const float SUN_RADIUS = 0.0047;  // radians: the sun's angular radius

void main() {
  vec4 a = uInvViewProj * vec4(vUv * 2.0 - 1.0, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(b.xyz / b.w - a.xyz / a.w);
  vec3 col = sky(d);
  float cosA = dot(d, uSun);
  float ang = acos(clamp(cosA, -1.0, 1.0));
  if (ang < SUN_RADIUS && d.y > 0.0) {
    // Limb darkening: the edge of the disc is cooler and dimmer.
    float r = ang / SUN_RADIUS;
    float mu = sqrt(max(0.0, 1.0 - r * r));
    vec3 limb = pow(vec3(mu), vec3(0.397, 0.503, 0.652));
    col += uSunLight * limb / (PI * SUN_RADIUS * SUN_RADIUS);
  }
  if (uNight > 0.0 && d.y > 0.0) {
    vec2 cell = vec2(atan(d.z, d.x), asin(d.y)) * 180.0;
    vec2 id = floor(cell);
    float h = hash12(id);
    if (h > 0.985) {
      vec2 f = fract(cell) - 0.5;
      float star = (1.0 - smoothstep(0.0, 0.12, length(f))) * (h - 0.985) * 60.0;
      col += vec3(0.8, 0.85, 1.0) * star * uNight * smoothstep(0.0, 0.08, d.y) * 0.04;
    }
  }
  oColor = encodeHdr(col);
  gl_FragDepth = 1.0;
}
`;

// The last passes. COMPOSITE_FRAG turns the HDR frame into display colour:
// veiling glare around the sun, exposure, then AgX (Sobotka's, in Wrensch's
// polynomial fit, with its "punchy" look; the default)
// or ACES (Hill's fit of the RRT and ODT), then a little dither so the
// dusk sky's gradients do not band. INSPECT_FRAG draws one of a cascade's
// textures into a corner thumbnail: the spectrum, displacement, normals or
// the Jacobian and foam.

import { HASH, HDR_IO, header } from "./common";

export const COMPOSITE_FRAG = `${header()}
${HDR_IO}
${HASH}
uniform sampler2D uHdr;
uniform float uExposure;
uniform int uToneMap;    // 0 AgX, 1 ACES
uniform vec3 uGlareAt;   // the sun on screen (0…1) and the screen's aspect
uniform vec3 uGlare;     // the sun's light, scaled by how much of the disc is in view
in vec2 vUv;
out vec4 oColor;

vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agx(vec3 c) {
  const mat3 inset = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                          0.0784335999999992, 0.878468636469772, 0.0784336,
                          0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 outset = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                           -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                           -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  const float minEv = -12.47393;
  const float maxEv = 4.026069;
  c = inset * c;
  c = clamp(log2(max(c, vec3(1e-10))), minEv, maxEv);
  c = (c - minEv) / (maxEv - minEv);
  c = agxContrast(c);
  // The "punchy" look: a little more contrast and colour than the base curve.
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = pow(max(c, 0.0), vec3(1.2));
  c = luma + 1.25 * (c - luma);
  c = outset * c;
  // The curve's output is display-encoded (a 2.2 power); pass it through as such.
  return clamp(c, 0.0, 1.0);
}

vec3 aces(vec3 c) {
  const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = inM * c;
  vec3 a = c * (c + 0.0245786) - 0.000090537;
  vec3 b = c * (0.983729 * c + 0.4329510) + 0.238081;
  c = clamp(outM * (a / b), 0.0, 1.0);
  // To sRGB.
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec3 c = decodeHdr(texture(uHdr, vUv));
  // Veiling glare: the scatter of a bright sun in the eye or the lens, a narrow
  // core and a wide halo around where the disc is on screen.
  vec2 d = (vUv - uGlareAt.xy) * vec2(uGlareAt.z, 1.0);
  float r = length(d);
  c += uGlare * (0.22 * exp(-r * 45.0) + 0.035 * exp(-r * 8.0) + 0.006 * exp(-r * 2.0));
  c *= uExposure;
  vec3 o = uToneMap == 0 ? agx(c) : aces(c);
  o += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  oColor = vec4(o, 1.0);
}
`;

export const INSPECT_FRAG = `${header()}
uniform sampler2D uTex;
uniform int uMode;       // 0 spectrum, 1 displacement, 2 normals, 3 Jacobian, 4 foam
uniform float uScale;
uniform float uChop;
uniform vec2 uBlock;     // the spectrum atlas: this cascade's block, and 1 / the number of blocks
in vec2 vUv;
out vec4 oColor;
void main() {
  vec4 s;
  vec3 c;
  if (uMode == 0) {
    // |h0(k)| on a log scale, with k = 0 in the middle (the FFT's order shifted by half).
    vec2 k = fract(vUv + 0.5);
    s = texture(uTex, vec2(k.x, (uBlock.x + k.y) * uBlock.y));
    float m = length(s.xy) + length(s.zw);
    float v = clamp((log(m * uScale + 1e-12) / log(10.0) + 7.0) / 7.0, 0.0, 1.0);
    c = vec3(pow(v, 1.6), pow(v, 1.1) * 0.85, 0.25 + 0.6 * v);
  } else if (uMode == 1) {
    s = texture(uTex, vUv);
    c = 0.5 + 0.5 * vec3(s.x * uChop, s.y, s.z * uChop) * uScale;
  } else if (uMode == 2) {
    s = texture(uTex, vUv);
    vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
    c = 0.5 + 0.5 * n.xzy;
  } else if (uMode == 4) {
    // The accumulated foam.
    s = texture(uTex, vUv);
    c = mix(vec3(0.05, 0.07, 0.09), vec3(1.0), clamp(s.x, 0.0, 1.0));
  } else {
    // The Jacobian: white where the surface is squeezed (J < 1), orange where it folds (J < 0).
    s = texture(uTex, vUv);
    float J = s.w;
    c = mix(vec3(0.07, 0.09, 0.11), vec3(0.95), 1.0 - smoothstep(0.35, 1.15, J));
    c = mix(c, vec3(1.0, 0.25, 0.06), step(J, 0.0));
  }
  oColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}
`;

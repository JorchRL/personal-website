// The passes around the integrator, in GLSL:
//
//   gbuffer   one ray through each pixel's centre: the first surface's
//             normal and depth, its albedo and its object, for the denoiser's
//             edges and the selection outline.
//   atrous    one level of the edge-avoiding à-trous wavelet filter
//             (Dammertz et al. 2010) on the image divided by its albedo,
//             with SVGF-style luminance stopping from each pixel's variance.
//   stats     sums over a 16 × 16 grid of cells: radiance, its variance, and
//             radiance over the pixels that see the selected object (or any
//             object): the white furnace's reading.
//   display   the mean of the samples, exposure, a tone curve (AgX or ACES),
//             the sRGB transfer, dither; debug views; the split comparison;
//             the selection's outline.

import { BSDF } from "./bsdf";
import { HEADER } from "./common";
import { GEOMETRY } from "./geometry";

export const GBUFFER_FRAGMENT = `${HEADER}
${GEOMETRY}
${BSDF}
uniform vec2 uRes;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uTanHalf;
layout(location = 0) out vec4 outNormalDepth;
layout(location = 1) out vec4 outAlbedoId;

void main() {
  vec2 ndc = gl_FragCoord.xy / uRes * 2.0 - 1.0;
  float aspect = uRes.x / uRes.y;
  vec3 rd = normalize(uCamFwd + uCamRight * (ndc.x * uTanHalf * aspect) + uCamUp * (ndc.y * uTanHalf));
  Hit h = traceScene(uCamPos, rd, INF, false);
  if (h.prim < 0) {
    outNormalDepth = vec4(0.0, 0.0, 0.0, 1e4);
    outAlbedoId = vec4(1.0, 1.0, 1.0, -1.0);
    return;
  }
  Surf s = surfaceAt(h, uCamPos, rd);
  Mat m = materialAt(s.mat);
  vec3 albedo = m.color;
  if (m.kind == K_GLASS || m.kind == K_EMISSIVE) albedo = vec3(1.0);
  outNormalDepth = vec4(s.ns, h.t);
  outAlbedoId = vec4(max(albedo, vec3(0.02)), float(s.obj));
}
`;

export const ATROUS_FRAGMENT = `${HEADER}
uniform sampler2D uInput;     // level 0: the accumulation sum; after: the previous level
uniform sampler2D uNormalDepth;
uniform sampler2D uAlbedoId;
uniform bool uFirst;
uniform float uSpp;
uniform int uStep;
out vec4 outColor;

// rgb: radiance / albedo; a: variance of its mean's luminance.
vec4 load(ivec2 p) {
  vec4 v = texelFetch(uInput, p, 0);
  if (!uFirst) return v;
  vec3 albedo = texelFetch(uAlbedoId, p, 0).rgb;
  vec3 mean = v.rgb / uSpp;
  float l = luma(mean);
  float variance = max(0.0, v.a / uSpp - l * l) / max(1.0, uSpp - 1.0);
  float al = max(luma(albedo), 0.02);
  return vec4(mean / albedo, variance / (al * al));
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uInput, 0);
  vec4 c = load(p);
  vec4 nd = texelFetch(uNormalDepth, p, 0);
  float lp = luma(c.rgb);
  float sigmaL = 4.0 * sqrt(c.a) + 1e-4;
  const float k[3] = float[3](0.375, 0.25, 0.0625);
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  float vsum = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      ivec2 q = p + ivec2(x, y) * uStep;
      if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
      vec4 cq = load(q);
      vec4 ndq = texelFetch(uNormalDepth, q, 0);
      float wn = pow(max(0.0, dot(nd.xyz, ndq.xyz)), 64.0);
      if (nd.w >= 1e4 || ndq.w >= 1e4) wn = (nd.w >= 1e4 && ndq.w >= 1e4) ? 1.0 : 0.0;
      float wz = exp(-abs(nd.w - ndq.w) / (0.015 * nd.w * float(uStep) + 1e-3));
      float wl = exp(-abs(lp - luma(cq.rgb)) / sigmaL);
      float w = k[abs(x)] * k[abs(y)] * wn * wz * wl;
      sum += cq.rgb * w;
      vsum += cq.a * w * w;
      wsum += w;
    }
  }
  outColor = wsum > 0.0 ? vec4(sum / wsum, vsum / (wsum * wsum)) : c;
}
`;

export const STATS_FRAGMENT = `${HEADER}
uniform sampler2D uAccum;
uniform sampler2D uAlbedoId;
uniform float uSpp;
uniform int uObject;                      // the object whose pixels count, or -1 for any
layout(location = 0) out vec4 outObject;  // Σ radiance over that object's pixels, their count
layout(location = 1) out vec4 outImage;   // Σ luminance, Σ variance of the mean, count

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uAccum, 0);
  ivec2 lo = cell * size / 16;
  ivec2 hi = (cell + 1) * size / 16;
  ivec2 stride = max(ivec2(1), (hi - lo) / 24);
  vec4 obj = vec4(0.0);
  vec4 img = vec4(0.0);
  for (int y = 0; y < 24; y++) {
    int py = lo.y + y * stride.y;
    if (py >= hi.y) break;
    for (int x = 0; x < 24; x++) {
      int px = lo.x + x * stride.x;
      if (px >= hi.x) break;
      vec4 a = texelFetch(uAccum, ivec2(px, py), 0);
      vec3 mean = a.rgb / uSpp;
      float l = luma(mean);
      float variance = max(0.0, a.a / uSpp - l * l) / max(1.0, uSpp - 1.0);
      img += vec4(l, variance, 1.0, 0.0);
      float id = texelFetch(uAlbedoId, ivec2(px, py), 0).a;
      if (id >= 0.0 && (uObject < 0 || int(id + 0.5) == uObject)) obj += vec4(mean, 1.0);
    }
  }
  outObject = obj;
  outImage = img;
}
`;

export const DISPLAY_FRAGMENT = `${HEADER}
uniform sampler2D uAccum;
uniform sampler2D uAccumB;     // the comparison's image
uniform sampler2D uDenoised;
uniform sampler2D uAlbedoId;
uniform float uSpp;
uniform float uSppB;
uniform bool uCompare;
uniform float uSplit;          // where the comparison ends, as a fraction of the width
uniform bool uUseDenoised;
uniform int uView;
uniform float uExposure;       // stops
uniform int uTonemap;          // 0 AgX, 1 ACES, 2 clip
uniform int uMaxBounces;
uniform int uSelected;
uniform vec3 uAccent;
out vec4 outColor;

// AgX: Sobotka's transform, by Wrensch's fit of its sigmoid.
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
  c = outset * c;
  return clamp(c, 0.0, 1.0); // display-encoded (≈ sRGB transfer) already
}

// ACES: Hill's fit of the RRT and sRGB ODT.
vec3 aces(vec3 c) {
  const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = inM * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(outM * c, 0.0, 1.0);
}

vec3 srgbEncode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// A perceptual heat ramp for the bounce view: ink blue → teal → yellow → white.
vec3 heat(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = vec3(0.05, 0.06, 0.2);
  vec3 b = vec3(0.0, 0.5, 0.55);
  vec3 c = vec3(0.98, 0.78, 0.2);
  vec3 d = vec3(1.0, 0.98, 0.92);
  if (t < 0.33) return mix(a, b, t / 0.33);
  if (t < 0.66) return mix(b, c, (t - 0.33) / 0.33);
  return mix(c, d, (t - 0.66) / 0.34);
}

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uAccum, 0);
  bool left = uCompare && gl_FragCoord.x < uSplit * float(size.x);
  vec3 c;
  if (left) c = texelFetch(uAccumB, p, 0).rgb / max(uSppB, 1.0);
  else if (uUseDenoised) c = texelFetch(uDenoised, p, 0).rgb * texelFetch(uAlbedoId, p, 0).rgb;
  else c = texelFetch(uAccum, p, 0).rgb / max(uSpp, 1.0);

  vec3 o;
  if (uView == 1 || uView == 2) o = uView == 1 ? c : srgbEncode(c);
  else if (uView == 3) o = srgbEncode(heat(c.r / float(max(uMaxBounces, 1))));
  else if (uView == 6) o = srgbEncode(heat((c.r + c.g) / 96.0));
  else {
    c *= exp2(uExposure);
    if (uTonemap == 0) o = agx(c);
    else if (uTonemap == 1) o = srgbEncode(aces(c));
    else o = srgbEncode(c);
  }

  // The selected object's outline, from the object ids of the pixel centres.
  if (uSelected >= 0) {
    float id = texelFetch(uAlbedoId, p, 0).a;
    if (int(id + 0.5) == uSelected && id >= 0.0) {
      bool edge = false;
      for (int k = 0; k < 4; k++) {
        ivec2 q = p + (k == 0 ? ivec2(1, 0) : k == 1 ? ivec2(-1, 0) : k == 2 ? ivec2(0, 1) : ivec2(0, -1));
        q = clamp(q, ivec2(0), size - 1);
        float qi = texelFetch(uAlbedoId, q, 0).a;
        if (qi < 0.0 || int(qi + 0.5) != uSelected) edge = true;
      }
      if (edge) o = uAccent;
    }
  }

  // The split: a hairline at the boundary.
  if (uCompare && abs(gl_FragCoord.x - uSplit * float(size.x)) < 0.75) o = vec3(0.93, 0.945, 0.95);

  // Dither by a pixel's interleaved gradient noise: ±half a code value, so gradients do not band.
  o += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(o, 1.0);
}
`;

// The integrator: unidirectional path tracing, one path per pixel per pass,
// added to the running sum in the accumulation target.
//
// At each vertex that is not a mirror or glass, next-event estimation draws
// one light sample (a lamp or the sky) and traces a shadow ray; then the BSDF
// draws the next direction. A light found by the BSDF's ray counts with the
// power-heuristic weight against the light sampler's pdf for that direction
// (MIS); with MIS off it counts not at all where NEE already took it, and with
// NEE off it counts in full. Russian roulette ends paths after the third
// vertex with probability 1 − max(throughput, capped at 0.95), and divides the
// survivors by their survival probability, so it adds noise but no bias. A
// path also ends at the bounce limit, which is a bias (truncation).
//
// Debug views replace the radiance: shading normals, albedo, the number of
// bounces, and the radiance split into direct (reached the camera after at
// most one scattering event) and indirect light.

import { BSDF } from "./bsdf";
import { HEADER } from "./common";
import { GEOMETRY } from "./geometry";
import { LIGHTS } from "./lights";
import { SAMPLER } from "./sampler";


export const INTEGRATOR_FRAGMENT = `${HEADER}
${SAMPLER}
${GEOMETRY}
${BSDF}
${LIGHTS}

uniform sampler2D uAccum;
uniform vec2 uRes;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uTanHalf;
uniform float uAperture;
uniform float uFocus;
uniform int uMaxBounces;
uniform bool uNee;
uniform bool uMis;
uniform bool uRR;
uniform bool uDispersion;
uniform vec3 uSpectralMean;
uniform int uView;

out vec4 outAccum;

float powerHeuristic(float a, float b) {
  float a2 = a * a;
  float b2 = b * b;
  return a2 + b2 > 0.0 ? a2 / (a2 + b2) : 0.0;
}

float gauss(float x, float mu, float s1, float s2) {
  float t = (x - mu) / (x < mu ? s1 : s2);
  return exp(-0.5 * t * t);
}

/** Linear sRGB of a wavelength (CIE 1931 by the Wyman–Sloan–Shirley fit), normalised to mean 1 per channel. */
vec3 wavelengthWeight(float l) {
  float x = 1.056 * gauss(l, 599.8, 37.9, 31.0) + 0.362 * gauss(l, 442.0, 16.0, 26.7) - 0.065 * gauss(l, 501.1, 20.4, 26.2);
  float y = 0.821 * gauss(l, 568.8, 46.9, 40.5) + 0.286 * gauss(l, 530.9, 16.3, 31.1);
  float z = 1.217 * gauss(l, 437.0, 11.8, 36.0) + 0.681 * gauss(l, 459.0, 26.0, 13.8);
  vec3 rgb = max(vec3(0.0), vec3(
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z));
  return rgb / uSpectralMean;
}

float iorAt(float ior, float disp, float lambdaNm) {
  float l = lambdaNm / 1000.0;
  return ior + 0.02 * disp * (1.0 / (l * l) - 1.0 / (0.5876 * 0.5876));
}

vec3 gDirect;
vec3 gIndirect;

void addLight(vec3 c, int depth, bool viaNee) {
  // Direct: emission seen by the camera, a light sample at the first vertex, or a light hit by the first bounce.
  bool direct = depth == 0 || (depth == 1 && !viaNee);
  if (direct) gDirect += c; else gIndirect += c;
}

vec3 trace(vec3 ro, vec3 rd, out float bounces) {
  gDirect = vec3(0.0);
  gIndirect = vec3(0.0);
  vec3 T = vec3(1.0);
  bool specular = true;   // the camera counts as specular: what it sees directly counts in full
  float prevPdf = 0.0;
  vec3 prevP = ro;
  bool inside = false;
  vec3 sigma = vec3(0.0);
  float lambda = -1.0;
  bounces = 0.0;

  for (int depth = 0; depth < 64; depth++) {
    Hit h = traceScene(ro, rd, INF, false);
    if (depth == 0 && uView == 6) return vec3(float(gVisits), float(gTests), 0.0);
    if (inside) T *= exp(-sigma * min(h.t, 1e4));

    if (h.prim < 0) {
      vec3 Le = depth == 0 ? envBackdrop(rd) : envRadiance(rd);
      float w = 1.0;
      if (!specular && uNee) w = uMis ? powerHeuristic(prevPdf, uEnvProb * envDirPdf(rd)) : 0.0;
      addLight(T * Le * w, depth, false);
      break;
    }

    Surf s = surfaceAt(h, ro, rd);
    Mat m = materialAt(s.mat);

    if (depth == 0 && uView == 1) return s.ns * 0.5 + 0.5;
    if (depth == 0 && uView == 2) {
      if (m.kind == K_GLASS) return exp(-m.sigma);
      if (m.kind == K_EMISSIVE) return m.emission / max(1.0, maxc(m.emission));
      return m.color;
    }

    if (m.kind == K_EMISSIVE) {
      if (s.front) {
        float w = 1.0;
        if (!specular && uNee && s.light >= 0) {
          w = uMis ? powerHeuristic(prevPdf, lightPdf(s.light, prevP, rd, h.t)) : 0.0;
        }
        addLight(T * m.emission * w, depth, false);
      }
      break;
    }
    if (depth >= uMaxBounces) break;
    bounces += 1.0;

    int dim = 2 + depth * 4;
    vec2 uPicks = get2(dim + 2);
    vec2 uRrLambda = get2(dim + 3);

    // Dispersion: the first dispersive glass picks this path's wavelength.
    float ior = m.ior;
    if (m.kind == K_GLASS && uDispersion && m.disp > 0.0) {
      if (lambda < 0.0) {
        lambda = 380.0 + 340.0 * uRrLambda.y;
        T *= wavelengthWeight(lambda);
      }
      ior = iorAt(m.ior, m.disp, lambda);
    }

    vec3 tx, ty;
    basis(s.ns, tx, ty);
    vec3 wo = vec3(dot(-rd, tx), dot(-rd, ty), dot(-rd, s.ns));
    if (wo.z <= 0.0) break;

    bool takesLight = m.kind == K_DIFFUSE || m.kind == K_PLASTIC || (m.kind == K_METAL && m.alpha > 0.0);
    if (uNee && takesLight) {
      LightSample ls;
      if (sampleLight(s.p, uPicks.x, get2(dim + 1), ls) && dot(ls.wi, s.ng) > 0.0) {
        vec3 wl = vec3(dot(ls.wi, tx), dot(ls.wi, ty), dot(ls.wi, s.ns));
        float pdfB;
        vec3 f = bsdfEval(m, wo, wl, pdfB);
        if (maxc(f) > 0.0) {
          vec3 o = offsetFrom(s.p, s.ng, ls.wi);
          float tMax = ls.dist >= INF ? INF : ls.dist * (1.0 - 2e-4);
          Hit sh = traceScene(o, ls.wi, tMax, true);
          if (sh.prim < 0) {
            float w = uMis ? powerHeuristic(ls.pdf, pdfB) : 1.0;
            addLight(T * f * ls.Le * (w / ls.pdf), depth, true);
          }
        }
      }
    }

    float eta = s.front ? ior : 1.0 / ior;
    BsdfSample bs;
    if (!bsdfSample(m, wo, get2(dim), uPicks.y, eta, bs)) break;
    vec3 wi = normalize(tx * bs.wi.x + ty * bs.wi.y + s.ns * bs.wi.z);
    // A shading normal can send a ray through the geometric surface: end it.
    if ((dot(wi, s.ng) > 0.0) == bs.transmit) break;
    T *= bs.weight;
    specular = bs.specular;
    prevPdf = bs.pdf;
    prevP = s.p;
    if (bs.transmit) {
      inside = s.front;
      sigma = s.front ? m.sigma : vec3(0.0);
    }

    if (uRR && depth >= 2) {
      float q = min(maxc(T), 0.95);
      if (uRrLambda.x >= q) break;
      T /= q;
    }
    if (maxc(T) <= 0.0) break;
    ro = offsetFrom(s.p, s.ng, wi);
    rd = wi;
  }
  if (uView == 1 || uView == 2) return vec3(0.0);
  if (uView == 4) return gDirect;
  if (uView == 5) return gIndirect;
  return gDirect + gIndirect;
}

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  seedPixel(px);
  vec2 jitter = get2(0);
  vec2 ndc = (vec2(px) + jitter) / uRes * 2.0 - 1.0;
  float aspect = uRes.x / uRes.y;
  vec3 dir = normalize(uCamFwd + uCamRight * (ndc.x * uTanHalf * aspect) + uCamUp * (ndc.y * uTanHalf));
  vec3 ro = uCamPos;
  vec3 rd = dir;
  if (uAperture > 0.0) {
    vec3 focusPoint = uCamPos + dir * (uFocus / dot(dir, uCamFwd));
    vec2 lens = concentricDisk(get2(1)) * uAperture;
    ro = uCamPos + uCamRight * lens.x + uCamUp * lens.y;
    rd = normalize(focusPoint - ro);
  }
  float bounces;
  vec3 L = trace(ro, rd, bounces);
  if (uView == 3) L = vec3(bounces);
  // A NaN or infinity would poison the sum for good.
  if (any(isnan(L)) || any(isinf(L))) L = vec3(0.0);
  L = max(L, vec3(0.0));
  float l = luma(L);
  outAccum = texelFetch(uAccum, px, 0) + vec4(L, l * l);
}
`;

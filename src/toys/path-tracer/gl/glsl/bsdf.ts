// The materials, in GLSL, as core/sampling.ts has their pieces. All in a
// local frame with the shading normal along +z and wo (toward the viewer) on
// the +z side.
//
//   Lambert   albedo / π, cosine-weighted sampling.
//   GGX metal Trowbridge–Reitz facets, Smith height-correlated masking,
//             visible-normal sampling, Schlick Fresnel with the colour as F0.
//             Below α = 0.001 a perfect mirror.
//   Coated    a dielectric GGX coat (exact Fresnel at the coat's ior) over a
//             Lambert base weighted by (1 − F(wo))(1 − F(wi)); one lobe is
//             picked per sample and the pdf is the mixture's.
//   Glass     a smooth (delta) or rough (Walter et al. 2007) dielectric with
//             exact Fresnel; Beer–Lambert absorption is applied by the
//             integrator along the path inside.
//   Emissive  emits from its front; reflects nothing.

export const BSDF = `
uniform sampler2D uMaterials;

#define K_DIFFUSE 0
#define K_METAL 1
#define K_PLASTIC 2
#define K_GLASS 3
#define K_EMISSIVE 4

struct Mat {
  vec3 color;
  int kind;
  float alpha;
  float ior;
  float disp;
  vec3 sigma;
  vec3 emission;
};

Mat materialAt(int i) {
  int b = i * 4;
  vec4 t0 = fetchAt(uMaterials, b);
  vec4 t1 = fetchAt(uMaterials, b + 1);
  Mat m;
  m.color = t0.rgb;
  m.kind = int(t0.w + 0.5);
  m.alpha = t1.x;
  m.ior = t1.y;
  m.disp = t1.z;
  m.sigma = fetchAt(uMaterials, b + 2).rgb;
  m.emission = fetchAt(uMaterials, b + 3).rgb;
  return m;
}

/** An orthonormal basis around n (Duff et al. 2017). */
void basis(vec3 n, out vec3 t, out vec3 b) {
  float s = n.z >= 0.0 ? 1.0 : -1.0;
  float a = -1.0 / (s + n.z);
  float c = n.x * n.y * a;
  t = vec3(1.0 + s * n.x * n.x * a, s * c, -s * n.x);
  b = vec3(c, s + n.y * n.y * a, -n.y);
}

float fresnelDielectric(float cosI, float eta) {
  float sinT2 = (1.0 - cosI * cosI) / (eta * eta);
  if (sinT2 >= 1.0) return 1.0;
  float cosT = sqrt(1.0 - sinT2);
  float rs = (cosI - eta * cosT) / (cosI + eta * cosT);
  float rp = (eta * cosI - cosT) / (eta * cosI + cosT);
  return 0.5 * (rs * rs + rp * rp);
}

vec3 fresnelSchlick(float c, vec3 f0) {
  float m = pow(1.0 - clamp(c, 0.0, 1.0), 5.0);
  return f0 + (1.0 - f0) * m;
}

float ggxD(vec3 h, float a) {
  if (h.z <= 0.0) return 0.0;
  float a2 = a * a;
  float d = h.z * h.z * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}

float smithLambda(vec3 w, float a) {
  float c2 = w.z * w.z;
  float s2 = max(0.0, 1.0 - c2);
  if (s2 <= 0.0) return 0.0;
  return (-1.0 + sqrt(1.0 + a * a * s2 / max(c2, 1e-12))) * 0.5;
}
float smithG1(vec3 w, float a) { return 1.0 / (1.0 + smithLambda(w, a)); }
float smithG2(vec3 o, vec3 i, float a) { return 1.0 / (1.0 + smithLambda(o, a) + smithLambda(i, a)); }

vec3 sampleVndf(vec3 wo, float a, vec2 u) {
  vec3 vh = normalize(vec3(a * wo.xy, wo.z));
  float lensq = dot(vh.xy, vh.xy);
  vec3 t1 = lensq > 0.0 ? vec3(-vh.y, vh.x, 0.0) * inversesqrt(lensq) : vec3(1.0, 0.0, 0.0);
  vec3 t2 = cross(vh, t1);
  float r = sqrt(u.x);
  float phi = TWO_PI * u.y;
  float p1 = r * cos(phi);
  float p2 = r * sin(phi);
  float s = 0.5 * (1.0 + vh.z);
  p2 = (1.0 - s) * sqrt(max(0.0, 1.0 - p1 * p1)) + s * p2;
  float p3 = sqrt(max(0.0, 1.0 - p1 * p1 - p2 * p2));
  vec3 nh = p1 * t1 + p2 * t2 + p3 * vh;
  return normalize(vec3(a * nh.xy, max(1e-6, nh.z)));
}

float ggxReflectPdf(vec3 wo, vec3 wi, float a) {
  vec3 h = normalize(wo + wi);
  if (dot(wo, h) <= 0.0) return 0.0;
  return smithG1(wo, a) * ggxD(h, a) / (4.0 * wo.z);
}

/** The coat picks its lobe with this probability: its Fresnel at wo against the base's albedo. */
float coatSpecProb(Mat m, vec3 wo) {
  float F = fresnelDielectric(wo.z, m.ior);
  return clamp(F / (F + (1.0 - F) * luma(m.color)), 0.1, 0.9);
}

/**
 * f · cos θi for a light direction wi, and the pdf the sampler would have had
 * for it. Only for the lobes that take light samples (Lambert, rough metal,
 * coated); glass and mirrors never get here.
 */
vec3 bsdfEval(Mat m, vec3 wo, vec3 wi, out float pdf) {
  pdf = 0.0;
  if (wi.z <= 0.0 || wo.z <= 0.0) return vec3(0.0);
  if (m.kind == K_DIFFUSE) {
    pdf = wi.z * INV_PI;
    return m.color * INV_PI * wi.z;
  }
  vec3 h = normalize(wo + wi);
  float oh = dot(wo, h);
  if (m.kind == K_METAL) {
    pdf = ggxReflectPdf(wo, wi, m.alpha);
    return fresnelSchlick(oh, m.color) * ggxD(h, m.alpha) * smithG2(wo, wi, m.alpha) / (4.0 * wo.z);
  }
  // Coated.
  float spec = fresnelDielectric(oh, m.ior) * ggxD(h, m.alpha) * smithG2(wo, wi, m.alpha) / (4.0 * wo.z);
  vec3 diff = m.color * INV_PI * (1.0 - fresnelDielectric(wo.z, m.ior)) * (1.0 - fresnelDielectric(wi.z, m.ior)) * wi.z;
  float ps = coatSpecProb(m, wo);
  pdf = ps * ggxReflectPdf(wo, wi, m.alpha) + (1.0 - ps) * wi.z * INV_PI;
  return vec3(spec) + diff;
}

struct BsdfSample {
  vec3 wi;
  vec3 weight;   // f · |cos θi| / pdf
  float pdf;
  bool specular; // a delta lobe, or a lobe that took no light sample: an emitter it hits counts in full
  bool transmit;
};

/** eta = n on the far side / n on the near side, for glass. */
bool bsdfSample(Mat m, vec3 wo, vec2 u, float uLobe, float eta, out BsdfSample s) {
  s.transmit = false;
  s.specular = false;
  s.pdf = 0.0;
  s.weight = vec3(0.0);
  s.wi = vec3(0.0, 0.0, 1.0);
  if (m.kind == K_DIFFUSE) {
    float r = sqrt(u.x);
    float phi = TWO_PI * u.y;
    s.wi = vec3(r * cos(phi), r * sin(phi), sqrt(max(0.0, 1.0 - u.x)));
    s.pdf = s.wi.z * INV_PI;
    s.weight = m.color;
    return s.wi.z > 0.0;
  }
  if (m.kind == K_METAL) {
    if (m.alpha == 0.0) {
      s.wi = vec3(-wo.xy, wo.z);
      s.weight = fresnelSchlick(wo.z, m.color);
      s.specular = true;
      return true;
    }
    vec3 h = sampleVndf(wo, m.alpha, u);
    s.wi = reflect(-wo, h);
    if (s.wi.z <= 0.0) return false;
    s.pdf = ggxReflectPdf(wo, s.wi, m.alpha);
    s.weight = fresnelSchlick(dot(wo, h), m.color) * smithG2(wo, s.wi, m.alpha) / smithG1(wo, m.alpha);
    return true;
  }
  if (m.kind == K_PLASTIC) {
    float ps = coatSpecProb(m, wo);
    if (uLobe < ps) {
      vec3 h = sampleVndf(wo, m.alpha, u);
      s.wi = reflect(-wo, h);
    } else {
      float r = sqrt(u.x);
      float phi = TWO_PI * u.y;
      s.wi = vec3(r * cos(phi), r * sin(phi), sqrt(max(0.0, 1.0 - u.x)));
    }
    if (s.wi.z <= 0.0) return false;
    vec3 f = bsdfEval(m, wo, s.wi, s.pdf);
    if (s.pdf <= 0.0) return false;
    s.weight = f / s.pdf;
    return true;
  }
  if (m.kind == K_GLASS) {
    s.specular = true; // glass takes no light samples
    if (m.alpha == 0.0) {
      float F = fresnelDielectric(wo.z, eta);
      if (uLobe < F) {
        s.wi = vec3(-wo.xy, wo.z);
      } else {
        s.wi = refract(-wo, vec3(0.0, 0.0, 1.0), 1.0 / eta);
        s.transmit = true;
      }
      s.weight = vec3(1.0);
      return true;
    }
    vec3 h = sampleVndf(wo, m.alpha, u);
    float F = fresnelDielectric(dot(wo, h), eta);
    if (uLobe < F) {
      s.wi = reflect(-wo, h);
      if (s.wi.z <= 0.0) return false;
    } else {
      s.wi = refract(-wo, h, 1.0 / eta);
      if (dot(s.wi, s.wi) == 0.0 || s.wi.z >= 0.0) return false;
      s.transmit = true;
    }
    s.weight = vec3(smithG2(wo, s.wi, m.alpha) / smithG1(wo, m.alpha));
    return true;
  }
  return false;
}
`;

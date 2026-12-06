// The lights, in GLSL: the sky (a lat-long map, importance-sampled through
// its cumulative tables, as core/env.ts builds them), emitting spheres
// (sampled over the cone they subtend) and emitting quads (sampled over their
// area). One light sample picks the sky with probability uEnvProb, else a
// lamp in proportion to its power; every pdf below includes that pick, so a
// BSDF-sampled ray that hits a light can weigh itself against it (MIS).

export const LIGHTS = `
uniform sampler2D uEnv;     // RGBA32F: radiance, and p(u, v) in alpha
uniform sampler2D uEnvCdf;  // R32F, (W + 1) × (H + 1)
uniform ivec2 uEnvSize;
uniform float uEnvRot;
uniform bool uEnvIS;
uniform vec4 uLights[16];   // primitive, CDF upper bound, pick probability, type
uniform int uLightCount;
uniform float uEnvProb;

vec3 toEnv(vec3 d) {
  float c = cos(uEnvRot);
  float s = sin(uEnvRot);
  return vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
}
vec3 fromEnv(vec3 d) {
  float c = cos(uEnvRot);
  float s = sin(uEnvRot);
  return vec3(c * d.x + s * d.z, d.y, -s * d.x + c * d.z);
}

vec2 envUv(vec3 d) {
  return vec2(atan(d.z, d.x) / TWO_PI + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI);
}

ivec2 envTexel(vec2 uv) {
  return clamp(ivec2(uv * vec2(uEnvSize)), ivec2(0), uEnvSize - 1);
}

/** The sky's radiance, piecewise constant: what light sampling and MIS assume. */
vec3 envRadiance(vec3 dWorld) {
  return texelFetch(uEnv, envTexel(envUv(toEnv(dWorld))), 0).rgb;
}

/** The sky as the camera sees it directly: bilinear, so the backdrop is smooth. */
vec3 envBackdrop(vec3 dWorld) {
  vec2 uv = envUv(toEnv(dWorld)) * vec2(uEnvSize) - 0.5;
  ivec2 i = ivec2(floor(uv));
  vec2 f = uv - vec2(i);
  ivec2 s = uEnvSize;
  vec3 a = texelFetch(uEnv, ivec2((i.x + s.x) % s.x, clamp(i.y, 0, s.y - 1)), 0).rgb;
  vec3 b = texelFetch(uEnv, ivec2((i.x + 1 + s.x) % s.x, clamp(i.y, 0, s.y - 1)), 0).rgb;
  vec3 c = texelFetch(uEnv, ivec2((i.x + s.x) % s.x, clamp(i.y + 1, 0, s.y - 1)), 0).rgb;
  vec3 d = texelFetch(uEnv, ivec2((i.x + 1 + s.x) % s.x, clamp(i.y + 1, 0, s.y - 1)), 0).rgb;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

/** Solid-angle density of the sky's own sampler (the map, or uniform when importance sampling is off). Not including the pick. */
float envDirPdf(vec3 dWorld) {
  if (!uEnvIS) return 1.0 / (4.0 * PI);
  vec3 d = toEnv(dWorld);
  float p = texelFetch(uEnv, envTexel(envUv(d)), 0).a;
  float sinT = sqrt(max(0.0, 1.0 - d.y * d.y));
  return sinT > 1e-6 ? p / (2.0 * PI * PI * sinT) : 0.0;
}

/** Binary search for the interval of row row of the CDF table holding x, over n intervals. */
int findInterval(int row, int n, float x) {
  int lo = 0;
  int hi = n;
  for (int k = 0; k < 12; k++) {
    if (hi - lo <= 1) break;
    int mid = (lo + hi) >> 1;
    if (texelFetch(uEnvCdf, ivec2(mid, row), 0).r <= x) lo = mid;
    else hi = mid;
  }
  return lo;
}

vec3 sampleEnvDir(vec2 u) {
  if (!uEnvIS) {
    float z = 1.0 - 2.0 * u.x;
    float r = sqrt(max(0.0, 1.0 - z * z));
    float phi = TWO_PI * u.y;
    return vec3(r * cos(phi), z, r * sin(phi));
  }
  int W = uEnvSize.x;
  int H = uEnvSize.y;
  int j = findInterval(H, H, u.x);
  float r0 = texelFetch(uEnvCdf, ivec2(j, H), 0).r;
  float r1 = texelFetch(uEnvCdf, ivec2(j + 1, H), 0).r;
  float dv = r1 > r0 ? (u.x - r0) / (r1 - r0) : 0.5;
  int i = findInterval(j, W, u.y);
  float c0 = texelFetch(uEnvCdf, ivec2(i, j), 0).r;
  float c1 = texelFetch(uEnvCdf, ivec2(i + 1, j), 0).r;
  float du = c1 > c0 ? (u.y - c0) / (c1 - c0) : 0.5;
  float uu = (float(i) + clamp(du, 0.0, 0.9999)) / float(W);
  float vv = (float(j) + clamp(dv, 0.0, 0.9999)) / float(H);
  float phi = (uu - 0.5) * TWO_PI;
  float theta = vv * PI;
  float s = sin(theta);
  return fromEnv(vec3(s * cos(phi), cos(theta), s * sin(phi)));
}

float sphereOneMinusCos(float r, float d) {
  float sin2 = min(1.0, (r * r) / (d * d));
  return sin2 / (1.0 + sqrt(1.0 - sin2));
}

/** Density of reaching light k (its primitive hit at distance t along wi from p), pick included. */
float lightPdf(int k, vec3 p, vec3 wi, float t) {
  vec4 L = uLights[k];
  int b = int(L.x) * 6;
  vec4 t0 = fetchAt(uPrims, b);
  vec4 t1 = fetchAt(uPrims, b + 1);
  if (int(L.w) == 0) {
    float d = length(t0.xyz - p);
    if (d <= t1.x) return 0.0;
    return L.z / (TWO_PI * sphereOneMinusCos(t1.x, d));
  }
  vec3 u = t1.xyz;
  vec3 v = fetchAt(uPrims, b + 2).xyz;
  vec3 n = fetchAt(uPrims, b + 3).xyz;
  float cosL = abs(dot(n, wi));
  float area = length(cross(u, v));
  return cosL > 0.0 ? L.z * t * t / (area * cosL) : 0.0;
}

struct LightSample {
  vec3 wi;
  float dist;  // to the light; INF for the sky
  float pdf;   // solid angle, pick included
  vec3 Le;
};

bool sampleLight(vec3 p, float uPick, vec2 u, out LightSample ls) {
  ls.wi = vec3(0.0, 1.0, 0.0);
  ls.dist = INF;
  ls.pdf = 0.0;
  ls.Le = vec3(0.0);
  if (uPick < uEnvProb) {
    ls.wi = sampleEnvDir(u);
    ls.pdf = uEnvProb * envDirPdf(ls.wi);
    ls.Le = envRadiance(ls.wi);
    return ls.pdf > 0.0;
  }
  if (uLightCount == 0) return false;
  float x = (uPick - uEnvProb) / max(1e-6, 1.0 - uEnvProb);
  int k = 0;
  for (int j = 0; j < 16; j++) {
    if (j >= uLightCount - 1 || x < uLights[j].y) { k = j; break; }
  }
  vec4 L = uLights[k];
  int b = int(L.x) * 6;
  vec4 t0 = fetchAt(uPrims, b);
  vec4 t1 = fetchAt(uPrims, b + 1);
  ls.Le = materialAt(int(t1.w)).emission;
  if (int(L.w) == 0) {
    vec3 toC = t0.xyz - p;
    float d = length(toC);
    float r = t1.x;
    if (d <= r) return false;
    float omc = sphereOneMinusCos(r, d);
    float cosT = 1.0 - u.x * omc;
    float sinT = sqrt(max(0.0, 1.0 - cosT * cosT));
    float phi = TWO_PI * u.y;
    vec3 w = toC / d;
    vec3 tx, ty;
    basis(w, tx, ty);
    ls.wi = normalize(tx * (sinT * cos(phi)) + ty * (sinT * sin(phi)) + w * cosT);
    float t = hitSphere(t0.xyz, r, p, ls.wi, 0.0, INF);
    if (t >= INF) {
      // Grazing the limb in float: take the closest approach.
      t = dot(toC, ls.wi);
    }
    ls.dist = t;
    ls.pdf = L.z / (TWO_PI * omc);
    return true;
  }
  vec3 eu = t1.xyz;
  vec3 ev = fetchAt(uPrims, b + 2).xyz;
  vec3 n = fetchAt(uPrims, b + 3).xyz;
  vec3 q = t0.xyz + u.x * eu + u.y * ev;
  vec3 d = q - p;
  float dist2 = dot(d, d);
  ls.dist = sqrt(dist2);
  ls.wi = d / ls.dist;
  float cosL = -dot(n, ls.wi);
  if (cosL <= 0.0) return false; // behind the panel: it emits from its front only
  ls.pdf = L.z * dist2 / (length(cross(eu, ev)) * cosL);
  return true;
}
`;

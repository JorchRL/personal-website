// The scene shader's fixed parts, around the code the compiler generates
// (core/compile.ts): the distance functions each node kind names, the
// warps and the smooth boolean ops; then the march, normals, soft shadows,
// ambient occlusion, the sky, a physically based BRDF, reflections, fog, the
// editor's overlays (grid, selection outline, bounds, the distance-field
// slice) and the debug views. One fragment per pixel of the render target;
// it writes linear HDR colour with alpha 1, or a finished debug colour with
// alpha 0 (the composite pass leaves those alone).

export const VIEW_MODES = [
  { mode: 0, key: "lit", label: "Lit", name: "Lit" },
  { mode: 1, key: "lighting", label: "Lighting", name: "Lighting only" },
  { mode: 2, key: "normals", label: "Normals", name: "Normals" },
  { mode: 3, key: "steps", label: "Ray steps", name: "Ray steps" },
  { mode: 4, key: "cost", label: "Cost", name: "Node evaluations" },
  { mode: 5, key: "depth", label: "Depth", name: "Depth" },
  { mode: 6, key: "ids", label: "Shapes", name: "Shape ids" },
] as const;

export type ViewMode = (typeof VIEW_MODES)[number]["mode"];

const HEADER = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 uRes;
uniform vec2 uJitter;
uniform vec3 uEye, uTarget;
uniform float uFocal;
uniform int uMode;
uniform float uSteps;
uniform bool uCull, uRelax, uShadows, uAO, uFog, uReflect, uOutline, uGrid, uBounds, uSlice, uSelOn;
uniform vec4 uSlicePlane;
uniform vec3 uZenith, uHorizon, uGround;
uniform float uFogDensity, uFrame;
out vec4 outColor;

const float PI = 3.14159265;
const float FAR = 120.;

int gEval = 0;           // node evaluations, for the cost view
bool gTrack = false;     // while true, map() records the distance to the selection in gSel
float gSel = 1e9;
uvec2 gMask = uvec2(0xffffffffu);   // bit i: node i's bounding sphere is on this ray's path

// Per-ray culling: the nodes whose bounding sphere the ray (or segment) passes through. A sphere
// with radius 0 (unbounded) is always on.
uvec2 rayMask(vec3 ro, vec3 rd, float tmax) {
  if (!uCull) return uvec2(0xffffffffu);
  uvec2 m = uvec2(0u);
  for (int i = 0; i < NUM_BOUNDS; i++) {
    vec4 b = N[BOUND_BASE + i];
    bool on = b.w <= 0.;
    if (!on) {
      vec3 oc = ro - b.xyz;
      float h = dot(oc, rd), disc = h * h - (dot(oc, oc) - b.w * b.w);
      on = disc > 0. && -h + sqrt(disc) > 0. && -h - sqrt(disc) < tmax;
    }
    if (on) { if (i < 32) m.x |= 1u << uint(i); else m.y |= 1u << uint(i - 32); }
  }
  return m;
}
// The nodes whose sphere comes within r of a point (ambient occlusion's neighbourhood).
uvec2 ballMask(vec3 p, float r) {
  if (!uCull) return uvec2(0xffffffffu);
  uvec2 m = uvec2(0u);
  for (int i = 0; i < NUM_BOUNDS; i++) {
    vec4 b = N[BOUND_BASE + i];
    if (b.w <= 0. || length(p - b.xyz) < b.w + r) { if (i < 32) m.x |= 1u << uint(i); else m.y |= 1u << uint(i - 32); }
  }
  return m;
}
`;

/** Distance functions (Quilez's exact forms), warps and the smooth ops. Each takes its packed vec4s. */
export const LIBRARY = `
float sdSphere(vec3 p, vec4 a) { return length(p) - a.x; }
float sdBox(vec3 p, vec4 a) { vec3 q = abs(p) - a.xyz; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.); }
float sdRoundBox(vec3 p, vec4 a) { vec3 q = abs(p) - a.xyz; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - a.w; }
float sdTorus(vec3 p, vec4 a) { return length(vec2(length(p.xz) - a.x, p.y)) - a.y; }
float sdCapsule(vec3 p, vec4 a) { p.y -= clamp(p.y, -a.x, a.x); return length(p) - a.y; }
float sdCylinder(vec3 p, vec4 a) { vec2 d = vec2(length(p.xz) - a.y, abs(p.y) - a.x); return min(max(d.x, d.y), 0.) + length(max(d, 0.)); }
float sdCone(vec3 p, vec4 a) {
  float h = a.x, r1 = a.y, r2 = a.z;
  vec2 q = vec2(length(p.xz), p.y), k1 = vec2(r2, h), k2 = vec2(r2 - r1, 2. * h);
  vec2 ca = vec2(q.x - min(q.x, q.y < 0. ? r1 : r2), abs(q.y) - h);
  vec2 cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / dot(k2, k2), 0., 1.);
  float s = (cb.x < 0. && ca.y < 0.) ? -1. : 1.;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}
float sdPlane(vec3 p, vec4 a) { return p.y; }

void wMirror(inout vec3 p, vec4 a, vec4 b) { p = mix(p, abs(p), a.xyz); }
void wRepeat(inout vec3 p, vec4 a, vec4 b) {
  vec3 h = (b.xyz - 1.) * .5;
  vec3 id = clamp(floor(p / a.xyz + h + .5), vec3(0.), b.xyz - 1.);
  p -= a.xyz * (id - h);
}
void wTwist(inout vec3 p, vec4 a, vec4 b) { float c = cos(a.x * p.y), s = sin(a.x * p.y); p.xz = mat2(c, -s, s, c) * p.xz; }
void wBend(inout vec3 p, vec4 a, vec4 b) { float c = cos(a.x * p.x), s = sin(a.x * p.x); p.xy = mat2(c, -s, s, c) * p.xy; }

// Polynomial smooth minimum; y is the weight of a, for blending materials.
vec2 sminH(float a, float b, float k) {
  if (k < 1e-5) return a < b ? vec2(a, 1.) : vec2(b, 0.);
  float h = clamp(.5 + .5 * (b - a) / k, 0., 1.);
  return vec2(mix(b, a, h) - k * h * (1. - h), h);
}
float opU(float a, float b, float k) { return sminH(a, b, k).x; }
float opS(float a, float b, float k) { return -sminH(-a, b, k).x; }
float opI(float a, float b, float k) { return -sminH(-a, -b, k).x; }
`;

const MAIN = `
// A zero the compiler cannot see through: loops that start at it are not unrolled, so the
// field (which is long) is compiled once per loop instead of once per iteration.
#define ZERO int(min(uFocal, 0.))

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

// The normal from four samples of the field on a tetrahedron (one call site, in a loop).
vec3 nrm(vec3 p, float t) {
  float h = max(.0005, .0004 * t);
  vec3 n = vec3(0.);
  for (int i = ZERO; i < 4; i++) {
    vec3 e = .5773 * (2. * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.);
    n += e * map(p + e * h);
  }
  return normalize(n);
}

// Soft shadow toward a light (Quilez, with Aaltonen's improvement): the narrowest
// miss along the ray, as a fraction of the distance travelled, scaled by k.
float shadow(vec3 ro, vec3 rd, float tmax, float k, float j) {
  uvec2 saved = gMask;
  gMask = rayMask(ro, rd, tmax);
  float res = 1., t = .012 + .01 * j, ph = 1e10;
  for (int i = ZERO; i < 48; i++) {
    float h = map(ro + rd * t);
    float y = h * h / (2. * ph), d = sqrt(max(h * h - y * y, 0.));
    res = min(res, k * d / max(t - y, 1e-4));
    ph = h;
    t += clamp(h, .015, .5);
    if (res < .002 || t > tmax) break;
  }
  gMask = saved;
  res = clamp(res, 0., 1.);
  return res * res * (3. - 2. * res);
}

// Five samples of the field along the normal: how much nearer the surroundings are than the
// sample's own distance out darkens creases and contacts.
float ambientOcclusion(vec3 p, vec3 n, float j) {
  uvec2 saved = gMask;
  gMask = ballMask(p, .25);
  float o = 0., s = 1.;
  for (int i = ZERO; i < 5; i++) {
    float h = .012 + .16 * (float(i) + j) / 5.;
    o += (h - map(p + n * h)) * s;
    s *= .9;
  }
  gMask = saved;
  return clamp(1. - 2.4 * o, 0., 1.);
}

vec3 skyColor(vec3 rd) {
  float u = rd.y;
  vec3 up = mix(uHorizon, uZenith, pow(clamp(u, 0., 1.), .35));
  vec3 down = mix(uHorizon, uGround, 1. - pow(1. - clamp(-u, 0., 1.), 6.));
  return u >= 0. ? up : down;
}
// The sky's light on a surface facing n: a blend from the ground's bounce to the zenith.
vec3 skyIrradiance(vec3 n) {
  float u = n.y * .5 + .5;
  return mix(uGround, mix(uHorizon, uZenith, u), smoothstep(0., 1., u));
}

// The sky with each directional light's disc and glow.
vec3 background(vec3 rd) {
  vec3 c = skyColor(rd);
  for (int i = ZERO; i < NUM_LIGHTS; i++) {
    vec4 L0 = N[LIGHT_BASE + i * 3], L1 = N[LIGHT_BASE + i * 3 + 1], L2 = N[LIGHT_BASE + i * 3 + 2];
    if (L0.w > .5) continue;
    float m = dot(rd, L0.xyz);
    float cosr = cos(max(1. / L2.x, .004));
    c += L1.rgb * (smoothstep(cosr - .0008, cosr + .0002, m) * 18. + pow(max(m, 0.), 90.) * .25 + pow(max(m, 0.), 6.) * .06);
  }
  return c;
}

// GGX distribution, height-correlated Smith visibility, Schlick Fresnel.
float D_GGX(float nh, float a) { float a2 = a * a, f = (nh * a2 - nh) * nh + 1.; return a2 / (PI * f * f); }
float V_Smith(float nv, float nl, float a) {
  float a2 = a * a;
  float gl = nv * sqrt(nl * nl * (1. - a2) + a2), gv = nl * sqrt(nv * nv * (1. - a2) + a2);
  return .5 / max(gv + gl, 1e-5);
}
vec3 F_Schlick(vec3 f0, float vh) { return f0 + (1. - f0) * pow(1. - vh, 5.); }
// Karis's analytic fit of the split-sum environment BRDF.
vec3 envBRDF(vec3 f0, float rough, float nv) {
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}

int gSteps = 0;
float gMinSel = 1e9;

// Sphere tracing, optionally over-relaxed (Keinert et al. 2014): steps of 1.6 times
// the distance while the unbounding spheres of successive points overlap, and a
// step back to plain sphere tracing when they do not.
float march(vec3 ro, vec3 rd, float maxSteps, bool track, out bool hit) {
  float t = .0, omega = uRelax ? 1.6 : 1., prevR = 0., stepLen = 0.;
  hit = false;
  gTrack = track;
  for (int i = ZERO; i < 512; i++) {
    if (float(i) >= maxSteps) break;
    gSel = 1e9;
    float sr = map(ro + rd * t);
    gSteps++;
    if (track) gMinSel = min(gMinSel, gSel / max(t, .05));
    float r = abs(sr);
    bool fail = omega > 1. && (r + prevR) < stepLen;
    if (fail) { stepLen -= omega * stepLen; omega = 1.; }
    else stepLen = sr * omega;
    prevR = r;
    if (!fail && r < .0006 * max(t, 1.)) { hit = true; break; }
    if (!fail && t > FAR) break;
    t += stepLen;
  }
  gTrack = false;
  // Out of steps while still creeping toward a surface (a ray grazing the ground, or skimming a
  // silhouette): shade where it stopped rather than open a hole of sky.
  if (!hit && t < FAR && prevR < .01 * t) hit = true;
  return t;
}

struct Surface { vec3 base; float rough; float metal; vec3 emit; float id; };

Surface surfaceAt(vec3 p) {
  vec4 m0, m1; float id;
  mapMat(p, m0, m1, id);
  return Surface(m0.rgb, clamp(m0.a, .03, 1.), m1.x, m1.yzw, id);
}

// Every light's direct contribution through the BRDF; shadows (one call site) only where asked.
vec3 direct(vec3 p, vec3 n, vec3 v, Surface s, bool shadows, float j) {
  vec3 col = vec3(0.);
  float a = s.rough * s.rough;
  vec3 f0 = mix(vec3(.04), s.base, s.metal);
  float nv = max(dot(n, v), 1e-4);
  for (int i = ZERO; i < NUM_LIGHTS; i++) {
    vec4 L0 = N[LIGHT_BASE + i * 3], L1 = N[LIGHT_BASE + i * 3 + 1], L2 = N[LIGHT_BASE + i * 3 + 2];
    vec3 l; float atten = 1., tmax = 30., k = L2.x;
    if (L0.w < .5) l = L0.xyz;
    else {
      vec3 d = L0.xyz - p; float dist = length(d); l = d / dist; tmax = dist - L2.z;
      float w = clamp(1. - pow(dist / L2.y, 4.), 0., 1.);
      atten = w * w / (dist * dist + .01);
      k = dist / max(L2.z, .01);
    }
    float nl = dot(n, l);
    if (nl <= 0. || atten <= 0.) continue;
    float sh = shadows && L1.w > .5 ? shadow(p + n * .003, l, tmax, k, j) : 1.;
    vec3 h = normalize(l + v);
    float nh = max(dot(n, h), 0.), vh = max(dot(v, h), 0.);
    vec3 F = F_Schlick(f0, vh);
    vec3 spec = D_GGX(nh, a) * V_Smith(nv, nl, a) * F;
    vec3 diff = (1. - F) * (1. - s.metal) * s.base / PI;
    col += (diff + spec) * L1.rgb * nl * sh * atten;
  }
  return col;
}

vec3 heat(float x) {
  x = clamp(x, 0., 1.);
  vec4 v4 = vec4(1., x, x * x, x * x * x); vec2 v2 = v4.zw * v4.z;
  return vec3(dot(v4, vec4(.13572138, 4.6153926, -42.66032258, 132.13108234)) + dot(v2, vec2(-152.94239396, 59.28637943)),
              dot(v4, vec4(.09140261, 2.19418839, 4.84296658, -14.18503333)) + dot(v2, vec2(4.27729857, 2.82956604)),
              dot(v4, vec4(.1066733, 12.64194608, -60.58204836, 110.36276771)) + dot(v2, vec2(-89.90310912, 27.34824973)));
}

vec3 idColor(float id) { return .35 + .55 * cos(6.2831 * (fract(id * .1234 + .13) + vec3(0., .33, .67))); }

void main() {
  vec2 frag = gl_FragCoord.xy + uJitter;
  vec2 uv = (2. * frag - uRes) / uRes.y;
  vec3 ro = uEye, ww = normalize(uTarget - ro);
  vec3 uu = normalize(cross(ww, vec3(0., 1., 0.)));
  if (length(cross(ww, vec3(0., 1., 0.))) < 1e-5) uu = vec3(1., 0., 0.);
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(uv.x * uu + uv.y * vv + uFocal * ww);
  float px = 2. / (uFocal * uRes.y);   // a pixel's size, per unit of distance
  float j = uFrame > 0. ? hash12(gl_FragCoord.xy + uFrame * 17.31) : .5;
  bool raw = uMode != 0 && uMode != 1 && uMode != 4;

  // The primary ray, then (for glossy surfaces, with reflections on) one reflected ray: the same
  // code runs both, so the field is compiled into it once.
  vec3 col = vec3(0.), weight = vec3(1.);
  vec3 o = ro, d = rd;
  bool hit0 = false, selHit = false;
  float depth = FAR;
  int steps0 = 0;
  vec3 n0 = vec3(0., 1., 0.);
  float id0 = -1.;
  for (int bounce = ZERO; bounce < 2; bounce++) {
    bool primary = bounce == 0;
    gMask = rayMask(o, d, FAR);
    gSteps = 0;
    bool hit;
    float t = march(o, d, primary ? uSteps : 64., primary && uSelOn && uOutline, hit);
    if (primary) { steps0 = gSteps; hit0 = hit; depth = hit ? t : FAR; }
    if (!hit) {
      if (!raw) col += weight * background(d);
      break;
    }
    vec3 p = o + d * t;
    vec3 n = nrm(p, t);
    Surface s = surfaceAt(p);
    if (primary) {
      n0 = n;
      id0 = s.id;
      if (uSelOn && uOutline) { gTrack = true; gSel = 1e9; map(p); gTrack = false; selHit = gSel < .002 * max(t, 1.); }
      if (raw) break;
      if (uMode == 1) { s.base = vec3(.6); s.metal = 0.; s.rough = .6; s.emit = vec3(0.); }
    }
    vec3 v = -d;
    vec3 c = direct(p, n, v, s, primary && uShadows, j);
    float occ = primary && uAO ? ambientOcclusion(p, n, j) : 1.;
    vec3 f0 = mix(vec3(.04), s.base, s.metal);
    float nv = max(dot(n, v), 1e-4);
    vec3 r = reflect(d, n);
    // Specular occlusion from the AO term, so creases do not glow with sky.
    float so = clamp(pow(nv + occ, exp2(-16. * s.rough - 1.)) - 1. + occ, 0., 1.);
    vec3 spec = envBRDF(f0, s.rough, nv) * so;
    c += skyIrradiance(n) * s.base * (1. - s.metal) * occ + s.emit;
    bool trace = primary && uReflect && uMode == 0 && s.rough < .55;
    float rw = trace ? 1. - smoothstep(.2, .55, s.rough) : 0.;
    // The sky's reflection, blurred with roughness; a traced reflection replaces part of it.
    c += mix(skyColor(r), skyIrradiance(r), s.rough * s.rough) * spec * (1. - rw);
    col += weight * c;
    if (!trace) break;
    weight *= spec * rw;
    o = p + n * .01;
    d = r;
  }

  if (raw) {
    if (!hit0) col = uMode == 5 ? vec3(0.) : vec3(.035, .038, .045);
    else if (uMode == 2) col = pow(n0 * .5 + .5, vec3(2.2));
    else if (uMode == 5) { float z = exp(-depth * .09); col = vec3(z * z); }
    else if (uMode == 6) col = pow(idColor(id0), vec3(2.2)) * (.55 + .45 * max(dot(n0, normalize(vec3(.4, .8, .3))), 0.));
  }
  if (uMode == 3) col = pow(heat(float(steps0) / uSteps), vec3(2.2));

  if (!raw && hit0 && uFog) {
    vec3 fogc = skyColor(normalize(vec3(rd.x, .02, rd.z)));
    col = mix(col, fogc, 1. - exp(-uFogDensity * depth));
  }
  if (!raw && selHit) col += vec3(1., .3, .06) * pow(1. - max(dot(n0, -rd), 0.), 3.) * .8;

  // The ground grid, on the plane y = 0, where it is nearer than the surface (with a little
  // slack: a march stops just short of a surface). Lines are filtered by their footprint on the
  // plane (fwidth, so grazing views blur along the view rather than alias), and fade out where
  // they would be thinner than a pixel. Metre lines, quarter-metre lines, and the X and Z axes.
  float tp = -ro.y / min(rd.y, -1e-4);
  vec2 gxz = ro.xz + rd.xz * tp;
  vec2 fw = max(fwidth(gxz), vec2(1e-5));
  if (uGrid && uMode != 5 && uMode != 3 && ro.y > 0. && rd.y < 0. && tp < depth * 1.01 + .01) {
    vec2 a1 = abs(fract(gxz + .5) - .5) / fw;
    vec2 a4 = abs(fract(gxz * 4. + .5) - .5) / (fw * 4.);
    float f = max(fw.x, fw.y);
    float major = (1. - clamp(min(a1.x, a1.y) - .5, 0., 1.)) * (1. - smoothstep(.12, .35, f));
    float minor = (1. - clamp(min(a4.x, a4.y) - .5, 0., 1.)) * (1. - smoothstep(.02, .07, f)) * .45;
    float fade = exp(-tp * .04);
    vec3 lc = raw ? vec3(.5) : col * 1.5 + vec3(.03, .032, .036);
    col = mix(col, lc, max(major, minor) * fade * .6);
    vec2 ax = (1. - clamp(abs(gxz.yx) / (fw.yx * 1.2) - .4, 0., 1.)) * (1. - smoothstep(.2, .5, f));
    col = mix(col, raw ? vec3(.9, .2, .2) : vec3(.4, .03, .03), ax.x * fade);
    col = mix(col, raw ? vec3(.2, .45, 1.) : vec3(.03, .1, .45), ax.y * fade);
  }

  // The distance field on the slice plane, nearer than the surface: warm outside,
  // cool inside, a band every 0.1 m, white at zero.
  if (uSlice) {
    vec3 sn = uSlicePlane.xyz;
    float den = dot(rd, sn);
    float ts = abs(den) > 1e-5 ? (uSlicePlane.w - dot(ro, sn)) / den : -1.;
    // Only near the scene (within 8 m of the origin), so it does not fill the horizon.
    if (ts > 0. && ts < depth && length(ro + rd * ts) < 8.) {
      gMask = uvec2(0xffffffffu);
      float dd = map(ro + rd * ts);
      vec3 sc = dd > 0. ? vec3(.95, .55, .25) : vec3(.35, .65, 1.);
      sc *= 1. - exp(-5. * abs(dd));
      sc *= .78 + .22 * cos(62.83 * dd);
      sc = mix(sc, vec3(1.), 1. - smoothstep(0., 1.5 * px * ts, abs(dd)));
      col = mix(col, raw ? sc : pow(sc, vec3(2.2)) * .9, .88);
    }
  }

  // Bounding spheres: their silhouettes, and a faint fill where the ray passes inside one.
  if (uBounds) {
    for (int i = ZERO; i < NUM_BOUNDS; i++) {
      vec4 b = N[BOUND_BASE + i];
      if (b.w <= 0.) continue;
      vec3 oc = ro - b.xyz;
      float tb = -dot(oc, rd);
      float miss = length(oc + rd * tb);
      if (tb < 0.) continue;
      float e = abs(miss - b.w) / (px * max(tb, .1));
      vec3 bc = raw ? vec3(.18, .95, .63) : vec3(.04, .7, .3);
      col = mix(col, bc, (1. - smoothstep(.6, 1.6, e)) * .9);
      if (miss < b.w) col = mix(col, bc, .06);
    }
  }

  // The selection outline: rays that passed within about two pixels of the selection and hit
  // something else (or nothing).
  if (uOutline && uSelOn && !selHit) {
    float dpx = gMinSel / px;
    if (dpx < 2.5) col = mix(col, raw ? vec3(1., .42, .12) : vec3(4., .9, .15), smoothstep(2.5, 1., dpx));
  }

  // The cost view: every node evaluation this pixel made, shading included.
  if (uMode == 4) col = pow(heat(float(gEval) / 3000.), vec3(2.2));

  outColor = vec4(max(col, 0.), raw || uMode == 3 || uMode == 4 ? 0. : 1.);
}
`;

/** The whole scene shader for a compiled scene. */
export function sceneSource(generated: string): string {
  // The generated block declares N[] and the counts the header's helpers use.
  const [decl, ...rest] = generated.split("\n\n");
  return `${HEADER.replace("precision highp int;\n", `precision highp int;\n${decl}\n`)}${LIBRARY}\n${rest.join("\n\n")}\n${MAIN}`;
}

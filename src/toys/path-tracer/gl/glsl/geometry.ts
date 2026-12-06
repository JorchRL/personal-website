// Rays against the scene, in GLSL: the four primitives (as core/intersect.ts
// has them), the BVH walk for the nearest hit and for a shadow ray's any hit,
// and the surface at a hit: position, geometric and shading normals, which
// side the ray came from, and the primitive's material, light and object.

export const GEOMETRY = `
uniform sampler2D uPrims;
uniform sampler2D uNodes;

struct Hit { float t; int prim; };

/** Nodes visited and primitives tested by the last traceScene: the cost view. */
int gVisits;
int gTests;

float hitSphere(vec3 c, float r, vec3 ro, vec3 rd, float tMin, float tMax) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float cc = dot(oc, oc) - r * r;
  float disc = b * b - cc;
  if (disc < 0.0) return INF;
  float s = sqrt(disc);
  float t = -b - s;
  if (t <= tMin) t = -b + s;
  return (t > tMin && t < tMax) ? t : INF;
}

float hitQuad(vec3 corner, vec3 u, vec3 v, vec3 ro, vec3 rd, float tMin, float tMax) {
  vec3 n = cross(u, v);
  float denom = dot(n, rd);
  if (abs(denom) < 1e-12) return INF;
  float t = dot(n, corner - ro) / denom;
  if (t <= tMin || t >= tMax) return INF;
  vec3 h = ro + rd * t - corner;
  float nn = dot(n, n);
  float a = dot(cross(h, v), n) / nn;
  float b = dot(cross(u, h), n) / nn;
  return (a >= 0.0 && a <= 1.0 && b >= 0.0 && b <= 1.0) ? t : INF;
}

float hitBox(vec3 c, vec3 ax, vec3 ay, vec3 az, vec3 half_, vec3 ro, vec3 rd, float tMin, float tMax) {
  vec3 rel = ro - c;
  vec3 o = vec3(dot(rel, ax), dot(rel, ay), dot(rel, az));
  vec3 d = vec3(dot(rd, ax), dot(rd, ay), dot(rd, az));
  d = sign(d) * max(abs(d), vec3(1e-12)) + vec3(equal(d, vec3(0.0))) * 1e-12;
  vec3 inv = 1.0 / d;
  vec3 t0 = (-half_ - o) * inv;
  vec3 t1 = (half_ - o) * inv;
  vec3 lo = min(t0, t1);
  vec3 hi = max(t0, t1);
  float tNear = max(lo.x, max(lo.y, lo.z));
  float tFar = min(hi.x, min(hi.y, hi.z));
  if (tNear > tFar) return INF;
  float t = tNear > tMin ? tNear : tFar;
  return (t > tMin && t < tMax) ? t : INF;
}

/** Möller–Trumbore, two-sided; bary gets (u, v). */
float hitTri(vec3 a, vec3 b, vec3 c, vec3 ro, vec3 rd, float tMin, float tMax, out vec2 bary) {
  vec3 e1 = b - a;
  vec3 e2 = c - a;
  vec3 pv = cross(rd, e2);
  float det = dot(e1, pv);
  bary = vec2(0.0);
  if (abs(det) < 1e-12) return INF;
  float inv = 1.0 / det;
  vec3 tv = ro - a;
  float u = dot(tv, pv) * inv;
  if (u < 0.0 || u > 1.0) return INF;
  vec3 qv = cross(tv, e1);
  float v = dot(rd, qv) * inv;
  if (v < 0.0 || u + v > 1.0) return INF;
  float t = dot(e2, qv) * inv;
  bary = vec2(u, v);
  return (t > tMin && t < tMax) ? t : INF;
}

float hitPrim(int i, vec3 ro, vec3 rd, float tMin, float tMax) {
  int b = i * 6;
  vec4 t0 = fetchAt(uPrims, b);
  vec4 t1 = fetchAt(uPrims, b + 1);
  int type = int(t0.w);
  if (type == 0) return hitSphere(t0.xyz, t1.x, ro, rd, tMin, tMax);
  vec4 t2 = fetchAt(uPrims, b + 2);
  if (type == 1) return hitQuad(t0.xyz, t1.xyz, t2.xyz, ro, rd, tMin, tMax);
  if (type == 2) {
    vec4 t3 = fetchAt(uPrims, b + 3);
    vec4 t4 = fetchAt(uPrims, b + 4);
    return hitBox(t0.xyz, t1.xyz, t2.xyz, t3.xyz, t4.xyz, ro, rd, tMin, tMax);
  }
  vec2 bary;
  return hitTri(t0.xyz, t1.xyz, t2.xyz, ro, rd, tMin, tMax, bary);
}

/** Entry distance of the ray into the box [lo, hi], or INF if it misses or enters beyond tMax. */
float hitBounds(vec3 lo, vec3 hi, vec3 ro, vec3 inv, float tMax) {
  vec3 a = (lo - ro) * inv;
  vec3 b = (hi - ro) * inv;
  vec3 mn = min(a, b);
  vec3 mx = max(a, b);
  float t0 = max(max(mn.x, mn.y), max(mn.z, 0.0));
  float t1 = min(min(mx.x, mx.y), min(mx.z, tMax));
  return t0 <= t1 ? t0 : INF;
}

vec3 safeInverse(vec3 d) {
  return 1.0 / (sign(d) * max(abs(d), vec3(1e-20)) + vec3(equal(d, vec3(0.0))) * 1e-20);
}

/**
 * Walks the BVH (core/bvh.ts has the layout and the same walk on the CPU).
 * A node holds both children's boxes: one visit tests both, intersects the
 * primitives of a child that is a leaf at once, then goes on to the nearer
 * inner child and pushes the farther with its entry distance, so a pop can be
 * skipped without a fetch once a nearer hit is known. anyHit returns at the
 * first hit (shadow rays).
 */
Hit traceScene(vec3 ro, vec3 rd, float tMax, bool anyHit) {
  Hit h;
  h.t = tMax;
  h.prim = -1;
  vec3 inv = safeInverse(rd);
  int stackNode[24];
  int sp = 0;
  int node = 0;
  gVisits = 0;
  gTests = 0;
  for (int iter = 0; iter < 2048; iter++) {
    gVisits++;
    int b = node * 4;
    vec4 l0 = fetchAt(uNodes, b);
    vec4 l1 = fetchAt(uNodes, b + 1);
    vec4 r0 = fetchAt(uNodes, b + 2);
    vec4 r1 = fetchAt(uNodes, b + 3);
    float tl = l1.w < 0.0 ? INF : hitBounds(l0.xyz, l1.xyz, ro, inv, h.t);
    float tr = r1.w < 0.0 ? INF : hitBounds(r0.xyz, r1.xyz, ro, inv, h.t);
    // Leaves first: their hits may shorten the ray before choosing where to go.
    for (int side = 0; side < 2; side++) {
      float count = side == 0 ? l1.w : r1.w;
      float te = side == 0 ? tl : tr;
      if (count <= 0.0 || te >= h.t) continue;
      int first = int(side == 0 ? l0.w : r0.w);
      int n = int(count);
      for (int j = 0; j < 16; j++) {
        if (j >= n) break;
        gTests++;
        float t = hitPrim(first + j, ro, rd, 1e-5, h.t);
        if (t < h.t) {
          h.t = t;
          h.prim = first + j;
          if (anyHit) return h;
        }
      }
    }
    bool goL = l1.w == 0.0 && tl < h.t;
    bool goR = r1.w == 0.0 && tr < h.t;
    if (goL && goR) {
      bool leftNear = tl <= tr;
      if (sp < 24) {
        stackNode[sp] = int(leftNear ? r0.w : l0.w);
        sp++;
      }
      node = int(leftNear ? l0.w : r0.w);
      continue;
    }
    if (goL || goR) {
      node = int(goL ? l0.w : r0.w);
      continue;
    }
    if (sp == 0) break;
    sp--;
    node = stackNode[sp];
  }
  if (h.prim < 0) h.t = INF;
  return h;
}

struct Surf {
  vec3 p;
  vec3 ng;   // geometric normal, facing the incoming ray
  vec3 ns;   // shading normal, on the same side as ng
  bool front; // the ray arrived on the outward side
  int mat;
  int light;
  int obj;
  int type;
};

Surf surfaceAt(Hit h, vec3 ro, vec3 rd) {
  Surf s;
  s.p = ro + rd * h.t;
  int b = h.prim * 6;
  vec4 t0 = fetchAt(uPrims, b);
  vec4 t1 = fetchAt(uPrims, b + 1);
  vec4 t2 = fetchAt(uPrims, b + 2);
  vec4 t3 = fetchAt(uPrims, b + 3);
  s.type = int(t0.w);
  s.mat = int(t1.w);
  s.light = int(t2.w);
  s.obj = int(t3.w);
  vec3 ng;
  vec3 ns;
  if (s.type == 0) {
    ng = normalize(s.p - t0.xyz);
    ns = ng;
  } else if (s.type == 1) {
    ng = t3.xyz;
    ns = ng;
  } else if (s.type == 2) {
    vec3 half_ = fetchAt(uPrims, b + 4).xyz;
    vec3 rel = s.p - t0.xyz;
    vec3 q = vec3(dot(rel, t1.xyz), dot(rel, t2.xyz), dot(rel, t3.xyz)) / half_;
    vec3 aq = abs(q);
    if (aq.x >= aq.y && aq.x >= aq.z) ng = t1.xyz * sign(q.x);
    else if (aq.y >= aq.z) ng = t2.xyz * sign(q.y);
    else ng = t3.xyz * sign(q.z);
    ns = ng;
  } else {
    vec2 bary;
    hitTri(t0.xyz, t1.xyz, t2.xyz, ro, rd, -INF, INF, bary);
    ng = normalize(cross(t1.xyz - t0.xyz, t2.xyz - t0.xyz));
    vec3 n4 = fetchAt(uPrims, b + 4).xyz;
    vec3 n5 = fetchAt(uPrims, b + 5).xyz;
    ns = normalize(t3.xyz * (1.0 - bary.x - bary.y) + n4 * bary.x + n5 * bary.y);
    if (dot(ns, ng) < 0.0) ns = -ns;
  }
  s.front = dot(rd, ng) < 0.0;
  s.ng = s.front ? ng : -ng;
  s.ns = s.front ? ns : -ns;
  return s;
}

/** A point just off the surface on the side the new ray leaves from. */
vec3 offsetFrom(vec3 p, vec3 ng, vec3 dir) {
  float e = 1e-4 * (1.0 + max(abs(p.x), max(abs(p.y), abs(p.z))));
  return p + ng * (dot(dir, ng) > 0.0 ? e : -e);
}
`;

// GLSL shared by the body shaders: 3D value noise and fractal sums of it,
// evaluated on the unit sphere so a surface has no seams and no poles, and a
// cell (Worley) distance for craters. Plain hash-based noise: no textures to
// load, so a body is drawn from its first frame.

export const NOISE = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
vec3 hash33(vec3 p) {
  return vec3(hash31(p), hash31(p + 19.19), hash31(p + 47.7));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash31(i);
  float b = hash31(i + vec3(1, 0, 0));
  float c = hash31(i + vec3(0, 1, 0));
  float d = hash31(i + vec3(1, 1, 0));
  float e = hash31(i + vec3(0, 0, 1));
  float g = hash31(i + vec3(1, 0, 1));
  float h = hash31(i + vec3(0, 1, 1));
  float k = hash31(i + vec3(1, 1, 1));
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z) * 2.0 - 1.0;
}
float fbm(vec3 p, int octaves) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    s += a * vnoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}
// Ridged fractal: sharp crests, for mountain chains.
float ridged(vec3 p, int octaves) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    s += a * (1.0 - abs(vnoise(p)));
    p = p * 2.1 + vec3(3.1, 1.3, 7.7);
    a *= 0.5;
  }
  return s;
}
// Distance to the nearest of a jittered lattice of points, and that point's hash.
vec2 worley(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float best = 8.0;
  float id = 0.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 c = hash33(i + o);
    vec3 d = o + c - f;
    float l = dot(d, d);
    if (l < best) { best = l; id = hash31(i + o + 3.3); }
  }
  return vec2(sqrt(best), id);
}
`;

/** Soft terminator: light falls from day to night over a few degrees, as through an atmosphere. */
export const LIGHT = /* glsl */ `
float daylight(float ndl, float softness) {
  return smoothstep(-softness, softness * 0.6, ndl);
}
`;

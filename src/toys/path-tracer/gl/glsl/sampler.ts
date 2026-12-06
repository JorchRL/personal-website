// The sample sequence, in GLSL, as core/sampling.ts has it: Sobol points in
// pairs of dimensions, shuffled and Owen-scrambled per pixel and per pair by
// hashing (Burley 2020; Vegdahl's Laine–Karras hash). Switched off, every
// number comes from a hash of pixel, sample and dimension: white noise, for
// comparison.
//
// Dimension pairs: 0 the pixel jitter, 1 the lens; then four per bounce d,
// from 2 + 4d: the BSDF direction, the light's point, (light pick, lobe pick),
// (Russian roulette, wavelength).

export const SAMPLER = `
uniform uint uSampleIndex;
uniform bool uSobol;

uint gSeed;

uint revBits(uint x) {
  x = ((x >> 1u) & 0x55555555u) | ((x & 0x55555555u) << 1u);
  x = ((x >> 2u) & 0x33333333u) | ((x & 0x33333333u) << 2u);
  x = ((x >> 4u) & 0x0F0F0F0Fu) | ((x & 0x0F0F0F0Fu) << 4u);
  x = ((x >> 8u) & 0x00FF00FFu) | ((x & 0x00FF00FFu) << 8u);
  return (x >> 16u) | (x << 16u);
}

uint lkHash(uint x, uint seed) {
  x ^= x * 0x3d20adeau;
  x += seed;
  x *= (seed >> 16u) | 1u;
  x ^= x * 0x05526c56u;
  x ^= x * 0x53a22864u;
  return x;
}

uint owen(uint x, uint seed) { return revBits(lkHash(revBits(x), seed)); }

uint hashU(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

// Sobol's second dimension, bit-reversed, by a superset transform (core/sampling.ts says why).
uint sobol1Reversed(uint x) {
  x ^= (x & 0xaaaaaaaau) >> 1u;
  x ^= (x & 0xccccccccu) >> 2u;
  x ^= (x & 0xf0f0f0f0u) >> 4u;
  x ^= (x & 0xff00ff00u) >> 8u;
  return x ^ (x >> 16u);
}

vec2 toUnit(uint x, uint y) { return vec2(float(x >> 8u), float(y >> 8u)) * (1.0 / 16777216.0); }

/** Sample uSampleIndex of pair dim for this pixel, in [0, 1)². */
vec2 get2(int dim) {
  uint seed = hashU(gSeed ^ (uint(dim + 1) * 0x9e3779b9u));
  if (!uSobol) {
    uint a = hashU(seed ^ hashU(uSampleIndex * 0x68bc21ebu + 0x02e5be93u));
    return toUnit(a, hashU(a ^ 0x5bd1e995u));
  }
  uint i = owen(uSampleIndex, seed);
  uint x = revBits(lkHash(i, hashU(seed ^ 0xa511e9b3u)));
  uint y = revBits(lkHash(sobol1Reversed(i), hashU(seed ^ 0x63d83595u)));
  return toUnit(x, y);
}

void seedPixel(ivec2 px) { gSeed = hashU(hashU(uint(px.x) ^ 0x5bd1e995u) ^ uint(px.y)); }

vec2 concentricDisk(vec2 u) {
  vec2 o = 2.0 * u - 1.0;
  if (o.x == 0.0 && o.y == 0.0) return vec2(0.0);
  float r, t;
  if (abs(o.x) > abs(o.y)) { r = o.x; t = (PI / 4.0) * (o.y / o.x); }
  else { r = o.y; t = (PI / 2.0) - (PI / 4.0) * (o.x / o.y); }
  return r * vec2(cos(t), sin(t));
}
`;

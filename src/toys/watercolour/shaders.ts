// The watercolour simulation, in four GLSL ES 3.0 passes over a fixed grid
// (GRID texels, RGBA32F, ping-ponged):
//
//   wet  texture: rgb = pigment suspended in the water (one channel per pigment), a = water depth
//   dry  texture: rgb = pigment settled into the paper,                          a = dampness
//   paper texture (made once): r = tooth (fine height), g = cockle (slow height), b = fibre
//
// paper   → builds the sheet's height field and fibres.
// brush   → lays water and pigment along the stroke's latest segments.
// rim     → how near each wet texel is to the edge of its wet area.
// step    → one simulation step: water flows between neighbours down its head
//           (depth + paper height, lowered near the rim), pinned at dry edges;
//           pigment rides the flow and diffuses in standing water; water
//           evaporates fastest at the rim, so water flows outward to feed it and
//           carries pigment there (the dark dried edge); pigment settles fastest in
//           thin water and in the paper's valleys (granulation), and all of it
//           settles when the water is gone.
// display → mixes the pigments by Beer–Lambert (absorbances add, so blue over
//           gold makes green), adds sub-texel granulation, and writes the
//           sheet's transmittance; the canvas multiplies it onto the page's
//           real paper (mix-blend-mode: multiply), so white is clean paper.
//
// Every noise comes from an integer hash, so the same strokes give the same
// picture on any GPU: the face's still image is this simulation's own output.

export const GRID = { width: 480, height: 320 } as const;

/** How many brush segments one brush pass can lay. */
export const MAX_SEGMENTS = 16;

const COMMON = `#version 300 es
precision highp float;
precision highp int;

uint hash2(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return v.x ^ v.y;
}

float random(ivec2 p, uint seed) {
  return float(hash2(uvec2(p + 4096) + uvec2(seed * 7919u, seed * 104729u)) >> 8) / 16777216.0;
}

float valueNoise(vec2 p, uint seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  return mix(
    mix(random(c, seed), random(c + ivec2(1, 0), seed), f.x),
    mix(random(c + ivec2(0, 1), seed), random(c + ivec2(1, 1), seed), f.x),
    f.y
  );
}
`;

export const PAPER_FRAGMENT = `${COMMON}
out vec4 outPaper;

void main() {
  vec2 p = gl_FragCoord.xy;
  // Cold-pressed tooth: rounded bumps a few texels across, with fibre speckle.
  float tooth = valueNoise(p * 0.55, 1u) * 0.55 + valueNoise(p * 1.3, 2u) * 0.3 + random(ivec2(p), 3u) * 0.15;
  // Cockle: the sheet's slow waves, where water pools.
  float cockle = valueNoise(p * 0.012, 4u) * 0.65 + valueNoise(p * 0.035, 5u) * 0.35;
  // Fibres: patches that wick water a little way into dry paper.
  float fibre = valueNoise(p * 0.3, 6u) * 0.6 + valueNoise(p * 0.9, 7u) * 0.4;
  outPaper = vec4(tooth, cockle, smoothstep(0.3, 0.8, fibre), 1.0);
}
`;

export const BRUSH_FRAGMENT = `${COMMON}
uniform sampler2D uWet;
uniform sampler2D uDry;
uniform sampler2D uPaper;
uniform int uCount;
uniform vec4 uSegments[${MAX_SEGMENTS}]; // from.xy, to.xy in grid texels
uniform vec2 uLoads[${MAX_SEGMENTS}];    // water level, dry-brush amount
uniform vec3 uPigment;                    // pigment per unit of water
uniform vec3 uStaining;
uniform float uRadius;

layout(location = 0) out vec4 outWet;
layout(location = 1) out vec4 outDry;

float segmentDistance(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * t);
}

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 p = gl_FragCoord.xy;
  vec4 wet = texelFetch(uWet, c, 0);
  vec4 dry = texelFetch(uDry, c, 0);
  float tooth = texelFetch(uPaper, c, 0).r;

  // A ragged brush edge rather than a disc.
  float ragged = (valueNoise(p * 0.12, 11u) - 0.5) * 0.35 + (valueNoise(p * 0.45, 12u) - 0.5) * 0.08;
  float water = 0.0;
  for (int i = 0; i < ${MAX_SEGMENTS}; i++) {
    if (i >= uCount) break;
    // A wet edge a few texels wide, however large the brush.
    float d = segmentDistance(p, uSegments[i].xy, uSegments[i].zw) + ragged * uRadius;
    float touch = 1.0 - smoothstep(uRadius - 4.0, uRadius, d);
    // A brush running dry only touches the tops of the paper's tooth.
    touch *= 1.0 - uLoads[i].y * (1.0 - smoothstep(0.42, 0.62, tooth));
    water = max(water, touch * uLoads[i].x);
  }
  if (water <= 0.0) {
    outWet = wet;
    outDry = dry;
    return;
  }

  // Water rises to the brush's level (a little more where it lingers);
  // its pigment joins whatever is already floating there.
  float w = max(wet.a, water) + 0.015 * water;
  vec3 floating = max(wet.rgb, uPigment * water);
  // The brush stirs up a little settled pigment, except staining ones.
  vec3 lifted = dry.rgb * 0.015 * (1.0 - uStaining) * smoothstep(0.0, 0.3, water);
  outWet = vec4(floating + lifted, w);
  outDry = vec4(dry.rgb - lifted, max(dry.a, smoothstep(0.0, 0.2, water)));
}
`;

// How near each wet texel is to the edge of its wet area: 0 deep inside,
// toward 1 at the rim. The area is where the paper is damp (dry.a), which
// outlasts the water, so the rim stays put while a wash thins (a pinned edge).
// Sampled in eight directions at 2, 4 and 8 texels.
export const RIM_FRAGMENT = `${COMMON}
uniform sampler2D uWet;
uniform sampler2D uDry;
out vec4 outRim;

const ivec2 DIRECTIONS[8] = ivec2[8](
  ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1),
  ivec2(1, 1), ivec2(-1, -1), ivec2(1, -1), ivec2(-1, 1)
);

float damp(ivec2 c, ivec2 last) {
  return smoothstep(0.2, 0.8, texelFetch(uDry, clamp(c, ivec2(0), last), 0).a);
}

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uWet, 0) - 1;
  float w0 = texelFetch(uWet, c, 0).a;
  float around = 0.0;
  for (int i = 0; i < 8; i++) {
    float k = i < 4 ? 1.0 : 0.7;
    around += k * 0.45 * damp(c + 2 * DIRECTIONS[i], last);
    around += k * 0.35 * damp(c + 4 * DIRECTIONS[i], last);
    around += k * 0.2 * damp(c + 8 * DIRECTIONS[i], last);
  }
  around /= 6.8;
  outRim = vec4(smoothstep(0.0, 0.03, w0) * (1.0 - around), 0.0, 0.0, 1.0);
}
`;

export const STEP_FRAGMENT = `${COMMON}
uniform sampler2D uRim;
uniform sampler2D uWet;
uniform sampler2D uDry;
uniform sampler2D uPaper;
uniform vec3 uGranulation;
uniform vec3 uStaining;
uniform float uEdges;   // 1: the rim pulls water outward and dries first (dark edges); 0: off
uniform float uHeight;  // 1: the paper's cockle and tooth steer the water; 0: a flat sheet

layout(location = 0) out vec4 outWet;
layout(location = 1) out vec4 outDry;

const float FLOW = 0.07;        // water moved per unit of head difference
const float COCKLE = 0.22;      // how much the sheet's waves add to the head
const float TOOTH = 0.008;      // how much the tooth adds (thin films drain into its valleys)
const float PIN = 0.06;         // head a wet edge needs before it creeps onto dry paper
const float WICK = 0.22;        // how much dry fibres let it creep
const float WET = 0.03;         // water depth that counts as wet
const float SPREAD = 0.035;     // pigment diffusion through standing water
const float EVAPORATE = 0.0011;
const float RIM_EVAPORATE = 2.0;
const float RIM_PULL = 0.12;    // how far the rim lowers the head: the drying edge draws water outward
const float SETTLE_DEEP = 0.0004;  // pigment settling per step in deep water
const float SETTLE_THIN = 0.012;  // and in a thin film
const float LIFT = 0.0005;
const float DAMP_KEEP = 0.996;
const float CAP = 0.055;        // most of its water or pigment a texel gives one neighbour per step

const ivec2 OFFSETS[8] = ivec2[8](
  ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1),
  ivec2(1, 1), ivec2(-1, -1), ivec2(1, -1), ivec2(-1, 1)
);

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uWet, 0) - 1;
  vec4 wet0 = texelFetch(uWet, c, 0);
  vec4 dry0 = texelFetch(uDry, c, 0);
  vec4 paper0 = texelFetch(uPaper, c, 0);
  float w0 = wet0.a;
  vec3 conc0 = wet0.rgb / max(w0, 1e-4);
  float rim0 = texelFetch(uRim, c, 0).r * uEdges;
  float head0 = w0 + COCKLE * paper0.g * uHeight + TOOTH * paper0.r * uHeight - RIM_PULL * rim0;

  // Each flux below is computed identically, with opposite sign, by the
  // texel on the other side, so water and pigment are conserved.
  float waterOut = 0.0;
  vec3 pigmentOut = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float k = i < 4 ? 1.0 : 0.6;
    ivec2 cn = clamp(c + OFFSETS[i], ivec2(0), last);
    vec4 wetN = texelFetch(uWet, cn, 0);
    vec4 dryN = texelFetch(uDry, cn, 0);
    vec4 paperN = texelFetch(uPaper, cn, 0);
    float wn = wetN.a;
    float headN = wn + COCKLE * paperN.g * uHeight + TOOTH * paperN.r * uHeight - RIM_PULL * texelFetch(uRim, cn, 0).r * uEdges;

    float shallow = min(w0, wn);
    float wetness = smoothstep(0.0, WET, shallow + 0.5 * WET * min(dry0.a, dryN.a));
    float fibre = 0.5 * (paper0.b + paperN.b);
    float gate = mix(WICK * fibre, 1.0, wetness);

    float dh = head0 - headN;
    dh = sign(dh) * max(abs(dh) - PIN * (1.0 - wetness), 0.0);
    float f = FLOW * k * gate * dh;
    f = f > 0.0 ? min(f, CAP * w0) : max(f, -CAP * wn);

    vec3 concN = wetN.rgb / max(wn, 1e-4);
    vec3 carried = f * (f > 0.0 ? conc0 : concN);
    vec3 spread = SPREAD * k * wetness * (0.5 + fibre) * min(shallow, 0.6) * (conc0 - concN);
    waterOut += f;
    pigmentOut += carried + spread;
  }

  float w1 = w0 - waterOut;
  vec3 floating = max(wet0.rgb - pigmentOut, 0.0);

  // Evaporation, fastest at the rim of a wet area (the coffee-ring effect).
  w1 = max(w1 - EVAPORATE * (1.0 + RIM_EVAPORATE * rim0), 0.0);

  // Pigment settles fastest in thin water and in the tooth's valleys;
  // granulating pigments care most about the valleys.
  float valley = 1.0 - 2.0 * paper0.r;
  float settle = mix(SETTLE_DEEP, SETTLE_THIN, smoothstep(0.12, 0.0, w1));
  vec3 rate = settle * max(1.0 + uGranulation * valley * 0.7, 0.0);
  vec3 settled = floating * min(rate, 1.0);
  // Standing water lifts a little settled pigment back, except staining ones.
  vec3 lifted = dry0.rgb * LIFT * (1.0 - uStaining) * smoothstep(0.0, WET, w1);
  vec3 dry = dry0.rgb + settled - lifted;
  floating += lifted - settled;
  if (w1 < 1e-4) {
    dry += floating;
    floating = vec3(0.0);
    w1 = 0.0;
  }
  outWet = vec4(floating, w1);
  outDry = vec4(max(dry, 0.0), max(dry0.a * DAMP_KEEP, smoothstep(0.0, WET, w1)));
}
`;

export const DISPLAY_FRAGMENT = `${COMMON}
uniform sampler2D uWet;
uniform sampler2D uDry;
uniform sampler2D uPaper;
uniform vec3 uAbsorb[3];
uniform vec3 uGranulation;
uniform float uWetDark;  // 1: wet paint reads darker than dry; 0: off

in vec2 vUv;
out vec4 outColor;

const vec2 GRID = vec2(${GRID.width}.0, ${GRID.height}.0);

// Float textures are not filterable everywhere: filter by hand.
vec4 bilinear(sampler2D s, vec2 uv) {
  vec2 p = uv * GRID - 0.5;
  vec2 f = fract(p);
  ivec2 i = ivec2(floor(p));
  ivec2 last = ivec2(GRID) - 1;
  vec4 a = texelFetch(s, clamp(i, ivec2(0), last), 0);
  vec4 b = texelFetch(s, clamp(i + ivec2(1, 0), ivec2(0), last), 0);
  vec4 c = texelFetch(s, clamp(i + ivec2(0, 1), ivec2(0), last), 0);
  vec4 d = texelFetch(s, clamp(i + ivec2(1, 1), ivec2(0), last), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  // Sample through a slight sub-texel warp, so the grid's staircase never
  // shows along an edge; it reads as the paper's fibres instead.
  vec2 g = vUv * GRID;
  vec2 warp = vec2(valueNoise(g * 0.8, 24u), valueNoise(g * 0.8, 25u)) - 0.5;
  vec2 uv = vUv + warp * 1.1 / GRID;
  // A small tent filter: the last drops of a drying edge leave single-texel
  // specks, which read as a dotted line rather than a dried rim.
  vec2 o = 0.7 / GRID;
  vec4 wet = bilinear(uWet, uv);
  vec4 dry = 0.4 * bilinear(uDry, uv) + 0.15 * (
    bilinear(uDry, uv + vec2(o.x, 0.0)) + bilinear(uDry, uv - vec2(o.x, 0.0)) +
    bilinear(uDry, uv + vec2(0.0, o.y)) + bilinear(uDry, uv - vec2(0.0, o.y))
  );

  // Granulation finer than a texel: settled pigment sits darker in the valleys.
  float tooth = texture(uPaper, vUv).r;
  float grain = valueNoise(g * 2.7, 21u) * 0.6 + valueNoise(g * 6.1, 22u) * 0.4;
  float valley = 0.5 - (0.55 * tooth + 0.45 * grain);
  vec3 settled = dry.rgb * max(1.0 + uGranulation * valley * 0.5, 0.0);

  // Wet paint reads darker; it dries lighter.
  vec3 amount = (settled + wet.rgb) * (1.0 + 0.18 * uWetDark * smoothstep(0.0, 0.15, wet.a));
  vec3 absorb = uAbsorb[0] * amount.r + uAbsorb[1] * amount.g + uAbsorb[2] * amount.b;
  vec3 transmit = exp(-absorb);

  // Near the canvas edge the paint thins out raggedly, so no straight cut shows.
  vec2 e = min(vUv, 1.0 - vUv) * vec2(GRID.x / GRID.y, 1.0);
  float fade = smoothstep(0.0, 0.07, min(e.x, e.y) + (valueNoise(g * 0.06, 23u) - 0.5) * 0.04);
  transmit = mix(vec3(1.0), transmit, fade);

  outColor = vec4(toSrgb(transmit), 1.0);
}
`;

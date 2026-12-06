// The passes after the scene: temporal accumulation (a running average of
// jittered frames while nothing moves), bloom (Bjørge's dual filter: a chain of
// half-size downsamples and tent upsamples, each level added on the way up),
// and the composite (exposure, bloom, ACES tone map, sRGB, vignette, grain).
// Each is a fragment shader on the full-screen triangle.

export const ACCUMULATE = `#version 300 es
precision highp float;
uniform sampler2D uCur, uPrev;
uniform float uWeight;
in vec2 vUv;
out vec4 o;
void main() { o = mix(texture(uPrev, vUv), texture(uCur, vUv), uWeight); }
`;

/** Downsample: the centre and four diagonal taps half a texel out (five taps, bilinear). */
export const BLOOM_DOWN = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform bool uFirst;
in vec2 vUv;
out vec4 o;
vec3 tap(vec2 uv) { vec4 c = texture(uSrc, uv); return uFirst ? c.rgb * c.a : c.rgb; }
void main() {
  vec2 h = uTexel * .5;
  vec3 s = tap(vUv) * 4. + tap(vUv - h) + tap(vUv + h) + tap(vUv + vec2(h.x, -h.y)) + tap(vUv - vec2(h.x, -h.y));
  o = vec4(s / 8., 1.);
}
`;

/** Upsample: an eight-tap tent of the smaller level, plus this level's own downsample. */
export const BLOOM_UP = `#version 300 es
precision highp float;
uniform sampler2D uLow, uHigh;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 o;
void main() {
  vec2 h = uTexel * .5;
  vec3 s = texture(uLow, vUv + vec2(-h.x * 2., 0.)).rgb + texture(uLow, vUv + vec2(-h.x, h.y)).rgb * 2.
         + texture(uLow, vUv + vec2(0., h.y * 2.)).rgb + texture(uLow, vUv + vec2(h.x, h.y)).rgb * 2.
         + texture(uLow, vUv + vec2(h.x * 2., 0.)).rgb + texture(uLow, vUv + vec2(h.x, -h.y)).rgb * 2.
         + texture(uLow, vUv + vec2(0., -h.y * 2.)).rgb + texture(uLow, vUv + vec2(-h.x, -h.y)).rgb * 2.;
  o = vec4(s / 12. + texture(uHigh, vUv).rgb, 1.);
}
`;

export const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uAcc, uBloom;
uniform float uExposure, uBloomStrength, uSeed;
uniform bool uAces, uBloomOn, uVignette, uGrain;
uniform vec2 uRes;
in vec2 vUv;
out vec4 o;
// Narkowicz's fit of the ACES filmic curve.
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec4 c = texture(uAcc, vUv);
  vec3 col;
  if (c.a > .5) {
    float e = exp2(uExposure) * .8;
    vec3 h = c.rgb * e;
    if (uBloomOn) h = mix(h, texture(uBloom, vUv).rgb * e, uBloomStrength);
    col = uAces ? aces(h) : clamp(h, 0., 1.);
    col = toSrgb(col);
    if (uVignette) { vec2 q = vUv; col *= .8 + .2 * pow(16. * q.x * q.y * (1. - q.x) * (1. - q.y), .22); }
    if (uGrain) col += (hash(vUv * uRes + uSeed) - .5) * .045 * (1. - col * .7);
  } else col = toSrgb(clamp(c.rgb, 0., 1.));
  // Triangular dither of one 8-bit step, so smooth skies do not band.
  col += (hash(vUv * uRes + 1.7) + hash(vUv * uRes + 9.1) - 1.) / 255.;
  o = vec4(col, 1.);
}
`;

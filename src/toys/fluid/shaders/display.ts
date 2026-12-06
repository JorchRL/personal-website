// The picture: one fragment shader that prints the simulation in one of
// five ways, all on the site's paper.
//   Ink: three pigments mixed by Beer–Lambert (their absorbances add, light
//     passes as exp(−absorbance)) over the paper, lit as a thin film: the
//     ink's density is treated as a height, its gradient gives a normal, and a
//     low light from the upper left shades it and puts a faint sheen on the
//     wet ridges. Temperature (smoke mode) warms it a little.
//   Flow: line integral convolution (Cabral and Leedom 1993): white noise
//     averaged along each pixel's streamline, which draws the flow as
//     engraved strokes; darker where it is faster.
//   Pressure and vorticity: a diverging print (Prussian blue below, vermilion
//     above) with contour lines, scaled by the range the instruments measured.
//   Divergence: what is left after the projection, cell by cell, on a log
//     scale relative to the divergence before it.
// Obstacles print as hatched lead with an ink outline in every view.

import { HEADER } from "./common";

export const DISPLAY = `${HEADER}
uniform sampler2D uInk;      // RGBA half float, filtered
uniform sampler2D uCellVel;  // RG half float, filtered: velocity at cell centres
uniform sampler2D uP;
uniform sampler2D uCurl;
uniform sampler2D uDiv;
uniform sampler2D uMask;
uniform sampler2D uNoise;
uniform vec2 uRes;
uniform float uDpr;
uniform ivec2 uN;
uniform int uView;
uniform vec3 uPaper;
uniform vec3 uK0;
uniform vec3 uK1;
uniform vec3 uK2;
uniform vec3 uLead;
uniform vec3 uInkLine;
uniform vec2 uPRange;   // centre, half range
uniform float uWScale;
uniform float uDivRef;
uniform float uSpeedRef;
uniform float uHeat;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// A scalar field at cell centres, read bilinearly by hand (32-bit floats).
float cellField(sampler2D s, vec2 p) {
  vec2 g = clamp(p - 0.5, vec2(0.0), vec2(uN - 1));
  ivec2 a = ivec2(floor(g));
  ivec2 b = min(a + 1, uN - 1);
  vec2 f = g - vec2(a);
  float c00 = texelFetch(s, a, 0).r, c10 = texelFetch(s, ivec2(b.x, a.y), 0).r;
  float c01 = texelFetch(s, ivec2(a.x, b.y), 0).r, c11 = texelFetch(s, b, 0).r;
  return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

float density(vec2 uv) {
  vec4 c = texture(uInk, uv);
  return c.r + c.g + c.b;
}

vec3 inkView(vec2 uv) {
  vec4 c = texture(uInk, uv);
  vec3 absorb = c.r * uK0 + c.g * uK1 + c.b * uK2 + uHeat * c.a * vec3(0.0, 0.22, 0.5);
  vec2 e = 1.0 / vec2(textureSize(uInk, 0));
  vec2 grad = vec2(density(uv + vec2(e.x, 0.0)) - density(uv - vec2(e.x, 0.0)),
                   density(uv + vec2(0.0, e.y)) - density(uv - vec2(0.0, e.y)));
  vec3 n = normalize(vec3(-grad * 3.0, 1.0));
  vec3 light = normalize(vec3(-0.5, 0.6, 0.65));
  float shade = 1.0 + 0.7 * (dot(n, light) - light.z);
  float d = c.r + c.g + c.b;
  float sheen = pow(max(dot(n, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 90.0) * 0.16 * smoothstep(0.08, 0.7, d) * (1.0 - 0.7 * uHeat);
  return uPaper * exp(-absorb) * shade + sheen;
}

float noiseAt(vec2 px) { return texture(uNoise, px / (1.7 * uDpr) / 256.0).r; }

vec3 flowView(vec2 px) {
  // Streamlines in pixel space: cells are square, so directions carry over.
  float sum = noiseAt(px);
  float wsum = 1.0;
  for (int dir = -1; dir <= 1; dir += 2) {
    vec2 q = px;
    for (int k = 1; k <= 14; k++) {
      vec2 v = texture(uCellVel, q / uRes).rg;
      float s = length(v);
      if (s < 1e-5) break;
      q += float(dir) * v / s * 1.4 * uDpr;
      float w = 1.0 - float(k) / 15.0;
      sum += w * noiseAt(q);
      wsum += w;
    }
  }
  float lic = clamp((sum / wsum - 0.5) * 3.2 + 0.5, 0.0, 1.0);
  float speed = length(texture(uCellVel, px / uRes).rg);
  float k = sqrt(clamp(speed / max(uSpeedRef, 1e-4), 0.0, 1.0));
  float ink = (1.0 - lic) * (0.18 + 0.72 * k);
  return mix(uPaper, uInkLine, ink);
}

vec3 diverging(float t, float lines) {
  float s = sign(t) * pow(min(abs(t), 1.0), 0.75);
  vec3 hue = t > 0.0 ? vec3(0.70, 0.105, 0.035) : vec3(0.033, 0.085, 0.24);
  vec3 c = mix(uPaper, hue, abs(s) * 0.88);
  float x = t * lines;
  float f = abs(fract(x + 0.5) - 0.5);
  float line = 1.0 - smoothstep(0.0, fwidth(x) * 1.1, f);
  return mix(c, uInkLine, line * 0.32 * step(0.5 / lines, abs(t)));
}

vec3 divergenceView(vec2 p) {
  ivec2 c = clamp(ivec2(floor(p)), ivec2(0), uN - 1);
  float d = abs(texelFetch(uDiv, c, 0).r) / max(uDivRef, 1e-30);
  float l = log2(max(d, 1e-12)) / log2(10.0); // decades
  float t = clamp((l + 8.0) / 8.0, 0.0, 1.0);
  vec3 col = mix(uPaper, uInkLine, t * 0.92);
  if (l > -2.0) col = mix(col, vec3(0.70, 0.105, 0.035), 0.85);
  // Cell edges, where cells are big enough to see.
  vec2 f = fract(p);
  float px = fwidth(p.x);
  float edge = (1.0 - smoothstep(0.0, px, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)))) * smoothstep(0.12, 0.25, 1.0 / px * 0.04);
  return mix(col, uInkLine, edge * 0.12);
}

float maskAt(vec2 p) {
  vec2 g = clamp(p - 0.5, vec2(0.0), vec2(uN - 1));
  ivec2 a = ivec2(floor(g));
  ivec2 b = min(a + 1, uN - 1);
  vec2 f = g - vec2(a);
  return mix(mix(texelFetch(uMask, a, 0).r, texelFetch(uMask, ivec2(b.x, a.y), 0).r, f.x),
             mix(texelFetch(uMask, ivec2(a.x, b.y), 0).r, texelFetch(uMask, b, 0).r, f.x), f.y);
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  vec2 p = uv * vec2(uN); // cells
  vec3 col;
  if (uView == 1) col = flowView(px);
  else if (uView == 2) col = diverging((cellField(uP, p) - uPRange.x) / max(uPRange.y, 1e-12), 5.0);
  else if (uView == 3) col = diverging(cellField(uCurl, p) / max(uWScale, 1e-6), 4.0);
  else if (uView == 4) col = divergenceView(p);
  else col = inkView(uv);

  // Paper grain, very faint.
  col *= 1.0 + 0.018 * (hash(floor(px / uDpr)) - 0.5);

  // Obstacles: hatched lead under an ink outline.
  float m = maskAt(p);
  if (m > 0.02) {
    float edgeW = fwidth(m) * 1.2;
    float inside = smoothstep(0.5 - edgeW, 0.5 + edgeW, m);
    float hx = (px.x + px.y) / (6.0 * uDpr);
    float hatch = 1.0 - smoothstep(0.0, fwidth(hx) * 1.2, abs(fract(hx) - 0.5) - 0.32);
    vec3 solid = mix(uLead, uPaper, hatch * 0.28);
    col = mix(col, solid, inside);
    float rim = 1.0 - smoothstep(0.0, edgeW * 1.6, abs(m - 0.5));
    col = mix(col, uInkLine, rim * 0.9);
  }

  vec3 srgb = toSrgb(col);
  srgb += (hash(px + 17.0) - 0.5) / 255.0; // dither: no banding in the smooth washes
  outColor = vec4(srgb, 1.0);
}
`;

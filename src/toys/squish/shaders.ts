// All the GLSL of the toy.

/** The particles as small lit balls: one ball's mesh, drawn once per particle. */
export const DOT_VERTEX = `#version 300 es
layout(location = 0) in vec3 aCorner;   // a point on a unit ball: also its normal there
layout(location = 1) in vec3 aCentre;   // one per particle, not per vertex
uniform mat4 uViewProjection;
uniform float uRadius;
out vec3 vNormal;
void main() {
  vNormal = aCorner;
  gl_Position = uViewProjection * vec4(aCentre + aCorner * uRadius, 1.0);
}
`;

export const DOT_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
out vec4 color;
void main() {
  // how squarely the surface faces a lamp up and to the right, 0 to 1
  float facing = max(dot(normalize(vNormal), normalize(vec3(0.45, 0.8, 0.4))), 0.0);
  color = vec4(vec3(0.16 + 0.78 * facing), 1.0);
}
`;

/** The tubes: positions and normals arrive in world space, already built on the CPU. */
export const LETTER_VERTEX = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;        // u round the tube, 0 to 1; v along it, in units
uniform mat4 uViewProjection;
uniform float uShell;   // 0 for the skin itself, up to 1 for the outermost shell of fur
uniform float uFuzz;    // how long the fur is, in units
out vec3 vNormal;
out vec3 vPosition;
out vec2 vUv;
void main() {
  vNormal = aNormal;
  vPosition = aPosition + aNormal * (uShell * uFuzz);
  vUv = aUv;
  gl_Position = uViewProjection * vec4(vPosition, 1.0);
}
`;

// What the letters and the floor share: the key lamp, the room, the tone curve.
const COMMON = `
const float PI = 3.14159265;
// the key lamp: far away, so its light arrives along one direction everywhere
const vec3 KEY_DIRECTION = normalize(vec3(0.45, 0.8, 0.4));   // from the scene towards it
const vec3 KEY_COLOR = vec3(2.5, 2.4, 2.25);
uniform mat4 uLightViewProjection;
uniform highp sampler2DShadow uShadow;

// How much of the key lamp reaches P, 0 to 1. N pushes the point off its own surface.
float shadowAt(vec3 P, vec3 N) {
  vec4 clip = uLightViewProjection * vec4(P + N * 0.04, 1.0);
  vec3 at = clip.xyz * 0.5 + 0.5;          // from the clip cube to the texture's 0 to 1
  // outside the lamp's box nothing was drawn, so nothing is in the way
  if (any(lessThan(at, vec3(0.0))) || any(greaterThan(at, vec3(1.0)))) return 1.0;
  float lit = 0.0, texel = 1.0 / 2048.0;
  // nine comparisons round the point, averaged: a soft edge
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
    lit += texture(uShadow, vec3(at.xy + vec2(x, y) * texel * 1.6, at.z - 0.0015));
  return lit / 9.0;
}

// One soft rectangular lamp, seen looking along the unit vector d. The lamp sits in
// direction c, with ax and ay its sides. blur widens its edges and dims it by the same
// ratio, so a blurred lamp still gives the same light in all.
float lamp(vec3 d, vec3 c, vec3 ax, vec3 ay, vec2 size, float blur) {
  float ahead = dot(d, c);
  vec2 p = vec2(dot(d, ax), dot(d, ay)) / max(ahead, 1e-3);
  vec2 inside = smoothstep(size + blur, size - blur * 0.5, abs(p));
  float keep = (size.x * size.y) / ((size.x + blur) * (size.y + blur));
  return inside.x * inside.y * keep * smoothstep(0.0, 0.25, ahead);
}

// The studio: what you would see looking along d. A dim room over a pale floor, a
// bright line where they meet, and four lamps. rough blurs all of it.
vec3 studio(vec3 d, float rough) {
  float blur = mix(0.02, 1.6, rough * rough);
  float up = smoothstep(-0.08 - blur * 0.5, 0.08 + blur * 0.5, d.y);
  vec3 room = mix(vec3(0.16, 0.17, 0.2), vec3(0.34, 0.37, 0.43), smoothstep(0.0, 1.0, d.y));
  vec3 col = mix(vec3(0.60, 0.59, 0.57), room, up);
  col += vec3(0.5) * exp(-abs(d.y) * (10.0 / (1.0 + 6.0 * blur))) * (0.6 / (1.0 + 2.0 * blur));
  col += vec3(9.0, 9.4, 10.0) * lamp(d, normalize(vec3(-0.75, 0.45, 0.35)), normalize(vec3(0.42, 0.0, 0.9)), vec3(0.0, 1.0, 0.0), vec2(0.10, 0.75), blur);
  col += vec3(8.0, 6.6, 5.2) * lamp(d, normalize(vec3(0.2, 0.45, -0.9)), vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), vec2(0.8, 0.12), blur);
  col += vec3(5.0) * lamp(d, vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), vec2(0.55, 0.55), blur);
  col += vec3(6.0, 5.8, 5.4) * lamp(d, KEY_DIRECTION, normalize(vec3(0.66, 0.0, -0.75)), normalize(cross(KEY_DIRECTION, vec3(0.66, 0.0, -0.75))), vec2(0.22, 0.22), blur);
  return col;
}

// The light arriving on a matt surface that faces n: the studio blurred all the way,
// which leaves little more than "paler from above than from below".
vec3 ambient(vec3 n) {
  return mix(vec3(0.34, 0.33, 0.32), vec3(0.50, 0.53, 0.58), n.y * 0.5 + 0.5);
}

// Light can be any size; a screen stops at 1. This curve (Narkowicz's fit of the film
// industry's ACES) squeezes bright values under 1 without clipping them flat.
vec3 tonemap(vec3 x) {
  x *= 0.9;
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
`;

/** One physically based material. A look is only a set of numbers (materials.ts). */
export const LETTER_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vPosition;
in vec2 vUv;
uniform vec3 uEye;
uniform vec3 uBase;
uniform float uMetal;
uniform float uRough;
uniform float uCoat;
uniform float uCoatRough;
uniform float uIrid;
uniform float uFilm;
uniform vec3 uSheen;
uniform float uBump;
uniform float uBumpFreq;
uniform float uShell;
uniform float uFuzz;
uniform float uRadius;
out vec4 color;
${COMMON}
// A number from 0 to 1 that looks random, for a point in space; then smooth noise from
// it, and three layers of that noise added up.
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  return 0.6 * noise(p) + 0.3 * noise(p * 2.1 + 3.1) + 0.1 * noise(p * 4.3 + 7.7);
}

// Bumps without tangents: tilt the normal against the slope of a height h, where the
// slope is read from how P and h change from this pixel to its neighbours.
vec3 bumped(vec3 N, vec3 P, float h, float amount) {
  vec3 dpx = dFdx(P), dpy = dFdy(P);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 slope = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - amount * slope);
}

// GGX. D: the share of micro-mirrors that face along h. NoH is n · h, a is roughness².
float ggxD(float NoH, float a) {
  float a2 = a * a, d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}
// V: the share of those mirrors that neither the lamp's ray nor the eye's is blocked from.
float ggxV(float NoV, float NoL, float a) {
  float a2 = a * a;
  return 0.5 / (NoL * sqrt(NoV * NoV * (1.0 - a2) + a2) + NoV * sqrt(NoL * NoL * (1.0 - a2) + a2));
}
// F: a mirror reflects f0 face on and everything at a glancing angle. c is v · h.
vec3 schlick(vec3 f0, float c) {
  return f0 + (1.0 - f0) * pow(1.0 - c, 5.0);
}
// How much of a mirror's reflection a rough surface keeps, as a scale and a bias on f0.
// Karis' fit to the integral: four lines in place of a lookup texture.
vec2 envBRDF(float NoV, float rough) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a004 + r.zw;
}
// A thin film. Light bounced off the top of a clear layer meets light bounced off its
// bottom, and whether the two add or cancel depends on the extra path of the second,
// counted in wavelengths: so on the colour, the thickness and the angle.
// cos1: the angle of arrival; nm: thickness; n2: the film's index; baseF0: what is under it.
vec3 thinFilm(float cos1, float nm, float n2, vec3 baseF0) {
  // Snell's law: the ray bends towards the normal inside the film
  float cos2 = sqrt(max(0.0, 1.0 - (1.0 - cos1 * cos1) / (n2 * n2)));
  // amplitudes reflected at the top and at the bottom. The top's 0.2 is boosted on
  // purpose: a real film of this index reflects about 0.03, and the colours would be faint
  float r1 = sqrt(0.2 + 0.8 * pow(1.0 - cos1, 5.0));
  vec3 r2 = sqrt(schlick(baseF0, cos2));
  // the second beam's lag, as an angle, for red, green and blue light
  vec3 phase = 4.0 * PI * n2 * nm * cos2 / vec3(640.0, 540.0, 450.0);
  vec3 c = cos(phase);
  return (r1 * r1 + r2 * r2 - 2.0 * r1 * r2 * c) / (1.0 + r1 * r1 * r2 * r2 - 2.0 * r1 * r2 * c);
}
// Cloth: fibres standing off the surface catch light that grazes it (the "Charlie" lobe).
float charlieD(float NoH, float a) {
  float inv = 1.0 / a, sin2 = 1.0 - NoH * NoH;
  return (2.0 + inv) * pow(sin2, inv * 0.5) / (2.0 * PI);
}

void main() {
  // Ng is the mesh's normal, V the unit vector from the surface towards the eye
  vec3 Ng = normalize(vNormal), V = normalize(uEye - vPosition);
  // a point that stays put on the skin as the letter moves: round the tube, and along it
  float angle = vUv.x * 2.0 * PI;
  vec3 skin = vec3(cos(angle) * uRadius, sin(angle) * uRadius, vUv.y);
  vec3 base = uBase;
  float shellShade = 1.0;
  if (uFuzz > 0.0) {
    // fur: a grid of cells round and along the tube, one fibre in each, thinner to its tip
    float cellsRound = 110.0;
    vec2 g = vec2(vUv.x * cellsRound, vUv.y * cellsRound / (2.0 * PI * uRadius));
    vec2 id = floor(g);
    id.x = mod(id.x, cellsRound);
    float rnd = hash(vec3(id, 1.0)), rnd2 = hash(vec3(id, 5.0));
    vec2 fromFibre = fract(g) - 0.5 - (vec2(rnd, rnd2) - 0.5) * 0.5;
    float len = 0.35 + 0.65 * rnd2;
    if (uShell > 0.0 && length(fromFibre) > 0.5 * (1.0 - uShell / len)) discard;
    shellShade = mix(0.42, 1.12, uShell);     // roots sit in each other's shade
    base *= 0.85 + 0.3 * rnd;
  }
  vec3 N = Ng;
  if (uBump > 0.0) N = bumped(Ng, vPosition, fbm(skin * uBumpFreq) + 0.4 * noise(skin * uBumpFreq * 0.23), uBump);
  float NoV = clamp(dot(N, V), 1e-3, 1.0);
  // what a mirror of this stuff reflects face on: 4% for anything not a metal, and the
  // base colour for a metal, which has no colour of its own under the reflection
  vec3 f0 = mix(vec3(0.04), base, uMetal);
  if (uIrid > 0.0) {
    float nm = uFilm * (0.9 + 0.2 * fbm(skin * 1.6));   // the film is not evenly thick
    f0 = mix(f0, thinFilm(NoV, nm, 1.45, f0), uIrid);
  }
  vec3 diffuse = base * (1.0 - uMetal);
  float a = max(uRough * uRough, 0.002);
  float shadow = shadowAt(vPosition, Ng);
  // near the floor a surface sees less of the room
  float open = mix(0.55, 1.0, smoothstep(0.0, 0.8, vPosition.y)) * shellShade;

  // the key lamp: L points at it, H is halfway between L and V
  vec3 L = KEY_DIRECTION, H = normalize(L + V);
  float NoL = max(dot(N, L), 0.0), NoH = max(dot(N, H), 0.0), VoH = max(dot(V, H), 0.0);
  vec3 specular = min(ggxD(NoH, a) * ggxV(NoV, max(NoL, 1e-3), a), 40.0) * schlick(f0, VoH);
  vec3 col = (diffuse / PI + specular) * KEY_COLOR * NoL * shadow * shellShade;
  // the room: blurred all the way for the matt part, by the roughness for the reflection
  vec2 keep = envBRDF(NoV, uRough);
  col += diffuse * ambient(N) * open;
  col += studio(reflect(-V, N), uRough) * (f0 * keep.x + keep.y) * mix(open, 1.0, 0.5);
  if (uSheen.r + uSheen.g + uSheen.b > 0.0) {
    float visible = 1.0 / (4.0 * (NoL + NoV - NoL * NoV) + 1e-3);
    col += uSheen * charlieD(NoH, 0.45) * visible * KEY_COLOR * NoL * shadow * 0.5;
    col += uSheen * ambient(N) * pow(1.0 - NoV, 2.5) * 0.9 * open;
  }
  if (uCoat > 0.0) {
    // lacquer: a second, smooth mirror on the mesh's own normal. What it reflects never
    // reaches the layer underneath, so the two are mixed by the lacquer's Fresnel
    float cNoV = clamp(dot(Ng, V), 1e-3, 1.0);
    float fresnel = (0.04 + 0.96 * pow(1.0 - cNoV, 5.0)) * uCoat;
    float ca = max(uCoatRough * uCoatRough, 0.002);
    float cNoL = max(dot(Ng, L), 0.0), cNoH = max(dot(Ng, H), 0.0);
    vec3 coat = studio(reflect(-V, Ng), uCoatRough);
    coat += min(ggxD(cNoH, ca) * ggxV(cNoV, max(cNoL, 1e-3), ca), 40.0) * KEY_COLOR * cNoL * shadow;
    col = col * (1.0 - fresnel) + coat * fresnel;
  }
  // tone curve, then the screen's gamma
  color = vec4(pow(tonemap(col), vec3(1.0 / 2.2)), 1.0);
}
`;

/** A depth picture needs only positions: the fragment shader has nothing to write. */
export const DEPTH_VERTEX = `#version 300 es
layout(location = 0) in vec3 aPosition;
uniform mat4 uViewProjection;
void main() {
  gl_Position = uViewProjection * vec4(aPosition, 1.0);
}
`;

export const DEPTH_FRAGMENT = `#version 300 es
precision highp float;
void main() {}
`;

/** The floor: one big square at y = 0. */
export const FLOOR_VERTEX = `#version 300 es
layout(location = 0) in vec2 aCorner;
uniform mat4 uViewProjection;
out vec3 vPosition;
void main() {
  vPosition = vec3(aCorner.x * 40.0, 0.0, aCorner.y * 40.0);
  gl_Position = uViewProjection * vec4(vPosition, 1.0);
}
`;

export const FLOOR_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vPosition;
uniform vec3 uPaper;
uniform highp sampler2D uHeight;
out vec4 color;
${COMMON}
// How high the lowest thing above this point of the floor is, read from the picture
// taken from below: its depth 0 to 1 covers heights −0.5 to 5.5.
float heightAt(vec2 xz) {
  return texture(uHeight, xz / 12.0 + 0.5).r * 6.0 - 0.5;
}
void main() {
  float shadow = shadowAt(vPosition, vec3(0.0, 1.0, 0.0));
  // contact shade: the closer something hangs over the floor, the less of the room it sees
  float covered = 0.0;
  for (int i = 0; i < 16; i++) {
    // sixteen points in a disc, on a spiral that fills it evenly
    float t = float(i) + 0.5, r = sqrt(t / 16.0) * 0.42, a = t * 2.39996;
    covered += exp(-max(heightAt(vPosition.xz + r * vec2(cos(a), sin(a))), 0.0) / 0.22);
  }
  covered /= 16.0;
  // the floor is the page's paper, darkened: far from the pile it is the paper exactly
  float room = 0.45, key = 0.55;
  float light = (room * (1.0 - 0.85 * covered) + key * shadow) / (room + key);
  color = vec4(uPaper * mix(vec3(0.30, 0.31, 0.36), vec3(1.0), light), 1.0);
}
`;

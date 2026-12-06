// Every GLSL program the sky uses, in the order a frame draws them:
//   MILKY_WAY_BAKE — once at start: the Milky Way as a picture in galactic
//     longitude and latitude, into a texture;
//   SKY — per pixel: the twilight or daylight sky, the glow of city lights,
//     the ground, and the baked Milky Way, fading with the air's state;
//   STARS — one quad per star, placed relative to the camera, sized and
//     brightened from its magnitude as seen from where the camera is,
//     refracted, dimmed and reddened by the air on the ground;
//   DISC — the Sun and the Moon as discs (the Moon lit by its phase);
//   TONEMAP — the frame's light, added up in floating point, to the screen;
//   LINES — figures, boundaries and grids as anti-aliased screen-space quads,
//     drawn over the tone-mapped image so their colour is exact.
// The atmosphere's formulas mirror sky/atmosphere.ts and the sprite's
// sky/photometry.ts.

/** Shared by every program that sees the air: refraction and air mass, in degrees. */
const AIR = /* glsl */ `
float refractionDeg(float alt) {
  float h = max(alt, -1.9);
  return max(0.0, 1.02 / tan(radians(h + 10.3 / (h + 5.11)))) / 60.0;
}
float airMass(float alt) {
  float h = max(alt, 0.0);
  return 1.0 / (sin(radians(h)) + 0.50572 * pow(h + 6.07995, -1.6364));
}
// Lifts a direction (any length, world frame) by the refraction at its altitude.
vec3 refractWorld(vec3 w, mat3 horizon, float amount) {
  float len = length(w);
  vec3 h = horizon * (w / len);
  float alt = degrees(asin(clamp(h.z, -1.0, 1.0)));
  float lifted = radians(alt + amount * refractionDeg(alt));
  vec2 flat2 = h.xy / max(length(h.xy), 1e-6);
  vec3 h2 = vec3(flat2 * cos(lifted), sin(lifted));
  return transpose(horizon) * h2 * len;
}
`;

const NOISE = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p, int octaves) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    s += a * noise3(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}
`;

/**
 * The Milky Way, baked once into an equirectangular texture in galactic
 * coordinates (u = longitude, v = latitude). A procedural picture shaped by
 * what the galaxy looks like, not a map of it: a band whose width and
 * brightness grow toward the centre (l = 0), the bulge, brighter patches in
 * Cygnus and Carina, mottling from noise, and dark lanes of dust: the Great
 * Rift from Cygnus to Sagittarius and the Coalsack beside the Southern Cross.
 * Stored as the square root of the brightness, for precision in the dark.
 */
export const MILKY_WAY_BAKE = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColour;
uniform int uOctaves;
${NOISE}
float bump(float x, float c, float w) { float d = (x - c) / w; return exp(-0.5 * d * d); }
float wrapDeg(float x) { return mod(x + 180.0, 360.0) - 180.0; }
void main() {
  float l = (vUv.x - 0.5) * 360.0;
  float b = (vUv.y - 0.5) * 180.0;
  vec3 dir = vec3(cos(radians(b)) * cos(radians(l)), cos(radians(b)) * sin(radians(l)), sin(radians(b)));
  float toward = 0.5 + 0.5 * cos(radians(l));
  float width = mix(3.2, 7.0, toward) * (0.8 + 0.5 * fbm(dir * 3.0, 3));
  float band = bump(b, 0.0, width);
  float wide = bump(b, 0.0, width * 2.4) * 0.12;
  float along = 0.22 + 0.78 * pow(toward, 1.8)
    + 0.40 * bump(wrapDeg(l - 78.0), 0.0, 12.0)
    + 0.32 * bump(wrapDeg(l + 72.0), 0.0, 10.0)
    + 0.15 * bump(wrapDeg(l - 135.0), 0.0, 25.0);
  float bulge = 1.3 * exp(-0.5 * (pow(wrapDeg(l) / 12.0, 2.0) + pow(b / 8.0, 2.0)));
  // Star clouds: noise raised to a power, so the band breaks into brighter knots.
  float clumps = pow(fbm(dir * 7.0, uOctaves) * 1.25, 2.2);
  float fine = fbm(dir * 34.0, uOctaves);
  float light = (band * along * (0.25 + 1.5 * clumps) + wide * along + bulge * (0.6 + 0.8 * clumps)) * (0.6 + 0.8 * fine);
  // Dust: the Great Rift (l from about −25° to 70°, a little north of the plane), mottled.
  float rift = smoothstep(0.3, 0.6, fbm(dir * 6.0, 4)) * bump(b, 1.2 + 1.5 * sin(radians(l * 4.0)), 1.6 + 1.4 * fbm(dir * 11.0, 3))
    * smoothstep(-32.0, -18.0, wrapDeg(l)) * (1.0 - smoothstep(55.0, 75.0, wrapDeg(l)));
  float coalsack = exp(-0.5 * (pow(wrapDeg(l + 58.8) / 2.2, 2.0) + pow((b + 0.8) / 2.0, 2.0)));
  float lanes = bump(b, -0.4 + 1.2 * (fbm(dir * 5.0, 3) - 0.5), 1.1) * 0.6 * smoothstep(0.42, 0.68, fbm(dir * 9.0, 4));
  light *= (1.0 - 0.8 * rift) * (1.0 - 0.85 * coalsack) * (1.0 - lanes * toward);
  vec3 warm = vec3(1.0, 0.86, 0.68);
  vec3 cool = vec3(0.78, 0.82, 0.95);
  vec3 colour = mix(cool, warm, clamp(bulge * 1.5 + toward * 0.3, 0.0, 1.0)) * light;
  outColour = vec4(sqrt(clamp(colour * 0.55, 0.0, 1.0)), 1.0);
}
`;

/**
 * The sky behind the stars, per pixel. Uniforms in degrees where they are
 * angles. uGround (0 in space, 1 on the ground) scales everything the air does.
 */
export const SKY = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColour;
uniform mat3 uView;
uniform mat3 uHorizon;
uniform mat3 uGalactic;
uniform vec2 uViewport;
uniform float uFocal;
uniform float uGround;
uniform vec3 uSunH;     // the Sun's direction in the horizon frame
uniform vec3 uMoonH;    // the Moon's, and its lit fraction
uniform float uMoonPhase;
uniform float uLight;   // city light: 0 dark site … 1 inner city
uniform float uMilky;   // Milky Way strength, after darkness and the switch
uniform float uAtmos;   // 1 with the atmosphere switched on
uniform sampler2D uMilkyTex;
${AIR}
void main() {
  vec2 px = vUv * uViewport;
  vec3 rayCam = normalize(vec3((px - 0.5 * uViewport) / uFocal, -1.0));
  vec3 w = transpose(uView) * rayCam;
  vec3 h = uHorizon * w;
  float alt = degrees(asin(clamp(h.z, -1.0, 1.0)));
  float ground = uGround * uAtmos;

  // ---- the Milky Way, from the baked texture ----
  vec3 g = uGalactic * w;
  vec2 uv = vec2(atan(g.y, g.x) / 6.2831853 + 0.5, asin(clamp(g.z, -1.0, 1.0)) / 3.1415927 + 0.5);
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  dx.x -= floor(dx.x + 0.5);
  dy.x -= floor(dy.x + 0.5);
  vec3 mw = textureGrad(uMilkyTex, uv, dx, dy).rgb;
  mw = mw * mw * uMilky;
  // Seen through the air it dims toward the horizon like a star.
  mw *= mix(1.0, pow(10.0, -0.4 * 0.25 * (airMass(max(alt, 0.0)) - 1.0)), ground);

  // ---- the air's own light ----
  float sunAlt = degrees(asin(clamp(uSunH.z, -1.0, 1.0)));
  float cosToSun = dot(h, uSunH);
  float up = max(h.z, 0.0);
  float day = smoothstep(-7.0, 5.0, sunAlt);
  float twilight = smoothstep(-19.0, -6.0, sunAlt) * (1.0 - smoothstep(-1.0, 6.0, sunAlt));
  vec3 zenithDay = vec3(0.075, 0.17, 0.42);
  vec3 horizonDay = vec3(0.36, 0.46, 0.58);
  vec3 dayColour = mix(horizonDay, zenithDay, pow(up, 0.45));
  dayColour *= 1.0 + 1.6 * exp((cosToSun - 1.0) * 7.0) + 0.5 * exp((cosToSun - 1.0) * 1.2);
  vec3 air = dayColour * day * 1.3;
  // Twilight: a deep blue overhead, an amber band low toward the Sun.
  float lowBand = exp(-max(alt, 0.0) / 9.0);
  float towardSun = exp((cosToSun - 1.0) * 2.2);
  air += vec3(0.010, 0.022, 0.06) * twilight * (0.4 + 0.6 * up);
  air += vec3(0.65, 0.30, 0.10) * twilight * lowBand * towardSun * 0.55;
  air += vec3(0.18, 0.10, 0.16) * twilight * lowBand * 0.25;
  // Moonlight scattered near the Moon and, faintly, everywhere.
  float moonUp = smoothstep(-2.0, 10.0, degrees(asin(clamp(uMoonH.z, -1.0, 1.0))));
  float cosToMoon = dot(h, uMoonH);
  air += vec3(0.32, 0.38, 0.5) * uMoonPhase * moonUp * (0.012 * exp((cosToMoon - 1.0) * 30.0) + 0.0035 * (0.4 + 0.6 * up));
  // Airglow: the night sky's own faint light, strongest a few degrees up.
  air += vec3(0.010, 0.012, 0.011) * (1.0 - day) * exp(-max(alt, 0.0) / 8.0);
  // City lights: a warm dome that is brightest at the horizon.
  air += vec3(0.11, 0.075, 0.05) * uLight * uLight * (0.15 + 0.85 * exp(-max(alt, 0.0) / 14.0));

  vec3 sky = mw + air * ground;

  // ---- the ground: a dark land lit by the sky above it ----
  if (alt < 0.0) {
    vec3 lit = (dayColour * day * 0.28 + vec3(0.0016, 0.0017, 0.0019) + air * 0.08);
    float edge = smoothstep(-1.2, 0.0, alt);
    vec3 land = mix(lit * 0.7, lit, edge);
    sky = mix(sky, land, uGround);
  }
  outColour = vec4(sky, 1.0);
}
`;

/** One quad per star (instanced, six vertices each). */
export const STARS_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosHigh;
layout(location = 1) in vec3 aPosLow;
layout(location = 2) in vec4 aColourMag;  // linear RGB, absolute magnitude
layout(location = 3) in float aSeed;
uniform mat3 uView;
uniform mat3 uHorizon;
uniform vec3 uCamHigh;
uniform vec3 uCamLow;
uniform vec2 uViewport;
uniform float uFocal;
uniform float uPx;        // device pixels per CSS pixel
uniform float uLimit;
uniform float uGround;
uniform float uRefract;
uniform float uExtinct;
uniform float uTwinkle;
uniform float uTime;
uniform float uHalo;
uniform float uEnergyScale;
out vec3 vColour;
out vec2 vOffset;
out float vRadius;
out float vEnergy;
out float vExtent;
${AIR}
${NOISE}
const vec2 CORNERS[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));
void cull() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vEnergy = 0.0; }
void main() {
  vec3 rel = (aPosHigh - uCamHigh) + (aPosLow - uCamLow);
  float d = length(rel);
  if (d < 1e-7) { cull(); return; }
  vec3 dir = rel / d;
  float m = aColourMag.w + 5.0 * log2(d / 10.0) / log2(10.0);
  vec3 colour = aColourMag.rgb;
  float visible = 1.0;
  if (uGround > 0.0) {
    dir = refractWorld(dir, uHorizon, uRefract * uGround);
    float alt = degrees(asin(clamp((uHorizon * dir).z, -1.0, 1.0)));
    float X = airMass(alt);
    float k = uExtinct * uGround;
    m += k * 0.2 * (X - 1.0);
    colour *= pow(vec3(10.0), -0.4 * k * (vec3(0.12, 0.19, 0.32) - 0.2) * (X - 1.0));
    colour /= max(max(colour.r, colour.g), max(colour.b, 1e-4));
    visible = mix(1.0, smoothstep(-0.25, 0.15, alt), uGround);
    // Scintillation: a few tenths of a magnitude, only near the horizon.
    float amp = uTwinkle * uGround * 0.45 * smoothstep(1.6, 7.0, X);
    m += amp * (noise3(vec3(uTime * 7.0, aSeed * 131.0, 0.0)) * 2.0 - 1.0);
  }
  float delta = uLimit - m;
  float fade = smoothstep(0.0, 0.6, delta);
  float f = pow(10.0, 0.4 * max(delta, 0.0));
  float radius = min(7.0, 1.05 * pow(f, 0.18)) * uPx;
  // Capped: a star a few thousand au away would otherwise flood the frame.
  float energy = min(fade * pow(f, 0.55), 500.0) * visible * uEnergyScale;
  if (energy < 1e-3) { cull(); return; }
  vec3 p = uView * dir;
  if (p.z > -1e-4) { cull(); return; }
  vec2 centre = uFocal * p.xy / -p.z;
  float extent = radius * mix(2.2, 2.2 + 3.0 * clamp(energy / 30.0, 0.0, 1.0), uHalo);
  vec2 corner = CORNERS[gl_VertexID];
  gl_Position = vec4((centre + corner * extent) / (0.5 * uViewport), 0.0, 1.0);
  vOffset = corner * extent;
  vExtent = extent;
  vRadius = radius;
  vEnergy = energy;
  vColour = colour;
}
`;

export const STARS_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vColour;
in vec2 vOffset;
in float vRadius;
in float vEnergy;
in float vExtent;
uniform float uHalo;
out vec4 outColour;
void main() {
  float r2 = dot(vOffset, vOffset);
  // The quad is a square: everything fades out before its inscribed circle, so no corner shows.
  float edge = 1.0 - smoothstep(0.55, 1.0, sqrt(r2) / vExtent);
  float sigma = 0.5 * vRadius;
  float core = exp(-r2 / (2.0 * sigma * sigma));
  float halo = uHalo * 0.03 * exp(-sqrt(r2) / (vRadius * 1.2));
  outColour = vec4(vColour * vEnergy * (0.2 * core + halo) * edge, 1.0);
}
`;

/** The Sun and the Moon: a disc of the true angular size, with a glow; the Moon shaded by its phase. */
export const DISC_VERTEX = /* glsl */ `#version 300 es
precision highp float;
uniform mat3 uView;
uniform mat3 uHorizon;
uniform vec3 uDir;
uniform float uRadius;   // angular radius, radians
uniform float uExtent;   // quad size in disc radii
uniform vec2 uViewport;
uniform float uFocal;
uniform float uGround;
uniform float uRefract;
out vec2 vLocal;
out float vRpx;
out float vAlt;
${AIR}
const vec2 CORNERS[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));
void main() {
  vec3 dir = refractWorld(uDir, uHorizon, uRefract * uGround);
  vAlt = degrees(asin(clamp((uHorizon * dir).z, -1.0, 1.0)));
  vec3 p = uView * dir;
  if (p.z > -1e-4) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 centre = uFocal * p.xy / -p.z;
  float rpx = max(uFocal * tan(uRadius), 1.5);
  vec2 corner = CORNERS[gl_VertexID];
  gl_Position = vec4((centre + corner * rpx * uExtent) / (0.5 * uViewport), 0.0, 1.0);
  vLocal = corner * uExtent;
  vRpx = rpx;
}
`;

export const DISC_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vLocal;
in float vRpx;
in float vAlt;
uniform int uKind;          // 0 Sun, 1 Moon
uniform vec3 uSunView;      // direction to the Sun in view space (for the Moon's phase)
uniform float uIntensity;
uniform float uGround;
out vec4 outColour;
${NOISE}
void main() {
  float r = length(vLocal);
  float edge = clamp((1.0 - r) * vRpx + 0.5, 0.0, 1.0);
  float below = mix(1.0, smoothstep(-0.3, 0.2, vAlt), uGround);
  if (uKind == 0) {
    float glow = 0.6 * exp(-(r - 1.0) * 1.3) + 0.08 * exp(-(r - 1.0) * 0.25);
    vec3 c = vec3(1.0, 0.96, 0.9) * (edge * 60.0 + max(0.0, glow) * (1.0 - edge));
    outColour = vec4(c * uIntensity * below, 1.0);
    return;
  }
  vec3 n = vec3(vLocal, sqrt(max(0.0, 1.0 - r * r)));
  float lit = smoothstep(-0.03, 0.06, dot(n, normalize(uSunView)));
  float maria = 0.72 + 0.28 * smoothstep(0.35, 0.7, fbm(n * 3.0 + 4.0, 4));
  vec3 surface = vec3(0.95, 0.93, 0.88) * maria * (lit + 0.012);
  float glow = 0.05 * exp(-max(r - 1.0, 0.0) * 4.0) * (1.0 - edge);
  outColour = vec4((surface * edge + vec3(0.7, 0.75, 0.85) * glow) * uIntensity * below, 1.0);
}
`;

/** The frame's floating-point light to the screen: exposure, the tone curve, sRGB, and a little dither. */
export const TONEMAP = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uHdr;
uniform float uTonemap;
uniform float uExposure;
uniform float uFrame;
out vec4 outColour;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 toSrgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec3 c = texture(uHdr, vUv).rgb * uExposure;
  // A soft shoulder: linear in the dark, white only in the limit; off, values clip at 1.
  c = mix(min(c, 1.0), 1.0 - exp(-c), uTonemap);
  vec3 s = toSrgb(clamp(c, 0.0, 1.0));
  s += (hash(gl_FragCoord.xy + uFrame) - 0.5) / 255.0;
  outColour = vec4(s, 1.0);
}
`;

/**
 * A line segment per instance, as a quad in screen space. Endpoints are
 * positions (parsecs, camera-relative like the stars) or, with uInfinite,
 * directions in a frame that uFrame carries to J2000. Segments are clipped
 * to the near plane before they are projected.
 */
export const LINES_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aAHigh;
layout(location = 1) in vec3 aALow;
layout(location = 2) in vec3 aBHigh;
layout(location = 3) in vec3 aBLow;
layout(location = 4) in vec2 aStyle;   // group (constellation index, or −1), alpha
uniform mat3 uView;
uniform mat3 uHorizon;
uniform mat3 uFrame;
uniform vec3 uCamHigh;
uniform vec3 uCamLow;
uniform vec2 uViewport;
uniform float uFocal;
uniform float uInfinite;
uniform float uGround;
uniform float uRefract;
uniform float uWidth;
uniform float uTrim;
uniform float uGroupAlpha[90];
uniform float uAlpha;
out float vSide;
out float vAlong;
out float vAlpha;
out float vHalfWidth;
out float vAltA;
out float vAltB;
out float vT;
${AIR}
vec3 place(vec3 high, vec3 low) {
  vec3 w = uInfinite > 0.5 ? uFrame * high : (high - uCamHigh) + (low - uCamLow);
  if (uGround > 0.0 && uRefract > 0.0) w = refractWorld(w, uHorizon, uRefract * uGround);
  return w;
}
void main() {
  int g = int(aStyle.x);
  float alpha = uAlpha * aStyle.y * (g >= 0 ? uGroupAlpha[g] : 1.0);
  vec3 wa = place(aAHigh, aALow);
  vec3 wb = place(aBHigh, aBLow);
  vAltA = degrees(asin(clamp((uHorizon * normalize(wa)).z, -1.0, 1.0)));
  vAltB = degrees(asin(clamp((uHorizon * normalize(wb)).z, -1.0, 1.0)));
  vec3 pa = uView * wa;
  vec3 pb = uView * wb;
  float near = 1e-5 * max(length(pa), length(pb));
  if (alpha < 0.003 || (pa.z > -near && pb.z > -near)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAlpha = 0.0; return; }
  if (pa.z > -near) pa = mix(pa, pb, (pa.z + near) / (pa.z - pb.z));
  if (pb.z > -near) pb = mix(pb, pa, (pb.z + near) / (pb.z - pa.z));
  vec2 sa = uFocal * pa.xy / -pa.z;
  vec2 sb = uFocal * pb.xy / -pb.z;
  vec2 along = sb - sa;
  float len = length(along);
  if (len < 2.0 * uTrim + 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAlpha = 0.0; return; }
  vec2 t = along / len;
  sa += t * uTrim;
  sb -= t * uTrim;
  len -= 2.0 * uTrim;
  vec2 n = vec2(-t.y, t.x);
  float half_ = 0.5 * uWidth + 1.0;
  int c = gl_VertexID;
  float end = (c == 1 || c == 2 || c == 4) ? 1.0 : 0.0;
  float side = (c == 2 || c == 4 || c == 5) ? 1.0 : -1.0;
  vec2 pos = mix(sa, sb, end) + n * side * half_;
  gl_Position = vec4(pos / (0.5 * uViewport), 0.0, 1.0);
  vSide = side * half_;
  vAlong = end * len;
  vT = end;
  vAlpha = alpha;
  vHalfWidth = 0.5 * uWidth;
}
`;

export const LINES_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in float vSide;
in float vAlong;
in float vAlpha;
in float vHalfWidth;
in float vAltA;
in float vAltB;
in float vT;
uniform vec3 uColour;
uniform float uDash;     // period in device pixels; 0 for a solid line
uniform float uGround;
uniform float uBelow;    // how much of a line under the horizon still shows
out vec4 outColour;
void main() {
  float aa = clamp(vHalfWidth + 0.5 - abs(vSide), 0.0, 1.0);
  float dash = uDash > 0.0 ? step(fract(vAlong / uDash), 0.55) : 1.0;
  float alt = mix(vAltA, vAltB, vT);
  float horizon = mix(1.0, mix(uBelow, 1.0, smoothstep(-0.6, 0.2, alt)), uGround);
  float a = vAlpha * aa * dash * horizon;
  if (a < 0.002) discard;
  outColour = vec4(uColour * a, a);
}
`;

// The water. The mesh is a projected grid: a fixed grid of vertices spread
// evenly over the screen from below its bottom edge to just past the
// horizon, each cast as a ray from the camera onto a plane below it, then
// displaced by the surface at that point. Detail is even in screen space,
// near the boat and out to the horizon, in one draw.
//
// The fragment shader lights it: Fresnel (Schlick, water's F0 = 0.02)
// between the sky reflected in the normal and the light from under the
// surface; the sun's highlight (GGX, rougher with distance, where the mips
// have averaged away the small waves); the water body's own colour, mixed
// with what lies under the surface (the boat's hull) by Beer–Lambert
// absorption over the depth of water between them; light scattered through
// thin crests when the sun is behind them; foam; and fog toward the sky's
// horizon colour.

import { FOG, HDR_IO, SKY_LOOKUP, header } from "./common";
import { SURFACE } from "./surface";

export const WATER_VERT = (defines: string[]) => `${header(defines)}
${SURFACE}
in vec2 aGrid;              // 0…1 across the grid
uniform mat4 uViewProj;
uniform mat4 uInvViewProj;
uniform vec3 uCam;
uniform vec4 uGridNdc;      // x0, x1, y0, y1 in clip space
uniform float uPlaneY;      // the plane the rays are cast onto, below the camera
uniform float uMaxDist;
uniform float uRowAngle;    // tan of the angle between grid rows
uniform vec2 uGridSize;
out vec3 vPos;
out vec2 vRest;
out vec2 vGrid;
out float vFootprint;

void main() {
  vec2 ndc = vec2(mix(uGridNdc.x, uGridNdc.y, aGrid.x), mix(uGridNdc.z, uGridNdc.w, aGrid.y));
  vec4 a = uInvViewProj * vec4(ndc, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(ndc, 1.0, 1.0);
  vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w);
  // Rays at or above the horizon go out to the far distance, level.
  dir.y = min(dir.y, -1e-4);
  float t = min((uCam.y - uPlaneY) / -dir.y, uMaxDist);
  vec2 rest = uCam.xz + dir.xz * t;
  // How much sea one grid cell covers here: wider where the ray grazes the surface.
  float footprint = t * uRowAngle / max(-dir.y, 0.04);
  vec3 d = displacement(rest, footprint);
  vPos = vec3(rest.x + d.x, d.y, rest.y + d.z);
  vRest = rest;
  vGrid = aGrid * uGridSize;
  vFootprint = footprint;
  gl_Position = uViewProj * vec4(vPos, 1.0);
}
`;

export const WATER_FRAG = (defines: string[]) => `${header([...defines, "FRAGMENT"])}
${HDR_IO}
${SKY_LOOKUP}
${FOG}
${SURFACE}
in vec3 vPos;
in vec2 vRest;
in vec2 vGrid;
in float vFootprint;
uniform vec3 uCam;
uniform vec3 uSun;
uniform vec3 uSunLight;
uniform vec2 uScreen;
uniform vec2 uNearFar;
uniform sampler2D uRefr;
uniform sampler2D uRefrDepth;
uniform sampler2D uWake;
uniform vec3 uWakeArea;    // centre x, z; size
uniform float uWaveScale;  // the sea's significant wave height, m
uniform vec4 uToggles;     // foam, subsurface, refraction, wake
uniform float uWire;
uniform float uFoamT;      // the Jacobian below which the sea breaks (foamThreshold in spectrum.ts)
out vec4 oColor;

const vec3 ABSORB = vec3(0.42, 0.075, 0.05);     // per metre: red goes first
const vec3 BODY = vec3(0.0018, 0.0105, 0.0165);   // the deep water's scattered light, per unit of light
const vec3 SSS_COLOUR = vec3(0.04, 0.32, 0.26);

float linearDepth(float z) {
  float n = uNearFar.x;
  float f = uNearFar.y;
  return 2.0 * n * f / (f + n - (z * 2.0 - 1.0) * (f - n));
}

float ggx(float nh, float a) {
  float a2 = a * a;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}

void main() {
  vec2 slope;
  vec3 jac;
  float foam;
  float detail;
  surfaceDerivs(vRest, vFootprint, slope, jac, foam, detail);
  vec3 N = surfaceNormal(slope, jac);
  vec3 toEye = uCam - vPos;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  if (!gl_FrontFacing) N = -N;
  // A normal that faces away from the eye (a wave's back seen over its crest) is bent toward it.
  float nv = dot(N, V);
  if (nv < 0.02) N = normalize(N + V * (0.02 - nv));
  nv = max(dot(N, V), 1e-3);
  vec3 L = uSun;

  // Fresnel.
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);

  // Reflection: the sky in the mirrored direction (the horizon's colour below it).
  vec3 R = reflect(-V, N);
  vec3 reflected = sky(R);

  // The sun's highlight.
  float rough = mix(0.06, 0.22, smoothstep(30.0, 3000.0, dist));
  vec3 H = normalize(V + L);
  float nl = max(dot(N, L), 0.0);
  float spec = ggx(max(dot(N, H), 0.0), rough) * nl / (4.0 * nv * max(nl, 0.05));
  float fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  vec3 highlight = uSunLight * spec * fh * step(0.0, L.y);

  // Light from under the surface: the water body's colour.
  vec3 ambient = skyAmbient();
  vec3 body = BODY * (uSunLight * max(L.y, 0.0) * 0.8 + ambient * 2.2);

  // What lies under the surface, seen through it, fading with the water between.
  vec3 under = body;
  if (uToggles.z > 0.5) {
    vec2 suv = gl_FragCoord.xy / uScreen;
    float wz = linearDepth(gl_FragCoord.z);
    vec2 ruv = clamp(suv + N.xz * 0.05 / (1.0 + wz * 0.05), 0.0, 1.0);
    float sz = linearDepth(texture(uRefrDepth, ruv).r);
    if (sz < wz) {
      ruv = suv;
      sz = linearDepth(texture(uRefrDepth, suv).r);
    }
    vec3 T = exp(-ABSORB * max(sz - wz, 0.0) * 1.5);
    under = mix(body, decodeHdr(texture(uRefr, ruv)), T);
  }

  // Light through the crests, toward an eye that looks into the sun.
  vec3 sss = vec3(0.0);
  if (uToggles.y > 0.5) {
    float crest = clamp(vPos.y / max(uWaveScale * 0.5, 0.25), 0.0, 1.6);
    vec2 lh = normalize(L.xz + 1e-5);
    vec2 vh = normalize(-V.xz + 1e-5);
    float facing = pow(clamp(dot(vh, lh), 0.0, 1.0), 4.0);
    float thin = pow(clamp(0.5 - 0.5 * dot(N, L), 0.0, 1.0), 3.0);
    sss = SSS_COLOUR * (uSunLight * crest * facing * thin * 0.22 + ambient * crest * 0.05 * pow(nv, 2.0));
  }

  vec3 col = (1.0 - F) * (under + sss) + F * reflected + highlight;

  // Foam: from the cascades' folds and the boat's wake, broken up by the small waves.
  float wake = 0.0;
  if (uToggles.w > 0.5) {
    vec2 wuv = (vPos.xz - uWakeArea.xy) / uWakeArea.z + 0.5;
    if (all(greaterThan(wuv, vec2(0.0))) && all(lessThan(wuv, vec2(1.0)))) wake = texture(uWake, wuv).r;
  }
  // Whitecaps where the whole surface (all cascades) is squeezed past the threshold,
  // plus the foam each cascade has left behind, decaying.
  float J = (1.0 + jac.x) * (1.0 + jac.y) - jac.z * jac.z;
  float breaking = 1.0 - smoothstep(uFoamT - 0.08, uFoamT + 0.05, J);
  float f = (uToggles.x > 0.5 ? foam * 0.7 + breaking : 0.0) + wake;
  float coverage = smoothstep(0.15, 0.85, f * (0.55 + 0.9 * detail)) * 0.92;
  vec3 foamLit = vec3(0.85) * (uSunLight * nl / PI + ambient * 1.1);
  col = mix(col, foamLit, coverage);

  col = fog(col, vPos - uCam);

  if (uWire > 0.5) {
    // Every fourth line of the grid (all of them would be a few pixels apart: a grey veil).
    vec2 cells = vGrid / 4.0;
    vec2 g = fract(cells);
    vec2 w = fwidth(cells);
    float diag = fract(cells.x - cells.y);
    float line = min(min(g.x / w.x, (1.0 - g.x) / w.x), min(g.y / w.y, (1.0 - g.y) / w.y));
    line = min(line, min(diag, 1.0 - diag) / max(w.x + w.y, 1e-4));
    float ink = 1.0 - smoothstep(0.4, 1.2, line);
    col = mix(col, vec3(1.0, 0.96, 0.9) * (0.5 + length(ambient)), ink * 0.6);
  }
  oColor = encodeHdr(col);
}
`;

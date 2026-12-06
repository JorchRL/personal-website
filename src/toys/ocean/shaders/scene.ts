// The rest of the frame's shaders: the boat (flat-shaded, lit by the sun and
// by the sky on the side each face looks at, its lamp glowing), the buoyancy probe (the surface's height and
// normal under each hull point, read back to the CPU), and the wake (foam
// left in a patch of sea that follows the boat).

import { FOG, HDR_IO, SKY_LOOKUP, header } from "./common";
import { SURFACE } from "./surface";

export const BOAT_VERT = `${header()}
in vec3 aPos;
in vec3 aNormal;
in vec4 aColor;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vPos;
out vec3 vNormal;
out vec4 vColor;
void main() {
  vec4 p = uModel * vec4(aPos, 1.0);
  vPos = p.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  gl_Position = uViewProj * p;
}
`;

export const BOAT_FRAG = `${header()}
${HDR_IO}
${SKY_LOOKUP}
${FOG}
in vec3 vPos;
in vec3 vNormal;
in vec4 vColor;
uniform vec3 uCam;
uniform vec3 uSun;
uniform vec3 uSunLight;
uniform float uLamp;       // the lamp's brightness: on as the light fails
out vec4 oColor;
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vPos);
  vec3 albedo = vColor.rgb * vColor.rgb;   // the colours are written in sRGB-ish terms
  float nl = max(dot(N, uSun), 0.0);
  // Sky light from above, a little bounced off the sea from below.
  vec3 ambient = skyIrradiance(N);
  vec3 col = albedo * (uSunLight * nl / PI + ambient);
  vec3 H = normalize(V + uSun);
  col += uSunLight * pow(max(dot(N, H), 0.0), 60.0) * 0.04 * nl;
  col += vColor.a * vec3(1.0, 0.62, 0.3) * uLamp;
  oColor = encodeHdr(fog(col, vPos - uCam));
}
`;

/** One texel per query point: (height, nx, ny, nz) of the surface over that (x, z). */
export const PROBE_FRAG = (defines: string[]) => `${header(defines)}
${SURFACE}
uniform vec4 uQuery[32];   // x, z of each point (z, w unused)
out vec4 oSample;
void main() {
  int i = int(gl_FragCoord.x);
  vec2 x = uQuery[i].xy;
  // The rest point whose displaced position lands on x: p ← x − λD(p).
  vec2 p = x;
  for (int k = 0; k < 4; k++) {
    vec3 d = displacement(p, 0.0);
    p = x - d.xz;
  }
  vec3 d = displacement(p, 0.0);
  vec2 slope;
  vec3 jac;
  float foam;
  float detail;
  surfaceDerivs(p, 0.0, slope, jac, foam, detail);
  oSample = vec4(d.y, surfaceNormal(slope, jac));
}
`;

/**
 * The wake: a square of sea centred near the boat, a texel per half metre.
 * Each frame the old foam is read where it was (the square moves in whole
 * texels as the boat does), spread a little and faded; the hull adds foam
 * along its sides and at the stern in proportion to its speed through the
 * water, and where it slams down.
 */
export const WAKE_FRAG = `${header()}
uniform sampler2D uPrev;
uniform vec2 uShift;        // texels the square moved since last frame
uniform float uSize;        // metres across
uniform vec2 uCentre;
uniform vec2 uBoat;         // the boat's x, z
uniform vec2 uForward;      // the boat's heading (x, z)
uniform float uSpeed;       // m/s through the water
uniform float uSlam;        // m/s downward, when the hull slams
uniform float uDt;
in vec2 vUv;
out vec4 oFoam;
void main() {
  vec2 res = vec2(textureSize(uPrev, 0));
  vec2 uv = vUv + uShift / res;
  vec2 px = 1.0 / res;
  float old = texture(uPrev, uv).r * 0.6
    + 0.1 * (texture(uPrev, uv + vec2(px.x, 0.0)).r + texture(uPrev, uv - vec2(px.x, 0.0)).r
           + texture(uPrev, uv + vec2(0.0, px.y)).r + texture(uPrev, uv - vec2(0.0, px.y)).r);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) old = 0.0;
  float f = old * exp(-uDt / 7.0);
  vec2 w = uCentre + (vUv - 0.5) * uSize - uBoat;
  vec2 side = vec2(-uForward.y, uForward.x);
  float along = dot(w, uForward);
  float across = abs(dot(w, side));
  float inHull = step(-3.2, along) * step(along, 2.6);
  float halfBeam = 1.05 * clamp((2.9 - along) / 1.6, 0.0, 1.0);
  float edge = exp(-pow((across - halfBeam) / 0.45, 2.0)) * inHull;
  float stern = exp(-dot(vec2(along + 3.3, across), vec2(along + 3.3, across)) / 1.2);
  float hull = exp(-pow(across / 1.3, 2.0)) * inHull;
  f += (edge * 0.5 + stern) * smoothstep(0.4, 3.0, uSpeed) * uDt * 3.0;
  f += hull * smoothstep(0.6, 2.5, uSlam) * 0.6;
  oFoam = vec4(min(f, 1.2), 0.0, 0.0, 1.0);
}
`;

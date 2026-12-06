// The bodies as the flight view draws them: each a sphere with its own
// procedural surface shader, lit by the star, plus an atmosphere shell and
// rings where it has them. Nothing is a texture: every surface is noise
// evaluated per pixel on the unit sphere, so it is sharp at any distance.
//
//   Anvar   the star: a limb-darkened disc and an additive glow.
//   Ondra   teal seas and rust continents, ice caps, drifting cloud, a sun
//           glint on the water, faint glowing coasts on the night side, and a
//           ring whose shadow falls on the surface.
//   Pell    grey regolith, dark basins, craters bumped by screen-space
//           derivatives (the height's slope across a pixel bends the normal).
//   Saska   a banded giant with a storm, and broad rings that shadow it and
//           take its shadow.
//
// All lighting is done in each body's own (object) frame: the sun's direction
// and the camera's position are handed in already rotated into it.

import * as THREE from "three";
import type { Body } from "../sim/system";
import { LIGHT, NOISE } from "./glsl";

/** Render units are kilometres. */
export const KM = 1 / 1000;

const VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vObj;
void main() {
  vObj = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

/** Bump a normal by a height field's screen-space slope (Mikkelsen's surface gradient). */
const BUMP = /* glsl */ `
vec3 bump(vec3 N, vec3 pos, float h, float k) {
  vec3 dpdx = dFdx(pos);
  vec3 dpdy = dFdy(pos);
  float dhdx = dFdx(h);
  float dhdy = dFdy(h);
  vec3 r1 = cross(dpdy, N);
  vec3 r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
  return normalize(abs(det) * N - k * grad);
}
`;

/** Ring density at radius r (in planet radii), shared by the ring and the shadow it casts. */
const RING_DENSITY = /* glsl */ `
uniform vec2 uRing;     // inner, outer radius in planet radii (0 = no ring)
uniform float uRingSeed;
float ringDensity(float r) {
  if (uRing.y <= 0.0 || r < uRing.x || r > uRing.y) return 0.0;
  float x = (r - uRing.x) / (uRing.y - uRing.x);
  float bands = 0.55 + 0.45 * sin(r * 61.0 + uRingSeed) * sin(r * 23.0 + uRingSeed * 2.0);
  float fine = 0.75 + 0.25 * vnoise(vec3(r * 140.0, uRingSeed, 0.0));
  float gap = smoothstep(0.0, 0.012, abs(x - 0.62)) * smoothstep(0.0, 0.006, abs(x - 0.23));
  float edge = smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.9, x);
  return clamp(bands * fine * gap * edge, 0.0, 1.0);
}
// How much of the sun a point (object space, planet radii) sees past the ring plane z = 0.
float ringShadow(vec3 p, vec3 L, float opacity) {
  if (uRing.y <= 0.0 || abs(L.z) < 1e-4) return 1.0;
  float t = -p.z / L.z;
  if (t <= 0.0) return 1.0;
  vec3 q = p + L * t;
  return 1.0 - opacity * ringDensity(length(q.xy));
}
`;

const HEADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vObj;
uniform vec3 uSun;      // toward the star, object space
uniform vec3 uCam;      // camera position, object space, planet radii
uniform float uRadius;  // km
uniform float uTime;
${NOISE}
${LIGHT}
`;

const FOOTER = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const OCEAN_FRAG = /* glsl */ `
${HEADER}
${BUMP}
${RING_DENSITY}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = vObj;
  vec3 N = p;
  vec3 V = normalize(uCam - p);
  vec3 L = uSun;
  float cont = fbm(p * 1.9 + vec3(0.0, 4.0, 0.0), 6) + 0.28 * ridged(p * 4.3, 3) - 0.2;
  float lat = abs(p.z);
  float detail = fbm(p * 18.0, 3);
  bool land = cont > 0.0;
  vec3 deep = vec3(0.010, 0.060, 0.085);
  vec3 shallow = vec3(0.020, 0.110, 0.125);
  vec3 col = mix(deep, shallow, smoothstep(-0.07, 0.0, cont));
  float h = 0.0;
  if (land) {
    float hi = smoothstep(0.0, 0.32, cont);
    vec3 rust = vec3(0.36, 0.13, 0.055);
    vec3 ochre = vec3(0.58, 0.40, 0.20);
    vec3 basalt = vec3(0.10, 0.075, 0.06);
    col = mix(ochre, rust, smoothstep(-0.3, 0.4, detail));
    col = mix(col, basalt, hi * 0.8);
    col *= 0.85 + 0.3 * detail;
    h = cont * 0.012 + detail * 0.002;
    N = bump(p, p, h, 1.0);
  }
  float ice = smoothstep(0.80, 0.86, lat + 0.06 * fbm(p * 7.0, 2));
  col = mix(col, vec3(0.80, 0.86, 0.88), ice);

  float ndl = dot(N, L);
  float day = daylight(dot(p, L), 0.06);
  float diff = max(ndl, 0.0) * day;
  vec3 sun = vec3(1.0, 0.95, 0.88) * 1.7;
  vec3 c = col * sun * diff;
  // Glint on open water.
  if (!land && ice < 0.5) {
    vec3 H = normalize(L + V);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    c += sun * pow(max(dot(N, H), 0.0), 180.0) * 2.5 * day * (0.3 + fres);
  }
  // Cloud, drifting west, banded by latitude.
  vec3 q = p + vec3(0.0, 0.0, 0.0);
  float sw = uTime * 0.00004;
  q.xy = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * q.xy;
  float cl = fbm(q * 2.6 + vec3(fbm(q * 4.0, 2)), 5) + 0.15 * sin(p.z * 9.0);
  float cloud = smoothstep(0.18, 0.62, cl) * (1.0 - ice * 0.5);
  float cdiff = smoothstep(-0.05, 0.25, dot(p, L));
  c = mix(c, vec3(0.70, 0.72, 0.74) * sun * cdiff, cloud * 0.85);
  // The ring's shadow.
  c *= ringShadow(p, L, 0.75);
  // Night side: the coasts glow faintly (luminous plankton).
  float coast = exp(-abs(cont) * 35.0) * (1.0 - cloud);
  c += vec3(0.01, 0.07, 0.08) * coast * (1.0 - smoothstep(-0.1, 0.05, dot(p, L))) * 0.12;
  gl_FragColor = vec4(c, 1.0);
  ${FOOTER}
}
`;

const ROCK_FRAG = /* glsl */ `
${HEADER}
${BUMP}
float craterField(vec3 p, float scale, float depth) {
  vec2 w = worley(p * scale);
  float r = 0.18 + 0.22 * w.y;
  float d = w.x / r;
  if (d > 1.6) return 0.0;
  float bowl = (d * d - 1.0) * depth;
  float rim = exp(-pow((d - 1.0) * 4.0, 2.0)) * depth * 0.6;
  return d < 1.0 ? bowl + rim : rim;
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = vObj;
  vec3 V = normalize(uCam - p);
  vec3 L = uSun;
  float maria = smoothstep(0.05, -0.2, fbm(p * 1.6 + 2.0, 4));
  float h = craterField(p, 4.0, 0.010) + craterField(p, 11.0, 0.004) + craterField(p, 29.0, 0.0015) + fbm(p * 40.0, 3) * 0.0015;
  vec3 N = bump(p, p, h, 1.0);
  vec3 albedo = mix(vec3(0.42, 0.40, 0.37), vec3(0.16, 0.16, 0.17), maria * 0.85);
  albedo *= 0.85 + 0.3 * fbm(p * 9.0, 3);
  float ndl = max(dot(N, L), 0.0);
  // Lommel–Seeliger: airless regolith stays bright toward the limb.
  float nv = max(dot(N, V), 0.0);
  float ls = ndl / max(ndl + nv, 1e-3) * 2.0;
  vec3 c = albedo * vec3(1.0, 0.95, 0.88) * 1.8 * mix(ndl, ls, 0.6) * smoothstep(-0.02, 0.05, dot(p, L));
  gl_FragColor = vec4(c, 1.0);
  ${FOOTER}
}
`;

const GIANT_FRAG = /* glsl */ `
${HEADER}
${RING_DENSITY}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = vObj;
  vec3 V = normalize(uCam - p);
  vec3 L = uSun;
  float t = uTime * 0.00002;
  float warp = fbm(p * vec3(3.0, 3.0, 9.0) + vec3(t, 0.0, 0.0), 5);
  float lat = p.z + warp * 0.06;
  float b = sin(lat * 19.0) * 0.5 + 0.5;
  float b2 = sin(lat * 47.0 + 1.3) * 0.5 + 0.5;
  vec3 cream = vec3(0.86, 0.76, 0.58);
  vec3 rose = vec3(0.62, 0.36, 0.30);
  vec3 umber = vec3(0.32, 0.20, 0.13);
  vec3 col = mix(cream, rose, smoothstep(0.3, 0.8, b));
  col = mix(col, umber, smoothstep(0.75, 1.0, b2) * 0.5);
  // A great storm in the southern belt.
  vec3 sc = normalize(vec3(0.6, 0.55, -0.36));
  float sd = length((p - sc) * vec3(1.0, 1.0, 2.2));
  float swirl = fbm(p * 14.0 + vec3(sd * 6.0), 3);
  col = mix(col, vec3(0.72, 0.30, 0.18), smoothstep(0.16, 0.06, sd + swirl * 0.03));
  col *= 0.9 + 0.2 * fbm(p * vec3(8.0, 8.0, 30.0), 4);
  float ndl = dot(p, L);
  float mu = max(dot(p, V), 0.0);
  float limb = 0.55 + 0.45 * pow(mu, 0.35);
  vec3 c = col * vec3(1.0, 0.95, 0.88) * 1.6 * max(ndl, 0.0) * limb;
  c *= ringShadow(p, L, 0.85);
  gl_FragColor = vec4(c, 1.0);
  ${FOOTER}
}
`;

const STAR_FRAG = /* glsl */ `
${HEADER}
void main() {
  #include <logdepthbuf_fragment>
  vec3 V = normalize(uCam - vObj);
  float mu = max(dot(vObj, V), 0.0);
  float limb = 1.0 - 0.6 * (1.0 - pow(mu, 0.5));
  float gran = 0.92 + 0.08 * vnoise(vObj * 60.0 + uTime * 0.0005);
  vec3 c = vec3(1.0, 0.92, 0.78) * 40.0 * limb * gran;
  gl_FragColor = vec4(c, 1.0);
  ${FOOTER}
}
`;

// ---- atmosphere: single scattering, marched along the view ray ----

const ATMO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vObj;
void main() {
  vObj = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const ATMO_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vObj;
uniform vec3 uSun;
uniform vec3 uCam;      // object space, planet radii
uniform float uTop;     // atmosphere radius in planet radii
uniform float uScaleH;  // scale height in planet radii
uniform vec3 uBeta;     // Rayleigh coefficients per planet radius
uniform float uMie;
uniform float uGain;
vec2 sphere(vec3 o, vec3 d, float r) {
  float b = dot(o, d);
  float c = dot(o, o) - r * r;
  float h = b * b - c;
  if (h < 0.0) return vec2(1e9, -1e9);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 o = uCam;
  vec3 d = normalize(vObj - uCam);
  vec2 ta = sphere(o, d, uTop);
  vec2 tp = sphere(o, d, 1.0);
  float t0 = max(ta.x, 0.0);
  float t1 = ta.y;
  if (tp.x > 0.0) t1 = min(t1, tp.x);
  if (t1 <= t0) discard;
  const int N = 10;
  float ds = (t1 - t0) / float(N);
  vec3 sumR = vec3(0.0);
  float sumM = 0.0;
  float od = 0.0;
  for (int i = 0; i < N; i++) {
    vec3 x = o + d * (t0 + ds * (float(i) + 0.5));
    float r = length(x);
    float dens = exp(-(r - 1.0) / uScaleH);
    od += dens * ds;
    // Sunlight reaches the sample unless the planet is in the way: a soft terminator.
    float sunUp = dot(x / r, uSun);
    float lit = smoothstep(-0.18, 0.06, sunUp);
    vec3 T = exp(-(uBeta + uMie) * od * 1.0);
    sumR += dens * lit * T * ds;
    sumM += dens * lit * ds * T.g;
  }
  float mu = dot(d, uSun);
  float phR = 0.0596831 * (1.0 + mu * mu);
  float g = 0.76;
  float phM = 0.1193662 * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  vec3 c = (sumR * uBeta * phR + sumM * uMie * phM) * uGain;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---- rings ----

const RING_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vObj;
void main() {
  vObj = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const RING_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vObj;      // object space, planet radii, z = 0
uniform vec3 uSun;
uniform vec3 uCam;
uniform vec3 uTint;
uniform float uOpacity;
${NOISE}
${RING_DENSITY}
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vObj.xy);
  float dens = ringDensity(r);
  if (dens < 0.01) discard;
  // The planet's shadow: does the ray to the sun pass through the unit sphere?
  vec3 o = vObj;
  float b = dot(o, uSun);
  float c = dot(o, o) - 1.0;
  float shadow = (b < 0.0 && b * b - c > 0.0) ? 0.0 : 1.0;
  vec3 V = normalize(uCam - vObj);
  // Lit face or seen through: light diffuses through a thin ring; forward scattering glows when backlit.
  float sameSide = sign(uSun.z) * sign(V.z);
  float back = max(0.0, -dot(V, uSun));
  float lit = sameSide > 0.0 ? abs(uSun.z) * 0.8 + 0.2 : (1.0 - dens) * 0.6 + pow(back, 6.0) * 1.5;
  vec3 col = uTint * (0.8 + 0.4 * vnoise(vec3(r * 300.0, 1.0, 2.0)));
  vec3 cc = col * 1.5 * lit * shadow;
  gl_FragColor = vec4(cc, dens * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---- the star's glow, a camera-facing quad ----

const GLOW_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float s = length(modelMatrix[0].xyz);
  mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const GLOW_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vUv;
uniform float uGain;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vUv);
  if (r > 1.0) discard;
  float core = exp(-r * 14.0) * 2.2 + exp(-r * 5.0) * 0.12 + (1.0 - r) * (1.0 - r) * 0.015;
  float spikes = pow(max(abs(vUv.x), abs(vUv.y)) < 0.01 ? 1.0 : 0.0, 1.0) * (1.0 - r) * 0.0;
  vec3 c = vec3(1.0, 0.86, 0.62) * (core + spikes) * uGain;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export type BodyView = {
  index: number;
  /** Positioned (camera-relative, km) and rotated each frame; scaled to the body's radius. */
  group: THREE.Group;
  surface: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  atmosphere: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> | null;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial> | null;
  glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null;
  materials: THREE.ShaderMaterial[];
};

const uniformsBase = () => ({
  uSun: { value: new THREE.Vector3(1, 0, 0) },
  uCam: { value: new THREE.Vector3(0, 0, 5) },
  uRadius: { value: 1 },
  uTime: { value: 0 },
  uRing: { value: new THREE.Vector2(0, 0) },
  uRingSeed: { value: 0 },
});

/** Builds one body's meshes. `segments` scales with the quality setting. */
export function makeBodyView(body: Body, index: number, segments: number): BodyView {
  const group = new THREE.Group();
  group.name = body.name;
  const R = body.radius * KM;
  const kind = body.look.kind;
  const frag = kind === "ocean" ? OCEAN_FRAG : kind === "rock" ? ROCK_FRAG : kind === "giant" ? GIANT_FRAG : STAR_FRAG;
  const uniforms = uniformsBase();
  uniforms.uRadius.value = R;
  if (body.look.rings) {
    uniforms.uRing.value.set(body.look.rings[0] / body.radius, body.look.rings[1] / body.radius);
    uniforms.uRingSeed.value = index * 3.7;
  }
  const surfaceMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms });
  // A world the craft flies low over needs a fine mesh, or its horizon shows facets: 4× the segments for the
  // solid bodies (the shading is per pixel either way).
  const fine = kind === "ocean" || kind === "rock" ? 4 : 1;
  const surface = new THREE.Mesh(new THREE.SphereGeometry(1, segments * 2 * fine, segments * fine), surfaceMat);
  surface.scale.setScalar(R);
  group.add(surface);
  const materials = [surfaceMat];

  let atmosphere: BodyView["atmosphere"] = null;
  if (body.look.atmosphere) {
    const top = 1 + body.look.atmosphere / body.radius;
    const atmoMat = new THREE.ShaderMaterial({
      vertexShader: ATMO_VERT,
      fragmentShader: ATMO_FRAG,
      uniforms: {
        uSun: uniforms.uSun,
        uCam: uniforms.uCam,
        uTop: { value: top },
        uScaleH: { value: 8_500 / body.radius },
        // Rayleigh β at the surface, per planet radius: Earth's (5.8, 13.5, 33.1)·10⁻⁶ /m, nudged toward teal.
        uBeta: { value: new THREE.Vector3(5.0e-6, 11.0e-6, 28.0e-6).multiplyScalar(body.radius * 1.2) },
        uMie: { value: 4e-6 * body.radius },
        uGain: { value: 4.5 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    atmosphere = new THREE.Mesh(new THREE.SphereGeometry(top, segments * 2, segments), atmoMat);
    atmosphere.scale.setScalar(R);
    atmosphere.renderOrder = 2;
    group.add(atmosphere);
    materials.push(atmoMat);
  }

  let ring: BodyView["ring"] = null;
  if (body.look.rings) {
    const [ri, ro] = body.look.rings;
    const ringMat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: `${RING_FRAG}`,
      uniforms: {
        uSun: uniforms.uSun,
        uCam: uniforms.uCam,
        uRing: uniforms.uRing,
        uRingSeed: uniforms.uRingSeed,
        uTint: { value: kind === "giant" ? new THREE.Vector3(0.8, 0.7, 0.55) : new THREE.Vector3(0.5, 0.44, 0.42) },
        uOpacity: { value: kind === "giant" ? 0.9 : 0.32 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ring = new THREE.Mesh(new THREE.RingGeometry(ri / body.radius, ro / body.radius, segments * 4, 1), ringMat);
    ring.scale.setScalar(R);
    ring.renderOrder = 3;
    group.add(ring);
    materials.push(ringMat);
  }

  let glow: BodyView["glow"] = null;
  if (kind === "star") {
    const glowMat = new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
      uniforms: { uGain: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glowMat);
    glow.scale.setScalar(R * 10);
    glow.frustumCulled = false;
    glow.renderOrder = 1;
    group.add(glow);
    materials.push(glowMat);
  }
  return { index, group, surface, atmosphere, ring, glow, materials };
}

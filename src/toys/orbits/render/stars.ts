// The star field: a few thousand points on a sphere around the camera, so
// they sit at infinity. Brightness follows a power law (many faint, few
// bright), colour a rough blackbody ramp from red to blue-white, and about a
// third crowd toward one great circle, the galaxy's plane, over a faint glow
// band. Seeded, so it is the same sky every time.

import * as THREE from "three";

const STAR_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aMag;
attribute vec3 aColor;
uniform float uScale;
varying vec3 vColor;
varying float vBright;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float b = pow(2.512, -aMag);
  vBright = b;
  vColor = aColor;
  gl_PointSize = clamp(1.4 + 3.2 * sqrt(b), 1.0, 5.0) * uScale;
  #include <logdepthbuf_vertex>
}
`;

const STAR_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;
varying float vBright;
uniform float uGain;
void main() {
  #include <logdepthbuf_fragment>
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 4.0);
  gl_FragColor = vec4(vColor * a * (0.08 + vBright * 1.6) * uGain, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const BAND_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vDir;
uniform vec3 uPole;
uniform float uGain;
float h(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 d = normalize(vDir);
  float lat = dot(d, uPole);
  float band = exp(-lat * lat * 40.0);
  float n = n3(d * 6.0) * 0.6 + n3(d * 14.0) * 0.3 + n3(d * 33.0) * 0.1;
  float dust = smoothstep(0.35, 0.75, n3(d * 9.0 + 3.0)) * exp(-lat * lat * 400.0);
  vec3 c = vec3(0.55, 0.56, 0.68) * band * (0.4 + n) * (1.0 - dust * 0.8) * 0.018 * uGain;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const BAND_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

/** A small seeded generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Star colour from a temperature-like parameter in [0, 1] (cool red to hot blue-white). */
function starColour(x: number): [number, number, number] {
  const stops: [number, number, number][] = [
    [1.0, 0.62, 0.42],
    [1.0, 0.82, 0.62],
    [1.0, 0.95, 0.88],
    [0.86, 0.9, 1.0],
    [0.68, 0.78, 1.0],
  ];
  const f = Math.min(0.9999, Math.max(0, x)) * (stops.length - 1);
  const i = Math.floor(f);
  const t = f - i;
  return [0, 1, 2].map((k) => stops[i][k] + (stops[i + 1][k] - stops[i][k]) * t) as [number, number, number];
}

export function makeStarField(count: number, radius: number) {
  const random = rng(7);
  const pole = new THREE.Vector3(0.32, 0.18, 0.93).normalize();
  const pos = new Float32Array(count * 3);
  const mag = new Float32Array(count);
  const col = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    // Uniform on the sphere, a third of them pulled toward the galactic plane.
    const z = random() * 2 - 1;
    const phi = random() * Math.PI * 2;
    v.set(Math.sqrt(1 - z * z) * Math.cos(phi), Math.sqrt(1 - z * z) * Math.sin(phi), z);
    if (random() < 0.35) {
      const lat = v.dot(pole);
      v.addScaledVector(pole, -lat * 0.85).normalize();
    }
    v.multiplyScalar(radius);
    pos.set([v.x, v.y, v.z], i * 3);
    // Magnitudes from 0 to 7.5, weighted to the faint end (counts grow ~ 10^(0.45 m)).
    mag[i] = 7.5 * Math.pow(random(), 0.35);
    col.set(starColour(random() * 0.8 + (random() < 0.2 ? 0.2 : 0)), i * 3);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geom.setAttribute("aMag", new THREE.BufferAttribute(mag, 1));
  geom.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    uniforms: { uScale: { value: 1 }, uGain: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geom, mat);
  points.frustumCulled = false;
  points.renderOrder = -2;

  const bandMat = new THREE.ShaderMaterial({
    vertexShader: BAND_VERT,
    fragmentShader: BAND_FRAG,
    uniforms: { uPole: { value: pole }, uGain: { value: 1 } },
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
  });
  const band = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.02, 48, 24), bandMat);
  band.frustumCulled = false;
  band.renderOrder = -3;
  const group = new THREE.Group();
  group.add(band, points);
  return { group, materials: [mat, bandMat], setGain: (g: number) => {
    mat.uniforms.uGain.value = g;
    bandMat.uniforms.uGain.value = g;
  } };
}

// The craft, "Wren": a small tug, about 9 m long, built from a handful of
// primitives in its own body axes (+x the nose and thrust axis, +z the top).
// White hull and radiators, dark trim, foil on the thrust structure, and one
// band in the site's orange. Its engine plume is two additive cones whose
// length and brightness follow the throttle, flickering with noise; in vacuum
// a plume spreads wide, so the outer cone flares.

import * as THREE from "three";

const PLUME_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const PLUME_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
uniform float uThrottle;
uniform float uTime;
uniform vec3 uHot;
uniform vec3 uCool;
uniform float uGain;
float h1(float x) { return fract(sin(x * 91.7) * 43758.5); }
void main() {
  #include <logdepthbuf_fragment>
  float along = vUv.y;                     // 0 at the nozzle, 1 at the tail
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
  float flick = 0.85 + 0.15 * h1(floor(uTime * 40.0) + along * 7.0);
  float shock = 0.75 + 0.25 * sin(along * 38.0 - uTime * 60.0);
  float fall = exp(-along * 3.2);
  vec3 c = mix(uHot, uCool, smoothstep(0.0, 0.6, along)) * fall * edge * flick * mix(1.0, shock, 0.5);
  gl_FragColor = vec4(c * uThrottle * uGain, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export type CraftView = {
  group: THREE.Group;
  setThrottle: (throttle: number, time: number) => void;
  dispose: () => void;
};

export function makeCraft(): CraftView {
  const group = new THREE.Group();
  group.name = "Wren";
  const model = new THREE.Group();
  group.add(model);
  const geoms: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const mat = (m: THREE.Material) => (mats.push(m), m);
  const geo = <T extends THREE.BufferGeometry>(g: T) => (geoms.push(g), g);

  const white = mat(new THREE.MeshStandardMaterial({ color: 0xe6e9eb, roughness: 0.62, metalness: 0.05 }));
  const ink = mat(new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.45, metalness: 0.35 }));
  const foil = mat(new THREE.MeshStandardMaterial({ color: 0xb98a34, roughness: 0.32, metalness: 0.95 }));
  const bellMat = mat(new THREE.MeshStandardMaterial({ color: 0x2b2826, roughness: 0.28, metalness: 0.85, side: THREE.DoubleSide }));
  const glass = mat(new THREE.MeshStandardMaterial({ color: 0x0c1418, roughness: 0.08, metalness: 0.6 }));
  const accent = mat(new THREE.MeshStandardMaterial({ color: 0xff3f0f, roughness: 0.5, metalness: 0.0, emissive: 0x2a0800 }));

  /** A cylinder along +x from x0 to x1. */
  const along = (r0: number, r1: number, x0: number, x1: number, seg: number, m: THREE.Material, open = false) => {
    const g = geo(new THREE.CylinderGeometry(r1, r0, x1 - x0, seg, 1, open));
    g.rotateZ(-Math.PI / 2);
    g.translate((x0 + x1) / 2, 0, 0);
    const mesh = new THREE.Mesh(g, m);
    model.add(mesh);
    return mesh;
  };

  // Hull: a hexagonal prism, flat side up.
  const hull = along(1.1, 1.1, -1.8, 2.0, 6, white);
  hull.rotation.x = Math.PI / 6;
  along(1.13, 1.13, 0.9, 1.15, 6, accent).rotation.x = Math.PI / 6;
  along(1.12, 1.12, -1.85, -1.55, 6, ink).rotation.x = Math.PI / 6;
  // Nose taper and the sensor dome.
  along(1.1, 0.62, 2.0, 3.0, 6, white).rotation.x = Math.PI / 6;
  const dome = new THREE.Mesh(geo(new THREE.SphereGeometry(0.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2)), glass);
  dome.rotation.z = -Math.PI / 2;
  dome.position.x = 3.0;
  model.add(dome);
  // Thrust structure in foil, then the bell.
  along(0.62, 1.0, -2.9, -1.8, 12, foil);
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    profile.push(new THREE.Vector2(0.26 + 0.56 * Math.pow(t, 0.7), -t * 1.7));
  }
  const bell = new THREE.Mesh(geo(new THREE.LatheGeometry(profile, 28)), bellMat);
  bell.rotation.z = -Math.PI / 2;
  bell.position.x = -2.9;
  model.add(bell);
  // Radiators: two panels, canted, with dark ribs.
  for (const side of [1, -1]) {
    const arm = new THREE.Group();
    arm.position.set(-0.4, side * 1.0, 0);
    arm.rotation.x = side * 0.32;
    const panel = new THREE.Mesh(geo(new THREE.BoxGeometry(3.4, 2.6, 0.05)), white);
    panel.position.y = side * 1.4;
    arm.add(panel);
    for (let k = -2; k <= 2; k++) {
      const rib = new THREE.Mesh(geo(new THREE.BoxGeometry(0.05, 2.5, 0.07)), ink);
      rib.position.set(k * 0.68, side * 1.4, 0);
      arm.add(rib);
    }
    const strut = new THREE.Mesh(geo(new THREE.BoxGeometry(0.3, 0.3, 0.1)), ink);
    arm.add(strut);
    model.add(arm);
  }
  // Attitude thruster blocks, four around the nose.
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const quad = new THREE.Mesh(geo(new THREE.BoxGeometry(0.4, 0.3, 0.3)), ink);
    quad.position.set(1.6, Math.cos(a) * 1.12, Math.sin(a) * 1.12);
    model.add(quad);
  }
  // A dish on a mast, on top.
  const mast = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6)), ink);
  mast.position.set(-0.8, 0, 1.45);
  mast.rotation.x = Math.PI / 2;
  model.add(mast);
  const dish = new THREE.Mesh(geo(new THREE.SphereGeometry(0.55, 18, 8, 0, Math.PI * 2, 0, 0.9)), white);
  dish.position.set(-0.8, 0, 1.95);
  dish.rotation.x = -Math.PI / 2;
  model.add(dish);

  // The plume: a bright core and a wide, faint flare, along −x from the bell's mouth.
  const plumeMats: THREE.ShaderMaterial[] = [];
  const plume = (r0: number, r1: number, len: number, hot: THREE.Color, cool: THREE.Color, gain: number) => {
    const g = geo(new THREE.CylinderGeometry(r1, r0, len, 24, 1, true));
    g.rotateZ(Math.PI / 2);
    g.translate(-len / 2, 0, 0);
    const m = new THREE.ShaderMaterial({
      vertexShader: PLUME_VERT,
      fragmentShader: PLUME_FRAG,
      uniforms: {
        uThrottle: { value: 0 },
        uTime: { value: 0 },
        uHot: { value: hot },
        uCool: { value: cool },
        uGain: { value: gain },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mats.push(m);
    plumeMats.push(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.x = -4.55;
    mesh.frustumCulled = false;
    model.add(mesh);
    return mesh;
  };
  const core = plume(0.62, 0.3, 3.2, new THREE.Color(1.6, 1.9, 2.6), new THREE.Color(0.3, 0.45, 1.2), 0.9);
  const flare = plume(0.75, 3.6, 11, new THREE.Color(0.55, 0.42, 0.38), new THREE.Color(0.18, 0.06, 0.03), 0.22);

  group.scale.setScalar(0.001); // metres to km
  return {
    group,
    setThrottle(throttle, time) {
      core.visible = flare.visible = throttle > 0.001;
      for (const m of plumeMats) {
        m.uniforms.uThrottle.value = Math.sqrt(throttle);
        m.uniforms.uTime.value = time;
      }
      const s = 0.4 + 0.6 * throttle;
      core.scale.set(s, 1, 1);
      flare.scale.set(0.5 + 0.5 * throttle, 1, 1);
    },
    dispose() {
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

// The stage: renderer, camera, sky, fog and lights. A low sun casts the only
// shadows, from a shadow camera that follows the creature (a tight box keeps
// them sharp); a hemisphere light stands in for the sky's fill; the creature's
// lamp is a point light without shadows. The sky is a dome with a gradient
// shader, warm toward the sun. Quality sets the pixel ratio and the shadow
// map's size and softness.

import * as THREE from "three";
import { LIGHT, SKY } from "./palette";

export type Quality = "low" | "medium" | "high";

export const QUALITY: Record<Quality, { pixelRatio: number; shadowSize: number; shadowRadius: number }> = {
  low: { pixelRatio: 0.85, shadowSize: 1024, shadowRadius: 2 },
  medium: { pixelRatio: 1.25, shadowSize: 1536, shadowRadius: 3 },
  high: { pixelRatio: 2, shadowSize: 2048, shadowRadius: 4 },
};

/** Where the sun is: low in the west-south-west, 9° above the horizon. */
export const SUN_DIR = new THREE.Vector3(Math.cos(0.07) * Math.cos(2.6), Math.sin(0.07), Math.cos(0.07) * Math.sin(2.6)).normalize();

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

// The gradient runs from the horizon's warm haze to the zenith, warmer toward
// the sun; a soft glow and a small disc mark the sun itself.
const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uUpper;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uFog;
uniform vec3 uSun;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  float toSun = max(dot(d, uSun), 0.0);
  vec3 c = mix(uHorizon, uUpper, smoothstep(0.0, 0.28, h));
  c = mix(c, uZenith, smoothstep(0.25, 0.9, h));
  // Warmer and brighter toward the sun, along the horizon.
  c += uGlow * (pow(toSun, 6.0) * 0.55 + pow(toSun, 60.0) * 0.9) * (1.0 - smoothstep(0.0, 0.5, h));
  c += uGlow * smoothstep(0.9993, 0.9997, toSun) * 2.5;
  // Below the horizon: the haze the ground fades into.
  c = mix(c, uFog, smoothstep(0.02, -0.08, h));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createStage(canvas: HTMLCanvasElement, quality: Quality, antialias: boolean) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias,
    alpha: false,
    powerPreference: "high-performance",
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(SKY.fog, 0.034);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);

  // Sky dome: drawn at the far plane (xyww), behind everything.
  const skyMaterial = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms: {
      uZenith: { value: new THREE.Color(SKY.zenith) },
      uUpper: { value: new THREE.Color(SKY.upper) },
      uHorizon: { value: new THREE.Color(SKY.horizon) },
      uGlow: { value: new THREE.Color(SKY.sunGlow) },
      uFog: { value: new THREE.Color(SKY.fog) },
      uSun: { value: SUN_DIR.clone() },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMaterial);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(LIGHT.hemiSky, LIGHT.hemiGround, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(LIGHT.sun, 3.0);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  const sc = sun.shadow.camera;
  sc.left = -6;
  sc.right = 6;
  sc.top = 6;
  sc.bottom = -6;
  sc.near = 0.5;
  sc.far = 40;
  scene.add(sun, sun.target);

  const setQuality = (q: Quality) => {
    const spec = QUALITY[q];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, spec.pixelRatio));
    if (sun.shadow.mapSize.x !== spec.shadowSize) {
      sun.shadow.mapSize.set(spec.shadowSize, spec.shadowSize);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.shadow.radius = spec.shadowRadius;
  };
  setQuality(quality);

  /** Keeps the sun's shadow box centred on a point (the creature), snapped to texels so shadows do not crawl. */
  const followSun = (focus: THREE.Vector3) => {
    const texel = (sc.right - sc.left) / sun.shadow.mapSize.x;
    const f = focus.clone();
    // Snap in the light's own frame.
    const lightRot = new THREE.Matrix4().lookAt(SUN_DIR, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    const inv = lightRot.clone().invert();
    f.applyMatrix4(inv);
    f.x = Math.round(f.x / texel) * texel;
    f.y = Math.round(f.y / texel) * texel;
    f.applyMatrix4(lightRot);
    sun.target.position.copy(f);
    sun.position.copy(f).addScaledVector(SUN_DIR, 20);
    sun.target.updateMatrixWorld();
  };

  const resize = (width: number, height: number) => {
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  };

  return {
    renderer,
    scene,
    camera,
    sun,
    hemi,
    setQuality,
    followSun,
    resize,
    dispose() {
      sky.geometry.dispose();
      skyMaterial.dispose();
      sun.shadow.map?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export type Stage = ReturnType<typeof createStage>;

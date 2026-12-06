// The studio: renderer, camera, light and backdrop. A cold paper-white
// cyclorama (a floor that curves up into a wall, so there is no horizon line),
// one key light, a spot high on the left whose pool falls off across the
// backdrop, that casts the shadows (filtered shadow maps, so the cloth shadows
// itself and the floor), a sky-and-ground fill, a cool rim light from behind,
// and a studio environment for reflections and the fabric's sheen.
// Tone-mapped with Khronos's neutral curve, which keeps the fabric's colours.

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { SceneInfo } from "../sim/scenes";

export type Quality = "low" | "medium" | "high";

export const QUALITY: Record<Quality, { res: number; substeps: number; pixelRatio: number; shadow: number; msaa: boolean }> = {
  low: { res: 28, substeps: 8, pixelRatio: 1.5, shadow: 1024, msaa: true },
  medium: { res: 40, substeps: 10, pixelRatio: 1.5, shadow: 2048, msaa: true },
  high: { res: 40, substeps: 14, pixelRatio: 2, shadow: 2048, msaa: true },
};

/** The paper behind the scene, and the fog it fades into at the edges. */
const PAPER = new THREE.Color("#e9edef");

function cyclorama(): THREE.BufferGeometry {
  // Profile in (z, y): floor from the front to z = −1.6, a quarter circle of
  // radius 2.2 up into a wall, the wall up to y = 9.
  const profile: [number, number][] = [];
  for (let z = 9; z > -1.6; z -= 0.5) profile.push([z, 0]);
  const R = 2.2;
  for (let k = 0; k <= 24; k++) {
    const a = (k / 24) * (Math.PI / 2);
    profile.push([-1.6 - Math.sin(a) * R, R - Math.cos(a) * R]);
  }
  for (let y = R + 0.5; y <= 9; y += 0.5) profile.push([-1.6 - R, y]);
  const xs = 24;
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < profile.length; i++) {
    for (let k = 0; k <= xs; k++) {
      const x = -12 + (24 * k) / xs;
      positions.push(x, profile[i][1], profile[i][0]);
    }
  }
  for (let i = 0; i < profile.length - 1; i++) {
    for (let k = 0; k < xs; k++) {
      const a = i * (xs + 1) + k;
      const b = a + xs + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export type Stage = ReturnType<typeof createStage>;

export function createStage(canvas: HTMLCanvasElement, quality: Quality) {
  const q = QUALITY[quality];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.msaa, powerPreference: "high-performance", alpha: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = PAPER.clone();
  scene.fog = new THREE.Fog(PAPER.clone(), 9, 22);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.42;

  // The key: a spot with a wide soft edge, so its pool of light falls off
  // across the backdrop the way a studio light does.
  const key = new THREE.SpotLight("#fff1e0", 95, 0, 0.62, 0.85, 2);
  key.position.set(-2.6, 5.4, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(q.shadow, q.shadow);
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 16;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.01;
  key.shadow.radius = 6;
  key.target.position.set(0.1, 0.9, -0.4);
  scene.add(key, key.target);

  const fill = new THREE.HemisphereLight("#eef3f8", "#bfb7ab", 0.7);
  scene.add(fill);
  // A cool light from behind on the right, for an edge on the folds.
  const rim = new THREE.DirectionalLight("#dbe7f6", 0.9);
  rim.position.set(3.2, 2.6, -2.8);
  scene.add(rim);

  const backdrop = new THREE.Mesh(cyclorama(), new THREE.MeshStandardMaterial({ color: "#d9dee2", roughness: 0.96, metalness: 0 }));
  backdrop.receiveShadow = true;
  scene.add(backdrop);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 40);
  let info: SceneInfo | null = null;
  let yaw = 0;

  /** Frames the scene's camera for this aspect: a narrow screen widens the view to keep the scene in. */
  const frame = () => {
    if (!info) return;
    const { position, target, fov } = info.camera;
    const aspect = camera.aspect;
    const minAspect = 0.9;
    camera.fov = aspect >= minAspect ? fov : (2 * Math.atan((Math.tan((fov * Math.PI) / 360) * minAspect) / aspect) * 180) / Math.PI;
    camera.fov = Math.min(camera.fov, 72);
    const t = new THREE.Vector3(...target);
    const offset = new THREE.Vector3(...position).sub(t);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    camera.position.copy(t).add(offset);
    camera.lookAt(t);
    camera.updateProjectionMatrix();
  };

  return {
    renderer,
    scene,
    camera,
    key,
    setScene(next: SceneInfo) {
      info = next;
      frame();
    },
    /** Turns the view about the scene's vertical axis, radians. */
    setYaw(value: number) {
      yaw = value;
      frame();
    },
    get yaw() {
      return yaw;
    },
    setShadows(on: boolean) {
      key.castShadow = on;
    },
    resize(width: number, height: number, pixelRatio: number) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      frame();
    },
    dispose() {
      backdrop.geometry.dispose();
      (backdrop.material as THREE.Material).dispose();
      env.dispose();
      pmrem.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

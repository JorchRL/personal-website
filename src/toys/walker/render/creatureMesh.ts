// The creature's look, built from simple procedural pieces and posed every
// frame from the simulation: a soot-dark pod of a body (a lathe, flattened)
// with a ridge of bone plates, a small head with two dim eyes that turns ahead
// of the body, legs of tapered segments with pale knuckles and bone-white
// tarsi, two whip antennae, and a tail that arches over the back carrying a
// lamp: a warm light that swings with the gait and lights the heather.
// Segments of a kind share one instanced mesh, so the whole creature is about
// a dozen draw calls.

import * as THREE from "three";
import type { Walker } from "../core/walker";
import { CREATURE, LIGHT } from "./palette";

/** Many tapered cylinders, each placed between two points. */
class Segments {
  mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();
  private static UP = new THREE.Vector3(0, 1, 0);

  constructor(count: number, top: number, bottom: number, material: THREE.Material, radial = 8) {
    // A unit-high cylinder from y = 0 (bottom radius) to y = 1 (top radius).
    const g = new THREE.CylinderGeometry(top, bottom, 1, radial, 1, false);
    g.translate(0, 0.5, 0);
    this.mesh = new THREE.InstancedMesh(g, material, count);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  set(i: number, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, radius: number) {
    this.d.set(b.x - a.x, b.y - a.y, b.z - a.z);
    const len = this.d.length();
    this.q.setFromUnitVectors(Segments.UP, len > 1e-6 ? this.d.divideScalar(len) : Segments.UP);
    this.s.set(radius, Math.max(len, 1e-4), radius);
    this.p.set(a.x, a.y, a.z);
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
  }

  commit(count: number) {
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Many spheres. */
class Knobs {
  mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  constructor(count: number, material: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), material, count);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }
  set(i: number, at: { x: number; y: number; z: number }, r: number) {
    this.p.set(at.x, at.y, at.z);
    this.s.set(r, r, r);
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
  }
  commit(count: number) {
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The body: a pod turned on its side, wider than tall, blunt in front, tapering behind. */
function bodyGeometry() {
  const pts: THREE.Vector2[] = [];
  for (let k = 0; k <= 24; k++) {
    const t = k / 24; // 0 at the rear, 1 at the front
    const r = 0.17 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.75) * (1 - 0.25 * t);
    pts.push(new THREE.Vector2(Math.max(r, 0.001), -0.36 + t * 0.66));
  }
  const g = new THREE.LatheGeometry(pts, 28);
  // Lathe axis is y: turn it to run along x (front +x), then flatten.
  g.rotateZ(-Math.PI / 2);
  g.scale(1, 0.62, 1);
  g.computeVertexNormals();
  return g;
}

function glowTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,214,150,1)");
    g.addColorStop(0.25, "rgba(255,170,80,0.45)");
    g.addColorStop(1, "rgba(255,140,60,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MAX_LEGS = 8;

export function buildCreature() {
  const group = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: CREATURE.shell, roughness: 0.34, metalness: 0.15 });
  const limb = new THREE.MeshStandardMaterial({ color: CREATURE.limb, roughness: 0.55, metalness: 0.05 });
  const bone = new THREE.MeshStandardMaterial({ color: CREATURE.bone, roughness: 0.62, metalness: 0 });
  const eye = new THREE.MeshBasicMaterial({ color: CREATURE.eye });
  const lampMat = new THREE.MeshBasicMaterial({ color: CREATURE.lamp, toneMapped: false });
  lampMat.color.multiplyScalar(2.2);

  // Body and its ridge of plates, in one group posed as the body.
  const body = new THREE.Group();
  const pod = new THREE.Mesh(bodyGeometry(), shell);
  pod.castShadow = true;
  body.add(pod);
  const plateGeometry = new THREE.SphereGeometry(1, 14, 8);
  for (let k = 0; k < 6; k++) {
    const plate = new THREE.Mesh(plateGeometry, bone);
    const x = 0.2 - k * 0.095;
    const s = 0.05 - k * 0.004;
    plate.position.set(x, 0.085 - Math.abs(x + 0.03) * 0.12, 0);
    plate.scale.set(s * 1.1, s * 0.32, s * 1.5);
    plate.castShadow = true;
    body.add(plate);
  }
  // Belly: a paler, flatter underside.
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), limb);
  belly.scale.set(0.27, 0.05, 0.12);
  belly.position.set(-0.03, -0.055, 0);
  body.add(belly);
  group.add(body);

  // Head, turned by the head's own yaw.
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), shell);
  skull.scale.set(0.085, 0.06, 0.075);
  skull.castShadow = true;
  head.add(skull);
  for (const side of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), eye);
    e.position.set(0.06, 0.022, side * 0.035);
    head.add(e);
  }
  group.add(head);

  const coxa = new Segments(MAX_LEGS, 0.03, 0.036, limb);
  const femur = new Segments(MAX_LEGS, 0.02, 0.03, limb);
  const tibia = new Segments(MAX_LEGS, 0.012, 0.02, limb);
  const tarsus = new Segments(MAX_LEGS, 0.003, 0.011, bone, 6);
  const knuckles = new Knobs(MAX_LEGS * 3, bone);
  const tail = new Segments(12, 0.7, 1, shell);
  const vertebrae = new Knobs(12, bone);
  const antenna = new Segments(12, 0.5, 1, limb, 5);
  for (const s of [coxa, femur, tibia, tarsus, tail, antenna]) group.add(s.mesh);
  group.add(knuckles.mesh, vertebrae.mesh);

  // The lamp: a bright bulb, a glow, and a point light.
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 10), lampMat);
  const glowTex = glowTexture();
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  );
  glow.scale.set(0.7, 0.7, 1);
  const light = new THREE.PointLight(LIGHT.lamp, 2.2, 5, 1.6);
  group.add(lamp, glow, light);

  const meshes = [pod, belly, skull, ...body.children, ...head.children, coxa.mesh, femur.mesh, tibia.mesh, tarsus.mesh, knuckles.mesh, tail.mesh, vertebrae.mesh, antenna.mesh, lamp, glow];

  const tmpM = new THREE.Matrix4();
  const update = (w: Walker, time: number) => {
    const b = w.body;
    const B = b.basis;
    // The body's frame: x forward, y up, z right, as the simulation's basis.
    tmpM.makeBasis(
      new THREE.Vector3(B.fwd.x, B.fwd.y, B.fwd.z),
      new THREE.Vector3(B.up.x, B.up.y, B.up.z),
      new THREE.Vector3(B.right.x, B.right.y, B.right.z),
    );
    const origin = new THREE.Vector3(b.pos.x + B.right.x * b.sway, b.pos.y + B.right.y * b.sway, b.pos.z + B.right.z * b.sway);
    body.position.copy(origin);
    body.quaternion.setFromRotationMatrix(tmpM);
    // Breathing: a slow swell of the pod.
    const breath = 1 + 0.025 * Math.sin(time * 1.4);
    body.scale.set(1, breath, 1 + 0.5 * (breath - 1));

    const hb = w.headBasis();
    tmpM.makeBasis(
      new THREE.Vector3(hb.fwd.x, hb.fwd.y, hb.fwd.z),
      new THREE.Vector3(hb.up.x, hb.up.y, hb.up.z),
      new THREE.Vector3(hb.right.x, hb.right.y, hb.right.z),
    );
    head.position.set(w.antennaeOrigin.x, w.antennaeOrigin.y, w.antennaeOrigin.z);
    head.quaternion.setFromRotationMatrix(tmpM);

    const n = w.feet.length;
    for (let i = 0; i < n; i++) {
      const [mount, hip, knee, ankle, tip] = w.feet[i].pose.joints;
      coxa.set(i, mount, hip, 1);
      femur.set(i, hip, knee, 1);
      tibia.set(i, knee, ankle, 1);
      tarsus.set(i, ankle, tip, 1);
      knuckles.set(i * 3, hip, 0.034);
      knuckles.set(i * 3 + 1, knee, 0.03);
      knuckles.set(i * 3 + 2, ankle, 0.02);
    }
    for (const s of [coxa, femur, tibia, tarsus]) s.commit(n);
    knuckles.commit(n * 3);

    const tp = w.tail.points;
    for (let k = 0; k < tp.length - 1; k++) {
      const r = 0.026 * (1 - k / tp.length) + 0.007;
      tail.set(k, tp[k], tp[k + 1], r);
      vertebrae.set(k, tp[k + 1], r * 1.25);
    }
    tail.commit(tp.length - 1);
    vertebrae.commit(tp.length - 1);

    let a = 0;
    for (const chain of w.antennae) {
      const p = chain.points;
      for (let k = 0; k < p.length - 1; k++) antenna.set(a++, p[k], p[k + 1], 0.008 * (1 - k / p.length) + 0.002);
    }
    antenna.commit(a);

    // The lamp hangs a little below the tail's tip, and breathes.
    const end = tp[tp.length - 1];
    const pulse = 0.85 + 0.15 * Math.sin(time * 1.4 + 0.6);
    lamp.position.set(end.x, end.y - 0.05, end.z);
    glow.position.copy(lamp.position);
    glow.scale.setScalar(0.62 + 0.1 * pulse);
    light.position.copy(lamp.position);
    light.intensity = 2.4 * pulse;
  };

  /** Shows only the overlays' skeleton (the meshes hidden). */
  const setVisible = (on: boolean) => {
    for (const m of meshes) m.visible = on;
    light.visible = true;
  };

  const dispose = () => {
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    for (const m of [shell, limb, bone, eye, lampMat, glow.material]) m.dispose();
    glowTex.dispose();
    light.dispose();
  };

  return { group, update, setVisible, dispose, body };
}

export type CreatureMesh = ReturnType<typeof buildCreature>;

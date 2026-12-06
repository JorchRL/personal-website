// What the renderer draws of the simulation: the bodies as one mesh whose
// vertices move every frame (positions between the worker's last two steps,
// normals recomputed from them, so shading stays smooth as the cloth folds),
// the shapes the bodies collide with, thrown balls, and the pins.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Shape } from "../sim/colliders";
import type { Topology } from "../sim/protocol";
import type { Materials } from "./fabric";

export class BodyMesh {
  readonly mesh: THREE.Mesh;
  private geometry = new THREE.BufferGeometry();
  private capacity = 0;
  private count = 0;
  private normals: Float32Array = new Float32Array(0);

  constructor(private materials: Materials) {
    this.mesh = new THREE.Mesh(this.geometry, []);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** New triangles (a new scene, a tear, a cut). */
  setTopology(top: Topology, plain: boolean) {
    const n = top.particles;
    if (n > this.capacity) {
      this.capacity = Math.ceil(n * 1.25);
      const attr = (k: number) => new THREE.BufferAttribute(new Float32Array(this.capacity * k), k).setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute("position", attr(3));
      this.geometry.setAttribute("normal", attr(3));
      this.geometry.setAttribute("uv", attr(2));
      this.normals = this.geometry.getAttribute("normal").array as Float32Array;
    }
    this.count = n;
    const uv = this.geometry.getAttribute("uv") as THREE.BufferAttribute;
    (uv.array as Float32Array).set(top.uv);
    uv.needsUpdate = true;
    this.geometry.setIndex(new THREE.BufferAttribute(top.indices, 1));
    this.geometry.clearGroups();
    const mats: THREE.Material[] = [];
    top.groups.forEach((g, i) => {
      this.geometry.addGroup(g.start, g.count, i);
      mats.push(plain && g.kind === "cloth" ? this.materials.plain : this.materials.get(g.look));
    });
    this.mesh.material = mats;
    this.groups = top.groups;
  }

  private groups: Topology["groups"] = [];

  /** Swaps the cloth to the strain view's flat material and back. */
  setPlain(plain: boolean) {
    this.mesh.material = this.groups.map((g) => (plain && g.kind === "cloth" ? this.materials.plain : this.materials.get(g.look)));
  }

  /** Writes positions (interpolated by the caller) and recomputes smooth normals. */
  update(positions: Float32Array) {
    const pos = this.geometry.getAttribute("position") as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    p.set(positions.subarray(0, this.count * 3));
    pos.needsUpdate = true;
    // Area-weighted vertex normals: each triangle adds its unnormalised normal to its corners.
    const nrm = this.normals;
    nrm.fill(0, 0, this.count * 3);
    const index = this.geometry.getIndex();
    if (!index) return;
    const ix = index.array as Uint32Array;
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz;
      nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz;
      nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
    }
    for (let i = 0; i < this.count * 3; i += 3) {
      const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
      nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l;
    }
    this.geometry.getAttribute("normal").needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
  }
}

/** The shapes the bodies collide with, drawn as matte clay; their wireframes for the collision view. */
export class ShapeMeshes {
  readonly group = new THREE.Group();
  readonly wire = new THREE.Group();
  private clay = new THREE.MeshStandardMaterial({ color: "#c7ccd0", roughness: 0.62, metalness: 0 });
  private rod = new THREE.MeshStandardMaterial({ color: "#2a2d33", roughness: 0.4, metalness: 0.2 });
  private wireMat = new THREE.LineBasicMaterial({ color: "#ff3f0f", transparent: true, opacity: 0.85, depthTest: false });

  set(shapes: Shape[]) {
    this.clear();
    for (const s of shapes) {
      let geometry: THREE.BufferGeometry | null = null;
      const object = new THREE.Object3D();
      let thin = false;
      if (s.kind === "sphere") {
        geometry = new THREE.SphereGeometry(s.r, 64, 40);
        object.position.set(...s.c);
      } else if (s.kind === "capsule") {
        const a = new THREE.Vector3(...s.a);
        const b = new THREE.Vector3(...s.b);
        geometry = new THREE.CapsuleGeometry(s.r, a.distanceTo(b), 12, 32);
        object.position.copy(a).add(b).multiplyScalar(0.5);
        object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        thin = s.r < 0.04;
      } else if (s.kind === "box") {
        geometry = new RoundedBoxGeometry(s.h[0] * 2, s.h[1] * 2, s.h[2] * 2, 4, s.round);
        object.position.set(...s.c);
        object.rotation.y = s.yaw;
      }
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, thin ? this.rod : this.clay);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.copy(object.position);
      mesh.quaternion.copy(object.quaternion);
      this.group.add(mesh);
      const lines = new THREE.LineSegments(new THREE.WireframeGeometry(geometry), this.wireMat);
      lines.position.copy(object.position);
      lines.quaternion.copy(object.quaternion);
      lines.renderOrder = 2;
      this.wire.add(lines);
    }
  }

  private clear() {
    for (const g of [this.group, this.wire]) {
      for (const child of [...g.children]) {
        (child as THREE.Mesh).geometry.dispose();
        g.remove(child);
      }
    }
  }

  dispose() {
    this.clear();
    this.clay.dispose();
    this.rod.dispose();
    this.wireMat.dispose();
  }
}

const MAX_BALLS = 8;
const MAX_PINS = 512;

/** Thrown balls and pins, as instanced spheres. */
export class Markers {
  readonly balls: THREE.InstancedMesh;
  readonly pins: THREE.InstancedMesh;
  private m = new THREE.Matrix4();

  constructor() {
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 40, 24), new THREE.MeshPhysicalMaterial({ color: "#1d2026", roughness: 0.45, clearcoat: 0.5 }), MAX_BALLS);
    this.balls.castShadow = true;
    this.balls.receiveShadow = true;
    this.balls.count = 0;
    this.balls.frustumCulled = false;
    // A pin is a ring: an ink torus around the cloth's edge (accent while the Pin tool is out).
    this.pins = new THREE.InstancedMesh(new THREE.TorusGeometry(0.016, 0.0045, 8, 20).rotateY(Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#1d2026", roughness: 0.35, metalness: 0.6 }), MAX_PINS);
    this.pins.count = 0;
    this.pins.castShadow = true;
    this.pins.frustumCulled = false;
  }

  /** Balls: x, y, z, r each, between two states. */
  setBalls(prev: Float32Array, curr: Float32Array, alpha: number) {
    const n = Math.min(curr.length / 4, MAX_BALLS);
    for (let i = 0; i < n; i++) {
      const k = i * 4;
      const same = prev.length === curr.length;
      const at = (j: number) => (same ? prev[k + j] + (curr[k + j] - prev[k + j]) * alpha : curr[k + j]);
      this.m.makeScale(curr[k + 3], curr[k + 3], curr[k + 3]).setPosition(at(0), at(1), at(2));
      this.balls.setMatrixAt(i, this.m);
    }
    this.balls.count = n;
    this.balls.instanceMatrix.needsUpdate = true;
  }

  setPins(pins: Uint32Array, positions: Float32Array, highlight: boolean) {
    const n = Math.min(pins.length, MAX_PINS);
    for (let i = 0; i < n; i++) {
      const k = pins[i] * 3;
      this.m.makeTranslation(positions[k], positions[k + 1], positions[k + 2]);
      this.pins.setMatrixAt(i, this.m);
    }
    this.pins.count = n;
    this.pins.instanceMatrix.needsUpdate = true;
    (this.pins.material as THREE.MeshStandardMaterial).color.set(highlight ? "#ff3f0f" : "#1d2026");
  }

  dispose() {
    for (const m of [this.balls, this.pins]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}

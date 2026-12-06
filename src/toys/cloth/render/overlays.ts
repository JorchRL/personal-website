// The views over the scene: the strain view (every cloth edge as a line,
// coloured by how far it is stretched: grey-blue compressed, ink at rest,
// orange toward the tearing strain, red past it) and the grab's tether (a
// line from the held point to where the pointer pulls it).

import * as THREE from "three";
import type { Topology } from "../sim/protocol";

const COMPRESSED = new THREE.Color("#7f93ad");
const REST = new THREE.Color("#30343b");
const STRETCHED = new THREE.Color("#ff3f0f");
const TORN = new THREE.Color("#c00010");

/** The colour for a strain s, given the strain at which the cloth tears. */
export function strainColour(s: number, tear: number, out: THREE.Color): THREE.Color {
  if (s < 0) return out.copy(REST).lerp(COMPRESSED, Math.min(1, -s / 0.08));
  const t = s / Math.max(tear, 1e-3);
  if (t < 1) return out.copy(REST).lerp(STRETCHED, Math.min(1, Math.pow(t, 0.6)));
  return out.copy(STRETCHED).lerp(TORN, Math.min(1, (t - 1) * 4));
}

export class StrainLines {
  readonly lines: THREE.LineSegments;
  private geometry = new THREE.BufferGeometry();
  private edges: Uint32Array = new Uint32Array(0);
  private rest: Float32Array = new Float32Array(0);
  private colour = new THREE.Color();

  constructor() {
    this.lines = new THREE.LineSegments(this.geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
  }

  setTopology(top: Topology) {
    this.edges = top.edges;
    this.rest = top.rest;
    const n = top.edges.length;
    this.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  }

  update(positions: Float32Array, tear: number) {
    if (!this.lines.visible) return;
    const pos = this.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = this.geometry.getAttribute("color") as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const c = col.array as Float32Array;
    const { edges, rest } = this;
    for (let e = 0; e < rest.length; e++) {
      const a = edges[e * 2] * 3, b = edges[e * 2 + 1] * 3;
      p.set(positions.subarray(a, a + 3), e * 6);
      p.set(positions.subarray(b, b + 3), e * 6 + 3);
      const len = Math.hypot(positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]);
      strainColour(len / rest[e] - 1, tear, this.colour);
      c[e * 6] = c[e * 6 + 3] = this.colour.r;
      c[e * 6 + 1] = c[e * 6 + 4] = this.colour.g;
      c[e * 6 + 2] = c[e * 6 + 5] = this.colour.b;
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}

/** The line from the held point to where it is pulled. */
export class GrabLine {
  readonly line: THREE.Line;
  readonly target: THREE.Mesh;
  private positions = new Float32Array(6);

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    this.line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: "#ff3f0f", depthTest: false, transparent: true }));
    this.line.renderOrder = 3;
    this.line.frustumCulled = false;
    this.target = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), new THREE.MeshBasicMaterial({ color: "#ff3f0f", depthTest: false, transparent: true }));
    this.target.renderOrder = 3;
    this.hide();
  }

  show(from: THREE.Vector3, to: THREE.Vector3) {
    this.positions.set([from.x, from.y, from.z, to.x, to.y, to.z]);
    this.line.geometry.getAttribute("position").needsUpdate = true;
    this.target.position.copy(to);
    this.line.visible = this.target.visible = true;
  }

  hide() {
    this.line.visible = this.target.visible = false;
  }

  dispose() {
    this.line.geometry.dispose();
    (this.line.material as THREE.Material).dispose();
    this.target.geometry.dispose();
    (this.target.material as THREE.Material).dispose();
  }
}

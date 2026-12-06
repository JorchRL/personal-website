// The scattered things' shapes, built from a few primitives in code: a
// conifer (a trunk and three stacked cones), a broadleaf tree (a trunk and a
// lumpy crown), a bush, a rock and a grass tuft. Each has a position, a
// normal and a colour per vertex (its colour is multiplied by a per-instance
// tint in the shader). Crowns get normals pointing out from their centre,
// which shades them as soft masses rather than facets. The lumps come from a
// fixed hash, so every tree of a kind is the same shape (rotated and scaled
// per instance).

import * as THREE from "three";

type Parts = { position: number[]; normal: number[]; color: number[] };

// Linear albedos, about what foliage, bark and stone reflect.
const BARK: [number, number, number] = [0.06, 0.04, 0.028];
const NEEDLE: [number, number, number] = [0.022, 0.05, 0.026];
const LEAF: [number, number, number] = [0.032, 0.075, 0.022];
const STONE: [number, number, number] = [0.16, 0.15, 0.135];
const BLADE: [number, number, number] = [0.07, 0.11, 0.03];

function jitter(x: number, y: number, z: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function add(parts: Parts, geometry: THREE.BufferGeometry, color: [number, number, number], radial?: THREE.Vector3) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = g.getAttribute("position");
  if (!radial) g.computeVertexNormals();
  const nor = g.getAttribute("normal");
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    parts.position.push(p.x, p.y, p.z);
    if (radial) {
      const d = p.clone().sub(radial).normalize();
      parts.normal.push(d.x, d.y, d.z);
    } else parts.normal.push(nor.getX(i), nor.getY(i), nor.getZ(i));
    // A little shade toward the bottom of each part.
    const k = 0.75 + 0.25 * Math.min(1, Math.max(0, p.y / 8));
    parts.color.push(color[0] * k, color[1] * k, color[2] * k);
  }
  if (g !== geometry) g.dispose();
  geometry.dispose();
}

function lumpy(radius: number, detail: number, squash: number, amount: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 1 + amount * (jitter(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100)) - 0.5);
    pos.setXYZ(i, x * k, y * k * squash, z * k);
  }
  return g;
}

function build(parts: Parts): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(parts.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(parts.normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(parts.color, 3));
  return g;
}

const empty = (): Parts => ({ position: [], normal: [], color: [] });

/** About 14 m tall at scale 1. */
export function conifer(): THREE.BufferGeometry {
  const parts = empty();
  add(parts, new THREE.CylinderGeometry(0.18, 0.3, 3, 4, 1, true).translate(0, 1.5, 0), BARK);
  const tiers: [number, number, number][] = [
    [3.2, 6.5, 2.0],
    [2.5, 5.5, 5.2],
    [1.6, 4.6, 8.4],
  ];
  for (const [r, h, y] of tiers) add(parts, new THREE.ConeGeometry(r, h, 7, 1, true).translate(0, y + h / 2, 0), NEEDLE);
  return build(parts);
}

/** About 10 m tall at scale 1. */
export function broadleaf(): THREE.BufferGeometry {
  const parts = empty();
  add(parts, new THREE.CylinderGeometry(0.22, 0.38, 4.2, 4, 1, true).translate(0, 2.1, 0), BARK);
  const centre = new THREE.Vector3(0, 6.6, 0);
  add(parts, lumpy(3.6, 0, 0.82, 0.35).translate(0, 6.6, 0), LEAF, centre);
  add(parts, lumpy(2.3, 0, 0.9, 0.35).translate(1.5, 8.2, 0.7), LEAF, centre);
  add(parts, lumpy(2.0, 0, 0.9, 0.35).translate(-1.4, 7.6, -0.9), LEAF, centre);
  return build(parts);
}

export function bush(): THREE.BufferGeometry {
  const parts = empty();
  add(parts, lumpy(1.3, 0, 0.7, 0.4).translate(0, 0.7, 0), LEAF, new THREE.Vector3(0, 0.4, 0));
  return build(parts);
}

export function rock(): THREE.BufferGeometry {
  const parts = empty();
  add(parts, lumpy(1.4, 1, 0.6, 0.7).translate(0, 0.25, 0), STONE);
  return build(parts);
}

/** Five tapered blades, about 0.7 m tall. */
export function grassTuft(): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * Math.PI * 2 + 0.3;
    const lean = 0.18 + 0.1 * (b % 2);
    const h = 0.55 + 0.2 * ((b * 7) % 3) * 0.5;
    const ox = Math.cos(a) * 0.12;
    const oz = Math.sin(a) * 0.12;
    const px = Math.cos(a + Math.PI / 2) * 0.05;
    const pz = Math.sin(a + Math.PI / 2) * 0.05;
    const tip = [ox + Math.cos(a) * lean, h, oz + Math.sin(a) * lean];
    position.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, tip[0], tip[1], tip[2]);
    for (let k = 0; k < 3; k++) normal.push(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3);
    color.push(BLADE[0] * 0.6, BLADE[1] * 0.6, BLADE[2] * 0.6, BLADE[0] * 0.6, BLADE[1] * 0.6, BLADE[2] * 0.6);
    color.push(BLADE[0] * 1.3, BLADE[1] * 1.3, BLADE[2] * 1.1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  return g;
}

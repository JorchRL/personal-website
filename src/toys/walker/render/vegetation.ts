// Heather and grass: decoration scattered over the walkable ground, so it reads
// as moor and not as sand. Two instanced meshes, a few thousand clumps each,
// placed by a seeded generator: dark heather cushions (flattened low-poly
// rocks of foliage) where the patch noise says heather, fans of pale sedge
// blades elsewhere, none on boulders or steep faces. They are not part of the
// heightfield: feet stand on the ground beneath them. Quality draws fewer.

import * as THREE from "three";
import { mulberry32, gradientNoise } from "../core/random";
import { heightAt, normalAt, type Terrain } from "../core/terrain";
import { GROUND } from "./palette";

const MAX_HEATHER = 9000;
const MAX_GRASS = 7000;
export const VEGETATION_SHARE = { low: 0.35, medium: 0.65, high: 1 } as const;

/**
 * A fan of thin blades leaning out from the centre, base at y = 0, height
 * about 1: seven tall ones for a sedge tuft, or many short, splayed ones for
 * a heather shrub.
 */
function bladeFan(blades: number, lean: number, spread: number, width: number) {
  const positions: number[] = [];
  const colors: number[] = [];
  for (let k = 0; k < blades; k++) {
    const a = (k / blades) * Math.PI * 2 + k * 0.7;
    const l = lean + (k % 3) * 0.12;
    const h = 0.7 + (k % 4) * 0.1;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    const bx = cx * spread * ((k % 5) / 5);
    const bz = cz * spread * ((k % 5) / 5);
    // Base two corners, tip leaning outward.
    positions.push(bx - cz * width, 0, bz + cx * width, bx + cz * width, 0, bz - cx * width, cx * l, h, cz * l);
    colors.push(0.4, 0.38, 0.36, 0.4, 0.38, 0.36, 1, 1, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  // Blades lit as if facing up: they are too thin to shade by their faces.
  const n = g.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

export function buildVegetation(t: Terrain) {
  const rng = mulberry32(t.params.seed ^ 0x2c1b3c6d);
  const patch = gradientNoise(t.params.seed + 707);
  const heatherGeo = bladeFan(16, 0.75, 0.35, 0.09);
  heatherGeo.scale(1, 0.6, 1);
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
  const heather = new THREE.InstancedMesh(heatherGeo, material, MAX_HEATHER);
  const grass = new THREE.InstancedMesh(bladeFan(7, 0.25, 0, 0.05), material, MAX_GRASS);
  for (const m of [heather, grass]) {
    m.receiveShadow = true;
    m.castShadow = false;
  }

  const heatherCols = [GROUND.heather, GROUND.heatherDry, 0x3a2a35, 0x5a3f4f].map((h) => new THREE.Color(h));
  const grassCols = [GROUND.sedge, 0xa08d5c, 0x7b7048, GROUND.moss].map((h) => new THREE.Color(h));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const half = t.size / 2 - 0.3;
  const col = new THREE.Color();

  const spot = () => {
    for (let tries = 0; tries < 12; tries++) {
      const x = (rng() * 2 - 1) * half;
      const z = (rng() * 2 - 1) * half;
      const i = Math.round((x + t.size / 2) / t.cell);
      const j = Math.round((z + t.size / 2) / t.cell);
      if (t.rock[j * t.n + i]) continue;
      const nrm = normalAt(t, x, z, 0.15);
      if (nrm.y < 0.82) continue;
      return { x, z, y: heightAt(t, x, z), nrm, p: patch(x * 0.22, z * 0.22) * 0.7 + patch(x * 0.9, z * 0.9) * 0.3 };
    }
    return null;
  };

  let h = 0;
  let g = 0;
  for (let k = 0; k < (MAX_HEATHER + MAX_GRASS) * 2 && (h < MAX_HEATHER || g < MAX_GRASS); k++) {
    const at = spot();
    if (!at) continue;
    const wantGrass = at.p + (rng() - 0.5) * 0.5 > 0.12;
    q.setFromUnitVectors(up, new THREE.Vector3(at.nrm.x * 0.6, 1, at.nrm.z * 0.6).normalize());
    q.multiply(new THREE.Quaternion().setFromAxisAngle(up, rng() * Math.PI * 2));
    if (!wantGrass && h < MAX_HEATHER) {
      const r = 0.12 + Math.pow(rng(), 1.6) * 0.22;
      p.set(at.x, at.y - 0.01, at.z);
      s.set(r * (0.8 + rng() * 0.5), r, r * (0.8 + rng() * 0.5));
      m.compose(p, q, s);
      heather.setMatrixAt(h, m);
      col.copy(heatherCols[Math.floor(rng() * heatherCols.length)]).multiplyScalar(0.75 + rng() * 0.4);
      heather.setColorAt(h, col);
      h++;
    } else if (wantGrass && g < MAX_GRASS) {
      const ht = 0.12 + Math.pow(rng(), 1.5) * 0.26;
      p.set(at.x, at.y - 0.01, at.z);
      s.set(ht * 0.9, ht, ht * 0.9);
      m.compose(p, q, s);
      grass.setMatrixAt(g, m);
      col.copy(grassCols[Math.floor(rng() * grassCols.length)]).multiplyScalar(0.8 + rng() * 0.35);
      grass.setColorAt(g, col);
      g++;
    }
  }
  heather.count = h;
  grass.count = g;
  const total = { heather: h, grass: g };
  for (const mesh of [heather, grass]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }

  const group = new THREE.Group();
  group.add(heather, grass);
  return {
    group,
    /** Draws this share of the clumps (they are in random order, so any prefix is an even scatter). */
    setShare(share: number) {
      heather.count = Math.round(total.heather * share);
      grass.count = Math.round(total.grass * share);
    },
    dispose() {
      heatherGeo.dispose();
      grass.geometry.dispose();
      material.dispose();
      heather.dispose();
      grass.dispose();
    },
  };
}

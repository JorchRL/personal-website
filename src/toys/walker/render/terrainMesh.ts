// The ground as meshes. The walkable square is the heightfield's own grid,
// triangulated along the same diagonals that terrain.ts interpolates, so feet
// stand exactly on what is drawn. Its colours are worked out per vertex:
// heather, sedge and moss by patches of noise, bare peat on steep faces and on
// the steps' risers, lichened stone on the boulders. Around it, a coarse ring
// of the same noise ground (without boulders) runs out to the horizon,
// dropped a few centimetres so it never shows through the near ground.

import * as THREE from "three";
import { gradientNoise } from "../core/random";
import type { Terrain } from "../core/terrain";
import { GROUND } from "./palette";

const c = (hex: number) => new THREE.Color(hex);

export function buildGroundMesh(t: Terrain) {
  const { n, cell, size, heights } = t;
  const half = size / 2;
  const positions = new Float32Array(n * n * 3);
  const colors = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      positions[k * 3] = -half + i * cell;
      positions[k * 3 + 1] = heights[k];
      positions[k * 3 + 2] = -half + j * cell;
    }
  }
  // Two triangles a cell: (A, C, B) and (B, C, D), counter-clockwise from above,
  // split on the B–C diagonal as heightAt() is.
  const index = new Uint32Array((n - 1) * (n - 1) * 6);
  let q = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const cc = a + n;
      const d = cc + 1;
      index[q++] = a;
      index[q++] = cc;
      index[q++] = b;
      index[q++] = b;
      index[q++] = cc;
      index[q++] = d;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  paintGround(t, geometry.getAttribute("normal") as THREE.BufferAttribute, colors);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

/** Colours per vertex from noise patches, slope, the terrace mask and the boulders. */
function paintGround(t: Terrain, normals: THREE.BufferAttribute, out: Float32Array) {
  const patch = gradientNoise(t.params.seed + 707);
  const speck = gradientNoise(t.params.seed + 808);
  const heather = c(GROUND.heather);
  const heatherDry = c(GROUND.heatherDry);
  const sedge = c(GROUND.sedge);
  const moss = c(GROUND.moss);
  const peat = c(GROUND.peat);
  const stone = c(GROUND.stone);
  const lichen = c(GROUND.lichen);
  const col = new THREE.Color();
  const tmp = new THREE.Color();
  const half = t.size / 2;
  for (let j = 0; j < t.n; j++) {
    for (let i = 0; i < t.n; i++) {
      const k = j * t.n + i;
      const x = -half + i * t.cell;
      const z = -half + j * t.cell;
      const ny = normals.getY(k);
      const p = patch(x * 0.22, z * 0.22) * 0.7 + patch(x * 0.9, z * 0.9) * 0.3;
      const s = speck(x * 3.1, z * 3.1);
      if (t.rock[k]) {
        // Stone, with lichen on its upper faces.
        col.copy(stone).multiplyScalar(0.8 + 0.3 * s);
        const l = THREE.MathUtils.smoothstep(ny + 0.3 * speck(x * 7, z * 7), 0.75, 0.95);
        col.lerp(lichen, l * 0.55);
      } else {
        // Heather by default; sedge and moss in patches; specks of dry heather.
        col.copy(heather).lerp(heatherDry, THREE.MathUtils.smoothstep(s, 0.1, 0.6));
        col.lerp(sedge, THREE.MathUtils.smoothstep(p, 0.05, 0.4));
        col.lerp(moss, THREE.MathUtils.smoothstep(-p, 0.25, 0.55) * 0.8);
        // Peat where it is steep: the steps' risers and banks.
        const steep = THREE.MathUtils.smoothstep(1 - ny, 0.18, 0.4);
        const riser = (t.terrace[k] / 255) * THREE.MathUtils.smoothstep(1 - ny, 0.08, 0.25);
        col.lerp(peat, Math.max(steep, riser) * 0.9);
        col.multiplyScalar(0.82 + 0.3 * speck(x * 11, z * 11));
      }
      tmp.copy(col);
      out[k * 3] = tmp.r;
      out[k * 3 + 1] = tmp.g;
      out[k * 3 + 2] = tmp.b;
    }
  }
}

/** The ring of distant ground out to the horizon: coarse, unlit by shadows, the same noise. */
export function buildDistantMesh(t: Terrain) {
  // 4 m cells, so a row of vertices falls exactly on the walkable square's edge
  // (at ±20 m) and the ring meets it there.
  const extent = 360;
  const segments = 90;
  const geometry = new THREE.PlaneGeometry(extent, extent, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const heather = c(GROUND.heather);
  const sedge = c(GROUND.sedge);
  const patch = gradientNoise(t.params.seed + 707);
  const half = t.size / 2;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    const z = pos.getZ(k);
    // Inside the walkable square it sits well below; at its edge it meets it.
    const inner = Math.max(Math.abs(x), Math.abs(z)) < half - 0.5;
    // Far hills rise a little toward the horizon, so the moor has a skyline.
    const far = Math.max(0, Math.hypot(x, z) - 40);
    const y = t.ground(x, z) + far * far * 0.0009 - (inner ? 3 : 0.06);
    pos.setY(k, y);
    const col = heather.clone().lerp(sedge, THREE.MathUtils.smoothstep(patch(x * 0.05, z * 0.05), 0, 0.5) * 0.6);
    colors[k * 3] = col.r;
    colors[k * 3 + 1] = col.g;
    colors[k * 3 + 2] = col.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = false;
  return mesh;
}

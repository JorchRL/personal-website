// Finding what the pointer is on. A ray from the camera through the pointer is
// tested against every triangle as drawn this frame (Möller–Trumbore), and the
// nearest hit gives the triangle, the barycentric weights of the point on it,
// and the distance along the ray. Cutting needs the particles near a stroke on
// screen instead: each is projected and measured against the stroke's segment.

import * as THREE from "three";

export type Hit = { tri: number; bary: [number, number, number]; point: THREE.Vector3; distance: number };

export function pickTriangle(ray: THREE.Ray, positions: Float32Array, indices: Uint32Array): Hit | null {
  const o = ray.origin, d = ray.direction;
  let best: Hit | null = null;
  for (let t = 0; t < indices.length / 3; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const e1x = positions[b] - positions[a], e1y = positions[b + 1] - positions[a + 1], e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a], e2y = positions[c + 1] - positions[a + 1], e2z = positions[c + 2] - positions[a + 2];
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const tx = o.x - positions[a], ty = o.y - positions[a + 1], tz = o.z - positions[a + 2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (dist <= 0 || (best && dist >= best.distance)) continue;
    best = { tri: t, bary: [1 - u - v, u, v], point: ray.at(dist, new THREE.Vector3()), distance: dist };
  }
  return best;
}

/**
 * The particles within `radius` pixels of the screen segment (ax, ay)–(bx, by),
 * given the camera and the canvas's size in CSS pixels.
 */
export function particlesNearStroke(positions: Float32Array, count: number, camera: THREE.Camera, width: number, height: number, ax: number, ay: number, bx: number, by: number, radius: number): number[] {
  const v = new THREE.Vector3();
  const out: number[] = [];
  const sx = bx - ax, sy = by - ay;
  const l2 = sx * sx + sy * sy || 1;
  for (let i = 0; i < count; i++) {
    v.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]).project(camera);
    if (v.z > 1) continue;
    const px = (v.x * 0.5 + 0.5) * width;
    const py = (-v.y * 0.5 + 0.5) * height;
    const t = Math.max(0, Math.min(1, ((px - ax) * sx + (py - ay) * sy) / l2));
    const dx = px - (ax + sx * t), dy = py - (ay + sy * t);
    if (dx * dx + dy * dy <= radius * radius) out.push(i);
  }
  return out;
}

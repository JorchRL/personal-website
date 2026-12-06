// Where the camera starts. Any world gets an automatic viewpoint: low over
// the ground some kilometres from its highest peak, placed so the sun comes
// from the side (relief reads best in raking light), looking at the peak.
// The map table looks down on the same peak from high up. The default seed's
// opening view (the still) is set by hand.

import * as THREE from "three";
import { CELL, type Grid, N, WORLD, sampleBilinear } from "../core/field";
import type { Mode } from "../render/camera";
import type { View } from "../render/engine";

/** The sun: azimuth from north, clockwise, and elevation, in degrees. */
export const DEFAULT_SUN: [number, number] = [250, 6];

/** The default seed's opening view in the world, chosen by eye (null: the automatic one). */
const CURATED: { position: [number, number, number]; yaw: number; pitch: number } | null = null;

/** The view a world opens on: the curated one for the default seed, else the automatic one. */
export function openingView(seed: string, h: Grid, mode: Mode, defaultSeed: string): View {
  const view = autoView(h, mode);
  if (seed === defaultSeed && CURATED) {
    view.fly = { position: new THREE.Vector3(...CURATED.position), yaw: CURATED.yaw, pitch: CURATED.pitch };
  }
  return view;
}

/** A placeholder before any world exists: the map table over the middle of the map. */
export function DEFAULT_VIEW(): View {
  return {
    mode: "world",
    orbit: { target: new THREE.Vector3(WORLD / 2, 0, WORLD / 2), distance: 12000, yaw: 0.6, pitch: -0.9 },
    fly: { position: new THREE.Vector3(WORLD / 2, 400, WORLD * 0.9), yaw: 0, pitch: -0.1 },
  };
}

const yawToward = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export function autoView(h: Grid, mode: Mode, sun: [number, number] = DEFAULT_SUN): View {
  let peak = 0;
  for (let i = 1; i < h.length; i++) if (h[i] > h[peak]) peak = i;
  const px = (peak % N) * CELL;
  const pz = Math.floor(peak / N) * CELL;
  const ph = h[peak];
  const ground = (x: number, z: number) => sampleBilinear(h, N, x / CELL, z / CELL);
  // Stand off to the sun's side (the sun's azimuth plus about 100°), high
  // enough to see over the ground between, and look at the peak.
  const a = ((sun[0] + 135) * Math.PI) / 180;
  let best: { x: number; z: number; y: number; score: number } | null = null;
  for (const dist of [5200, 4600, 4000, 3400]) {
    for (const turn of [-0.35, 0, 0.35]) {
      const x = THREE.MathUtils.clamp(px + Math.sin(a + turn) * dist, 200, WORLD - 200);
      const z = THREE.MathUtils.clamp(pz - Math.cos(a + turn) * dist, 200, WORLD - 200);
      const g = Math.max(ground(x, z), 0);
      // Prefer low ground (a valley or the shore) to stand over.
      const score = g + Math.abs(dist - 4600) * 0.05;
      if (!best || score < best.score) best = { x, z, y: g + 380, score };
    }
  }
  const cam = best!;
  const dx = px - cam.x;
  const dz = pz - cam.z;
  const d = Math.hypot(dx, dz);
  const yaw = yawToward(dx, dz);
  const pitch = Math.atan2(ph * 0.35 - cam.y, d);
  const target = new THREE.Vector3(px, Math.max(0, ph * 0.5), pz);
  return {
    mode,
    orbit: { target, distance: 12500, yaw: yaw + 0.3, pitch: -0.85 },
    fly: { position: new THREE.Vector3(cam.x, cam.y, cam.z), yaw, pitch: THREE.MathUtils.clamp(pitch, -0.5, 0.3) },
  };
}

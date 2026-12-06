// The world's layers as GPU textures. The heightfield is a 32-bit float
// texture read by hand (bilinear in the shader); the rest are 8-bit and
// filtered: the biome colour with snow cover in alpha, and a surface texture
// holding river strength, lake depth and grass density.

import * as THREE from "three";
import { BIOMES } from "../core/climate";
import type { ClimateResult } from "../core/climate";
import type { Grid } from "../core/field";
import type { WaterResult } from "../core/water";

export function floatTexture(n: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Float32Array(n * n), n, n, THREE.RedFormat, THREE.FloatType);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

export function byteTexture(n: number, fill = 0): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(n * n * 4).fill(fill), n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export function setFloat(t: THREE.DataTexture, data: Grid) {
  (t.image.data as Float32Array).set(data);
  t.needsUpdate = true;
}

export function setBytes(t: THREE.DataTexture, data: Uint8Array | Uint8ClampedArray) {
  (t.image.data as Uint8Array).set(data);
  t.needsUpdate = true;
}

/** Biome colours (sRGB) and snow cover (from temperature) per cell. */
export function biomeBytes(climate: ClimateResult, n: number): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  const cols = BIOMES.map((b) => [1, 3, 5].map((k) => parseInt(b.color.slice(k, k + 2), 16)));
  const snowId = BIOMES.findIndex((b) => b.id === "snow");
  for (let i = 0; i < n * n; i++) {
    const c = cols[climate.biome[i]];
    out[4 * i] = c[0];
    out[4 * i + 1] = c[1];
    out[4 * i + 2] = c[2];
    const t = climate.temperature[i];
    const snow = climate.biome[i] === snowId ? 1 : Math.min(1, Math.max(0, (-1.5 - t) / 5));
    out[4 * i + 3] = Math.round(snow * 255);
  }
  return out;
}

/** Net material moved per cell: what erosion laid down minus what it took, metres. */
export type Erosion = { eroded: Grid; deposited: Grid } | null;

/**
 * River strength, lake depth (0–25 m), grass density, and the erosion's net
 * change (128 = none; down to 0 where 30 m or more was cut, up to 255 where
 * as much was laid down) per cell.
 */
export function surfaceBytes(water: WaterResult | null, grass: Grid | null, erosion: Erosion, n: number): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    out[4 * i] = water ? Math.round(water.river[i] * 255) : 0;
    out[4 * i + 1] = water ? Math.round(Math.min(1, water.lake[i] / 25) * 255) : 0;
    out[4 * i + 2] = grass ? Math.round(grass[i] * 255) : 0;
    const net = erosion ? erosion.deposited[i] - erosion.eroded[i] : 0;
    out[4 * i + 3] = Math.round(128 + 127 * Math.max(-1, Math.min(1, net / 30)));
  }
  return out;
}

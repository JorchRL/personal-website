// The fine detail the renderer adds to the ground: three octaves of the same
// gradient noise, at wavelengths of 48, 21 and 9 metres, finer than the 20 m
// heightfield can hold. The vertex shader adds it near the camera (where the
// LOD's vertices are close enough to show it); this copy lets the CPU agree
// with the shader where things stand on the ground (the camera, the trees).
// Written the same way in GLSL (render/glsl.ts).

import { gnoise } from "./noise";

export const DETAIL_SEED = 0x5eed;
export const DETAIL_OCTAVES: [wavelength: number, amplitude: number][] = [
  [48, 1.7],
  [21, 0.9],
  [9, 0.45],
];

/** Metres added to the ground at world (x, z). */
export function detailAt(x: number, z: number): number {
  let sum = 0;
  for (let o = 0; o < DETAIL_OCTAVES.length; o++) {
    const [w, a] = DETAIL_OCTAVES[o];
    sum += a * gnoise(x / w, z / w, (DETAIL_SEED + o) >>> 0);
  }
  return sum;
}

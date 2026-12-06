// Coordinates for drawing. The simulation is z-up in metres, double
// precision; three.js is y-up in single precision. Two rules keep the
// picture still at planetary scale:
//
//   1. Camera-relative placement: the camera sits at the origin of the
//      three.js world, and every object is placed at (its position − the
//      camera's), subtracted in double precision before anything becomes a
//      32-bit float. Near the camera, where precision matters, numbers are
//      small. (Switch "Floating origin" off and positions are rounded to
//      32-bit floats in the star's frame first, as a naive renderer would:
//      the craft then jumps by hundreds of metres.)
//   2. A logarithmic depth buffer, so a 9 m craft 30 m away and a planet
//      13 million km away share one depth range.
//
// Render units are kilometres. A root group turns z-up into y-up.

import * as THREE from "three";
import type { V3 } from "../sim/vec";

/** z-up to y-up: (x, y, z) → (x, z, −y), the rotation the root group applies. */
export const toThree = (v: V3, out = new THREE.Vector3()): THREE.Vector3 => out.set(v[0], v[2], -v[1]);

export const ROOT_ROTATION = -Math.PI / 2;

const f32 = new Float32Array(3);

/** a − b in km, either exactly (double, then rounded once) or as a 32-bit world-space renderer would. */
export function relKm(a: V3, b: V3, floatingOrigin: boolean): V3 {
  if (floatingOrigin) return [(a[0] - b[0]) / 1000, (a[1] - b[1]) / 1000, (a[2] - b[2]) / 1000];
  f32[0] = a[0];
  f32[1] = a[1];
  f32[2] = a[2];
  const ax = f32[0];
  const ay = f32[1];
  const az = f32[2];
  f32[0] = b[0];
  f32[1] = b[1];
  f32[2] = b[2];
  f32[0] = ax - f32[0];
  f32[1] = ay - f32[1];
  f32[2] = az - f32[2];
  return [f32[0] / 1000, f32[1] / 1000, f32[2] / 1000];
}

/** A physics quaternion [w, x, y, z] as a three.js one (in the same, z-up, frame: the root group turns it). */
export const toQuat = (q: [number, number, number, number], out = new THREE.Quaternion()) => out.set(q[1], q[2], q[3], q[0]);

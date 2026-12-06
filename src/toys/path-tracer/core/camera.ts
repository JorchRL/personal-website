// The orbit camera: a target, a yaw and pitch about it, a distance, and a
// thin lens (aperture radius, focus distance). It gives the shader its frame
// and the CPU the same primary rays, to pick what is under the pointer.

import type { Ray } from "./intersect";
import type { CameraSetup } from "./scene";
import { add, cross, mul, normalize, sub, type Vec3 } from "./vec";

export type CameraFrame = {
  position: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  /** tan(fov / 2): half the image plane's height at distance 1. */
  tanHalf: number;
};

/** The shape every scene is composed for; a narrower view widens the vertical field to keep the same width. */
export const DESIGN_ASPECT = 1.6;

export function cameraFrame(cam: CameraSetup, aspect = DESIGN_ASPECT): CameraFrame {
  const cp = Math.cos(cam.pitch);
  const offset: Vec3 = [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp];
  const position = add(cam.target, mul(offset, cam.distance));
  const forward = normalize(sub(cam.target, position));
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const tanHalf = Math.tan((cam.fov * Math.PI) / 360) * Math.max(1, DESIGN_ASPECT / aspect);
  return { position, forward, right, up, tanHalf };
}

/** The pinhole ray through a point of the image, (x, y) in [0, 1]² from the bottom left. */
export function primaryRay(f: CameraFrame, aspect: number, x: number, y: number): Ray {
  const sx = (2 * x - 1) * f.tanHalf * aspect;
  const sy = (2 * y - 1) * f.tanHalf;
  const d = normalize(add(f.forward, add(mul(f.right, sx), mul(f.up, sy))));
  return { o: f.position, d };
}

export const clampPitch = (p: number) => Math.max(-0.2, Math.min(1.45, p));

// An orbit camera: it looks at a target from a distance, and two angles say from where.

import { add, cross, lookAt, multiply, normalize, perspective, scale, sub, type Mat4, type Vec3 } from "./mat4";

/** How far the pile spreads from the middle of the stage, and how far the line-up does. */
export const PILE_REACH = 2.9, LINE_REACH = 5.4;

export class Camera {
  /** The angle round the target, about the world's y, in radians. */
  yaw = 0.35;
  /** The angle above the floor, in radians: 0 looks level, π / 2 straight down. */
  pitch = 0.62;
  distance = 8;
  target: Vec3 = [0, 0.7, 0];
  /** The full angle of view from bottom to top. */
  fovY = (38 * Math.PI) / 180;
  /** How far to either side of the target the scene reaches: fit() keeps that in view. */
  reach = PILE_REACH;

  /** Where the camera is: out from the target along the two angles. */
  eye(): Vec3 {
    const flat = Math.cos(this.pitch) * this.distance; // its distance along the floor
    return [
      this.target[0] + flat * Math.sin(this.yaw),
      this.target[1] + Math.sin(this.pitch) * this.distance,
      this.target[2] + flat * Math.cos(this.yaw),
    ];
  }

  /** The unit vector from the camera towards its target. */
  forward(): Vec3 {
    return normalize(sub(this.target, this.eye()));
  }

  /** World space to clip space: the view, then the projection. */
  viewProjection(aspect: number): Mat4 {
    const view = lookAt(this.eye(), this.target, [0, 1, 0]);
    return multiply(perspective(this.fovY, aspect, 0.5, 80), view);
  }

  /** A drag: `dx` and `dy` in CSS pixels turn the camera round and over the target. */
  orbit(dx: number, dy: number) {
    this.yaw -= dx * 0.006;
    this.pitch = Math.min(1.45, Math.max(0.08, this.pitch + dy * 0.006));
  }

  /**
   * Pulls the camera back until `reach` units either side of the target fit across the
   * stage, with a fifth to spare: further on a narrow stage, and further for the
   * line-up than for the pile.
   */
  fit(aspect: number) {
    const halfWidth = Math.tan(this.fovY / 2) * aspect; // of the picture, one unit ahead
    this.distance = Math.max(8, (this.reach * 1.2) / halfWidth);
  }

  /**
   * The ray through a point of the picture: where it starts (the eye) and the unit
   * vector it travels along. x and y run from −1 to 1 across the canvas, y up.
   */
  ray(x: number, y: number, aspect: number): { origin: Vec3; direction: Vec3 } {
    // the camera's axes in world coordinates
    const forward = this.forward();
    const right = normalize(cross(forward, [0, 1, 0]));
    const above = cross(right, forward);
    // one unit ahead, the picture is 2 × half tall and 2 × half × aspect wide
    const half = Math.tan(this.fovY / 2);
    const through = add(forward, add(scale(right, x * half * aspect), scale(above, y * half)));
    return { origin: this.eye(), direction: normalize(through) };
  }
}

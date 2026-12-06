// The camera: it orbits a point that follows the creature on a spring, at an
// azimuth, an elevation and a distance the visitor can change (drag, wheel,
// pinch, keys). Left alone for a few seconds, it drifts back to a low
// three-quarter view from behind, turned partly toward the sun so the creature
// is backlit. It never goes below the ground.

import * as THREE from "three";
import { clamp, wrapAngle } from "../core/math";
import { heightAt, type Terrain } from "../core/terrain";
import { SUN_DIR } from "./stage";

/** The sun's azimuth in the walker's yaw convention (forward is (cos a, −sin a)). */
const SUN_AZ = Math.atan2(-SUN_DIR.z, SUN_DIR.x);
/** Seconds after the visitor moves the camera before it drifts back. */
const HANDS_OFF = 6;

export class CameraRig {
  azimuth: number;
  elevation = 0.2;
  distance: number;
  private az: number;
  private el = 0.2;
  private dist: number;
  private focus = new THREE.Vector3();
  private placed = false;
  private handsOffAt = -Infinity;

  constructor(
    yaw: number,
    private baseDistance: number,
  ) {
    this.azimuth = this.az = this.preferred(yaw);
    this.distance = this.dist = baseDistance;
  }

  setBaseDistance(d: number) {
    if (Math.abs(this.distance - this.baseDistance) < 1e-6) this.distance = d;
    this.baseDistance = d;
  }

  /** Behind the creature and to its left, pulled partway toward facing the sun. */
  private preferred(yaw: number) {
    const behind = yaw + Math.PI + 0.75;
    const backlit = SUN_AZ + Math.PI - 0.12;
    return behind + wrapAngle(backlit - behind) * 0.85;
  }

  orbit(dAz: number, dEl: number, now: number) {
    this.azimuth += dAz;
    this.elevation = clamp(this.elevation + dEl, -0.05, 1.2);
    this.handsOffAt = now;
  }

  zoom(factor: number, now: number) {
    this.distance = clamp(this.distance * factor, 1.6, 14);
    this.handsOffAt = now;
  }

  /** Whether the camera is still easing toward where it is going. */
  isMoving() {
    return (
      Math.abs(wrapAngle(this.azimuth - this.az)) > 1e-4 ||
      Math.abs(this.elevation - this.el) > 1e-4 ||
      Math.abs(this.distance - this.dist) > 1e-4 ||
      this.focusGap > 1e-4
    );
  }
  private focusGap = 0;

  update(dt: number, now: number, target: { x: number; y: number; z: number }, yaw: number) {
    const goal = new THREE.Vector3(target.x, target.y + 0.12, target.z);
    if (!this.placed) {
      this.focus.copy(goal);
      this.placed = true;
    } else this.focus.lerp(goal, 1 - Math.exp(-dt * 4));
    this.focusGap = this.focus.distanceTo(goal);
    if (now - this.handsOffAt > HANDS_OFF) {
      // Drift back, slowly.
      const k = 1 - Math.exp(-dt * 0.35);
      this.azimuth += wrapAngle(this.preferred(yaw) - this.azimuth) * k;
      this.elevation += (0.2 - this.elevation) * k;
      this.distance += (this.baseDistance - this.distance) * k;
    }
    const s = 1 - Math.exp(-dt * 8);
    this.az += wrapAngle(this.azimuth - this.az) * s;
    this.el += (this.elevation - this.el) * s;
    this.dist += (this.distance - this.dist) * s;
  }

  /** Places the camera. */
  apply(camera: THREE.PerspectiveCamera, terrain: Terrain) {
    const ce = Math.cos(this.el);
    const p = new THREE.Vector3(
      this.focus.x + Math.cos(this.az) * ce * this.dist,
      this.focus.y + Math.sin(this.el) * this.dist,
      this.focus.z - Math.sin(this.az) * ce * this.dist,
    );
    p.y = Math.max(p.y, heightAt(terrain, p.x, p.z) + 0.35);
    camera.position.copy(p);
    camera.lookAt(this.focus);
  }

  /** Faces the preferred view for this heading at once, at the base distance (the first frame, a reset). */
  aim(yaw: number) {
    this.azimuth = this.preferred(yaw);
    this.elevation = 0.2;
    this.distance = this.baseDistance;
    this.handsOffAt = -Infinity;
    this.snap();
  }

  /** Snap to the goal at once (reduced motion, reset). */
  snap() {
    this.az = this.azimuth;
    this.el = this.elevation;
    this.dist = this.distance;
    this.placed = false;
  }
}

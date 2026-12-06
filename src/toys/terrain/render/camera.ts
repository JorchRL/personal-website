// The two ways to look: the map table (an orbit round a point on the island,
// from high up) and in the world (a free-flying camera that stays above the
// ground). Switching between them eases the camera from one pose to the
// other: position along a smooth curve, orientation by spherical
// interpolation of quaternions. Input arrives as intents (turn, move, zoom)
// from the engine's pointer, touch and key handlers.

import * as THREE from "three";

export type Pose = { position: THREE.Vector3; quaternion: THREE.Quaternion };
export type Mode = "table" | "world";

export type Orbit = { target: THREE.Vector3; distance: number; yaw: number; pitch: number };
export type Fly = { position: THREE.Vector3; yaw: number; pitch: number };

const UP = new THREE.Vector3(0, 1, 0);

function look(yaw: number, pitch: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
}

export class CameraRig {
  mode: Mode = "world";
  orbit: Orbit;
  fly: Fly;
  private from: Pose | null = null;
  private t = 1;
  private duration = 1.6;
  /** Metres a second at normal speed, in the world. */
  speed = 120;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    /** The ground's height under (x, z), detail included. */
    private ground: (x: number, z: number) => number,
    orbit: Orbit,
    fly: Fly,
  ) {
    this.orbit = orbit;
    this.fly = fly;
    this.apply(this.target());
  }

  get moving(): boolean {
    return this.t < 1;
  }

  /** The pose the current mode asks for. */
  target(): Pose {
    if (this.mode === "table") {
      const o = this.orbit;
      const q = look(o.yaw, o.pitch);
      const back = new THREE.Vector3(0, 0, 1).applyQuaternion(q).multiplyScalar(o.distance);
      return { position: o.target.clone().add(back), quaternion: q };
    }
    return { position: this.fly.position.clone(), quaternion: look(this.fly.yaw, this.fly.pitch) };
  }

  setMode(mode: Mode, animate: boolean) {
    if (mode === this.mode) return;
    if (mode === "world") {
      // Fly from the point the table was looking at, facing the same way, low over it.
      const o = this.orbit;
      const p = o.target.clone().add(new THREE.Vector3(Math.sin(o.yaw), 0, Math.cos(o.yaw)).multiplyScalar(600));
      p.y = Math.max(this.ground(p.x, p.z), 0) + 140;
      this.fly = { position: p, yaw: o.yaw, pitch: -0.12 };
    } else {
      // Look down on where the flyer was looking.
      const f = this.fly;
      const ahead = f.position.clone().add(new THREE.Vector3(-Math.sin(f.yaw), 0, -Math.cos(f.yaw)).multiplyScalar(900));
      ahead.x = THREE.MathUtils.clamp(ahead.x, 1500, 8700);
      ahead.z = THREE.MathUtils.clamp(ahead.z, 1500, 8700);
      ahead.y = Math.max(0, this.ground(ahead.x, ahead.z));
      this.orbit = { target: ahead, distance: Math.max(this.orbit.distance, 9000), yaw: f.yaw, pitch: -0.95 };
    }
    this.mode = mode;
    this.from = animate ? { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone() } : null;
    this.t = animate ? 0 : 1;
  }

  /** Turn (radians), from a drag or the arrow keys. */
  turn(dYaw: number, dPitch: number) {
    if (this.mode === "table") {
      this.orbit.yaw += dYaw;
      this.orbit.pitch = THREE.MathUtils.clamp(this.orbit.pitch + dPitch, -1.45, -0.12);
    } else {
      this.fly.yaw += dYaw;
      this.fly.pitch = THREE.MathUtils.clamp(this.fly.pitch + dPitch, -1.4, 1.2);
    }
  }

  /** Zoom by a factor (table) or move forward by metres (world). */
  zoom(amount: number) {
    if (this.mode === "table") this.orbit.distance = THREE.MathUtils.clamp(this.orbit.distance * Math.exp(amount), 1200, 26000);
    else this.move(new THREE.Vector3(0, 0, -amount * 400));
  }

  /** Moves the flyer by a vector in its own frame (x right, y up, z back), metres. */
  move(local: THREE.Vector3) {
    if (this.mode === "table") {
      // Slide the table's target across the map instead.
      const right = new THREE.Vector3(Math.cos(this.orbit.yaw), 0, -Math.sin(this.orbit.yaw));
      const back = new THREE.Vector3(Math.sin(this.orbit.yaw), 0, Math.cos(this.orbit.yaw));
      const k = this.orbit.distance / 3000;
      this.orbit.target.addScaledVector(right, local.x * k).addScaledVector(back, local.z * k);
      this.orbit.target.x = THREE.MathUtils.clamp(this.orbit.target.x, 0, 10240);
      this.orbit.target.z = THREE.MathUtils.clamp(this.orbit.target.z, 0, 10240);
      this.orbit.target.y = Math.max(0, this.ground(this.orbit.target.x, this.orbit.target.z));
      return;
    }
    const q = look(this.fly.yaw, this.fly.pitch);
    this.fly.position.add(local.clone().applyQuaternion(q));
  }

  rise(metres: number) {
    if (this.mode === "world") this.fly.position.addScaledVector(UP, metres);
  }

  /** Advances the transition and writes the camera. */
  update(dt: number) {
    if (this.mode === "world") {
      const f = this.fly.position;
      f.x = THREE.MathUtils.clamp(f.x, -20000, 30000);
      f.z = THREE.MathUtils.clamp(f.z, -20000, 30000);
      f.y = THREE.MathUtils.clamp(f.y, Math.max(this.ground(f.x, f.z), 0) + 2.5, 9000);
    }
    const goal = this.target();
    if (this.t < 1 && this.from) {
      this.t = Math.min(1, this.t + dt / this.duration);
      const e = this.t < 0.5 ? 4 * this.t ** 3 : 1 - (-2 * this.t + 2) ** 3 / 2;
      const p = this.from.position.clone().lerp(goal.position, e);
      // Lift the path in the middle, so it rises over the ground between.
      p.y += Math.sin(Math.PI * e) * 0.25 * this.from.position.distanceTo(goal.position) * 0.3;
      const q = this.from.quaternion.clone().slerp(goal.quaternion, e);
      this.apply({ position: p, quaternion: q });
    } else this.apply(goal);
  }

  private apply(pose: Pose) {
    this.camera.position.copy(pose.position);
    this.camera.quaternion.copy(pose.quaternion);
    // Near plane from the height above the ground: close to it, near is small.
    const above = Math.max(1, pose.position.y - Math.max(this.ground(pose.position.x, pose.position.z), 0));
    const near = THREE.MathUtils.clamp(above * 0.25, 0.4, 60);
    if (Math.abs(near - this.camera.near) > 0.05 * near) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }
}

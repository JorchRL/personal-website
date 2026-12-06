// From the pointer to the world: a ray from the camera through the pointer,
// what it hits on the ground (for click-to-walk), whether it lands on the
// creature (a foot, or the body) within a few pixels, and where a held point
// should go as the pointer moves (on a plane facing the camera through it).

import * as THREE from "three";
import { v3, type V3 } from "../core/math";
import { raycast, type Terrain } from "../core/terrain";
import type { Walker } from "../core/walker";

export type Pick = { kind: "foot"; leg: number; at: V3 } | { kind: "body"; at: V3 } | null;

/** The pointer's ray, from normalised device coordinates. */
export function pointerRay(camera: THREE.PerspectiveCamera, ndcX: number, ndcY: number) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  return ray.ray;
}

export function groundUnder(terrain: Terrain, ray: THREE.Ray): V3 | null {
  const hit = raycast(terrain, ray.origin, ray.direction, 120);
  return hit ? hit.point : null;
}

/**
 * The part of the creature under the pointer: a foot (its tip or ankle) within
 * 22 px, else the body within its drawn size. `toScreen` maps a world point to
 * CSS pixels.
 */
export function pickCreature(
  walker: Walker,
  px: number,
  py: number,
  toScreen: (p: V3) => { x: number; y: number; behind: boolean },
  pxPerMetreAtBody: number,
): Pick {
  // The body first: a press on it is never taken for a foot behind it.
  const b = walker.body;
  const s = toScreen(b.pos);
  if (!s.behind && Math.hypot(s.x - px, s.y - py) < Math.max(24, 0.3 * pxPerMetreAtBody)) return { kind: "body", at: { ...b.pos } };
  let best: Pick = null;
  let bestD = 24;
  walker.feet.forEach((foot, leg) => {
    // The foot's tip, or a little up its tarsus (easier to hit).
    for (const j of [foot.pose.joints[4], foot.pose.joints[3]]) {
      const t = toScreen(j);
      if (t.behind) continue;
      const d = Math.hypot(t.x - px, t.y - py);
      if (d < bestD) {
        bestD = d;
        best = { kind: "foot", leg, at: { ...foot.pos } };
      }
    }
  });
  return best;
}

/** Where the pointer's ray meets the plane through `anchor` that faces the camera. */
export function dragPoint(camera: THREE.PerspectiveCamera, ray: THREE.Ray, anchor: V3): V3 | null {
  const normal = new THREE.Vector3();
  camera.getWorldDirection(normal);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(anchor.x, anchor.y, anchor.z));
  const out = new THREE.Vector3();
  return ray.intersectPlane(plane, out) ? v3(out.x, out.y, out.z) : null;
}

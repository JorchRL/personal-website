// The editor's camera: a point it orbits (the target), two angles and a
// distance. Orbit turns about the target; pan slides the target in the view
// plane, by as many world units as the pointer moved pixels at the target's
// depth, so the grabbed point stays under the pointer; dolly scales the
// distance; fly-look turns about the eye instead, and fly moves eye and
// target together. Focus frames a bounding sphere.

import { DEG, add, clamp, length, normalize, scale, sub, viewBasis, worldPerPixel, type Vec3, type View } from "./math";

export type EditorCamera = { target: Vec3; yaw: number; pitch: number; distance: number; fov: number };

const PITCH_LIMIT = 89 * DEG;

/** The unit vector from the target toward the eye. */
export function backVector(c: EditorCamera): Vec3 {
  const cp = Math.cos(c.pitch);
  return [cp * Math.sin(c.yaw), Math.sin(c.pitch), cp * Math.cos(c.yaw)];
}

export function eyeOf(c: EditorCamera): Vec3 {
  return add(c.target, scale(backVector(c), c.distance));
}

/** Viewports narrower than this keep their horizontal field instead of their vertical one. */
export const FOV_ASPECT = 1.25;

/**
 * The vertical field of view a viewport of this aspect draws with. Wide viewports keep the
 * camera's vertical field (a wider one shows more at the sides); narrower than FOV_ASPECT,
 * the horizontal field it would have at that aspect is kept, so a phone held upright still
 * shows the whole subject (and shows more above and below).
 */
export function effectiveFov(fov: number, aspect: number): number {
  if (aspect >= FOV_ASPECT) return fov;
  const h = Math.tan((fov * DEG) / 2) * FOV_ASPECT;
  return (2 * Math.atan(h / Math.max(aspect, 0.2))) / DEG;
}

export function viewOf(c: EditorCamera, aspect = FOV_ASPECT): View {
  return { eye: eyeOf(c), target: c.target, fov: effectiveFov(c.fov, aspect) };
}

export function orbit(c: EditorCamera, dYaw: number, dPitch: number): EditorCamera {
  return { ...c, yaw: c.yaw + dYaw, pitch: clamp(c.pitch + dPitch, -PITCH_LIMIT, PITCH_LIMIT) };
}

/** Slides the target by a pointer move of (dx, dy) CSS pixels in a viewport `h` pixels high. */
export function pan(c: EditorCamera, dx: number, dy: number, h: number): EditorCamera {
  const v = viewOf(c);
  const { right, up } = viewBasis(v);
  const k = worldPerPixel(v, c.target, h);
  return { ...c, target: add(c.target, add(scale(right, -dx * k), scale(up, dy * k))) };
}

export function dolly(c: EditorCamera, factor: number): EditorCamera {
  return { ...c, distance: clamp(c.distance * factor, 0.05, 500) };
}

/** Turns the view about the eye (the fly camera's mouse look): the eye stays put. */
export function look(c: EditorCamera, dYaw: number, dPitch: number): EditorCamera {
  const eye = eyeOf(c);
  const next = orbit(c, dYaw, dPitch);
  return { ...next, target: sub(eye, scale(backVector(next), c.distance)) };
}

/** Moves eye and target together by (right, world up, forward) metres. */
export function fly(c: EditorCamera, move: Vec3): EditorCamera {
  const { right, forward } = viewBasis(viewOf(c));
  const d = add(add(scale(right, move[0]), scale([0, 1, 0], move[1])), scale(forward, move[2]));
  return { ...c, target: add(c.target, d) };
}

/** Frames a sphere: the target at its centre, far enough back that it fills about two thirds of the height. */
export function focus(c: EditorCamera, center: Vec3, radius: number): EditorCamera {
  const r = Math.max(radius, 0.1);
  return { ...c, target: [...center] as Vec3, distance: clamp((r / Math.sin((c.fov * DEG) / 2)) * 1.15, 0.3, 200) };
}

/** A camera placed at `eye`, looking at `target`. */
export function lookFrom(eye: Vec3, target: Vec3, fov: number): EditorCamera {
  const back = sub(eye, target);
  const distance = length(back) || 1;
  const b = normalize(back);
  return { target: [...target] as Vec3, distance, fov, yaw: Math.atan2(b[0], b[2]), pitch: Math.asin(clamp(b[1], -1, 1)) };
}

/** Eases one camera toward another (the focus move), by fraction a of the way. */
export function blendCamera(a: EditorCamera, b: EditorCamera, t: number): EditorCamera {
  const l = (x: number, y: number) => x + (y - x) * t;
  let dy = b.yaw - a.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  return {
    target: [l(a.target[0], b.target[0]), l(a.target[1], b.target[1]), l(a.target[2], b.target[2])],
    yaw: a.yaw + dy * t,
    pitch: l(a.pitch, b.pitch),
    distance: Math.exp(l(Math.log(a.distance), Math.log(b.distance))),
    fov: l(a.fov, b.fov),
  };
}

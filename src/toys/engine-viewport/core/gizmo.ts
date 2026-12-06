// The transform gizmos' geometry and drag maths, without drawing: where each
// handle is on screen (so the overlay can draw it and the pointer can hit
// it), and what a drag from one pointer ray to another does to the node's
// transform. A handle keeps its size on screen: its length in world units is
// a number of pixels times the world size of a pixel at the gizmo.
//
// Translate follows the pointer exactly: along an axis, the point on the axis
// nearest the pointer's ray; in a plane, where the ray meets the plane.
// Rotate measures the angle swept about the axis in the ring's plane. Scale
// is the ratio of distances along the axis (or on screen, for the centre).
// Snapping rounds the movement (0.25 m, 15°, 0.1×), not the result.

import {
  add,
  axisAngle,
  closestOnLine,
  column,
  cross,
  decompose,
  dot,
  invert3,
  length,
  mat3Mul,
  mat3Vec,
  normalize,
  pixelRay,
  project,
  rayPlane,
  madd,
  scale,
  segmentDistance,
  sub,
  viewBasis,
  worldPerPixel,
  type Affine,
  type Ray,
  type Vec3,
  type View,
} from "./math";
import type { Transform } from "./scene";

export type GizmoMode = "translate" | "rotate" | "scale";
export type Space = "world" | "local";
export type Handle = "x" | "y" | "z" | "xy" | "yz" | "zx" | "view";

/** On-screen length of an axis handle, in CSS pixels. */
export const GIZMO_PX = 88;
export const SNAP = { translate: 0.25, rotate: 15, scale: 0.1 };

export type Frame = { origin: Vec3; axes: [Vec3, Vec3, Vec3]; size: number };

/** The gizmo's frame for a node with world transform `world`: its origin, axes, and length in world units. */
export function gizmoFrame(world: Affine, space: Space, mode: GizmoMode, view: View, h: number): Frame {
  const origin = world.t;
  const local = mode === "scale" || space === "local";
  const axes = (
    local
      ? [normalize(column(world.m, 0)), normalize(column(world.m, 1)), normalize(column(world.m, 2))]
      : [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ]
  ) as [Vec3, Vec3, Vec3];
  return { origin, axes, size: GIZMO_PX * worldPerPixel(view, origin, h) };
}

const AXIS_INDEX = { x: 0, y: 1, z: 2 } as const;
const PLANES = { xy: [0, 1], yz: [1, 2], zx: [2, 0] } as const;

/** A ring's points about an axis, in world space (for drawing and hit testing). */
export function ringPoints(f: Frame, axis: 0 | 1 | 2, n = 48): Vec3[] {
  const a = f.axes[(axis + 1) % 3];
  const b = f.axes[(axis + 2) % 3];
  const pts: Vec3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push(add(f.origin, add(scale(a, Math.cos(t) * f.size), scale(b, Math.sin(t) * f.size))));
  }
  return pts;
}

/** The corners of a plane handle's square, in world space. */
export function planeSquare(f: Frame, plane: "xy" | "yz" | "zx"): Vec3[] {
  const [i, j] = PLANES[plane];
  const a = scale(f.axes[i], f.size * 0.28);
  const b = scale(f.axes[j], f.size * 0.28);
  const a2 = scale(f.axes[i], f.size * 0.5);
  const b2 = scale(f.axes[j], f.size * 0.5);
  return [add(f.origin, add(a, b)), add(f.origin, add(a2, b)), add(f.origin, add(a2, b2)), add(f.origin, add(a, b2))];
}

function inPolygon(x: number, y: number, pts: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Which handle is under the pointer (x, y in CSS pixels), within `tolerance` pixels; null for none. */
export function hitHandle(
  f: Frame,
  mode: GizmoMode,
  view: View,
  w: number,
  h: number,
  x: number,
  y: number,
  tolerance = 8,
): Handle | null {
  const o = project(view, f.origin, w, h);
  if (o.z <= 0) return null;
  const best: { handle: Handle; d: number }[] = [];
  if (mode === "rotate") {
    for (const name of ["x", "y", "z"] as const) {
      const pts = ringPoints(f, AXIS_INDEX[name]).map((p) => project(view, p, w, h));
      let d = Infinity;
      for (let i = 1; i < pts.length; i++) d = Math.min(d, segmentDistance(x, y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
      best.push({ handle: name, d });
    }
  } else {
    if (Math.hypot(x - o.x, y - o.y) < Math.max(tolerance, 9)) return "view";
    if (mode === "translate") {
      for (const plane of ["xy", "yz", "zx"] as const) {
        const sq = planeSquare(f, plane).map((p) => project(view, p, w, h));
        if (inPolygon(x, y, sq)) return plane;
      }
    }
    for (const name of ["x", "y", "z"] as const) {
      const tip = project(view, madd(f.origin, f.axes[AXIS_INDEX[name]], f.size), w, h);
      best.push({ handle: name, d: segmentDistance(x, y, o.x, o.y, tip.x, tip.y) });
    }
  }
  best.sort((a, b) => a.d - b.d);
  return best[0] && best[0].d <= tolerance ? best[0].handle : null;
}

export type Drag = {
  mode: GizmoMode;
  handle: Handle;
  frame: Frame;
  start: Ray;
  /** The node's transform and the parent's world transform when the drag began. */
  transform: Transform;
  parent: Affine;
  world: Affine;
  view: View;
  /** The viewport size and the pointer's start, for screen-space handles. */
  w: number;
  h: number;
  x0: number;
  y0: number;
};

const snapTo = (v: number, step: number) => Math.round(v / step) * step;

/** How far the drag moved the node, in world space (translate). */
export function translateDelta(drag: Drag, ray: Ray, snap: boolean): Vec3 | null {
  const { frame, handle, start, view } = drag;
  const o = frame.origin;
  if (handle === "x" || handle === "y" || handle === "z") {
    const a = frame.axes[AXIS_INDEX[handle]];
    const s0 = closestOnLine(start, o, a);
    const s1 = closestOnLine(ray, o, a);
    if (s0 === null || s1 === null) return null;
    let s = s1 - s0;
    if (snap) s = snapTo(s, SNAP.translate);
    return scale(a, s);
  }
  // A plane handle, or the centre (the plane facing the camera).
  let n: Vec3;
  let basis: [Vec3, Vec3];
  if (handle === "view") {
    const b = viewBasis(view);
    n = b.forward;
    basis = [b.right, b.up];
  } else {
    const [i, j] = PLANES[handle];
    n = frame.axes[3 - i - j];
    basis = [frame.axes[i], frame.axes[j]];
  }
  const t0 = rayPlane(start, o, n);
  const t1 = rayPlane(ray, o, n);
  if (t0 === null || t1 === null) return null;
  const d = sub(madd(ray.o, ray.d, t1), madd(start.o, start.d, t0));
  let u = dot(d, basis[0]);
  let v = dot(d, basis[1]);
  if (snap) {
    u = snapTo(u, SNAP.translate);
    v = snapTo(v, SNAP.translate);
  }
  return add(scale(basis[0], u), scale(basis[1], v));
}

/** The angle swept about the handle's axis, in radians (rotate). */
export function rotateAngle(drag: Drag, ray: Ray, snap: boolean): number | null {
  const { frame, handle, start } = drag;
  if (handle !== "x" && handle !== "y" && handle !== "z") return null;
  const a = frame.axes[AXIS_INDEX[handle]];
  const o = frame.origin;
  const t0 = rayPlane(start, o, a);
  const t1 = rayPlane(ray, o, a);
  if (t0 === null || t1 === null) return null;
  const v0 = sub(madd(start.o, start.d, t0), o);
  const v1 = sub(madd(ray.o, ray.d, t1), o);
  if (length(v0) < 1e-6 || length(v1) < 1e-6) return null;
  let angle = Math.atan2(dot(cross(v0, v1), a), dot(v0, v1));
  if (snap) angle = (snapTo((angle * 180) / Math.PI, SNAP.rotate) * Math.PI) / 180;
  return angle;
}

/** The scale factor along the handle's axis, or uniform for the centre (scale). */
export function scaleFactor(drag: Drag, ray: Ray, x: number, y: number, snap: boolean): number | null {
  const { frame, handle, start, view, w, h } = drag;
  let f: number;
  if (handle === "view") {
    const o = project(view, frame.origin, w, h);
    const d0 = Math.max(Math.hypot(drag.x0 - o.x, drag.y0 - o.y), 4);
    f = Math.hypot(x - o.x, y - o.y) / d0;
  } else if (handle === "x" || handle === "y" || handle === "z") {
    const a = frame.axes[AXIS_INDEX[handle]];
    const s0 = closestOnLine(start, frame.origin, a);
    const s1 = closestOnLine(ray, frame.origin, a);
    if (s0 === null || s1 === null || Math.abs(s0) < 1e-6) return null;
    f = s1 / s0;
  } else return null;
  f = Math.max(0.01, f);
  if (snap) f = Math.max(0.1, snapTo(f, SNAP.scale));
  return f;
}

/** The node's new transform (in its parent's space) for a drag that reached `ray` at (x, y). */
export function dragTransform(drag: Drag, ray: Ray, x: number, y: number, snap: boolean): Transform | null {
  const t = drag.transform;
  const parentInv = invert3(drag.parent.m);
  if (drag.mode === "translate") {
    const delta = translateDelta(drag, ray, snap);
    if (!delta) return null;
    // A world-space step, into the parent's space (its linear part only: a step is a direction).
    const local = mat3Vec(parentInv, delta);
    return { ...t, position: add(t.position, local) };
  }
  if (drag.mode === "rotate") {
    const angle = rotateAngle(drag, ray, snap);
    if (angle === null) return null;
    const axis = drag.frame.axes[AXIS_INDEX[drag.handle as "x"]];
    // New local linear part: P⁻¹ · R(axis, angle) · P · M, where P is the parent's linear part.
    const M = mat3Mul(parentInv, mat3Mul(axisAngle(axis, angle), drag.world.m));
    const d = decompose({ m: M, t: [0, 0, 0] });
    return { ...t, rotation: d.rotation };
  }
  const f = scaleFactor(drag, ray, x, y, snap);
  if (f === null) return null;
  if (drag.handle === "view") return { ...t, scale: t.scale.map((s) => s * f) as Vec3 };
  const i = AXIS_INDEX[drag.handle as "x"];
  const s = [...t.scale] as Vec3;
  s[i] = Math.max(0.001, s[i] * f);
  return { ...t, scale: s };
}

/** The pointer's ray, for the drag maths. */
export function rayAt(view: View, x: number, y: number, w: number, h: number): Ray {
  return pixelRay(view, x, y, w, h);
}

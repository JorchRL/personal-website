// What the toggles show: the planner's rays and targets, the legs' zones, the
// IK chains with their joint limits, the support polygon with the body's
// centre over it, the path being followed, and the bare skeleton. All of it
// is redrawn every frame into one buffer of line segments (and one fan for the
// support polygon's fill), drawn over the scene without depth testing, in the
// site's print colours: paper, ink and the orange accent.

import * as THREE from "three";
import { toWorld, v3, type V3 } from "../core/math";
import { heightAt } from "../core/terrain";
import type { Walker } from "../core/walker";
import { PRINT } from "./palette";

export type OverlayFlags = {
  targets: boolean;
  zones: boolean;
  ik: boolean;
  support: boolean;
  skeleton: boolean;
};

const MAX_VERTS = 24000;
const MAX_FAN = 64;

export function buildOverlays() {
  const positions = new Float32Array(MAX_VERTS * 3);
  const colors = new Float32Array(MAX_VERTS * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.LineBasicMaterial({
    vertexColors: true,
    depthTest: false,
    transparent: true,
    opacity: 0.95,
    toneMapped: false,
    fog: false,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 10;

  const fanPositions = new Float32Array(MAX_FAN * 3 * 3);
  const fanGeometry = new THREE.BufferGeometry();
  fanGeometry.setAttribute("position", new THREE.BufferAttribute(fanPositions, 3).setUsage(THREE.DynamicDrawUsage));
  const fanMaterial = new THREE.MeshBasicMaterial({
    color: PRINT.paper,
    transparent: true,
    opacity: 0.16,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
  const fan = new THREE.Mesh(fanGeometry, fanMaterial);
  fan.frustumCulled = false;
  fan.renderOrder = 9;

  const group = new THREE.Group();
  group.add(fan, lines);

  const paper = new THREE.Color(PRINT.paper);
  const accent = new THREE.Color(PRINT.accent);
  const blue = new THREE.Color(PRINT.blue);
  const dim = new THREE.Color(PRINT.paper).multiplyScalar(0.45);
  let count = 0;

  const line = (a: V3, b: V3, col: THREE.Color) => {
    if (count + 2 > MAX_VERTS) return;
    for (const p of [a, b]) {
      positions[count * 3] = p.x;
      positions[count * 3 + 1] = p.y;
      positions[count * 3 + 2] = p.z;
      colors[count * 3] = col.r;
      colors[count * 3 + 1] = col.g;
      colors[count * 3 + 2] = col.b;
      count++;
    }
  };
  const cross = (p: V3, r: number, col: THREE.Color) => {
    line(v3(p.x - r, p.y, p.z), v3(p.x + r, p.y, p.z), col);
    line(v3(p.x, p.y, p.z - r), v3(p.x, p.y, p.z + r), col);
    line(v3(p.x, p.y - r, p.z), v3(p.x, p.y + r, p.z), col);
  };
  /** A circle lying on the ground, draped over it. */
  const groundCircle = (w: Walker, c: V3, r: number, col: THREE.Color, segments = 28) => {
    let prev: V3 | null = null;
    for (let k = 0; k <= segments; k++) {
      const a = (k / segments) * Math.PI * 2;
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      const p = v3(x, heightAt(w.terrain, x, z) + 0.02, z);
      if (prev) line(prev, p, col);
      prev = p;
    }
  };
  /** An arc in the plane spanned by unit vectors u and v around c, from angle a0 to a1. */
  const arc = (c: V3, u: V3, vv: V3, r: number, a0: number, a1: number, col: THREE.Color, segments = 14) => {
    let prev: V3 | null = null;
    for (let k = 0; k <= segments; k++) {
      const a = a0 + ((a1 - a0) * k) / segments;
      const p = v3(
        c.x + (u.x * Math.cos(a) + vv.x * Math.sin(a)) * r,
        c.y + (u.y * Math.cos(a) + vv.y * Math.sin(a)) * r,
        c.z + (u.z * Math.cos(a) + vv.z * Math.sin(a)) * r,
      );
      if (prev) line(prev, p, col);
      prev = p;
    }
  };

  const update = (w: Walker, flags: OverlayFlags, path: V3[]) => {
    count = 0;
    let fanCount = 0;
    const b = w.body;
    const B = b.basis;

    if (flags.targets) {
      for (const foot of w.feet) {
        const p = foot.plan;
        // The ray, from above down to the ground it hit.
        line(p.rayFrom, p.target, accent);
        cross(p.target, 0.06, accent);
        for (const t of p.tried) cross(t, 0.025, blue);
        // A foot in the air: where it is heading.
        if (!foot.contact) line(foot.pos, p.target, dim);
      }
    }

    if (flags.zones) {
      for (let i = 0; i < w.legs.length; i++) {
        const p = w.feet[i].plan;
        groundCircle(w, p.home, p.zone, paper);
        cross(v3(p.home.x, p.home.y + 0.02, p.home.z), 0.035, paper);
      }
    }

    if (flags.ik || flags.skeleton) {
      const bone = paper;
      for (let i = 0; i < w.legs.length; i++) {
        const leg = w.legs[i];
        const pose = w.feet[i].pose;
        const j = pose.joints;
        for (let k = 0; k < 4; k++) line(j[k], j[k + 1], bone);
        for (let k = 1; k < 5; k++) cross(j[k], 0.018, bone);
        if (flags.ik) {
          // The hip's yaw range, flat in the body's frame around the mount.
          const fwd = B.fwd;
          const right = B.right;
          arc(j[0], fwd, right, 0.16, leg.restYaw - leg.yawLimit, leg.restYaw + leg.yawLimit, accent);
          // The knee's range, in the leg's plane, around the knee, from the femur's direction.
          const out = v3(
            fwd.x * Math.cos(pose.yaw) + right.x * Math.sin(pose.yaw),
            fwd.y * Math.cos(pose.yaw) + right.y * Math.sin(pose.yaw),
            fwd.z * Math.cos(pose.yaw) + right.z * Math.sin(pose.yaw),
          );
          const femurAbs = pose.angles[0];
          const knee = leg.limits[1];
          arc(j[2], out, B.up, 0.11, femurAbs + knee.min, femurAbs + knee.max, accent);
          const ankle = leg.limits[2];
          const tibiaAbs = femurAbs + pose.angles[1];
          arc(j[3], out, B.up, 0.07, tibiaAbs + ankle.min, tibiaAbs + ankle.max, accent);
          // A leg that cannot reach its foot: the gap, in orange.
          if (pose.error > 0.01) line(j[4], w.feet[i].pos, accent);
        }
      }
      // The body's axes and the secondary chains.
      const o = b.pos;
      line(o, toWorld(o, B, v3(0.35, 0, 0)), paper);
      line(o, toWorld(o, B, v3(0, 0.2, 0)), paper);
      line(toWorld(o, B, v3(0, 0, -0.15)), toWorld(o, B, v3(0, 0, 0.15)), paper);
      if (flags.skeleton) {
        for (const chain of [w.tail, ...w.antennae]) {
          const p = chain.points;
          for (let k = 0; k < p.length - 1; k++) line(p[k], p[k + 1], paper);
        }
        const tipP = w.tail.points[w.tail.points.length - 1];
        cross(tipP, 0.04, accent);
      }
    }

    if (flags.support) {
      const hull = w.support.hull;
      const stable = w.support.margin > 0;
      const col = stable ? paper : accent;
      const on = (x: number, z: number) => v3(x, heightAt(w.terrain, x, z) + 0.03, z);
      for (let k = 0; k < hull.length; k++) {
        const a = hull[k];
        const c2 = hull[(k + 1) % hull.length];
        if (hull.length > 1) line(on(a.x, a.z), on(c2.x, c2.z), col);
      }
      // The body's centre, dropped onto the ground.
      const c = toWorld(b.pos, B, v3(0, 0, b.sway));
      const g = on(c.x, c.z);
      line(c, g, col);
      groundCircle(w, g, 0.05, col, 12);
      if (hull.length >= 3) {
        const centre = hull.reduce((s, p) => ({ x: s.x + p.x / hull.length, z: s.z + p.z / hull.length }), { x: 0, z: 0 });
        const cy = hull.reduce((s, p) => s + heightAt(w.terrain, p.x, p.z), 0) / hull.length + 0.03;
        for (let k = 0; k < hull.length && fanCount < MAX_FAN; k++) {
          const a = hull[k];
          const c2 = hull[(k + 1) % hull.length];
          const tri = [v3(centre.x, cy, centre.z), on(a.x, a.z), on(c2.x, c2.z)];
          for (const p of tri) {
            fanPositions[fanCount * 3] = p.x;
            fanPositions[fanCount * 3 + 1] = p.y;
            fanPositions[fanCount * 3 + 2] = p.z;
            fanCount++;
          }
        }
      }
      fanMaterial.color.set(stable ? PRINT.paper : PRINT.accent);
    }

    // The path being followed, always: the points clicked, joined on the ground.
    let prev: V3 | null = null;
    for (const p of path) {
      const g = v3(p.x, heightAt(w.terrain, p.x, p.z) + 0.03, p.z);
      groundCircle(w, g, 0.12, accent, 16);
      if (prev) line(prev, g, accent);
      prev = g;
    }
    if (path.length) line(v3(b.pos.x, heightAt(w.terrain, b.pos.x, b.pos.z) + 0.03, b.pos.z), v3(path[0].x, heightAt(w.terrain, path[0].x, path[0].z) + 0.03, path[0].z), accent);

    geometry.setDrawRange(0, count);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
    fanGeometry.setDrawRange(0, fanCount);
    fanGeometry.attributes.position.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose() {
      geometry.dispose();
      material.dispose();
      fanGeometry.dispose();
      fanMaterial.dispose();
    },
  };
}

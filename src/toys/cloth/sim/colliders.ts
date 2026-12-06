// Collisions with analytic shapes (sphere, capsule, rounded box, the ground)
// and with thrown balls. Each shape is a signed distance function; a particle
// closer than the cloth's thickness is pushed out along the normal, then
// friction takes off its sliding: all of it while the slide is under μ times
// the push (static), else μ times the push (kinetic). Applied every substep,
// a push of g Δt² a substep gives the kinetic friction μ m g of a resting
// particle. Balls are rigid spheres; a ball and a particle push each other in
// proportion to their inverse masses, so cloth can catch a ball.

import type { World } from "./world";

export type Vec3 = [number, number, number];

export type Shape =
  | { kind: "sphere"; c: Vec3; r: number }
  | { kind: "capsule"; a: Vec3; b: Vec3; r: number }
  | { kind: "box"; c: Vec3; h: Vec3; round: number; yaw: number }
  | { kind: "ground"; y: number };

export type Ball = { x: Vec3; p: Vec3; v: Vec3; r: number; m: number; age: number };

/** Signed distance from (px, py, pz) to the shape; the outward normal goes into `n`. */
export function sdf(s: Shape, px: number, py: number, pz: number, n: Float64Array): number {
  switch (s.kind) {
    case "ground":
      n[0] = 0; n[1] = 1; n[2] = 0;
      return py - s.y;
    case "sphere": {
      const dx = px - s.c[0], dy = py - s.c[1], dz = pz - s.c[2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-12) { n[0] = 0; n[1] = 1; n[2] = 0; return -s.r; }
      n[0] = dx / l; n[1] = dy / l; n[2] = dz / l;
      return l - s.r;
    }
    case "capsule": {
      const ax = s.b[0] - s.a[0], ay = s.b[1] - s.a[1], az = s.b[2] - s.a[2];
      const qx = px - s.a[0], qy = py - s.a[1], qz = pz - s.a[2];
      const t = Math.max(0, Math.min(1, (qx * ax + qy * ay + qz * az) / (ax * ax + ay * ay + az * az)));
      const dx = qx - ax * t, dy = qy - ay * t, dz = qz - az * t;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-12) { n[0] = 0; n[1] = 1; n[2] = 0; return -s.r; }
      n[0] = dx / l; n[1] = dy / l; n[2] = dz / l;
      return l - s.r;
    }
    case "box": {
      // Into the box's frame (turned by yaw about the vertical).
      const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw);
      const rx = px - s.c[0], ry = py - s.c[1], rz = pz - s.c[2];
      const lx = cs * rx - sn * rz, lz = sn * rx + cs * rz;
      const hx = s.h[0] - s.round, hy = s.h[1] - s.round, hz = s.h[2] - s.round;
      const qx = Math.abs(lx) - hx, qy = Math.abs(ry) - hy, qz = Math.abs(lz) - hz;
      let nx: number, ny: number, nz: number, d: number;
      if (qx > 0 || qy > 0 || qz > 0) {
        const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
        const l = Math.sqrt(ox * ox + oy * oy + oz * oz);
        nx = (ox / l) * Math.sign(lx); ny = (oy / l) * Math.sign(ry); nz = (oz / l) * Math.sign(lz);
        d = l - s.round;
      } else {
        nx = ny = nz = 0;
        if (qx >= qy && qx >= qz) nx = Math.sign(lx) || 1;
        else if (qy >= qz) ny = Math.sign(ry) || 1;
        else nz = Math.sign(lz) || 1;
        d = Math.max(qx, qy, qz) - s.round;
      }
      // Back to the world's frame.
      n[0] = cs * nx + sn * nz; n[1] = ny; n[2] = -sn * nx + cs * nz;
      return d;
    }
  }
}

const N = new Float64Array(3);

/** Pushes every free particle out of every shape to `thickness`, with friction μ. */
export function collideShapes(world: World, shapes: Shape[], thickness: number, mu: number) {
  const { x, p, w, n } = world;
  for (let i = 0; i < n; i++) {
    if (w[i] === 0) continue;
    const i3 = i * 3;
    for (const s of shapes) {
      const d = sdf(s, x[i3], x[i3 + 1], x[i3 + 2], N);
      if (d >= thickness) continue;
      const push = thickness - d;
      x[i3] += N[0] * push;
      x[i3 + 1] += N[1] * push;
      x[i3 + 2] += N[2] * push;
      friction(x, p, i3, N, push, mu, 0, 0, 0);
      // Penetration the particle already had at the start of the substep is
      // put right without turning into speed: the start moves out with it
      // (as Macklin et al. do in "Unified Particle Physics", 2014).
      const nx = N[0], ny = N[1], nz = N[2];
      const dp = sdf(s, p[i3], p[i3 + 1], p[i3 + 2], N);
      const pre = Math.min(Math.max(thickness - dp, 0), push);
      if (pre > 0) {
        p[i3] += nx * pre;
        p[i3 + 1] += ny * pre;
        p[i3 + 2] += nz * pre;
      }
    }
  }
}

/** Takes the sliding (displacement this substep along the surface, relative to a surface moving by m) off particle i3. */
function friction(x: Float64Array, p: Float64Array, i3: number, nrm: Float64Array, push: number, mu: number, mx: number, my: number, mz: number) {
  const dx = x[i3] - p[i3] - mx, dy = x[i3 + 1] - p[i3 + 1] - my, dz = x[i3 + 2] - p[i3 + 2] - mz;
  const dn = dx * nrm[0] + dy * nrm[1] + dz * nrm[2];
  const tx = dx - dn * nrm[0], ty = dy - dn * nrm[1], tz = dz - dn * nrm[2];
  const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (tl < 1e-15) return;
  const k = tl < mu * push ? 1 : Math.min((mu * push) / tl, 1);
  x[i3] -= tx * k;
  x[i3 + 1] -= ty * k;
  x[i3 + 2] -= tz * k;
}

/** Balls: gravity and a step, each substep (velocities come from positions afterwards). */
export function integrateBalls(balls: Ball[], g: number, dt: number) {
  for (const b of balls) {
    b.v[1] -= g * dt;
    for (let k = 0; k < 3; k++) {
      b.p[k] = b.x[k];
      b.x[k] += b.v[k] * dt;
    }
  }
}

/** Balls against particles (both pushed, by inverse mass) and against the shapes. */
export function collideBalls(world: World, balls: Ball[], shapes: Shape[], thickness: number, mu: number) {
  const { x, p, w, n } = world;
  for (const b of balls) {
    const wb = 1 / b.m;
    const reach = b.r + thickness;
    for (let i = 0; i < n; i++) {
      const wi = w[i];
      const i3 = i * 3;
      const dx = x[i3] - b.x[0], dy = x[i3 + 1] - b.x[1], dz = x[i3 + 2] - b.x[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= reach * reach || d2 < 1e-18) continue;
      const l = Math.sqrt(d2);
      const push = reach - l;
      N[0] = dx / l; N[1] = dy / l; N[2] = dz / l;
      const ws = wi + wb;
      const sp = (push * wi) / ws, sb = (push * wb) / ws;
      x[i3] += N[0] * sp; x[i3 + 1] += N[1] * sp; x[i3 + 2] += N[2] * sp;
      b.x[0] -= N[0] * sb; b.x[1] -= N[1] * sb; b.x[2] -= N[2] * sb;
      if (wi > 0) friction(x, p, i3, N, sp, mu, b.x[0] - b.p[0], b.x[1] - b.p[1], b.x[2] - b.p[2]);
    }
    for (const s of shapes) {
      const d = sdf(s, b.x[0], b.x[1], b.x[2], N);
      if (d >= b.r) continue;
      const push = b.r - d;
      for (let k = 0; k < 3; k++) b.x[k] += N[k] * push;
      // Rolling contact: a ball keeps most of its sliding.
      const tx = b.x[0] - b.p[0], ty = b.x[1] - b.p[1], tz = b.x[2] - b.p[2];
      const dn = tx * N[0] + ty * N[1] + tz * N[2];
      const k = Math.min((0.2 * mu * push) / Math.max(Math.hypot(tx - dn * N[0], ty - dn * N[1], tz - dn * N[2]), 1e-12), 1);
      b.x[0] -= (tx - dn * N[0]) * k;
      b.x[1] -= (ty - dn * N[1]) * k;
      b.x[2] -= (tz - dn * N[2]) * k;
    }
  }
}

/** Balls' velocities from their positions (no bounce: contacts are inelastic). */
export function updateBalls(balls: Ball[], dt: number) {
  for (const b of balls) {
    for (let k = 0; k < 3; k++) b.v[k] = (b.x[k] - b.p[k]) / dt;
    b.age += dt;
  }
}

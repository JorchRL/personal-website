// Air on cloth, per triangle. The wind is a steady horizontal flow with gusts:
// travelling waves of speed along the wind, and a slower sideways sway, so the
// air is not uniform and a flag ripples. Each triangle moves through the air at
// u = (its mean velocity) − (the wind at its centre); the air pushes back with
//
//   drag  F_D = −½ ρ C_D A cosθ |u|² û
//   lift  F_L = −½ ρ C_L A cosθ |u|² (n̂ − cosθ û)
//
// where A is its area, n̂ its normal turned to face u and cosθ = n̂·û. Drag
// goes with the area the triangle shows the flow; lift, across the flow, goes
// as cosθ sinθ, largest at 45° and nothing face-on or edge-on (a thin plate).
// A third of each force goes to each corner. With no wind it is plain air
// resistance, which is why a sheet floats down instead of dropping.

import type { World } from "./world";

export const AIR_DENSITY = 1.2;

export type Wind = {
  /** m/s, and the direction it blows toward, in the ground plane (radians from +x toward +z). */
  speed: number;
  azimuth: number;
  /** 0–1: how much the gusts vary the speed. */
  gust: number;
  drag: number;
  lift: number;
};

/** The wind at each cloth triangle's centre at time t, into `out` (3 per triangle). */
export function windField(world: World, wind: Wind, t: number, out: Float64Array) {
  const { x, tris, bodies } = world;
  const dx = Math.cos(wind.azimuth), dz = Math.sin(wind.azimuth);
  for (const body of bodies) {
    if (body.kind !== "cloth") continue;
    for (let k = body.triStart; k < body.triEnd; k++) {
      const a = tris[k * 3] * 3, b = tris[k * 3 + 1] * 3, c = tris[k * 3 + 2] * 3;
      const cx = (x[a] + x[b] + x[c]) / 3, cy = (x[a + 1] + x[b + 1] + x[c + 1]) / 3, cz = (x[a + 2] + x[b + 2] + x[c + 2]) / 3;
      const along = cx * dx + cz * dz;
      const across = cz * dx - cx * dz;
      // Gusts travel downwind at the wind's speed: broad swells of speed, and
      // eddies under a metre across that turn the flow from side to side
      // (what sets a flag rippling; the drag and lift above are quasi-static
      // and would not start a flutter by themselves).
      const s = Math.max(wind.speed, 0.5);
      const phase = along - s * t;
      const g =
        1 +
        wind.gust *
          (0.4 * Math.sin(1.7 * phase + 0.6 * across) +
            0.25 * Math.sin(3.1 * phase - 1.3 * cy + 1.9) +
            0.2 * Math.sin(0.43 * t + 0.8 * across));
      const sway =
        wind.gust * (0.22 * Math.sin(0.9 * (along - 0.6 * s * t) + 2.3 * cy + 0.7) + 0.2 * Math.sin(7.3 * phase + 1.7 * cy + 0.3 * across));
      const lift = wind.gust * (0.08 * Math.sin(1.3 * phase + 1.1 * across + 4.2) + 0.1 * Math.sin(6.1 * phase - 2.9 * across + 1.1));
      const v = wind.speed * Math.max(g, 0);
      out[k * 3] = v * dx - wind.speed * sway * dz;
      out[k * 3 + 1] = wind.speed * lift;
      out[k * 3 + 2] = v * dz + wind.speed * sway * dx;
    }
  }
}

/** Adds each cloth triangle's drag and lift to the forces `f` (3 per particle, N). */
export function aeroForces(world: World, wind: Wind, air: Float64Array, f: Float64Array) {
  const { x, v, tris, bodies } = world;
  const half = 0.5 * AIR_DENSITY;
  for (const body of bodies) {
    if (body.kind !== "cloth") continue;
    for (let k = body.triStart; k < body.triEnd; k++) {
      const ia = tris[k * 3] * 3, ib = tris[k * 3 + 1] * 3, ic = tris[k * 3 + 2] * 3;
      const ux = (v[ia] + v[ib] + v[ic]) / 3 - air[k * 3];
      const uy = (v[ia + 1] + v[ib + 1] + v[ic + 1]) / 3 - air[k * 3 + 1];
      const uz = (v[ia + 2] + v[ib + 2] + v[ic + 2]) / 3 - air[k * 3 + 2];
      const u2 = ux * ux + uy * uy + uz * uz;
      if (u2 < 1e-10) continue;
      const ex = x[ib] - x[ia], ey = x[ib + 1] - x[ia + 1], ez = x[ib + 2] - x[ia + 2];
      const gx = x[ic] - x[ia], gy = x[ic + 1] - x[ia + 1], gz = x[ic + 2] - x[ia + 2];
      let nx = ey * gz - ez * gy, ny = ez * gx - ex * gz, nz = ex * gy - ey * gx;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nl < 1e-14) continue;
      const area = nl / 2;
      nx /= nl; ny /= nl; nz /= nl;
      const ul = Math.sqrt(u2);
      const hx = ux / ul, hy = uy / ul, hz = uz / ul;
      let cos = nx * hx + ny * hy + nz * hz;
      if (cos < 0) {
        nx = -nx; ny = -ny; nz = -nz;
        cos = -cos;
      }
      const q = half * area * cos * u2;
      const fd = -q * wind.drag;
      const fl = -q * wind.lift;
      const fx = (fd * hx + fl * (nx - cos * hx)) / 3;
      const fy = (fd * hy + fl * (ny - cos * hy)) / 3;
      const fz = (fd * hz + fl * (nz - cos * hz)) / 3;
      f[ia] += fx; f[ia + 1] += fy; f[ia + 2] += fz;
      f[ib] += fx; f[ib + 1] += fy; f[ib + 2] += fz;
      f[ic] += fx; f[ic + 1] += fy; f[ic + 2] += fz;
    }
  }
}

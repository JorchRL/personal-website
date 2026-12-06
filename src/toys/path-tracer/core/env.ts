// The environment light: a latitude–longitude map of radiance made by code
// (a studio, a dusk sky with a low sun, a night sky, an overcast sky, the
// white furnace), and the tables that importance-sample it.
//
// Map: W × H texels, row 0 at the zenith. A direction maps to
//   u = φ / 2π + 1/2 with φ = atan2(z, x),   v = θ / π with θ = acos(y).
// The sampler draws texels in proportion to luminance × sin θ (the solid
// angle a texel covers), piecewise constant in (u, v). Then
//   pdf(ω) = p(u, v) / (2π² sin θ),
// with p the normalised texel weight. The shader stores p in the map's alpha
// channel, and the cumulative tables in a second texture.

import type { Environment } from "./scene";
import { luminance, type Vec3 } from "./vec";

export const ENV_W = 512;
export const ENV_H = 256;

export type EnvMap = {
  width: number;
  height: number;
  /** RGBA per texel: linear radiance, and the texel's density p(u, v) in alpha. */
  texels: Float32Array;
  /** (W + 1) × (H + 1): row j < H is that row's CDF over columns; row H is the marginal CDF over rows. */
  cdf: Float32Array;
  /** Mean radiance over the sphere, luminance: the light picker's estimate of the sky's power. */
  meanLuminance: number;
};

export function dirToUv(d: Vec3): [number, number] {
  const phi = Math.atan2(d[2], d[0]);
  const theta = Math.acos(Math.max(-1, Math.min(1, d[1])));
  return [phi / (2 * Math.PI) + 0.5, theta / Math.PI];
}

export function uvToDir(u: number, v: number): Vec3 {
  const phi = (u - 0.5) * 2 * Math.PI;
  const theta = v * Math.PI;
  const s = Math.sin(theta);
  return [s * Math.cos(phi), Math.cos(theta), s * Math.sin(phi)];
}

// ---------------------------------------------------------------------------
// The skies. Each is a function of direction; all are original.
// ---------------------------------------------------------------------------

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** A small disc of radiance around `dir` with an angular radius `radius` (radians) and a soft limb. */
function disc(d: Vec3, dir: Vec3, radius: number, soft: number): number {
  const c = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
  const ang = Math.acos(Math.max(-1, Math.min(1, c)));
  return 1 - smooth(radius - soft, radius + soft, ang);
}

function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function sky(kind: Environment["kind"], d: Vec3, u: number, v: number): Vec3 {
  const y = d[1];
  switch (kind) {
    case "white":
      return [1, 1, 1];
    case "studio": {
      // A dim grey room: a lighter ceiling, a darker floor, and two broad soft panels to the left and behind.
      const base = mix3([0.05, 0.045, 0.04], [0.16, 0.16, 0.17], smooth(-0.3, 0.6, y));
      const key = [-0.82, 0.38, 0.42] as Vec3;
      const kl = Math.hypot(...key);
      const k: Vec3 = [key[0] / kl, key[1] / kl, key[2] / kl];
      const panel = Math.pow(Math.max(0, d[0] * k[0] + d[1] * k[1] + d[2] * k[2]), 18) * 2.4;
      const back = Math.pow(Math.max(0, -d[2] * 0.9 + d[1] * 0.44), 10) * 0.9;
      return plus(base, plus(scale([1.0, 0.86, 0.7], panel), scale([0.55, 0.66, 0.85], back)));
    }
    case "dusk": {
      // Deep blue overhead, amber at the horizon, a low warm sun, a dark ground.
      const sunDir: Vec3 = (() => {
        const el = 0.07;
        const az = -2.25;
        return [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
      })();
      const toward = Math.max(0, d[0] * sunDir[0] + d[2] * sunDir[2]) / Math.max(1e-4, Math.hypot(d[0], d[2]));
      const horizon = Math.exp(-Math.max(0, y) * 7);
      let c = mix3([0.03, 0.06, 0.16], [0.75, 0.32, 0.1], horizon * (0.45 + 0.55 * toward * toward));
      c = plus(c, scale([1.0, 0.55, 0.25], Math.exp(-Math.max(0, y) * 18) * Math.pow(toward, 8) * 1.6));
      if (y < 0) c = mix3(c, [0.02, 0.018, 0.02], smooth(0, -0.08, y));
      const s = disc(d, sunDir, 0.035, 0.006);
      return plus(c, scale([1.0, 0.62, 0.32], s * 600));
    }
    case "night": {
      // Navy sky, a faint warm glow on one horizon (a distant town), stars, a cool moon.
      const moon: Vec3 = (() => {
        const el = 0.62;
        const az = 2.4;
        return [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
      })();
      let c = mix3([0.006, 0.009, 0.022], [0.012, 0.02, 0.05], smooth(-0.1, 0.5, y));
      const glow = Math.exp(-Math.max(0, y) * 14) * Math.pow(Math.max(0, -d[0] * 0.8 - d[2] * 0.6), 2);
      c = plus(c, scale([0.09, 0.045, 0.02], glow));
      if (y < 0) c = mix3(c, [0.004, 0.004, 0.006], smooth(0, -0.05, y));
      if (y > 0.05) {
        const ix = Math.floor(u * ENV_W);
        const iy = Math.floor(v * ENV_H);
        const h = hash2(ix, iy);
        if (h > 0.9965) c = plus(c, scale([0.8, 0.85, 1.0], (h - 0.9965) * 900 * smooth(0.05, 0.3, y)));
      }
      const m = disc(d, moon, 0.03, 0.004);
      return plus(c, scale([0.8, 0.86, 1.0], m * 26));
    }
    case "overcast": {
      // The CIE overcast sky's falloff, (1 + 2 cos θ) / 3, over a grey ground.
      if (y < 0) return [0.06, 0.06, 0.06];
      return scale([0.92, 0.95, 1.0], (1 + 2 * y) / 3);
    }
  }
}

/** Builds the map and its sampling tables. */
export function buildEnv(env: Environment, width = ENV_W, height = ENV_H): EnvMap {
  const texels = new Float32Array(width * height * 4);
  const weights = new Float64Array(width * height);
  let lumSum = 0;
  let solidSum = 0;
  for (let j = 0; j < height; j++) {
    const v = (j + 0.5) / height;
    const sinT = Math.sin(v * Math.PI);
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width;
      const c = scale(sky(env.kind, uvToDir(u, v), u, v), env.strength);
      const o = (j * width + i) * 4;
      texels[o] = c[0];
      texels[o + 1] = c[1];
      texels[o + 2] = c[2];
      const l = luminance(c);
      weights[j * width + i] = l * sinT;
      lumSum += l * sinT;
      solidSum += sinT;
    }
  }
  const cdf = new Float32Array((width + 1) * (height + 1));
  const rowSums = new Float64Array(height);
  let total = 0;
  for (let j = 0; j < height; j++) {
    let s = 0;
    for (let i = 0; i < width; i++) s += weights[j * width + i];
    rowSums[j] = s;
    total += s;
    // Row CDF; an all-black row samples uniformly.
    let acc = 0;
    const o = j * (width + 1);
    cdf[o] = 0;
    for (let i = 0; i < width; i++) {
      acc += s > 0 ? weights[j * width + i] / s : 1 / width;
      cdf[o + i + 1] = acc;
    }
    cdf[o + width] = 1;
  }
  const m = height * (width + 1);
  let acc = 0;
  cdf[m] = 0;
  for (let j = 0; j < height; j++) {
    acc += total > 0 ? rowSums[j] / total : 1 / height;
    cdf[m + j + 1] = acc;
  }
  cdf[m + height] = 1;
  // p(u, v) per texel: weight / (total / (W·H)). Black rows sampled uniformly keep a consistent density.
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const rowP = total > 0 ? rowSums[j] / total : 1 / height;
      const colP = rowSums[j] > 0 ? weights[j * width + i] / rowSums[j] : 1 / width;
      texels[(j * width + i) * 4 + 3] = rowP * colP * width * height;
    }
  }
  return { width, height, texels, cdf, meanLuminance: solidSum > 0 ? lumSum / solidSum : 0 };
}

/** Index of the interval [cdf[k], cdf[k+1]) holding x, by binary search over n intervals at `offset`. */
function findInterval(cdf: Float32Array, offset: number, n: number, x: number): number {
  let lo = 0;
  let hi = n;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cdf[offset + mid] <= x) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Draws a direction from the map; returns it with its solid-angle density. The shader's sampleEnv does the same. */
export function sampleEnv(map: EnvMap, u: [number, number]): { dir: Vec3; pdf: number } {
  const { width: W, height: H, cdf } = map;
  const m = H * (W + 1);
  const j = findInterval(cdf, m, H, u[0]);
  const r0 = cdf[m + j];
  const r1 = cdf[m + j + 1];
  const dv = r1 > r0 ? (u[0] - r0) / (r1 - r0) : 0.5;
  const o = j * (W + 1);
  const i = findInterval(cdf, o, W, u[1]);
  const c0 = cdf[o + i];
  const c1 = cdf[o + i + 1];
  const du = c1 > c0 ? (u[1] - c0) / (c1 - c0) : 0.5;
  const uu = (i + Math.min(0.9999, Math.max(0, du))) / W;
  const vv = (j + Math.min(0.9999, Math.max(0, dv))) / H;
  const dir = uvToDir(uu, vv);
  return { dir, pdf: envPdf(map, dir) };
}

/** Solid-angle density of drawing `dir` from the map. */
export function envPdf(map: EnvMap, dir: Vec3): number {
  const [u, v] = dirToUv(dir);
  const i = Math.min(map.width - 1, Math.max(0, Math.floor(u * map.width)));
  const j = Math.min(map.height - 1, Math.max(0, Math.floor(v * map.height)));
  const p = map.texels[(j * map.width + i) * 4 + 3];
  const sinT = Math.sqrt(Math.max(0, 1 - dir[1] * dir[1]));
  return sinT > 1e-6 ? p / (2 * Math.PI * Math.PI * sinT) : 0;
}

// The comparison (and fallback) ocean: a sum of Gerstner (trochoidal) waves
// drawn from the same spectrum. The spectrum's frequency range is cut into
// log-spaced bins; each bin becomes one wave carrying that bin's variance
// (A = √(2 S(ω) Δω)), with a direction drawn from the spectrum's spread at
// that frequency and a random phase. A few dozen waves cannot carry what a
// 256² FFT does, which is the point of showing both: the sum repeats, and its
// crests line up in a pattern the eye finds within seconds.
//
// The same sum runs in the water's vertex and fragment shaders; this CPU
// copy is what the boat floats on in this mode.

import { G, jonswapPeak, seeded, waveSpectrum, type SeaParams } from "./spectrum";

export const GERSTNER_WAVES = 40;

export type Wave = { dx: number; dz: number; k: number; w: number; amp: number; phase: number };

/** S(ω) and the angular distribution of Ψ at k(ω), on a grid of directions. */
function slice(p: SeaParams, w: number, angles: number) {
  const k = (w * w) / G;
  const dkdw = (2 * w) / G;
  const pdf = new Float64Array(angles);
  let sum = 0;
  for (let j = 0; j < angles; j++) {
    const a = p.windDir - Math.PI + ((j + 0.5) * 2 * Math.PI) / angles;
    pdf[j] = waveSpectrum(k * Math.cos(a), k * Math.sin(a), p);
    sum += pdf[j];
  }
  // S(ω) = ∫ Ψ(k, θ) k dθ · dk/dω
  return { k, s: sum * ((2 * Math.PI) / angles) * k * dkdw, pdf, sum };
}

export function gerstnerWaves(p: SeaParams, count = GERSTNER_WAVES, seed = 7): Wave[] {
  const random = seeded(seed);
  // The peak: JONSWAP's own; for Phillips, PM's ωp = 0.855 g / U.
  const wp = p.kind === "jonswap" ? jonswapPeak(p.wind, p.fetch) : (0.855 * G) / p.wind;
  const lo = Math.log(0.55 * wp);
  const hi = Math.log(Math.min(14 * wp, 9));
  const angles = 96;
  const waves: Wave[] = [];
  for (let i = 0; i < count; i++) {
    const a = lo + ((hi - lo) * i) / count;
    const b = lo + ((hi - lo) * (i + 1)) / count;
    const w = Math.exp(a + (b - a) * (0.25 + 0.5 * random()));
    const { k, s, pdf, sum } = slice(p, w, angles);
    if (sum <= 0 || s <= 0) continue;
    // A direction drawn from the spread at this frequency (inverse CDF).
    let pick = random() * sum;
    let j = 0;
    while (j < angles - 1 && pick > pdf[j]) pick -= pdf[j++];
    const theta = p.windDir - Math.PI + ((j + random()) * 2 * Math.PI) / angles;
    waves.push({
      dx: Math.cos(theta),
      dz: Math.sin(theta),
      k,
      w,
      amp: Math.sqrt(2 * s * (Math.exp(b) - Math.exp(a))),
      phase: random() * 2 * Math.PI,
    });
  }
  return waves;
}

export type SurfaceSample = { height: number; nx: number; ny: number; nz: number };

/**
 * The displaced surface at world position (x, z): the rest point p whose
 * displaced position lands on (x, z), found by fixed-point iteration
 * p ← (x, z) − λ D(p), then its height and normal.
 */
export function gerstnerSample(waves: Wave[], chop: number, t: number, x: number, z: number, out: SurfaceSample) {
  let px = x;
  let pz = z;
  for (let it = 0; it < 4; it++) {
    let dx = 0;
    let dz = 0;
    for (const v of waves) {
      const s = Math.sin(v.k * (v.dx * px + v.dz * pz) - v.w * t + v.phase);
      dx -= v.dx * v.amp * s;
      dz -= v.dz * v.amp * s;
    }
    px = x - chop * dx;
    pz = z - chop * dz;
  }
  let h = 0;
  let hx = 0;
  let hz = 0;
  let dxx = 0;
  let dzz = 0;
  let dxz = 0;
  for (const v of waves) {
    const th = v.k * (v.dx * px + v.dz * pz) - v.w * t + v.phase;
    const c = Math.cos(th);
    const s = Math.sin(th);
    h += v.amp * c;
    hx -= v.amp * v.k * v.dx * s;
    hz -= v.amp * v.k * v.dz * s;
    dxx -= v.amp * v.k * v.dx * v.dx * c;
    dzz -= v.amp * v.k * v.dz * v.dz * c;
    dxz -= v.amp * v.k * v.dx * v.dz * c;
  }
  surfaceNormal(hx, hz, dxx * chop, dzz * chop, dxz * chop, out);
  out.height = h;
  return out;
}

/**
 * The normal of the displaced surface P(x, z) = (x + λDx, h, z + λDz), from
 * its tangents ∂P/∂x = (1 + λDxx, hx, λDxz) and ∂P/∂z = (λDxz, hz, 1 + λDzz):
 * n = ∂P/∂z × ∂P/∂x. The FFT's shader computes it the same way.
 */
export function surfaceNormal(hx: number, hz: number, jxx: number, jzz: number, jxz: number, out: SurfaceSample) {
  const ax = 1 + jxx;
  const az = 1 + jzz;
  const nx = hz * jxz - hx * az;
  const ny = az * ax - jxz * jxz;
  const nz = jxz * hx - hz * ax;
  const l = Math.hypot(nx, ny, nz) || 1;
  out.nx = nx / l;
  out.ny = ny / l;
  out.nz = nz / l;
}

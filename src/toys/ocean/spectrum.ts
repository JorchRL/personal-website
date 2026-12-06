// The statistics of the sea: how much wave energy there is at each wave
// number and direction, and how a wave of a given length moves.
//
// - Dispersion: deep water, ω = √(g k). Phase speed √(g / k): long waves are fast.
// - Phillips (Tessendorf's choice): a Pierson–Moskowitz-shaped wave-number
//   spectrum with a cos² spread about the wind, scaled to PM's α = 0.0081.
// - JONSWAP (Hasselmann et al. 1973): a fetch-limited frequency spectrum with
//   a sharpened peak (γ = 3.3), turned into a directional wave-number
//   spectrum with the Hasselmann/Mitsuyasu cos^2s(θ/2) spread and Horvath's
//   (2015) swell term, which narrows the spread toward long-crested swell.
//
// Units: k in rad/m, ω in rad/s, S(ω) in m²·s, Ψ(k) in m⁴, so that
// ∫ Ψ d²k = ∫ S dω = σ², the variance of the surface height (Hs = 4σ).
// Everything here is plain math, used by the tests and mirrored by the
// spectrum shader on the GPU.

export const G = 9.81;

/** The deep-water dispersion relation: ω(k) = √(g k). */
export function omega(k: number): number {
  return Math.sqrt(G * k);
}

/** dω/dk in deep water: the group velocity, half the phase speed. */
export function dOmegaDk(k: number): number {
  return k > 0 ? G / (2 * omega(k)) : 0;
}

/**
 * The surface repeats exactly after this many seconds: each ω is rounded to
 * a whole multiple of 2π / REPEAT_S (Tessendorf's suggestion), so the shader
 * can compute the phase as 2π · fract(n · fract(t / REPEAT_S)), which stays
 * exact in 32-bit floats however long the page is open. The rounding moves ω
 * by at most π / REPEAT_S = 0.003 rad/s.
 */
export const REPEAT_S = 1000;
export const OMEGA_0 = (2 * Math.PI) / REPEAT_S;

/** The whole number of OMEGA_0 steps nearest ω(k) (at least 1 for k > 0). */
export function omegaSteps(k: number): number {
  return k > 0 ? Math.max(1, Math.round(omega(k) / OMEGA_0)) : 0;
}

export type SpectrumKind = "phillips" | "jonswap";

export type SeaParams = {
  kind: SpectrumKind;
  /** Wind speed 10 m above the sea, m/s. */
  wind: number;
  /** The direction the wind blows toward, radians from +x toward +z. */
  windDir: number;
  /** Fetch, m: how far the wind has blown over open water (JONSWAP). */
  fetch: number;
  /** 0 to 1: how long-crested the sea is (Horvath's swell term). */
  swell: number;
  /** Horizontal displacement scale λ: 0 = round crests, 1 = sharp. */
  chop: number;
};

/** Pierson–Moskowitz's Phillips constant. */
const ALPHA_PM = 0.0081;
/** Waves shorter than about this are damped, so the finest cascade does not alias. */
const SMALL_WAVE_M = 0.01;
/** Dimensionless fetch g F / U² past which the sea is fully developed (where JONSWAP's peak meets PM's). */
const FULLY_DEVELOPED = 17_000;

/** The dimensionless fetch, capped where the sea is fully developed. */
function fetchless(wind: number, fetch: number): number {
  return Math.min((G * fetch) / (wind * wind), FULLY_DEVELOPED);
}

/** JONSWAP's peak frequency, rad/s: ωp = 22 (g² / (U F))^{1/3}. */
export function jonswapPeak(wind: number, fetch: number): number {
  return (22 * G * Math.pow(fetchless(wind, fetch), -1 / 3)) / wind;
}

/** JONSWAP's scale: α = 0.076 (U² / (F g))^{0.22}. */
export function jonswapAlpha(wind: number, fetch: number): number {
  return 0.076 * Math.pow(fetchless(wind, fetch), -0.22);
}

/** The JONSWAP frequency spectrum S(ω), m²·s. */
export function jonswap(w: number, wind: number, fetch: number, gamma = 3.3): number {
  if (w <= 0) return 0;
  const wp = jonswapPeak(wind, fetch);
  const alpha = jonswapAlpha(wind, fetch);
  const sigma = w <= wp ? 0.07 : 0.09;
  const r = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
  return ((alpha * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(gamma, r);
}

/** ln Γ(x) for x > 0 (Lanczos, g = 7, nine terms): good to about 1e-13. */
export function lnGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/**
 * The spreading exponent s(ω) (Mitsuyasu 1975, as Hasselmann 1980 fitted it),
 * plus Horvath's swell term 16 tanh(ωp / ω) · swell².
 */
export function spreadExponent(w: number, wp: number, wind: number, swell: number): number {
  const sp = 11.5 * Math.pow(G / (wp * wind), 2.5);
  const s = w <= wp ? sp * Math.pow(w / wp, 5) : sp * Math.pow(w / wp, -2.5);
  return s + 16 * Math.tanh(wp / w) * swell * swell;
}

/** The cos^2s(θ/2) spread, normalised so it integrates to 1 over −π…π. */
export function spread(theta: number, s: number): number {
  const q = Math.exp(lnGamma(s + 1) - lnGamma(s + 0.5)) / (2 * Math.sqrt(Math.PI));
  return q * Math.pow(Math.abs(Math.cos(theta / 2)), 2 * s);
}

/** The angle between a wave's direction and the wind's, in −π…π. */
function windAngle(kx: number, kz: number, windDir: number): number {
  let a = Math.atan2(kz, kx) - windDir;
  a = ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return a;
}

/**
 * The directional wave-number spectrum Ψ(kx, kz), m⁴: the energy of waves
 * travelling in the direction of k.
 */
export function waveSpectrum(kx: number, kz: number, p: SeaParams): number {
  const k = Math.hypot(kx, kz);
  if (k === 0) return 0;
  const theta = windAngle(kx, kz, p.windDir);
  const damp = Math.exp(-k * k * SMALL_WAVE_M * SMALL_WAVE_M);
  if (p.kind === "phillips") {
    // (α/2) k⁻⁴ e^{−1/(kL)²} with a cos² spread over the half circle downwind
    // (Tessendorf's |k̂·ŵ|², without the waves running into the wind).
    const L = (p.wind * p.wind) / G;
    const c = Math.cos(theta);
    const d = c > 0 ? (2 / Math.PI) * c * c : 0;
    return (ALPHA_PM / 2) * Math.pow(k, -4) * Math.exp(-1 / (k * L) ** 2) * d * damp;
  }
  const w = omega(k);
  const wp = jonswapPeak(p.wind, p.fetch);
  const s = spreadExponent(w, wp, p.wind, p.swell);
  return ((jonswap(w, p.wind, p.fetch) * dOmegaDk(k)) / k) * spread(theta, s) * damp;
}

/** A seeded generator (mulberry32): the same sea from the same seed. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n × n pairs of independent standard normal numbers (Box–Muller), row by row. */
export function gaussianNoise(n: number, seed: number): Float32Array {
  const random = seeded(seed);
  const out = new Float32Array(n * n * 2);
  for (let i = 0; i < out.length; i += 2) {
    const u = Math.max(random(), 1e-12);
    const v = random();
    const r = Math.sqrt(-2 * Math.log(u));
    out[i] = r * Math.cos(2 * Math.PI * v);
    out[i + 1] = r * Math.sin(2 * Math.PI * v);
  }
  return out;
}

/** The wave number of texel index i on an n-texel axis of a patch L metres wide (FFT order: 0…n/2−1, then −n/2…−1). */
export function waveNumber(i: number, n: number, L: number): number {
  const m = i < n / 2 ? i : i - n;
  return (2 * Math.PI * m) / L;
}

/** The index of −k on the same axis. */
export function mirror(i: number, n: number): number {
  return (n - i) % n;
}

/** What part of the spectrum one patch carries: |k| in [kLow, kHigh). */
export type Band = { L: number; kLow: number; kHigh: number };

/**
 * The initial amplitudes h0(k) = (ξr + i ξi) · Δk · √(Ψ(k) / 4), for every
 * texel of an n × n patch, packed four floats a texel as the GPU stores them:
 * (h0(k), conj(h0(−k))). E|h0|² = Ψ Δk² / 2, so a wave and its mirror image
 * together carry Ψ Δk² of variance. The Nyquist row and column are zero:
 * they have no mirror image, and a field there would not be real.
 */
export function initialSpectrum(n: number, band: Band, p: SeaParams, noise: Float32Array): Float64Array {
  const out = new Float64Array(n * n * 4);
  const dk = (2 * Math.PI) / band.L;
  const amp = (x: number, y: number): [number, number] => {
    if (x === n / 2 || y === n / 2) return [0, 0];
    const kx = waveNumber(x, n, band.L);
    const kz = waveNumber(y, n, band.L);
    const k = Math.hypot(kx, kz);
    if (k < band.kLow || k >= band.kHigh) return [0, 0];
    const a = dk * Math.sqrt(waveSpectrum(kx, kz, p) / 4);
    const i = 2 * (y * n + x);
    return [noise[i] * a, noise[i + 1] * a];
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const [hr, hi] = amp(x, y);
      const [mr, mi] = amp(mirror(x, n), mirror(y, n));
      const o = 4 * (y * n + x);
      out[o] = hr;
      out[o + 1] = hi;
      out[o + 2] = mr;
      out[o + 3] = -mi;
    }
  }
  return out;
}

/**
 * The fields at time t, in the frequency domain, packed in pairs as the GPU
 * transforms them (two real fields per complex transform):
 *   A0 = Dx + i Dz   (horizontal displacement)
 *   A1 = h  + i Dxz  (height; ∂Dx/∂z)
 *   B0 = hx + i hz   (slopes)
 *   B1 = Dxx + i Dzz (∂Dx/∂x, ∂Dz/∂z)
 * with h̃(k, t) = h0(k) e^{−iωt} + conj(h0(−k)) e^{+iωt}, so a component
 * e^{i(k·x − ωt)} runs along +k, and D̃ = i (k / |k|) h̃, which pulls points
 * toward the crests (sharp crests for λ > 0).
 */
export function evolve(h0: Float64Array, n: number, L: number, t: number) {
  const fields = {
    A0: new Float64Array(2 * n * n),
    A1: new Float64Array(2 * n * n),
    B0: new Float64Array(2 * n * n),
    B1: new Float64Array(2 * n * n),
  };
  const tau = (t / REPEAT_S) % 1;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const kx = waveNumber(x, n, L);
      const kz = waveNumber(y, n, L);
      const k = Math.hypot(kx, kz);
      const i = y * n + x;
      if (k === 0) continue;
      const phase = 2 * Math.PI * ((omegaSteps(k) * tau) % 1);
      const c = Math.cos(phase);
      const s = Math.sin(phase);
      const o = 4 * i;
      // h0 e^{−iφ} + conj(h0(−k)) e^{iφ}
      const hr = h0[o] * c + h0[o + 1] * s + (h0[o + 2] * c - h0[o + 3] * s);
      const hi = h0[o + 1] * c - h0[o] * s + (h0[o + 2] * s + h0[o + 3] * c);
      const ux = kx / k;
      const uz = kz / k;
      // i·u·h = (−u·hi, u·hr)
      const dxr = -ux * hi;
      const dxi = ux * hr;
      const dzr = -uz * hi;
      const dzi = uz * hr;
      const hxr = -kx * hi;
      const hxi = kx * hr;
      const hzr = -kz * hi;
      const hzi = kz * hr;
      const dxx = (-kx * kx) / k;
      const dzz = (-kz * kz) / k;
      const dxz = (-kx * kz) / k;
      // Pack a + i·b for two Hermitian spectra a and b: (a.re − b.im, a.im + b.re).
      fields.A0[2 * i] = dxr - dzi;
      fields.A0[2 * i + 1] = dxi + dzr;
      fields.A1[2 * i] = hr - dxz * hi;
      fields.A1[2 * i + 1] = hi + dxz * hr;
      fields.B0[2 * i] = hxr - hzi;
      fields.B0[2 * i + 1] = hxi + hzr;
      fields.B1[2 * i] = dxx * hr - dzz * hi;
      fields.B1[2 * i + 1] = dxx * hi + dzz * hr;
    }
  }
  return fields;
}

/**
 * ∫ |k|^power Ψ d²k over a band, numerically on a polar grid: power 0 gives
 * the variance the band should carry, power 2 its mean-square slope.
 */
export function bandMoment(p: SeaParams, kLow: number, kHigh: number, power = 0, steps = 1200, angles = 180): number {
  let total = 0;
  const lo = Math.log(Math.max(kLow, 1e-4));
  const hi = Math.log(kHigh);
  const dl = (hi - lo) / steps;
  for (let i = 0; i < steps; i++) {
    const k = Math.exp(lo + (i + 0.5) * dl);
    let ring = 0;
    for (let j = 0; j < angles; j++) {
      const a = -Math.PI + ((j + 0.5) * 2 * Math.PI) / angles;
      ring += waveSpectrum(k * Math.cos(a), k * Math.sin(a), p);
    }
    // d²k = k dk dθ, dk = k dl
    total += ring * ((2 * Math.PI) / angles) * k * k * dl * Math.pow(k, power);
  }
  return total;
}

/** ∫ Ψ d²k over a band: the variance of the height it carries. */
export function bandVariance(p: SeaParams, kLow: number, kHigh: number, steps = 1200): number {
  return bandMoment(p, kLow, kHigh, 0, steps);
}

/**
 * The share of the sea's surface white with breaking waves at wind speed U
 * (m/s), after Monahan and O'Muircheartaigh (1980): W = 3.84e-6 U^3.41,
 * capped at a third.
 */
export function whitecapCoverage(wind: number): number {
  return Math.min(1 / 3, 3.84e-6 * Math.pow(wind, 3.41));
}

/** The standard normal's quantile function, Φ⁻¹(q) (Acklam's rational fit, |error| < 1.2e-9). */
export function normalQuantile(q: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (q < lo) {
    const r = Math.sqrt(-2 * Math.log(q));
    return (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
  }
  if (q > 1 - lo) return -normalQuantile(1 - q);
  const r = q - 0.5;
  const s = r * r;
  return ((((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r) / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
}

/**
 * Where foam starts: the Jacobian below which the given share of the surface
 * lies. To first order J ≈ 1 + λ(Dxx + Dzz), and Dxx + Dzz has the spectrum
 * −|k| h̃, so it is Gaussian with variance ∫ k² Ψ d²k, the mean-square slope.
 * The threshold is the share's quantile of that Gaussian.
 */
export function foamThreshold(chop: number, meanSquareSlope: number, share: number): number {
  return 1 + chop * Math.sqrt(meanSquareSlope) * normalQuantile(share);
}

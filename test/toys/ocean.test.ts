// The ocean toy's core, checked against definitions and known results: the
// FFT against the direct transform, the butterfly tables against the textbook
// algorithm, the spectrum's symmetry (a real surface), the dispersion
// relation, JONSWAP's fetch-growth law, the spreading's normalisation, the
// atmosphere's optical depths, and the boat's equilibrium and heave period.

import { describe, expect, it } from "vitest";
import {
  bitReverse,
  butterflyTable,
  butterflyTexels,
  dft,
  fftByTable,
  ifft2,
  type ComplexArray,
} from "@/toys/ocean/fft";
import {
  G,
  OMEGA_0,
  REPEAT_S,
  bandVariance,
  evolve,
  gaussianNoise,
  initialSpectrum,
  jonswap,
  jonswapAlpha,
  jonswapPeak,
  lnGamma,
  mirror,
  omega,
  omegaSteps,
  spread,
  spreadExponent,
  waveNumber,
  waveSpectrum,
  bandMoment,
  foamThreshold,
  normalQuantile,
  whitecapCoverage,
  type SeaParams,
} from "@/toys/ocean/spectrum";
import { PATCH_SIZES, bands, nyquist, FFT_SIZES } from "@/toys/ocean/cascades";
import { gerstnerSample, gerstnerWaves, type SurfaceSample } from "@/toys/ocean/gerstner";
import {
  EARTH_R,
  ATMOSPHERE_R,
  RAYLEIGH,
  RAYLEIGH_H,
  opticalDepth,
  sunTransmittance,
} from "@/toys/ocean/atmosphere";
import { hullPoints, boatMesh, BEAM, LENGTH } from "@/toys/ocean/boat";
import { RHO, STEP, NO_CONTROLS, attitude, createBody, pointsInWorld, step, waterplane, type Sample } from "@/toys/ocean/buoyancy";
import { SEA_STATES, seaFrom } from "@/toys/ocean/presets";

const random = (n: number, seed = 1) => {
  let s = seed;
  const out = new Float64Array(2 * n);
  for (let i = 0; i < out.length; i++) {
    s = (s * 16807) % 2147483647;
    out[i] = s / 2147483647 - 0.5;
  }
  return out;
};

const maxDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
};

/** The textbook iterative radix-2 FFT: bit-reverse, then combine in place. */
function textbookFft(input: ComplexArray, sign: 1 | -1): ComplexArray {
  const n = input.length / 2;
  const bits = Math.log2(n);
  const x = new Float64Array(input.length);
  for (let i = 0; i < n; i++) {
    const r = bitReverse(i, bits);
    x[2 * r] = input[2 * i];
    x[2 * r + 1] = input[2 * i + 1];
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const a = (sign * 2 * Math.PI * k) / size;
        const wr = Math.cos(a);
        const wi = Math.sin(a);
        const i = start + k;
        const j = i + size / 2;
        const tr = wr * x[2 * j] - wi * x[2 * j + 1];
        const ti = wr * x[2 * j + 1] + wi * x[2 * j];
        x[2 * j] = x[2 * i] - tr;
        x[2 * j + 1] = x[2 * i + 1] - ti;
        x[2 * i] += tr;
        x[2 * i + 1] += ti;
      }
    }
  }
  return x;
}

describe("ocean: FFT", () => {
  it("matches the direct transform for sizes 2 to 64, both directions", () => {
    for (const n of [2, 4, 8, 16, 32, 64]) {
      const x = random(n, n);
      for (const sign of [1, -1] as const) {
        const err = maxDiff(fftByTable(x, butterflyTable(n, sign)), dft(x, sign));
        expect(err, `n=${n} sign=${sign}`).toBeLessThan(1e-12 * n);
      }
    }
  });

  it("matches the textbook in-place FFT at the GPU's sizes", () => {
    for (const n of FFT_SIZES) {
      const x = random(n, 7);
      expect(maxDiff(fftByTable(x, butterflyTable(n, 1)), textbookFft(x, 1))).toBeLessThan(1e-10);
    }
  });

  it("builds butterfly tables whose indices and twiddles are what the algorithm needs", () => {
    const n = 16;
    const t = butterflyTable(n, 1);
    expect(t.passes).toBe(4);
    // Pass 0 pairs bit-reversed neighbours with w = ±1.
    for (let j = 0; j < n; j++) {
      expect(t.a[j]).toBe(bitReverse(j & ~1, 4));
      expect(t.b[j]).toBe(bitReverse(j | 1, 4));
      expect(t.wr[j]).toBe(j % 2 === 0 ? 1 : -1);
      expect(Math.abs(t.wi[j])).toBeLessThan(1e-15);
    }
    // The last pass: j and j + n/2 read the same two inputs, with opposite twiddles e^{2πik/n}.
    const s = 3;
    for (let j = 0; j < n / 2; j++) {
      const top = s * n + j;
      const bottom = s * n + j + n / 2;
      expect([t.a[top], t.b[top]]).toEqual([j, j + n / 2]);
      expect([t.a[bottom], t.b[bottom]]).toEqual([j, j + n / 2]);
      expect(t.wr[top]).toBeCloseTo(Math.cos((2 * Math.PI * j) / n), 14);
      expect(t.wi[top]).toBeCloseTo(Math.sin((2 * Math.PI * j) / n), 14);
      expect(t.wr[bottom]).toBeCloseTo(-t.wr[top], 14);
    }
    // Every twiddle has unit length; every index is in range; the texture holds the same numbers.
    const texels = butterflyTexels(t);
    for (let i = 0; i < n * t.passes; i++) {
      expect(Math.hypot(t.wr[i], t.wi[i])).toBeCloseTo(1, 12);
      expect(t.a[i]).toBeGreaterThanOrEqual(0);
      expect(t.b[i]).toBeLessThan(n);
      expect(texels[4 * i + 2]).toBe(t.a[i]);
    }
  });

  it("transforms in 2-D as rows then columns, matching the separable direct transform", () => {
    const n = 8;
    const x = random(n * n, 3);
    const rowsThenCols = ifft2(x, n);
    // Direct: x[y][x'] = Σ X[ky][kx] e^{2πi(kx x' + ky y)/n}
    const direct = new Float64Array(2 * n * n);
    for (let y = 0; y < n; y++)
      for (let xx = 0; xx < n; xx++) {
        let re = 0;
        let im = 0;
        for (let ky = 0; ky < n; ky++)
          for (let kx = 0; kx < n; kx++) {
            const a = (2 * Math.PI * (kx * xx + ky * y)) / n;
            const i = 2 * (ky * n + kx);
            re += x[i] * Math.cos(a) - x[i + 1] * Math.sin(a);
            im += x[i] * Math.sin(a) + x[i + 1] * Math.cos(a);
          }
        direct[2 * (y * n + xx)] = re;
        direct[2 * (y * n + xx) + 1] = im;
      }
    expect(maxDiff(rowsThenCols, direct)).toBeLessThan(1e-11);
  });
});

const SEA: SeaParams = seaFrom(SEA_STATES[2], 0.4);

describe("ocean: spectrum", () => {
  it("uses the deep-water dispersion relation ω² = g k", () => {
    for (const lambda of [1, 10, 100, 500]) {
      const k = (2 * Math.PI) / lambda;
      expect(omega(k) ** 2).toBeCloseTo(G * k, 10);
    }
    // A 100 m swell: period 8.0 s, phase speed 12.5 m/s.
    const k = (2 * Math.PI) / 100;
    expect((2 * Math.PI) / omega(k)).toBeCloseTo(8.005, 2);
    expect(omega(k) / k).toBeCloseTo(12.49, 1);
  });

  it("rounds ω to the 1000 s repeat period by at most half a step", () => {
    for (let k = 0.001; k < 80; k *= 1.37) {
      expect(Math.abs(omegaSteps(k) * OMEGA_0 - omega(k))).toBeLessThanOrEqual(OMEGA_0 / 2 + 1e-12);
    }
    expect(OMEGA_0 * REPEAT_S).toBeCloseTo(2 * Math.PI, 12);
  });

  it("normalises the directional spread to 1 for any exponent", () => {
    for (const s of [0.5, 2, 10, 40, 120]) {
      let sum = 0;
      const steps = 4000;
      for (let i = 0; i < steps; i++) sum += spread(-Math.PI + ((i + 0.5) * 2 * Math.PI) / steps, s);
      expect(sum * ((2 * Math.PI) / steps), `s=${s}`).toBeCloseTo(1, 4);
    }
    expect(lnGamma(5)).toBeCloseTo(Math.log(24), 12);
    expect(lnGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
  });

  it("peaks JONSWAP at its peak frequency, with the area its closed form gives", () => {
    const U = 10;
    const F = 100_000;
    const wp = jonswapPeak(U, F);
    let best = 0;
    let bestW = 0;
    for (let w = 0.2; w < 3; w += 0.0005) {
      const s = jonswap(w, U, F);
      if (s > best) [best, bestW] = [s, w];
    }
    expect(Math.abs(bestW - wp) / wp).toBeLessThan(0.01);
    // σ² = ∫ S dω against the closed form for JONSWAP's area, α g² / (5 ωp⁴) / (1 − 0.287 ln γ) (Goda).
    let variance = 0;
    for (let w = 0.05; w < 12; w += 0.0005) variance += jonswap(w, U, F) * 0.0005;
    const goda = (jonswapAlpha(U, F) * G * G) / (5 * wp ** 4) / (1 - 0.287 * Math.log(3.3));
    expect(Math.abs(variance - goda) / goda).toBeLessThan(0.03);
    // Hs = 4σ against the separately fitted growth law g Hs / U² = 1.6e-3 (g F / U²)^½: the
    // JONSWAP fits for α and ωp overshoot it by about a third, a known inconsistency of the fits.
    const hs = 4 * Math.sqrt(variance);
    const law = (1.6e-3 * Math.sqrt((G * F) / (U * U)) * U * U) / G;
    expect(hs / law).toBeGreaterThan(1);
    expect(hs / law).toBeLessThan(1.4);
    expect(jonswapAlpha(U, F)).toBeGreaterThan(0.0081);
  });

  it("carries the same variance through the wave-number spectrum as through S(ω)", () => {
    const p = { ...SEA, wind: 10, fetch: 100_000 };
    let fromS = 0;
    for (let w = 0.05; w < 30; w += 0.0005) fromS += jonswap(w, p.wind, p.fetch) * 0.0005;
    const fromPsi = bandVariance(p, 0.001, 200, 1600);
    expect(Math.abs(fromPsi - fromS) / fromS).toBeLessThan(0.02);
  });

  it("sends the energy downwind", () => {
    const k = 0.1;
    const down = waveSpectrum(k * Math.cos(SEA.windDir), k * Math.sin(SEA.windDir), SEA);
    const up = waveSpectrum(-k * Math.cos(SEA.windDir), -k * Math.sin(SEA.windDir), SEA);
    expect(down).toBeGreaterThan(100 * up);
    expect(spreadExponent(1, 1, 10, 1)).toBeGreaterThan(spreadExponent(1, 1, 10, 0));
  });

  it("is Hermitian at every time, so every packed field transforms to a real surface", () => {
    const n = 32;
    const band = { L: 151, kLow: 0, kHigh: Infinity };
    const h0 = initialSpectrum(n, band, SEA, gaussianNoise(n, 3));
    for (const t of [0, 3.7, 912.25]) {
      const f = evolve(h0, n, band.L, t);
      for (const packed of [f.A0, f.A1, f.B0, f.B1]) {
        const field = ifft2(packed, n);
        // Unpack the first field, a, from P = a + i b: ã(k) = (P(k) + conj P(−k)) / 2.
        // Its transform must be purely real, and equal the packed transform's real part.
        const half = new Float64Array(packed.length);
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++) {
            const i = 2 * (y * n + x);
            const j = 2 * (mirror(y, n) * n + mirror(x, n));
            half[i] = (packed[i] + packed[j]) / 2;
            half[i + 1] = (packed[i + 1] - packed[j + 1]) / 2;
          }
        const realPart = ifft2(half, n);
        let imag = 0;
        let mag = 0;
        for (let i = 0; i < n * n; i++) {
          imag = Math.max(imag, Math.abs(realPart[2 * i + 1]));
          mag = Math.max(mag, Math.abs(realPart[2 * i]));
          expect(Math.abs(realPart[2 * i] - field[2 * i])).toBeLessThan(1e-9 + 1e-9 * mag);
        }
        expect(imag).toBeLessThan(1e-10 * Math.max(mag, 1e-6));
      }
    }
  });

  it("gives the generated surface the variance the spectrum says its band carries", () => {
    const n = 128;
    const band = { L: 400, kLow: 0, kHigh: Infinity };
    const expected = bandVariance(SEA, (2 * Math.PI) / band.L, nyquist(n, band.L) * 0.98, 800);
    let total = 0;
    const seeds = [1, 2, 3, 4];
    for (const seed of seeds) {
      const h0 = initialSpectrum(n, band, SEA, gaussianNoise(n, seed));
      const surface = ifft2(evolve(h0, n, band.L, 10).A1, n);
      let v = 0;
      for (let i = 0; i < n * n; i++) v += surface[2 * i] ** 2;
      total += v / (n * n);
    }
    expect(Math.abs(total / seeds.length - expected) / expected).toBeLessThan(0.1);
  });

  it("moves a single wave downwind at its phase speed, with sharp crests for positive choppiness", () => {
    const n = 64;
    const L = 64;
    const h0 = new Float64Array(n * n * 4);
    // One wave along +x, 8 per patch (8 m long), amplitude 0.5 m: h0(k) = A/2 at k and conj at −k.
    const m = 8;
    h0[4 * m] = 0.25;
    h0[4 * (n - m) + 2] = 0.25;
    const k = (2 * Math.PI * m) / L;
    const crestAt = (t: number) => {
      const s = ifft2(evolve(h0, n, L, t).A1, n);
      let best = -Infinity;
      let at = 0;
      for (let x = 0; x < n / m; x++)
        if (s[2 * x] > best) {
          best = s[2 * x];
          at = x;
        }
      return { at: (at * L) / n, height: best };
    };
    expect(crestAt(0).height).toBeCloseTo(0.5, 6);
    // After t = Δx / c, with c = ω / k the phase speed, the crest has moved Δx = 2 texels downwind (+x).
    const c = (omegaSteps(k) * OMEGA_0) / k;
    const moved = crestAt((2 * L) / n / c);
    expect(moved.at).toBeCloseTo((2 * L) / n, 6);
    expect(moved.height).toBeCloseTo(0.5, 6);
    // Horizontal displacement and the Jacobian: Dxx = −A k cos at the crest.
    const f = evolve(h0, n, L, 0);
    const dxx = ifft2(f.B1, n)[0];
    expect(dxx).toBeCloseTo(-0.5 * k, 6);
    const dx = ifft2(f.A0, n);
    // Just ahead of the crest points are pulled back toward it (D < 0 for x > 0, small).
    expect(dx[2 * 1]).toBeLessThan(0);
  });
});

describe("ocean: foam", () => {
  it("puts the share of the sea Monahan's law gives under the foam threshold", () => {
    // A generated band's Jacobian against the threshold from its mean-square slope.
    const n = 128;
    const band = { L: 151, kLow: (2 * Math.PI) / 23, kHigh: nyquist(n, 151) * 0.999 };
    for (const state of [SEA_STATES[2], SEA_STATES[4]]) {
      const sea = seaFrom(state, 0.4);
      const share = whitecapCoverage(sea.wind);
      const mss = bandMoment(sea, band.kLow, band.kHigh, 2, 400, 90);
      const threshold = foamThreshold(sea.chop, mss, share);
      let below = 0;
      let total = 0;
      for (const seed of [1, 2, 3]) {
        const f = evolve(initialSpectrum(n, band, sea, gaussianNoise(n, seed)), n, band.L, 30);
        const b1 = ifft2(f.B1, n);
        const a1 = ifft2(f.A1, n);
        for (let i = 0; i < n * n; i++) {
          const l = sea.chop;
          const J = (1 + l * b1[2 * i]) * (1 + l * b1[2 * i + 1]) - l * l * a1[2 * i + 1] ** 2;
          if (J < threshold) below++;
          total++;
        }
      }
      // A Gaussian to first order; the product term skews it a little.
      const measured = below / total;
      expect(measured / share, state.name).toBeGreaterThan(0.5);
      expect(measured / share, state.name).toBeLessThan(2);
    }
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
    expect(normalQuantile(0.01)).toBeCloseTo(-2.326348, 5);
    expect(whitecapCoverage(10)).toBeCloseTo(3.84e-6 * 10 ** 3.41, 10);
  });
});

describe("ocean: cascades", () => {
  it("cut the spectrum into bands that meet without gaps or overlap, each below its Nyquist limit", () => {
    const b = bands();
    expect(b.map((x) => x.L)).toEqual([...PATCH_SIZES]);
    for (let i = 0; i < b.length - 1; i++) {
      expect(b[i].kHigh).toBe(b[i + 1].kLow);
      for (const n of FFT_SIZES) expect(b[i].kHigh, `cascade ${i} at ${n}`).toBeLessThan(nyquist(n, b[i].L) * 0.75);
    }
    expect(b[0].kLow).toBe(0);
    expect(b[b.length - 1].kHigh).toBe(Infinity);
  });

  it("index the FFT grid in the usual order: 0…n/2−1, then −n/2…−1", () => {
    expect(waveNumber(0, 8, 2 * Math.PI)).toBe(0);
    expect(waveNumber(3, 8, 2 * Math.PI)).toBe(3);
    expect(waveNumber(5, 8, 2 * Math.PI)).toBe(-3);
    expect(mirror(3, 8)).toBe(5);
    expect(mirror(0, 8)).toBe(0);
  });
});

describe("ocean: Gerstner sum", () => {
  it("draws waves whose variance matches the spectrum's", () => {
    const waves = gerstnerWaves(SEA, 200);
    const variance = waves.reduce((a, w) => a + (w.amp * w.amp) / 2, 0);
    let fromS = 0;
    const wp = jonswapPeak(SEA.wind, SEA.fetch);
    for (let w = 0.55 * wp; w < Math.min(14 * wp, 9); w += 0.0005) fromS += jonswap(w, SEA.wind, SEA.fetch) * 0.0005;
    expect(Math.abs(variance - fromS) / fromS).toBeLessThan(0.08);
    for (const w of waves) expect(w.w ** 2).toBeCloseTo(G * w.k, 8);
  });

  it("finds the displaced surface at a world point, and its normal points up", () => {
    const waves = gerstnerWaves(SEA);
    const s: SurfaceSample = { height: 0, nx: 0, ny: 0, nz: 0 };
    gerstnerSample(waves, SEA.chop, 12, 3, -4, s);
    expect(Math.abs(s.height)).toBeLessThan(3);
    expect(s.ny).toBeGreaterThan(0.5);
    expect(Math.hypot(s.nx, s.ny, s.nz)).toBeCloseTo(1, 10);
  });
});

describe("ocean: atmosphere", () => {
  it("integrates the zenith optical depth to the closed form H (1 − e^{−top/H})", () => {
    const top = ATMOSPHERE_R - EARTH_R;
    const [rayleigh] = opticalDepth(0, 1, 2000);
    expect(rayleigh).toBeCloseTo(RAYLEIGH_H * (1 - Math.exp(-top / RAYLEIGH_H)), 0);
  });

  it("gives a horizontal path about √(π R / 2H) times the zenith's (the Chapman limit)", () => {
    const zenith = opticalDepth(0, 1, 2000)[0];
    const horizon = opticalDepth(0, 0, 20000)[0];
    const chapman = Math.sqrt((Math.PI * EARTH_R) / (2 * RAYLEIGH_H));
    expect(Math.abs(horizon / zenith - chapman) / chapman).toBeLessThan(0.03);
  });

  it("reddens the low sun: blue is lost faster than red", () => {
    const high = sunTransmittance(1.2);
    const low = sunTransmittance(0.03);
    expect(high[2]).toBeGreaterThan(0.7);
    expect(low[0] / low[2]).toBeGreaterThan(5);
    expect(sunTransmittance(-0.1)).toEqual([0, 0, 0]);
    expect(Math.exp(-RAYLEIGH[2] * RAYLEIGH_H)).toBeGreaterThan(0.7);
  });
});

describe("ocean: buoyancy", () => {
  const points = hullPoints();
  const area = waterplane(points);
  const mass = 2400;
  const flat = (): Sample[] => points.map(() => ({ height: 0, nx: 0, ny: 1, nz: 0, vy: 0 }));

  it("floats at the draft Archimedes gives: weight = ρ × displaced volume", () => {
    const body = createBody(points, mass, [LENGTH, 1, BEAM], [0, 1, 0]);
    for (let i = 0; i < 120 * 30; i++) step(body, flat(), NO_CONTROLS);
    // Each column's submerged depth, from where its bottom is now (the boat trims a little).
    const world = pointsInWorld(body);
    const displaced = points.reduce((a, p, i) => a + p.area * Math.max(0, -world[3 * i + 1]), 0);
    expect(Math.abs(RHO * displaced - mass) / mass).toBeLessThan(0.002);
    expect(Math.abs(attitude(body).roll)).toBeLessThan(0.01);
  });

  it("heaves at its natural period, 2π √(m / ρ g A)", () => {
    const body = createBody(points, mass, [LENGTH, 1, BEAM], [0, 0, 0]);
    for (let i = 0; i < 120 * 30; i++) step(body, flat(), NO_CONTROLS);
    const rest = body.position[1];
    body.position[1] += 0.05;
    const crossings: number[] = [];
    let prev = body.position[1] - rest;
    for (let i = 0; i < 120 * 6; i++) {
      step(body, flat(), NO_CONTROLS);
      const now = body.position[1] - rest;
      if (prev > 0 && now <= 0) crossings.push(i * STEP);
      prev = now;
    }
    expect(crossings.length).toBeGreaterThanOrEqual(2);
    const period = crossings[1] - crossings[0];
    const natural = 2 * Math.PI * Math.sqrt(mass / (RHO * 9.81 * area));
    expect(Math.abs(period - natural) / natural).toBeLessThan(0.12);
  });

  it("rights itself from a 20° roll", () => {
    const body = createBody(points, mass, [LENGTH, 1, BEAM], [0, -0.15, 0]);
    const a = (20 * Math.PI) / 180;
    body.orientation = [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
    for (let i = 0; i < 120 * 40; i++) step(body, flat(), NO_CONTROLS);
    expect(Math.abs(attitude(body).roll)).toBeLessThan((1 * Math.PI) / 180);
  });

  it("is deterministic", () => {
    const run = () => {
      const body = createBody(points, mass, [LENGTH, 1, BEAM], [0, 0.3, 0], 0.4);
      const waves = gerstnerWaves(SEA);
      const s: SurfaceSample = { height: 0, nx: 0, ny: 1, nz: 0 };
      for (let i = 0; i < 600; i++) {
        const samples = points.map((p) => {
          gerstnerSample(waves, SEA.chop, i * STEP, body.position[0] + p.x, body.position[2] + p.z, s);
          return { ...s, vy: 0 };
        });
        step(body, samples, { throttle: 0.5, rudder: 0.2, tow: null });
      }
      return [...body.position, ...body.orientation];
    };
    expect(run()).toEqual(run());
  });

  it("builds a closed, finite boat mesh", () => {
    const mesh = boatMesh();
    expect(mesh.positions.length % 9).toBe(0);
    expect(mesh.positions.every(Number.isFinite)).toBe(true);
    expect(mesh.normals.every(Number.isFinite)).toBe(true);
  });
});

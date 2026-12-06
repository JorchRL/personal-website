// The path tracer's sampling routines, as mirrored in TypeScript
// (src/widgets/path-tracer/core/sampling.ts, env.ts, spectral.ts): every pdf
// integrates to one over its domain, every sampler draws what its pdf says,
// and the sequence is stratified the way a (0, 2)-sequence must be.

import { describe, expect, it } from "vitest";
import { buildEnv, dirToUv, envPdf, sampleEnv } from "@/toys/path-tracer/core/env";
import {
  conePdf,
  cosineHemisphere,
  cosinePdf,
  fresnelDielectric,
  ggxD,
  ggxReflectPdf,
  hash,
  powerHeuristic,
  roughDielectricPdf,
  sampleRoughDielectric,
  sampleVndf,
  smithG1,
  smithG2,
  reverseBits,
  sobol1,
  sobol1Reversed,
  sobolOwen2,
  sphereOneMinusCos,
  uniformCone,
  uniformSphere,
  vndfPdf,
} from "@/toys/path-tracer/core/sampling";
import { LAMBDA_MAX, LAMBDA_MIN, wavelengthWeight } from "@/toys/path-tracer/core/spectral";
import { normalize, type Vec3 } from "@/toys/path-tracer/core/vec";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** ∫ f over the unit sphere by stratified uniform sampling (n × n strata). */
function sphereIntegral(f: (w: Vec3) => number, n = 400): number {
  const r = rng(3);
  let sum = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += f(uniformSphere([(i + r()) / n, (j + r()) / n]));
  return (sum / (n * n)) * 4 * Math.PI;
}

/** Pearson's χ² of samples binned in cos θ and φ against the pdf's expected counts. Returns χ² / degrees of freedom. */
function chiSquare(sample: () => Vec3 | null, pdf: (w: Vec3) => number, n = 200_000, bt = 10, bp = 12, sphere = false, Q = 8) {
  const counts = new Float64Array(bt * bp);
  for (let k = 0; k < n; k++) {
    const w = sample();
    if (!w) continue;
    const ct = sphere ? (w[2] + 1) / 2 : w[2];
    if (ct < 0) continue;
    const it = Math.min(bt - 1, Math.floor(ct * bt));
    const ip = Math.min(bp - 1, Math.floor(((Math.atan2(w[1], w[0]) + Math.PI) / (2 * Math.PI)) * bp));
    counts[it * bp + ip]++;
  }
  // Expected: integrate the pdf over each bin (midpoint rule, 8 × 8 per bin).
  let chi = 0;
  let dof = 0;
  for (let it = 0; it < bt; it++) {
    for (let ip = 0; ip < bp; ip++) {
      let e = 0;
      for (let a = 0; a < Q; a++) {
        for (let b = 0; b < Q; b++) {
          const ct = (it + (a + 0.5) / Q) / bt;
          const z = sphere ? ct * 2 - 1 : ct;
          const phi = ((ip + (b + 0.5) / Q) / bp) * 2 * Math.PI - Math.PI;
          const s = Math.sqrt(Math.max(0, 1 - z * z));
          e += pdf([s * Math.cos(phi), s * Math.sin(phi), z]);
        }
      }
      // Bin solid angle: Δcosθ · Δφ (doubled Δcosθ on the full sphere).
      e = (e / (Q * Q)) * ((sphere ? 2 : 1) / bt) * ((2 * Math.PI) / bp) * n;
      if (e < 5) continue;
      chi += ((counts[it * bp + ip] - e) ** 2) / e;
      dof++;
    }
  }
  return chi / Math.max(1, dof - 1);
}

describe("path tracer sequence (Owen-scrambled Sobol)", { timeout: 60_000 }, () => {
  it("puts exactly one of the first 2^m points in every elementary interval (a (0, m, 2)-net), for any pixel and pair", () => {
    for (const seed of [1, 99, 123456]) {
      for (const dim of [0, 3, 11]) {
        for (const m of [4, 6, 8]) {
          const n = 1 << m;
          const pts = Array.from({ length: n }, (_, i) => sobolOwen2(i, hash(seed), dim));
          for (let k = 0; k <= m; k++) {
            const nx = 1 << k;
            const ny = 1 << (m - k);
            const cells = new Uint32Array(nx * ny);
            for (const [x, y] of pts) cells[Math.floor(x * nx) * ny + Math.floor(y * ny)]++;
            expect([...cells].every((c) => c === 1), `seed ${seed} dim ${dim} m ${m} k ${k}`).toBe(true);
          }
        }
      }
    }
  });

  it("computes Sobol's second dimension without its loop: reverseBits(sobol1Reversed(i)) = sobol1(i)", () => {
    for (let i = 0; i < 4_000_000_000; i += 9_876_543) expect(reverseBits(sobol1Reversed(i))).toBe(sobol1(i));
  });

  it("decorrelates pixels: the same index in two pixels lands in different places", () => {
    const a = sobolOwen2(5, hash(1), 0);
    const b = sobolOwen2(5, hash(2), 0);
    expect(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])).toBeGreaterThan(1e-3);
  });

  it("stays inside [0, 1)", () => {
    for (let i = 0; i < 5000; i++) {
      const [x, y] = sobolOwen2(i, hash(i * 7), i % 9);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      expect(y).toBeLessThan(1);
    }
  });
});

describe("path tracer pdfs integrate to one", { timeout: 60_000 }, () => {
  it("cosine hemisphere", () => {
    expect(sphereIntegral(cosinePdf)).toBeCloseTo(1, 2);
  });

  it("GGX: the projected normal distribution, ∫ D(h) cos θh dω = 1", () => {
    // D is isotropic: ∫ over the hemisphere = 2π ∫₀¹ D(μ) μ dμ, by a fine midpoint rule (the peak of a small α is narrow).
    for (const a of [0.02, 0.05, 0.2, 0.5, 1]) {
      const n = 200_000;
      let s = 0;
      for (let i = 0; i < n; i++) {
        const mu = (i + 0.5) / n;
        s += ggxD([Math.sqrt(1 - mu * mu), 0, mu], a) * mu;
      }
      expect((2 * Math.PI * s) / n, `α ${a}`).toBeCloseTo(1, 3);
    }
  });

  it("GGX visible normals, ∫ D_wo(h) dω = 1 for any view", () => {
    for (const a of [0.1, 0.4, 0.9]) {
      for (const cosO of [0.95, 0.5, 0.15]) {
        const wo: Vec3 = [Math.sqrt(1 - cosO * cosO), 0, cosO];
        expect(sphereIntegral((h) => vndfPdf(wo, h, a), a < 0.2 ? 1200 : 500), `α ${a} cos ${cosO}`).toBeCloseTo(1, 2);
      }
    }
  });

  it("GGX reflection: ∫ pdf(wi) ≤ 1, the rest is the mass sampled below the horizon", () => {
    for (const a of [0.1, 0.5, 1]) {
      const wo: Vec3 = normalize([0.6, 0.1, 0.5]);
      const mass = sphereIntegral((wi) => (wi[2] > 0 ? ggxReflectPdf(wo, wi, a) : 0), 700);
      // Monte Carlo of the same: the share of VNDF samples whose reflection stays above the surface.
      const r = rng(11);
      let above = 0;
      const n = 100_000;
      for (let k = 0; k < n; k++) {
        const h = sampleVndf(wo, a, [r(), r()]);
        const d = 2 * (wo[0] * h[0] + wo[1] * h[1] + wo[2] * h[2]);
        if (d * h[2] - wo[2] > 0) above++;
      }
      expect(mass).toBeLessThanOrEqual(1.01);
      expect(mass, `α ${a}`).toBeCloseTo(above / n, 2);
    }
  });

  it("rough dielectric: reflection plus transmission integrate to one minus what is lost below the facets", () => {
    for (const a of [0.1, 0.3, 0.7]) {
      for (const eta of [1.5, 1 / 1.5]) {
        const wo: Vec3 = normalize([0.4, -0.2, 0.8]);
        const total = sphereIntegral((wi) => roughDielectricPdf(wo, wi, a, eta), a < 0.2 ? 1100 : 500);
        const r = rng(5);
        let ok = 0;
        const n = 100_000;
        for (let k = 0; k < n; k++) if (sampleRoughDielectric(wo, a, eta, [r(), r()], r())) ok++;
        expect(total, `α ${a} η ${eta}`).toBeCloseTo(ok / n, 2);
      }
    }
  });

  it("uniform cone toward a sphere light", () => {
    // A tiny cone keeps its precision: 1 − cos θmax ≈ r²/2d² without cancellation.
    expect(sphereOneMinusCos(1e-4, 10) / (1e-8 / 200)).toBeCloseTo(1, 6);
    for (const [r, d] of [
      [0.2, 3],
      [0.5, 2],
      [1, 1.5],
    ]) {
      const omc = sphereOneMinusCos(r, d);
      const integral = sphereIntegral((w) => (w[2] >= 1 - omc ? conePdf(omc) : 0), 800);
      expect(integral, `r ${r} d ${d}`).toBeCloseTo(1, 1);
      // Every sample is inside the cone.
      const g = rng(1);
      for (let k = 0; k < 1000; k++) expect(uniformCone([g(), g()], omc)[2]).toBeGreaterThanOrEqual(1 - omc - 1e-9);
    }
  });

  it("environment map: the pdf integrates to one, and is the density the sampler draws from", () => {
    for (const kind of ["dusk", "studio", "night", "white"] as const) {
      const map = buildEnv({ kind, strength: 1, rotation: 0 }, 64, 32);
      expect(sphereIntegral((w) => envPdf(map, w), 600), kind).toBeCloseTo(1, 1);
      // The sampler's returned pdf matches the evaluated pdf at its direction, and its histogram follows it.
      const r = rng(9);
      for (let k = 0; k < 200; k++) {
        const s = sampleEnv(map, [r(), r()]);
        expect(s.pdf).toBeCloseTo(envPdf(map, s.dir), 6);
      }
      // The histogram over texels against each texel's probability p(u, v) / (W·H), which is exact: p is constant in a texel.
      const counts = new Float64Array(map.width * map.height);
      const n = 400_000;
      for (let k = 0; k < n; k++) {
        const [u, v] = dirToUv(sampleEnv(map, [r(), r()]).dir);
        counts[Math.min(map.height - 1, Math.floor(v * map.height)) * map.width + Math.min(map.width - 1, Math.floor(u * map.width))]++;
      }
      let chi2 = 0;
      let dof = 0;
      for (let t = 0; t < counts.length; t++) {
        const e = (map.texels[t * 4 + 3] / (map.width * map.height)) * n;
        if (e < 5) continue;
        chi2 += (counts[t] - e) ** 2 / e;
        dof++;
      }
      const chi = chi2 / (dof - 1);
      expect(chi, kind).toBeLessThan(2);
    }
  });
});

describe("path tracer samplers draw what their pdfs say (χ²)", { timeout: 60_000 }, () => {
  it("cosine hemisphere", () => {
    const r = rng(2);
    expect(chiSquare(() => cosineHemisphere([r(), r()]), cosinePdf)).toBeLessThan(1.5);
  });

  it("GGX visible-normal reflection", () => {
    for (const a of [0.15, 0.5]) {
      const wo: Vec3 = normalize([0.5, 0.2, 0.7]);
      const r = rng(4);
      const chi = chiSquare(
        () => {
          const h = sampleVndf(wo, a, [r(), r()]);
          const d = 2 * (wo[0] * h[0] + wo[1] * h[1] + wo[2] * h[2]);
          const wi: Vec3 = [d * h[0] - wo[0], d * h[1] - wo[1], d * h[2] - wo[2]];
          return wi[2] > 0 ? wi : null;
        },
        (wi) => ggxReflectPdf(wo, wi, a),
      );
      expect(chi, `α ${a}`).toBeLessThan(1.6);
    }
  });

  it("rough dielectric, both lobes over the sphere", () => {
    const wo: Vec3 = normalize([0.3, 0.1, 0.9]);
    const r = rng(8);
    const chi = chiSquare(
      () => sampleRoughDielectric(wo, 0.4, 1.5, [r(), r()], r())?.wi ?? null,
      (wi) => roughDielectricPdf(wo, wi, 0.4, 1.5),
      300_000,
      16,
      12,
      true,
      24,
    );
    expect(chi).toBeLessThan(1.8);
  });
});

describe("path tracer white-furnace references", { timeout: 60_000 }, () => {
  // The mean single-scattering albedo of a GGX conductor with reflectance 1, over the pixels of a sphere's image
  // (cos θ distributed as √u: projected area), by Monte Carlo of the same estimator the shader uses (G2/G1).
  // test/path-tracer-gpu.mjs expects the GPU's white furnace to land on these.
  const sphereAlbedo = (a: number) => {
    let r = 12345;
    const rnd = () => (r = (Math.imul(r, 1664525) + 1013904223) >>> 0) / 4294967296;
    let s = 0;
    const n = 400_000;
    for (let k = 0; k < n; k++) {
      const mu = Math.sqrt(rnd());
      const wo: Vec3 = [Math.sqrt(1 - mu * mu), 0, mu];
      const h = sampleVndf(wo, a, [rnd(), rnd()]);
      const d = 2 * (wo[0] * h[0] + wo[1] * h[1] + wo[2] * h[2]);
      const wi: Vec3 = [d * h[0] - wo[0], d * h[1] - wo[1], d * h[2] - wo[2]];
      if (wi[2] > 0) s += smithG2(wo, wi, a) / smithG1(wo, a);
    }
    return s / n;
  };
  it("GGX metal loses 11.8% at roughness 0.5 and 59% at roughness 1", () => {
    expect(sphereAlbedo(0.25)).toBeCloseTo(0.882, 2);
    expect(sphereAlbedo(1)).toBeCloseTo(0.409, 2);
  });
});

describe("path tracer Fresnel, MIS and spectra", { timeout: 60_000 }, () => {
  it("dielectric Fresnel: ((n−1)/(n+1))² head on, 1 at grazing and past the critical angle", () => {
    expect(fresnelDielectric(1, 1.5)).toBeCloseTo(0.04, 6);
    expect(fresnelDielectric(1e-6, 1.5)).toBeCloseTo(1, 3);
    const critical = Math.sqrt(1 - (1 / 1.5) ** 2);
    expect(fresnelDielectric(critical * 0.99, 1 / 1.5)).toBe(1);
    // Reciprocal across the interface: F(θi, η) = F(θt, 1/η).
    const cosI = 0.7;
    const cosT = Math.sqrt(1 - (1 - cosI * cosI) / (1.5 * 1.5));
    expect(fresnelDielectric(cosI, 1.5)).toBeCloseTo(fresnelDielectric(cosT, 1 / 1.5), 10);
  });

  it("Smith G1 is 1 head on and falls toward grazing", () => {
    expect(smithG1([0, 0, 1], 0.5)).toBeCloseTo(1, 10);
    expect(smithG1(normalize([1, 0, 0.05]), 0.5)).toBeLessThan(0.3);
  });

  it("power heuristic weights of two strategies sum to one", () => {
    const r = rng(6);
    for (let k = 0; k < 100; k++) {
      const a = r() * 10;
      const b = r() * 10;
      expect(powerHeuristic(a, b) + powerHeuristic(b, a)).toBeCloseTo(1, 12);
    }
  });

  it("the wavelength weights average to white over [380, 720] nm", () => {
    const n = 20_000;
    const s = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const w = wavelengthWeight(LAMBDA_MIN + ((i + 0.5) / n) * (LAMBDA_MAX - LAMBDA_MIN));
      s[0] += w[0];
      s[1] += w[1];
      s[2] += w[2];
    }
    for (const c of s) expect(c / n).toBeCloseTo(1, 3);
  });
});

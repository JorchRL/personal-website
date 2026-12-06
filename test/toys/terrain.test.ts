// The terrain toy's generator and LOD (src/widgets/terrain/core): the same
// seed makes the same world; the noise stays in range and continuous; the
// erosion stages conserve material; flow accumulation and pit filling match
// hand-worked grids; Poisson-disc points keep their distance; and the LOD
// mesh's patches share their edges' vertices, so it never cracks.

import { describe, expect, it, vi } from "vitest";
import { DropletEroder, DROPLET_DEFAULTS } from "@/toys/terrain/core/droplets";
import { hashGrid, sampleBilinear, total } from "@/toys/terrain/core/field";
import { accumulate, d8Receivers, orderByHeight, priorityFlood } from "@/toys/terrain/core/flow";
import { Lod, type Patch, heightBounds } from "@/toys/terrain/core/lod";
import { fractal, gnoise } from "@/toys/terrain/core/noise";
import { DEFAULTS, DEFAULT_SEED, generateAll } from "@/toys/terrain/core/pipeline";
import { poissonDisc } from "@/toys/terrain/core/poisson";
import { Rng } from "@/toys/terrain/core/rng";
import { shapeContinent } from "@/toys/terrain/core/shape";
import { baseField } from "@/toys/terrain/core/base";
import { ThermalEroder, THERMAL_DEFAULTS } from "@/toys/terrain/core/thermal";
import { whittaker } from "@/toys/terrain/core/climate";
import { DETAIL_AMPLITUDE, LOD_CONFIG } from "@/toys/terrain/render/config";
import { fromHash, setPath, toHash } from "@/toys/terrain/controls";

// Whole worlds are generated here: give each test time on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

/** A small world, so the whole pipeline runs in a test. */
const SMALL = 128;
const smallParams = structuredClone(DEFAULTS);
smallParams.hydraulic.droplets.droplets = 12_000;
smallParams.hydraulic.stream.steps = 6;

describe("terrain: determinism", () => {
  it("makes the same world from the same seed, and another from another", () => {
    const a = generateAll("kestrel", smallParams, SMALL);
    const b = generateAll("kestrel", smallParams, SMALL);
    const c = generateAll("ptarmigan", smallParams, SMALL);
    for (let k = 0; k < 4; k++) expect(hashGrid(a.heights[k])).toBe(hashGrid(b.heights[k]));
    expect(hashGrid(a.water!.moisture)).toBe(hashGrid(b.water!.moisture));
    expect(Array.from(a.climate!.biome)).toEqual(Array.from(b.climate!.biome));
    expect(Array.from(a.scatter!.conifer)).toEqual(Array.from(b.scatter!.conifer));
    expect(hashGrid(a.heights[3])).not.toBe(hashGrid(c.heights[3]));
  });

  it("makes the pinned world: the default seed's heightfield hashes the same on every run and machine (V8)", () => {
    // If this fails after a deliberate change to a stage, update the hash; if
    // it fails without one, the generator stopped being deterministic.
    const w = generateAll(DEFAULT_SEED, smallParams, SMALL);
    expect(hashGrid(w.heights[0])).toBe("bb630c86");
    expect(hashGrid(w.heights[3])).toBe("9135b233");
  });

  it("keeps a stage's dice its own: changing erosion leaves the noise and the coast alone", () => {
    const other = structuredClone(smallParams);
    other.hydraulic.droplets.erode = 0.3;
    const a = generateAll("kestrel", smallParams, SMALL);
    const b = generateAll("kestrel", other, SMALL);
    expect(hashGrid(a.heights[1])).toBe(hashGrid(b.heights[1]));
    expect(hashGrid(a.heights[2])).not.toBe(hashGrid(b.heights[2]));
  });

  it("runs the grid-based model deterministically too", () => {
    const p = structuredClone(smallParams);
    p.hydraulic.model = "stream";
    const a = generateAll("kestrel", p, SMALL);
    const b = generateAll("kestrel", p, SMALL);
    expect(hashGrid(a.heights[3])).toBe(hashGrid(b.heights[3]));
  });
});

describe("terrain: shareable seeds", () => {
  it("writes the seed and the changed settings into the address, and reads them back", () => {
    const params = setPath(setPath(DEFAULTS, "shape.land", 0.5), "hydraulic.model", "stream");
    const hash = toHash("fjord run", params);
    expect(hash).toBe("#seed=fjord%20run&shape.land=0.5&hydraulic.model=stream");
    const back = fromHash(hash);
    expect(back.seed).toBe("fjord run");
    expect(back.params).toEqual(params);
    // Values out of range and unknown keys are ignored.
    expect(fromHash("#seed=x&shape.land=9&nope=1").params).toEqual(DEFAULTS);
  });
});

describe("terrain: noise", () => {
  it("stays in [-1, 1], reaches most of it, and is zero on the lattice", () => {
    const rng = new Rng(7);
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < 200_000; i++) {
      const v = gnoise(rng.range(-500, 500), rng.range(-500, 500), 1234);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(lo).toBeGreaterThanOrEqual(-1);
    expect(hi).toBeLessThanOrEqual(1);
    expect(hi - lo).toBeGreaterThan(1.4);
    for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) expect(gnoise(x, y, 99)).toBeCloseTo(0, 12);
  });

  it("is continuous: a small step changes it by at most a bounded slope times the step", () => {
    // The noise's gradient is bounded (unit vectors, a C2 fade), so it is
    // Lipschitz; 4 is a safe bound for this scaled version.
    const rng = new Rng(11);
    const eps = 1e-4;
    let worst = 0;
    for (let i = 0; i < 50_000; i++) {
      const x = rng.range(-50, 50);
      const y = rng.range(-50, 50);
      const d = Math.abs(gnoise(x + eps, y, 5) - gnoise(x, y, 5)) + Math.abs(gnoise(x, y + eps, 5) - gnoise(x, y, 5));
      worst = Math.max(worst, d / eps);
    }
    expect(worst).toBeLessThan(4);
    // Across a lattice line too (where the hashed corners change).
    expect(Math.abs(gnoise(3 - 1e-9, 0.4, 5) - gnoise(3 + 1e-9, 0.4, 5))).toBeLessThan(1e-7);
  });

  it("keeps each fractal kind in [-1, 1], and its octave layers add up to it", () => {
    for (const kind of ["fbm", "ridged", "billow"] as const) {
      const p = { ...DEFAULTS.base, kind };
      const parts: number[] = [];
      const rng = new Rng(3);
      for (let i = 0; i < 4000; i++) {
        const v = fractal(rng.next(), rng.next(), p, 77, parts);
        expect(Math.abs(v)).toBeLessThanOrEqual(1 + 1e-9);
        expect(parts.length).toBe(p.octaves);
        expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(v, 9);
      }
    }
  });
});

describe("terrain: erosion", () => {
  const start = () => {
    const base = baseField(DEFAULTS.base, 42, SMALL);
    return shapeContinent(base.height, DEFAULTS.shape, 43, SMALL).height;
  };

  it("droplets conserve sediment: what is eroded is deposited, or carried off the map", () => {
    const h = start();
    const before = total(h);
    const eroder = new DropletEroder(h, SMALL, { ...DROPLET_DEFAULTS, droplets: 20_000 }, 9);
    eroder.run(20_000);
    const eroded = total(eroder.eroded);
    const deposited = total(eroder.deposited);
    expect(eroded).toBeGreaterThan(1000); // it did erode
    // Height lost = what left the map, to float rounding.
    expect(Math.abs(before - total(h) - eroder.exported)).toBeLessThan(1e-4 * eroded);
    expect(Math.abs(eroded - deposited - eroder.exported)).toBeLessThan(1e-4 * eroded);
  });

  it("thermal erosion conserves material and relaxes every slope to the talus angle", () => {
    // A 32 × 32 grid with a 300 m spire in the middle: far steeper than 34°.
    const n = 32;
    const h = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) h[y * n + x] = Math.max(0, 300 - 60 * Math.hypot(x - 16, y - 16));
    }
    const before = total(h);
    const eroder = new ThermalEroder(h, n, { ...THERMAL_DEFAULTS, iterations: 3000 });
    eroder.run(3000);
    expect(Math.abs(total(h) - before)).toBeLessThan(1e-6 * before);
    const tan = Math.tan((THERMAL_DEFAULTS.talus * Math.PI) / 180);
    let worst = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x + 1 < n; x++) worst = Math.max(worst, Math.abs(h[y * n + x] - h[y * n + x + 1]) / 20);
    }
    expect(worst).toBeLessThan(tan * 1.02);
  });
});

describe("terrain: water", () => {
  it("accumulates flow on a hand-worked 3 × 3 grid draining to a corner", () => {
    // Heights fall toward (2, 2). Worked by hand: each cell sends its water
    // down its steepest drop (a diagonal drops by its height over √2).
    const h = new Float32Array([4, 3, 2, 3, 2, 1, 2, 1, 0]);
    const recv = d8Receivers(h, 3);
    expect(Array.from(recv)).toEqual([4, 5, 5, 7, 8, 8, 7, 8, 8]);
    const flow = accumulate(recv, orderByHeight(h));
    expect(Array.from(flow)).toEqual([1, 1, 1, 1, 2, 3, 1, 3, 9]);
  });

  it("fills a pit to its spill height, and with epsilon leaves every cell a way down", () => {
    // A 5 × 5 bowl: a rim of 10 with one notch at 4, an inside of 5 with a pit of 2.
    const n = 5;
    const h = new Float32Array(n * n).fill(5);
    for (let i = 0; i < n; i++) {
      h[i] = h[(n - 1) * n + i] = h[i * n] = h[i * n + n - 1] = 10;
    }
    h[2] = 4;
    h[12] = 2;
    const flat = priorityFlood(h, n, -Infinity, 0);
    expect(flat.filled[12]).toBe(5);
    expect(flat.filled[7]).toBe(5);
    const sloped = priorityFlood(h, n, -Infinity, 0.01);
    const recv = d8Receivers(sloped.filled, n);
    for (const i of [6, 7, 8, 11, 12, 13, 16, 17, 18]) {
      // Follow receivers from every inside cell: they reach the notch.
      let j = i;
      for (let step = 0; step < 25 && recv[j] !== j; step++) j = recv[j];
      expect(j).toBe(2);
    }
  });
});

describe("terrain: scattering", () => {
  it("keeps Poisson-disc points at least the radius apart", () => {
    const r = 7;
    const pts = poissonDisc(300, 200, r, new Rng(5));
    expect(pts.length / 2).toBeGreaterThan(300);
    let closest = Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      for (let j = i + 2; j < pts.length; j += 2) {
        closest = Math.min(closest, Math.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1]));
      }
    }
    expect(closest).toBeGreaterThanOrEqual(r);
  });

  it("keeps the distance across the edges of a wrapped (tiling) patch", () => {
    const r = 5;
    const w = 80;
    const pts = poissonDisc(w, w, r, new Rng(8), { wrap: true });
    let closest = Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      for (let j = i + 2; j < pts.length; j += 2) {
        let dx = Math.abs(pts[i] - pts[j]);
        let dy = Math.abs(pts[i + 1] - pts[j + 1]);
        dx = Math.min(dx, w - dx);
        dy = Math.min(dy, w - dy);
        closest = Math.min(closest, Math.hypot(dx, dy));
      }
    }
    expect(closest).toBeGreaterThanOrEqual(r);
  });
});

describe("terrain: biomes", () => {
  it("reads Whittaker's diagram the expected way at its corners", () => {
    expect(whittaker(-10, 20)).toBe("tundra");
    expect(whittaker(0, 100)).toBe("boreal");
    expect(whittaker(25, 30)).toBe("desert");
    expect(whittaker(26, 400)).toBe("tropical");
    expect(whittaker(12, 300)).toBe("rainforest");
  });
});

describe("terrain: level of detail", () => {
  const lod = new Lod(LOD_CONFIG);
  const smooth = new Float32Array(512 * 512);
  for (let z = 0; z < 512; z++) {
    for (let x = 0; x < 512; x++) smooth[z * 512 + x] = 600 + 500 * Math.sin((x * 20) / 900) * Math.cos((z * 20) / 700);
  }
  const terrains: [string, () => Float32Array][] = [
    ["a smooth test surface", () => smooth],
    ["the default world", () => generateAll(DEFAULT_SEED).heights[3]],
  ];

  /** Where a patch's vertices along one side end up, for the part of that side in [a, b]. */
  function side(
    p: Patch,
    axis: "x" | "z",
    at: number,
    a: number,
    b: number,
    heightAt: (x: number, z: number) => number,
    cam: [number, number, number],
  ) {
    const s = lod.spacing(p.level);
    const q = Math.round(p.size / s);
    const out: [number, number][] = [];
    for (let k = 0; k <= q; k++) {
      const i = axis === "x" ? Math.round((at - p.x) / s) : k;
      const j = axis === "x" ? k : Math.round((at - p.z) / s);
      const along = axis === "x" ? p.z + k * s : p.x + k * s;
      if (along < a - 1e-6 || along > b + 1e-6) continue;
      out.push(lod.vertex(p, i, j, heightAt, cam));
    }
    return out;
  }

  for (const [name, make] of terrains) {
    it(`gives neighbouring patches the same vertices along every shared edge, on ${name}`, () => {
      const grid = make();
      // The renderer's bounds: a min-max pyramid of the heights, padded by the detail noise.
      const bounds = heightBounds(grid, 512, 20, DETAIL_AMPLITUDE);
      const heightAt = (x: number, z: number) => sampleBilinear(grid, 512, x / 20, z / 20);
      const rng = new Rng(21);
      let edges = 0;
      let mixed = 0;
      for (let t = 0; t < 40; t++) {
        const x = rng.range(500, 9700);
        const z = rng.range(500, 9700);
        const cam: [number, number, number] = [x, heightAt(x, z) + rng.range(2, 900), z];
        const patches = lod.select(cam[0], cam[1], cam[2], bounds);
        for (const p of patches) {
          for (const o of patches) {
            if (p === o) continue;
            // o touches p's right edge (x = p.x + p.size) or its far edge (z = p.z + p.size).
            for (const axis of ["x", "z"] as const) {
              const edge = axis === "x" ? p.x + p.size : p.z + p.size;
              if (Math.abs(edge - (axis === "x" ? o.x : o.z)) > 1e-6) continue;
              const a = Math.max(axis === "x" ? p.z : p.x, axis === "x" ? o.z : o.x);
              const b = Math.min(axis === "x" ? p.z + p.size : p.x + p.size, axis === "x" ? o.z + o.size : o.x + o.size);
              if (b - a < 1e-6) continue;
              edges++;
              if (p.level !== o.level) mixed++;
              expect(Math.abs(p.level - o.level)).toBeLessThanOrEqual(1);
              const key = ([x, z]: [number, number]) => `${x.toFixed(3)},${z.toFixed(3)}`;
              const mine = new Set(side(p, axis, edge, a, b, heightAt, cam).map(key));
              const theirs = new Set(side(o, axis, edge, a, b, heightAt, cam).map(key));
              expect([...mine].sort()).toEqual([...theirs].sort());
            }
          }
        }
      }
      expect(edges).toBeGreaterThan(1000);
      expect(mixed).toBeGreaterThan(50);
    }, 30_000);
  }

  it("covers the whole world exactly once", () => {
    const bounds = heightBounds(smooth, 512, 20, 0);
    const patches = lod.select(5000, 400, 5000, bounds);
    const area = patches.reduce((s, p) => s + p.size * p.size, 0);
    expect(area).toBeCloseTo(LOD_CONFIG.world ** 2, 0);
  });
});

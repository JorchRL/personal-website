// The cloth toy's solver (src/widgets/cloth/sim): its constraints against
// known results, its stability at the default and the extreme settings, the
// mesh after tearing and cutting, and determinism.

import { describe, expect, it, vi } from "vitest";
import { aeroForces, AIR_DENSITY, type Wind } from "@/toys/cloth/sim/aero";
import { dihedralGradients } from "@/toys/cloth/sim/constraints";
import { SimHost } from "@/toys/cloth/sim/host";
import { addSheet, enclosedVolume, tetVolume } from "@/toys/cloth/sim/meshes";
import { baseParams, buildScene, SCENES } from "@/toys/cloth/sim/scenes";
import { Sim, type Params } from "@/toys/cloth/sim/solver";
import { dihedral, rebuild, voronoiShares, type Constraints } from "@/toys/cloth/sim/topology";
import { World } from "@/toys/cloth/sim/world";

// The solver runs thousands of steps here; on a loaded machine that takes a while.
vi.setConfig({ testTimeout: 120_000 });

const H = 1 / 60;
const calm: Partial<Params> = { wind: { speed: 0, azimuth: 0, gust: 0, drag: 0, lift: 0 } };

/** A world of loose particles (no triangles) with masses and distance constraints set by hand. */
function particles(points: [number, number, number][], masses: number[], links: [number, number][], params: Partial<Params>) {
  const world = new World(16);
  world.bodies.push({ kind: "cloth", triStart: 0, triEnd: 0, tetStart: 0, tetEnd: 0, pStart: 0, pEnd: points.length, density: 1, restVolume: 0, look: "linen" });
  for (const p of points) world.addParticle(p, p, 0, 0, 0);
  const sim = new Sim(world, [], { ...baseParams(), ...calm, edgeDamping: 0, damping: 0, ...params });
  masses.forEach((m, i) => {
    world.m[i] = m;
    world.w[i] = m > 0 ? 1 / m : 0;
    world.pinned[i] = m > 0 ? 0 : 1;
    for (let k = 0; k < 3; k++) world.pin[i * 3 + k] = points[i][k];
  });
  const c: Constraints = sim.cons;
  c.nd = links.length;
  c.da = Int32Array.from(links.map((l) => l[0]));
  c.db = Int32Array.from(links.map((l) => l[1]));
  c.dRest = Float64Array.from(links.map(([a, b]) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1], points[a][2] - points[b][2])));
  c.dKind = new Uint8Array(links.length);
  return { world, sim };
}

const length = (x: Float64Array, a: number, b: number) => Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]);

function finite(world: World) {
  for (let i = 0; i < world.n * 3; i++) if (!Number.isFinite(world.x[i]) || !Number.isFinite(world.v[i])) return false;
  return true;
}

describe("cloth constraints", () => {
  it("returns a stretched edge to its rest length", () => {
    const { world, sim } = particles([[0, 1, 0], [1, 1, 0]], [0.1, 0.1], [[0, 1]], { gravity: 0, damping: 2 });
    world.x[3] = 1.5; // stretched by half
    world.p[3] = 1.5;
    for (let i = 0; i < 120; i++) sim.step(H);
    expect(length(world.x, 0, 1)).toBeCloseTo(1, 6);
  });

  it("does not move a pinned particle", { timeout: 120_000 }, () => {
    const { sim } = buildScene("banner", 18);
    const pins: number[] = [];
    for (let i = 0; i < sim.world.n; i++) if (sim.world.pinned[i]) pins.push(i);
    const before = pins.map((i) => [...sim.world.x.subarray(i * 3, i * 3 + 3)]);
    for (let i = 0; i < 300; i++) sim.step(H);
    expect(pins.length).toBeGreaterThan(2);
    pins.forEach((i, k) => expect([...sim.world.x.subarray(i * 3, i * 3 + 3)]).toEqual(before[k]));
  });

  it("holds a compliance-zero rod rigid: a pendulum keeps its length and swings with period 2π√(L/g)", () => {
    // Small amplitude (0.1 rad), L = 1 m: T = 2.0061 s.
    const L = 1;
    const a = 0.1;
    const { world, sim } = particles([[0, 2, 0], [L * Math.sin(a), 2 - L * Math.cos(a), 0]], [0, 0.2], [[0, 1]], { substeps: 20, stretch: 0 });
    const crossings: number[] = [];
    let prev = world.x[3];
    let worst = 0;
    for (let i = 1; i <= 60 * 9; i++) {
      sim.step(H);
      worst = Math.max(worst, Math.abs(length(world.x, 0, 1) - L));
      const now = world.x[3];
      if (prev > 0 && now <= 0) crossings.push((i - 1 + prev / (prev - now)) * H);
      prev = now;
    }
    const periods = crossings.slice(1).map((t, k) => t - crossings[k]);
    const mean = periods.reduce((s, t) => s + t, 0) / periods.length;
    expect(worst).toBeLessThan(1e-9);
    expect(mean).toBeCloseTo(2 * Math.PI * Math.sqrt(L / 9.81) * (1 + a * a / 16), 2);
  });

  it("stretches a compliant spring by m g α under a hanging mass (Hooke's law, k = 1/α)", () => {
    const m = 0.1;
    const alpha = 1e-3;
    const { world, sim } = particles([[0, 2, 0], [0, 1, 0]], [0, m], [[0, 1]], { substeps: 40, stretch: alpha, damping: 3 });
    for (let i = 0; i < 60 * 8; i++) sim.step(H);
    const stretch = length(world.x, 0, 1) - 1;
    // The small-steps solver adds an O(Δt²) error of g Δt² (here 0.17% of the answer).
    expect(stretch / (m * 9.81 * alpha)).toBeCloseTo(1, 2);
  });

  it("matches Bridson's dihedral gradients to finite differences", () => {
    const x = Float64Array.from([0.1, 0.9, 0.3, 0.2, -0.8, -0.4, -0.5, 0.05, 0.1, 0.6, -0.02, 0.05]);
    const g = new Float64Array(12);
    const theta = dihedralGradients(x, 0, 1, 2, 3, g);
    expect(theta).toBeCloseTo(dihedral(x, 0, 1, 2, 3), 12);
    for (let k = 0; k < 12; k++) {
      const up = x.slice();
      const down = x.slice();
      up[k] += 1e-6;
      down[k] -= 1e-6;
      expect(g[k]).toBeCloseTo((dihedral(up, 0, 1, 2, 3) - dihedral(down, 0, 1, 2, 3)) / 2e-6, 5);
    }
  });

  it("holds a rigid hinge's angle: compliance-zero bending", () => {
    // Two triangles, folded 90°, three corners pinned; the fourth hangs off the hinge.
    const world = new World(8);
    const s = addSheet(world, { nx: 2, ny: 2, width: 0.2, height: 0.2, origin: [0, 1, 0], uAxis: [1, 0, 0], vAxis: [0, 0, 1], density: 1, look: "linen" });
    const sim = new Sim(world, [], { ...baseParams(), ...calm, bend: 0, substeps: 20 });
    const free = s.at(1, 1);
    for (let i = 0; i < 4; i++) if (i !== free) sim.togglePin(i);
    const before = dihedral(world.x, sim.cons.bq[0], sim.cons.bq[1], sim.cons.bq[2], sim.cons.bq[3]);
    for (let i = 0; i < 120; i++) sim.step(H);
    const after = dihedral(world.x, sim.cons.bq[0], sim.cons.bq[1], sim.cons.bq[2], sim.cons.bq[3]);
    expect(Math.abs(after - before)).toBeLessThan(1e-3);
  });

  it("lumps equal masses on the sheet's grid (mixed Voronoi areas)", () => {
    const { sim } = buildScene("drape", 20, calm);
    const { world } = sim;
    const interior: number[] = [];
    // Interior particles: 6 or more triangles round them... a full fan of the grid has 4 or 8.
    for (let i = 0; i < world.n; i++) if (sim.cons.vtStart[i + 1] - sim.cons.vtStart[i] >= 4 && world.m[i] > 0) interior.push(world.m[i]);
    const max = Math.max(...interior);
    // Interior particles all carry one cell's area; edges and corners carry a half and a quarter.
    const full = interior.filter((m) => m > max * 0.99).length;
    expect(full).toBeGreaterThan(interior.length * 0.8);
    const shares = [0, 0, 0];
    voronoiShares(Float64Array.from([0, 0, 0, 0.3, 0, 0, 0.1, 0.4, 0]), 0, 1, 2, shares);
    expect(shares[0] + shares[1] + shares[2]).toBeCloseTo(0.5 * 0.3 * 0.4, 12);
  });

  it("gives a plate face-on to the wind the drag ½ ρ C_D A u², and lift at 45°", () => {
    const world = new World(4);
    addSheet(world, { nx: 2, ny: 2, width: 1, height: 1, origin: [0, 0, 0], uAxis: [1, 0, 0], vAxis: [0, 1, 0], density: 1, look: "linen" });
    const total = (wind: Wind, air: [number, number, number]) => {
      const f = new Float64Array(12);
      aeroForces(world, wind, Float64Array.from([...air, ...air]), f);
      return [f[0] + f[3] + f[6] + f[9], f[1] + f[4] + f[7] + f[10], f[2] + f[5] + f[8] + f[11]];
    };
    const wind: Wind = { speed: 5, azimuth: 0, gust: 0, drag: 1.2, lift: 0.8 };
    const faceOn = total(wind, [0, 0, 5]);
    expect(faceOn[2]).toBeCloseTo(0.5 * AIR_DENSITY * 1.2 * 1 * 25, 9);
    expect(Math.hypot(faceOn[0], faceOn[1])).toBeLessThan(1e-12);
    const edgeOn = total(wind, [5, 0, 0]);
    expect(Math.hypot(...edgeOn)).toBeLessThan(1e-9);
    const c = Math.SQRT1_2;
    const oblique = total(wind, [5 * c, 0, 5 * c]);
    // Drag along the wind, ½ρC_D A cos45° u²; lift across it, ½ρC_L A cos45° sin45° u².
    const q = 0.5 * AIR_DENSITY * 25;
    const along = (oblique[0] + oblique[2]) * c;
    const across = (oblique[2] - oblique[0]) * c;
    expect(along).toBeCloseTo(q * 1.2 * c, 9);
    expect(Math.abs(across)).toBeCloseTo(q * 0.8 * c * c, 9);
  });

  it("stops a particle sliding on the ground in v₀²/(2 μ g) (Coulomb friction)", () => {
    const { world, sim } = particles([[0, 0.01, 0]], [0.01], [], { substeps: 20, friction: 0.4 });
    sim.shapes = [{ kind: "ground", y: 0 }];
    world.v[0] = 2;
    for (let i = 0; i < 60 * 2; i++) sim.step(H);
    expect(world.x[0] / (4 / (2 * 0.4 * 9.81))).toBeCloseTo(1, 1);
  });

  it("preserves volume: the jelly's tetrahedra and the ball's enclosed volume stay within 3%", { timeout: 120_000 }, () => {
    const { sim } = buildScene("jelly", 27);
    for (let i = 0; i < 60 * 4; i++) sim.step(H);
    const { world } = sim;
    const jelly = world.bodies.find((b) => b.kind === "jelly")!;
    let now = 0;
    let rest = 0;
    for (let t = jelly.tetStart; t < jelly.tetEnd; t++) {
      now += tetVolume(world.x, world.tets[t * 4], world.tets[t * 4 + 1], world.tets[t * 4 + 2], world.tets[t * 4 + 3]);
      rest += world.tetRest[t];
    }
    expect(Math.abs(now / rest - 1)).toBeLessThan(0.03);
    const ball = world.bodies.find((b) => b.kind === "balloon")!;
    const v = enclosedVolume(world.x, world.tris, ball.triStart, ball.triEnd);
    expect(Math.abs(v / (sim.params.pressure * ball.restVolume) - 1)).toBeLessThan(0.03);
  });
});

describe("cloth stability", () => {
  // No NaN, and no particle faster than 60 m/s (a gale is 14 m/s; a torn
  // piece may blow far away, which is not a blow-up).
  const bounded = (sim: Sim) => {
    const { world } = sim;
    let fastest = 0;
    for (let i = 0; i < world.n; i++) fastest = Math.max(fastest, Math.hypot(world.v[i * 3], world.v[i * 3 + 1], world.v[i * 3 + 2]));
    return finite(world) && fastest < 60;
  };

  // The default settings (medium quality's 10 substeps), on a coarser mesh than
  // the page's so that 2000 steps (33 simulated seconds) per scene stay quick.
  it.each(SCENES.map((s) => s.id))("runs %s for 2000 steps at its defaults without NaN or blow-up", (id) => {
    const { sim } = buildScene(id, 18, { substeps: 10 });
    for (let i = 0; i < 2000; i++) sim.step(H);
    expect(bounded(sim)).toBe(true);
    expect(sim.maxStrain()).toBeLessThan(0.5);
  }, 120_000);

  const extremes: [string, Partial<Params>][] = [
    ["one substep", { substeps: 1 }],
    ["forty substeps", { substeps: 40 }],
    ["rigid everything", { stretch: 0, shear: 0, bend: 0 }],
    ["softest everything", { stretch: 1e-3, shear: 1e-2, bend: 1e7 }],
    ["light and undamped", { massScale: 0.25, damping: 0, edgeDamping: 0 }],
    ["heavy and damped", { massScale: 4, damping: 3 }],
    ["gale", { wind: { speed: 14, azimuth: 1, gust: 1, drag: 1, lift: 1 } }],
    ["no tethers, no air", { tetherSlack: 0, wind: { speed: 0, azimuth: 0, gust: 0, drag: 0, lift: 0 } }],
  ];

  it.each(extremes)("stays finite and bounded at the slider's extremes: %s", (_, overrides) => {
    for (const id of ["banner", "flag", "tear", "drape"] as const) {
      const { sim } = buildScene(id, 16, overrides);
      for (let i = 0; i < 300; i++) sim.step(H);
      expect(bounded(sim), id).toBe(true);
    }
  }, 120_000);

  it("stays finite at the mesh slider's ends", () => {
    for (const res of [16, 72]) {
      const { sim } = buildScene("banner", res, { substeps: 6 });
      for (let i = 0; i < 60; i++) sim.step(H);
      expect(bounded(sim), String(res)).toBe(true);
    }
  }, 120_000);
});

/** Every index in range, no triangle with a repeated corner, no edge with more than two triangles, constraints as rebuilt from scratch. */
function checkMesh(sim: Sim) {
  const { world, cons } = sim;
  const n = world.n;
  const edgeCount = new Map<string, number>();
  for (let t = 0; t < world.nt; t++) {
    const tri = [world.tris[t * 3], world.tris[t * 3 + 1], world.tris[t * 3 + 2]];
    for (const v of tri) expect(v >= 0 && v < n).toBe(true);
    expect(new Set(tri).size).toBe(3);
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3];
      const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
      edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
    }
  }
  for (const count of edgeCount.values()) expect(count).toBeLessThanOrEqual(2);
  for (let k = 0; k < cons.nd; k++) expect(cons.da[k] < n && cons.db[k] < n && cons.da[k] !== cons.db[k]).toBe(true);
  for (let k = 0; k < cons.nb * 4; k++) expect(cons.bq[k] < n).toBe(true);
  for (let k = 0; k < cons.ntt; k++) expect(cons.tI[k] < n && cons.tP[k] < n && world.pinned[cons.tP[k]] === 1).toBe(true);
  // Every particle still belongs to a triangle: a split never leaves one dangling.
  const used = new Uint8Array(n);
  for (let k = 0; k < world.nt * 3; k++) used[world.tris[k]] = 1;
  for (let i = 0; i < n; i++) expect(used[i], `particle ${i}`).toBe(1);
  const again = rebuild(world, sim.params.massScale);
  expect(again.nd).toBe(cons.nd);
  expect(again.nb).toBe(cons.nb);
  expect(world.n).toBe(n);
  expect(finite(world)).toBe(true);
}

/** How many separate pieces the cloth is in. */
function pieces(world: World): number {
  const parent = Array.from({ length: world.n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let t = 0; t < world.nt; t++) {
    const a = find(world.tris[t * 3]);
    parent[find(world.tris[t * 3 + 1])] = a;
    parent[find(world.tris[t * 3 + 2])] = a;
  }
  return new Set(Array.from({ length: world.n }, (_, i) => find(i))).size;
}

describe("cloth tearing", () => {
  it("rips under a hard pull and leaves a valid mesh", () => {
    const { sim } = buildScene("tear", 20, calm);
    const n0 = sim.world.n;
    for (let i = 0; i < 30; i++) sim.step(H);
    // Hold a triangle near the bottom middle and drag it down and out, fast.
    const t = Math.floor(sim.world.nt * 0.85);
    sim.startGrab(t, [1 / 3, 1 / 3, 1 / 3], [0, 0.5, 0]);
    for (let i = 0; i < 90; i++) {
      sim.moveGrab([0, 0.5 - i * 0.02, 0.5 + i * 0.02]);
      sim.step(H);
    }
    expect(sim.world.n).toBeGreaterThan(n0);
    expect(sim.version).toBeGreaterThan(0);
    checkMesh(sim);
  }, 60_000);

  it("cuts along a plane into two pieces", () => {
    const { sim } = buildScene("tear", 20, { ...calm, tearing: false });
    for (let i = 0; i < 20; i++) sim.step(H);
    // Every particle: the cut plane is horizontal through the sheet's middle.
    const all = Array.from({ length: sim.world.n }, (_, i) => i);
    const splits = sim.cut(all, [0, 1, 0], [0, 1.25, 0]);
    expect(splits).toBeGreaterThan(10);
    checkMesh(sim);
    expect(pieces(sim.world)).toBe(2);
  });
});

describe("cloth determinism", () => {
  it("gives the same numbers for the same inputs, bit for bit, grab and tear included", () => {
    const run = () => {
      const host = new SimHost();
      host.handle({ t: "init", scene: "tear", res: 16, preroll: true });
      host.handle({ t: "grab", tri: 200, bary: [0.2, 0.3, 0.5], target: [0, 1, 0.2] });
      let last: Float32Array | null = null;
      for (let i = 0; i < 60; i++) {
        const out = host.handle({ t: "step", n: 2, h: H, target: [0.1 * Math.sin(i / 5), 1 - i * 0.012, 0.3 + i * 0.01] });
        for (const o of out) if (o.t === "state") last = o.curr;
      }
      host.handle({ t: "throw", from: [0, 1.5, 2], velocity: [0, 1, -6] });
      for (let i = 0; i < 30; i++) for (const o of host.handle({ t: "step", n: 1, h: H, target: null })) if (o.t === "state") last = o.curr;
      return last!;
    };
    const a = run();
    const b = run();
    expect(a.length).toBe(b.length);
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
  }, 60_000);
});

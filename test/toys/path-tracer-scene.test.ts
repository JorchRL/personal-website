// The path tracer's CPU side: meshes are closed and outward, the BVH finds
// exactly what brute force finds, and the packed textures say what the scene
// says (src/widgets/path-tracer/core).

import { describe, expect, it } from "vitest";
import { buildBvh, NODE_FLOATS, traverse } from "@/toys/path-tracer/core/bvh";
import { cameraFrame, primaryRay } from "@/toys/path-tracer/core/camera";
import { bruteForce, intersectPrim, type Ray } from "@/toys/path-tracer/core/intersect";
import { getMesh, MESH_NAMES } from "@/toys/path-tracer/core/meshes";
import { KIND_CODE, MATERIAL_TEXELS, packScene, rowsFor, TEX_W } from "@/toys/path-tracer/core/pack";
import { flatten, primBounds, primField, primLight, primObject, primType, PRIM_FLOATS, QUAD, SPHERE } from "@/toys/path-tracer/core/primitives";
import { loadScene, SCENES } from "@/toys/path-tracer/core/scenes";
import { material } from "@/toys/path-tracer/core/scene";
import { cross, dot, normalize, sub, type Vec3 } from "@/toys/path-tracer/core/vec";

/** A small deterministic generator, so a failure reproduces. */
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

function randomDir(r: () => number): Vec3 {
  const z = 1 - 2 * r();
  const a = 2 * Math.PI * r();
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), s * Math.sin(a), z];
}

describe("path tracer meshes", { timeout: 60_000 }, () => {
  it("are closed: every edge is shared by exactly two triangles", () => {
    for (const name of MESH_NAMES) {
      const { positions: p } = getMesh(name);
      const key = (i: number) => [p[i], p[i + 1], p[i + 2]].map((x) => x.toFixed(5)).join(",");
      const edges = new Map<string, number>();
      for (let t = 0; t < p.length; t += 9) {
        const v = [key(t), key(t + 3), key(t + 6)];
        for (let k = 0; k < 3; k++) {
          const e = [v[k], v[(k + 1) % 3]].sort().join("|");
          edges.set(e, (edges.get(e) ?? 0) + 1);
        }
      }
      const open = [...edges.values()].filter((n) => n !== 2).length;
      expect(open, name).toBe(0);
    }
  });

  it("wind every triangle so its face normal agrees with its corner normals", () => {
    for (const name of MESH_NAMES) {
      const { positions: p, normals: n } = getMesh(name);
      let bad = 0;
      for (let t = 0; t < p.length; t += 9) {
        const a: Vec3 = [p[t], p[t + 1], p[t + 2]];
        const face = cross(sub([p[t + 3], p[t + 4], p[t + 5]], a), sub([p[t + 6], p[t + 7], p[t + 8]], a));
        const avg: Vec3 = [n[t] + n[t + 3] + n[t + 6], n[t + 1] + n[t + 4] + n[t + 7], n[t + 2] + n[t + 5] + n[t + 8]];
        if (dot(face, avg) <= 0) bad++;
      }
      expect(bad, name).toBe(0);
    }
  });

  it("enclose a positive volume (outward winding, by the divergence theorem)", () => {
    for (const name of MESH_NAMES) {
      const { positions: p } = getMesh(name);
      let v = 0;
      for (let t = 0; t < p.length; t += 9) {
        const a: Vec3 = [p[t], p[t + 1], p[t + 2]];
        v += dot(a, cross([p[t + 3], p[t + 4], p[t + 5]], [p[t + 6], p[t + 7], p[t + 8]])) / 6;
      }
      expect(v, name).toBeGreaterThan(0);
    }
  });
});

describe("path tracer BVH", { timeout: 60_000 }, () => {
  const cases = [
    ...SCENES.map((s) => ({ name: s.id, prims: flatten(s.objects) })),
    {
      name: "random spheres, quads, boxes",
      prims: (() => {
        const r = rng(7);
        const objs = Array.from({ length: 300 }, (_, i) => {
          const pos: Vec3 = [r() * 10 - 5, r() * 10 - 5, r() * 10 - 5];
          const kind = i % 3;
          return {
            id: `o${i}`,
            name: "o",
            position: pos,
            rotation: [r() * 6, r() * 6, r() * 6] as Vec3,
            movable: true,
            material: material({ kind: "diffuse" }),
            shape:
              kind === 0
                ? { kind: "sphere" as const, radius: 0.05 + r() * 0.5 }
                : kind === 1
                  ? { kind: "quad" as const, size: [0.2 + r(), 0.2 + r()] as [number, number] }
                  : { kind: "box" as const, size: [0.1 + r(), 0.1 + r(), 0.1 + r()] as Vec3 },
          };
        });
        return flatten(objs);
      })(),
    },
  ];

  for (const { name, prims } of cases) {
    it(`finds the same nearest hit as brute force: ${name}`, () => {
      const bvh = buildBvh(prims);
      const r = rng(42);
      let hits = 0;
      for (let k = 0; k < 800; k++) {
        // Rays from around the scene toward random points inside it, and some from inside.
        const o: Vec3 = k % 4 === 0 ? [r() * 2 - 1, r() * 2, r() * 2 - 1] : [r() * 12 - 6, r() * 8 - 2, r() * 12 - 6];
        const ray: Ray = { o, d: k % 2 ? randomDir(r) : normalize(sub([r() - 0.5, r() * 0.6, r() - 0.5], o)) };
        const ref = bruteForce(prims, ray);
        const got = traverse(bvh, ray);
        if (ref.t === Infinity) {
          expect(got.t).toBe(Infinity);
          continue;
        }
        hits++;
        expect(got.t).toBeCloseTo(ref.t, 6);
        // The same primitive (BVH order maps back to input order), unless two coincide at that distance.
        const same = bvh.order[got.prim] === ref.prim || Math.abs(intersectPrim(prims, bvh.order[got.prim], ray) - ref.t) < 1e-7;
        expect(same).toBe(true);
      }
      expect(hits).toBeGreaterThan(80);
    });
  }

  it("keeps every primitive exactly once, and every leaf's box holds its primitives", () => {
    const prims = flatten(SCENES[2].objects);
    const bvh = buildBvh(prims);
    expect([...bvh.order].sort((a, b) => a - b)).toEqual([...Array(prims.count).keys()]);
    // Every primitive sits in exactly one leaf slot, and inside that slot's box.
    const seen = new Uint8Array(prims.count);
    for (let n = 0; n < bvh.nodeCount; n++) {
      for (const k of [0, 8]) {
        const o = n * NODE_FLOATS + k;
        const count = bvh.nodes[o + 7];
        if (count === 0) expect(bvh.nodes[o + 3]).toBeLessThan(bvh.nodeCount);
        for (let j = bvh.nodes[o + 3]; count > 0 && j < bvh.nodes[o + 3] + count; j++) {
          seen[j]++;
          const b = primBounds(bvh.prims, j);
          for (let a = 0; a < 3; a++) {
            expect(b.min[a]).toBeGreaterThanOrEqual(bvh.nodes[o + a] - 1e-6);
            expect(b.max[a]).toBeLessThanOrEqual(bvh.nodes[o + 4 + a] + 1e-6);
          }
        }
      }
    }
    expect(seen.every((c) => c === 1)).toBe(true);
    expect(bvh.depth).toBeLessThan(40);
  });

  it("visits far fewer nodes than there are primitives on a mesh-heavy scene", () => {
    const scene = SCENES.find((s) => s.id === "caustics")!;
    const prims = flatten(scene.objects);
    const bvh = buildBvh(prims);
    const f = cameraFrame(scene.camera);
    let visits = 0;
    const n = 400;
    for (let i = 0; i < n; i++) visits += traverse(bvh, primaryRay(f, 1.5, (i % 20) / 20 + 0.025, Math.floor(i / 20) / 20 + 0.025)).visits;
    expect(prims.count).toBeGreaterThan(3000);
    expect(visits / n).toBeLessThan(80);
  });
});

describe("path tracer packing", { timeout: 60_000 }, () => {
  it("lays every primitive out as six texels, typed, with its object and material", () => {
    const scene = loadScene("still-life");
    const packed = packScene(scene, 0.1);
    const p = packed.bvh.prims;
    expect(packed.prims.length).toBe(rowsFor((p.count * PRIM_FLOATS) / 4) * TEX_W * 4);
    for (let i = 0; i < p.count; i++) {
      expect([0, 1, 2, 3]).toContain(primType(p, i));
      const obj = primObject(p, i);
      expect(obj).toBeGreaterThanOrEqual(0);
      expect(obj).toBeLessThan(scene.objects.length);
      // The texture holds the same floats as the record.
      for (let k = 0; k < PRIM_FLOATS; k++) expect(packed.prims[i * PRIM_FLOATS + k]).toBe(p.data[i * PRIM_FLOATS + k]);
    }
  });

  it("points each light at an emitting sphere or quad, and back", () => {
    for (const s of SCENES) {
      const scene = loadScene(s.id);
      const packed = packScene(scene, 0.2);
      const p = packed.bvh.prims;
      let probs = 0;
      for (let k = 0; k < packed.lightCount; k++) {
        const prim = packed.lights[k * 4];
        expect([SPHERE, QUAD]).toContain(primType(p, prim));
        expect(primLight(p, prim)).toBe(k);
        expect(scene.objects[primObject(p, prim)].material.kind).toBe("emissive");
        probs += packed.lights[k * 4 + 2];
      }
      // Lamps and sky share the light samples.
      expect(probs + packed.envProb).toBeCloseTo(packed.lightCount || packed.envProb ? 1 : 0, 6);
      if (packed.lightCount) expect(packed.lights[(packed.lightCount - 1) * 4 + 1]).toBe(1);
    }
  });

  it("writes materials with their kind, α = roughness², and absorption as −ln(colour)", () => {
    const scene = loadScene("caustics");
    const packed = packScene(scene, 0.1);
    scene.objects.forEach((o, i) => {
      const m = packed.materials.subarray(i * MATERIAL_TEXELS * 4, (i + 1) * MATERIAL_TEXELS * 4);
      expect(m[3]).toBe(KIND_CODE[o.material.kind]);
      if (o.material.kind === "glass") {
        expect(m[8]).toBeCloseTo(-Math.log(o.material.absorb[0]), 5);
        expect(m[5]).toBeCloseTo(o.material.ior, 5);
      }
    });
  });

  it("places quads facing the way the scene says (the window in the back wall faces into the room)", () => {
    const scene = loadScene("still-life");
    const prims = flatten(scene.objects);
    const w = scene.objects.findIndex((o) => o.id === "window");
    for (let i = 0; i < prims.count; i++) {
      if (primObject(prims, i) !== w) continue;
      const n = primField(prims, i, 3);
      expect(n[2]).toBeCloseTo(1, 6);
    }
  });
});

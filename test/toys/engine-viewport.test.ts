// The engine viewport's core: the scene model, the command history, the
// scene file's validation, the scene-to-shader compiler, the CPU field and
// picking, the gizmos' drag maths and the timeline's expressions. No GPU:
// the field on the CPU stands in for the shader's semantics.

import { describe, expect, it } from "vitest";
import { apply, History, type Command } from "@/toys/engine-viewport/core/commands";
import { compile, SHAPE_SLOTS, CONTAINER_SLOTS } from "@/toys/engine-viewport/core/compile";
import { EXAMPLES, defaultScene } from "@/toys/engine-viewport/core/examples";
import { parseExpr, ExprError } from "@/toys/engine-viewport/core/expr";
import { animated } from "@/toys/engine-viewport/core/animate";
import { buildField, combine, march, sminH } from "@/toys/engine-viewport/core/field";
import {
  dragTransform,
  gizmoFrame,
  hitHandle,
  rayAt,
  rotateAngle,
  type Drag,
} from "@/toys/engine-viewport/core/gizmo";
import { KINDS, kindOf, type ShapeKind } from "@/toys/engine-viewport/core/kinds";
import {
  AFFINE_IDENTITY,
  eulerToMat3,
  mat3ToEuler,
  mat3Vec,
  pixelRay,
  project,
  type Vec3,
  type View,
} from "@/toys/engine-viewport/core/math";
import { analyse, pack, worldSpaceBounds } from "@/toys/engine-viewport/core/pack";
import {
  find,
  insertNode,
  makeNode,
  mapNode,
  nextId,
  reId,
  removeNode,
  uniqueName,
  worldTransform,
  type Scene,
  type SceneNode,
} from "@/toys/engine-viewport/core/scene";
import { parseScene, serialize, validateScene } from "@/toys/engine-viewport/core/validate";
import { lookFrom, viewOf, focus } from "@/toys/engine-viewport/core/camera";
import { sceneSource } from "@/toys/engine-viewport/render/glsl";

const empty = (): Scene => ({
  version: 1,
  name: "Test",
  environment: { zenith: "#000000", horizon: "#000000", ground: "#000000", sky: 1, fog: 0, exposure: 0 },
  nodes: [],
});

function sceneOf(...nodes: SceneNode[]): Scene {
  return { ...empty(), nodes };
}

function node(kind: string, id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return { ...makeNode(kind, id), ...patch };
}

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);
const closeV = (a: Vec3, b: Vec3, eps = 1e-6) => a.forEach((x, i) => close(x, b[i], eps));

/** A scene with one node of every kind, nested inside every container kind. */
function everyKind(): Scene {
  let n = 0;
  const id = () => `n${++n}`;
  const shapes = KINDS.filter((k) => k.category === "shape").map((k, i) =>
    node(k.kind, id(), { transform: { position: [i - 3, 0.5, 0], rotation: [10, 20, 30], scale: [1, 1.2, 0.9] }, op: { type: (["union", "subtract", "intersect"] as const)[i % 3], k: 0.1 } }),
  );
  const containers = KINDS.filter((k) => k.category === "container").map((k) =>
    node(k.kind, id(), { children: [node("sphere", id()), node("box", id(), { op: { type: "subtract", k: 0.05 } })] }),
  );
  const others = KINDS.filter((k) => k.category === "light" || k.category === "camera").map((k) => node(k.kind, id()));
  return sceneOf(...shapes, ...containers, ...others);
}

describe("scene model", () => {
  it("makes nodes with their kind's defaults", () => {
    const s = makeNode("sphere", "n1");
    expect(s.params.radius).toBe(0.5);
    expect(s.material?.roughness).toBe(0.5);
    expect(s.op).toEqual({ type: "union", k: 0 });
    expect(makeNode("group", "n2").children).toEqual([]);
    expect(makeNode("pointLight", "n3").material).toBeUndefined();
  });

  it("inserts, finds and removes, sharing the branches it does not touch", () => {
    const a = node("group", "a", { children: [node("sphere", "b")] });
    const c = node("box", "c");
    let s = sceneOf(a, c);
    s = insertNode(s, "a", 1, node("torus", "d"));
    expect(find(s, "d")?.parent?.id).toBe("a");
    expect(find(s, "d")?.index).toBe(1);
    const changed = mapNode(s, "b", (n) => ({ ...n, name: "B" }));
    expect(changed.nodes[1]).toBe(s.nodes[1]);
    expect(changed.nodes[0]).not.toBe(s.nodes[0]);
    s = removeNode(s, "a");
    expect(find(s, "b")).toBeNull();
    expect(s.nodes.map((n) => n.id)).toEqual(["c"]);
  });

  it("composes world transforms down the tree", () => {
    const s = sceneOf(
      node("group", "g", {
        transform: { position: [1, 0, 0], rotation: [0, 90, 0], scale: [2, 2, 2] },
        children: [node("sphere", "s", { transform: { position: [1, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } })],
      }),
    );
    // Rotating +X by 90° about Y gives −Z; scaled by 2, offset by (1, 0, 0).
    closeV(worldTransform(s, "s").t, [1, 0, -2]);
  });

  it("gives copies fresh ids and names that are not taken", () => {
    const s = defaultScene();
    const core = s.nodes.find((n) => n.name === "Core")!;
    const { node: copy } = reId(core, 900);
    const ids = new Set<string>();
    const walkIds = (n: SceneNode) => {
      ids.add(n.id);
      n.children?.forEach(walkIds);
    };
    walkIds(copy);
    expect(ids.size).toBe(1 + core.children!.length);
    expect([...ids].every((x) => Number(x.slice(1)) >= 900)).toBe(true);
    expect(uniqueName(s, "Core")).toBe("Core 2");
    expect(nextId(sceneOf(node("sphere", "n7"), node("box", "n3")))).toBe("n8");
  });
});

describe("commands and history", () => {
  const base = () =>
    sceneOf(node("group", "g", { children: [node("sphere", "s"), node("box", "b")] }), node("torus", "t"), node("pointLight", "l"));

  const commands: Command[] = [
    { type: "set", id: "s", path: "params.radius", value: 2 },
    { type: "set", id: "b", path: "transform.position", value: [1, 2, 3] },
    { type: "set", id: "t", path: "hidden", value: true },
    { type: "insert", parent: "g", index: 1, node: node("capsule", "c") },
    { type: "insert", parent: null, index: 0, node: node("cone", "k") },
    { type: "remove", id: "g" },
    { type: "remove", id: "b" },
    { type: "move", id: "t", parent: "g", index: 0 },
    { type: "move", id: "s", parent: null, index: 3 },
    { type: "environment", key: "fog", value: 0.2 },
    { type: "replace", scene: defaultScene() },
    {
      type: "batch",
      commands: [
        { type: "set", id: "s", path: "name", value: "Ball" },
        { type: "move", id: "s", parent: null, index: 0 },
        { type: "remove", id: "l" },
      ],
    },
  ];

  it.each(commands.map((c) => [c.type, c] as const))("undoes %s exactly", (_t, cmd) => {
    const s0 = base();
    const r = apply(s0, cmd);
    expect(r.scene).not.toEqual(s0);
    expect(apply(r.scene, r.inverse).scene).toEqual(s0);
  });

  it("refuses to move a node into itself or a shape", () => {
    expect(() => apply(base(), { type: "move", id: "g", parent: "s", index: 0 })).toThrow();
    const nested = sceneOf(node("group", "a", { children: [node("group", "b")] }));
    expect(() => apply(nested, { type: "move", id: "a", parent: "b", index: 0 })).toThrow(/inside itself/);
    expect(() => apply(base(), { type: "insert", parent: null, index: 0, node: node("box", "s") })).toThrow(/taken/);
  });

  it("round-trips a sequence of edits through undo and redo", () => {
    const h = new History();
    const states: Scene[] = [base()];
    let s = states[0];
    for (const cmd of commands.slice(0, 9)) {
      try {
        s = h.execute(s, cmd, cmd.type);
        states.push(s);
      } catch {
        /* a command that no longer applies (its node was removed) is skipped */
      }
    }
    for (let i = states.length - 1; i > 0; i--) {
      s = h.undo(s)!.scene;
      expect(s).toEqual(states[i - 1]);
    }
    expect(h.undo(s)).toBeNull();
    for (let i = 1; i < states.length; i++) {
      s = h.redo(s)!.scene;
      expect(s).toEqual(states[i]);
    }
    expect(h.canRedo).toBe(false);
  });

  it("folds a gesture into one entry, and a new edit clears the redo stack", () => {
    const h = new History();
    let s = base();
    for (let r = 1; r <= 10; r++)
      s = h.execute(s, { type: "set", id: "s", path: "params.radius", value: r / 10 }, "Scrub", { mergeKey: "scrub:s" });
    h.close();
    expect(h.undoStack).toHaveLength(1);
    expect(find(s, "s")!.node.params.radius).toBe(1);
    s = h.undo(s)!.scene;
    expect(find(s, "s")!.node.params.radius).toBe(0.5);
    s = h.redo(s)!.scene;
    expect(find(s, "s")!.node.params.radius).toBe(1);
    s = h.undo(s)!.scene;
    s = h.execute(s, { type: "set", id: "t", path: "name", value: "Ring" }, "Rename");
    expect(h.canRedo).toBe(false);
    // A closed entry does not absorb a later edit with the same key.
    s = h.execute(s, { type: "set", id: "s", path: "params.radius", value: 3 }, "Scrub", { mergeKey: "scrub:s" });
    h.close();
    h.execute(s, { type: "set", id: "s", path: "params.radius", value: 4 }, "Scrub", { mergeKey: "scrub:s" });
    expect(h.undoStack).toHaveLength(3);
  });
});

describe("scene file", () => {
  it("accepts every example, and reads back what it writes", () => {
    for (const ex of EXAMPLES) {
      const scene = ex.make();
      const r = validateScene(JSON.parse(JSON.stringify(scene)));
      expect(r.ok, `${ex.id}: ${!r.ok && JSON.stringify(r.problems)}`).toBe(true);
      const text = serialize(scene);
      const back = parseScene(text);
      expect(back.ok).toBe(true);
      if (back.ok) expect(serialize(back.scene)).toBe(text);
    }
  });

  it("keeps vectors on one line", () => {
    expect(serialize(defaultScene())).toMatch(/"position": \[0, 0\.12, 0\]/);
  });

  it("fills what is missing with the kind's defaults", () => {
    const r = validateScene({ version: 1, name: "S", nodes: [{ id: "a", kind: "torus" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = r.scene.nodes[0];
    expect(t.params).toEqual({ major: 0.5, minor: 0.15 });
    expect(t.transform.scale).toEqual([1, 1, 1]);
    expect(t.material?.color).toMatch(/^#/);
  });

  it("names each mistake with its path", () => {
    const r = validateScene({
      version: 1,
      name: "S",
      nodes: [
        { id: "a", kind: "spehre" },
        { id: "b", kind: "sphere", params: { radius: -1, radus: 2 } },
        { id: "b", kind: "box", children: [] },
        { id: "c", kind: "group", op: { type: "xor" }, children: [{ id: "d", kind: "sphere", material: { color: "red" } }] },
        { id: "e", kind: "pointLight", animate: { "params.intensity": "sin(t" } },
        { id: "f", kind: "camera", transform: { position: [0, 0] } },
      ],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const said = r.problems.map((p) => `${p.path}: ${p.message}`);
    expect(said).toEqual(
      expect.arrayContaining([
        'nodes[0].kind: unknown kind "spehre"',
        "nodes[1].params.radius: must be between 0.01 and 20",
        'nodes[1].params.radus: unknown field "radus"',
        'nodes[2].id: id "b" is used twice',
        'nodes[2].children: unknown field "children"',
        'nodes[3].op.type: expected "union", "subtract" or "intersect"',
        'nodes[3].children[0].material.color: expected a colour like "#ff6a1f"',
        "nodes[5].transform.position: expected three numbers, [x, y, z]",
      ]),
    );
    expect(said.some((x) => x.startsWith("nodes[4].animate.params.intensity: Expected"))).toBe(true);
  });

  it("refuses broken JSON with a line number, and scenes past the node limit", () => {
    const bad = parseScene('{\n  "version": 1,\n  "name": "x",\n  "nodes": [,]\n}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.problems[0].message).toMatch(/not valid JSON/);
    const many = validateScene({ version: 1, name: "S", nodes: Array.from({ length: 70 }, (_, i) => ({ id: `n${i}`, kind: "sphere" })) });
    expect(many.ok).toBe(false);
    if (!many.ok) expect(many.problems[0].message).toMatch(/at most 64/);
  });
});

describe("the compiler", () => {
  it("compiles the same scene to the same source, and values do not change it", () => {
    const a = compile(defaultScene()).source;
    expect(compile(defaultScene()).source).toBe(a);
    const s = defaultScene();
    const moved = mapNode(s, s.nodes[1].id, (n) => ({
      ...n,
      name: "Renamed",
      params: { ...n.params, radius: 3 },
      transform: { ...n.transform, position: [5, 5, 5] },
      material: { ...n.material!, roughness: 0.9 },
    }));
    expect(compile(moved).source).toBe(a);
  });

  it("recompiles when the structure changes: order, op, hiding, nesting", () => {
    const s = defaultScene();
    const a = compile(s).source;
    const id = s.nodes[1].id;
    expect(compile(mapNode(s, id, (n) => ({ ...n, op: { type: "subtract", k: 0 } }))).source).not.toBe(a);
    expect(compile(mapNode(s, id, (n) => ({ ...n, hidden: true }))).source).not.toBe(a);
    expect(compile(apply(s, { type: "move", id, parent: null, index: 0 }).scene).source).not.toBe(a);
  });

  it("compiles every node kind, inside every container kind", () => {
    const s = everyKind();
    const { source, layout, shapes, containers } = compile(s);
    for (const k of KINDS) if ("glsl" in k && k.glsl) expect(source, k.kind).toContain(`${k.glsl}(`);
    expect(shapes).toBe(KINDS.filter((k) => k.category === "shape").length + 2 * KINDS.filter((k) => k.category === "container").length);
    expect(containers).toBe(KINDS.filter((k) => k.category === "container").length);
    expect(layout.lights).toHaveLength(KINDS.filter((k) => k.category === "light").length);
    // Every slot read is inside the block, braces balance, and each node's slots are its own.
    const full = sceneSource(source);
    const reads = [...full.matchAll(/(?<!vec4 )N\[(\d+)\]/g)].map((m) => Number(m[1]));
    expect(Math.max(...reads)).toBeLessThan(layout.slots);
    expect((full.match(/\{/g) ?? []).length).toBe((full.match(/\}/g) ?? []).length);
    expect((full.match(/\(/g) ?? []).length).toBe((full.match(/\)/g) ?? []).length);
    const starts = [...layout.offsets.entries()].sort((a, b) => a[1] - b[1]);
    starts.forEach(([nodeId, o], i) => {
      const k = kindOf(find(s, nodeId)!.node.kind);
      const size = k.category === "shape" ? SHAPE_SLOTS : CONTAINER_SLOTS;
      if (i + 1 < starts.length) expect(starts[i + 1][1]).toBe(o + size);
    });
    for (const fn of ["float map(vec3 p0)", "float mapMat(vec3 p0, out vec4 m0, out vec4 m1, out float id)", "void main()"])
      expect(full).toContain(fn);
  });

  it("leaves hidden subtrees and lights past the limit out", () => {
    const s = sceneOf(
      node("group", "g", { hidden: true, children: [node("sphere", "a")] }),
      node("sphere", "b"),
      ...Array.from({ length: 6 }, (_, i) => node("pointLight", `l${i}`)),
    );
    const { layout } = compile(s);
    expect([...layout.offsets.keys()]).toEqual(["b"]);
    expect(layout.lights).toHaveLength(4);
  });

  it("packs transforms as the inverse the shader applies", () => {
    const s = sceneOf(node("sphere", "a", { transform: { position: [1, 2, 3], rotation: [0, 90, 0], scale: [2, 2, 2] } }));
    const { layout } = compile(s);
    const data = pack(s, layout, "a");
    const o = layout.offsets.get("a")!;
    const row = (r: number) => [data[(o + r) * 4], data[(o + r) * 4 + 1], data[(o + r) * 4 + 2], data[(o + r) * 4 + 3]];
    // The world point (1, 2, 1) is the node's origin plus −2 along Z, which is +X·2 after the 90° turn.
    const p = [1, 2, 1];
    const q = [0, 1, 2].map((r) => row(r)[0] * p[0] + row(r)[1] * p[1] + row(r)[2] * p[2] + row(r)[3]);
    closeV(q as Vec3, [1, 0, 0], 1e-5);
    expect(row(3)[0]).toBeCloseTo(2); // distance factor: the scale
    expect(row(3)[2]).toBe(1); // selected
  });
});

describe("the field and picking", () => {
  it("evaluates each primitive as its kind defines", () => {
    for (const k of KINDS.filter((x): x is ShapeKind => x.category === "shape")) {
      const s = sceneOf(node(k.kind, "a"));
      const f = buildField(s);
      const a = k.pack(makeNode(k.kind, "a").params);
      for (const p of [
        [0.3, 1.2, -0.4],
        [2, 0.1, 0],
        [0, -0.2, 0.1],
      ] as Vec3[])
        close(f(p).d, k.sdf(p, a), 1e-9);
    }
    close(buildField(sceneOf(node("sphere", "a")))([2, 0, 0]).d, 1.5);
    close(buildField(sceneOf(node("box", "a")))([0, 0, 2]).d, 1.5);
  });

  it("combines in order: union, subtraction, intersection, and their smooth forms", () => {
    expect(combine("union", 1, 2, 0)[0]).toBe(1);
    expect(combine("subtract", 1, 2, 0)[0]).toBe(1);
    expect(combine("subtract", 1, -2, 0)[0]).toBe(2);
    expect(combine("intersect", 1, 2, 0)[0]).toBe(2);
    // The polynomial smooth minimum sits k/4 under both when they are equal.
    close(sminH(1, 1, 0.4)[0], 0.9);
    expect(sminH(0, 5, 0.4)).toEqual([0, 1]);
    // A sphere minus a smaller one at its centre: hollow, so the centre is outside by the small radius.
    const s = sceneOf(node("sphere", "a", { params: { radius: 1 } }), node("sphere", "b", { params: { radius: 0.4 }, op: { type: "subtract", k: 0 } }));
    const f = buildField(s);
    close(f([0, 0, 0]).d, 0.4);
    expect(f([0, 0, 0]).id).toBe("b");
    close(f([0, 0, 1.5]).d, 0.5);
    expect(f([0, 0, 1.5]).id).toBe("a");
  });

  it("warps space for the modifiers", () => {
    const rep = sceneOf(node("repeat", "r", { params: { spacing: [2, 1, 1], count: [3, 1, 1] }, children: [node("sphere", "s")] }));
    const f = buildField(rep);
    close(f([2, 0, 0]).d, -0.5);
    close(f([-2, 0, 0]).d, -0.5);
    close(f([4, 0, 0]).d, 1.5); // past the last copy, the nearest is the last one
    const mir = sceneOf(node("mirror", "m", { children: [node("sphere", "s", { transform: { position: [1, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } })] }));
    close(buildField(mir)([-1, 0, 0]).d, -0.5);
    // Twist is not distance-preserving: its factor shrinks the steps.
    const tw = sceneOf(node("twist", "t", { params: { rate: 180 }, children: [node("box", "b")] }));
    expect(analyse(tw).get("t")!.info.factor).toBeLessThan(1);
  });

  it("bounds are never nearer than the surface they hold, so culling cannot skip a surface", () => {
    const s = everyKind();
    const f = buildField({ ...s, nodes: s.nodes });
    const bounds = worldSpaceBounds(s);
    let rng = 7;
    const rand = () => ((rng = (rng * 16807) % 2147483647) / 2147483647) * 12 - 6;
    for (const n of s.nodes) {
      const b = bounds.get(n.id);
      if (!b || b.r > 1e8) continue;
      const single = buildField(sceneOf(n));
      for (let i = 0; i < 200; i++) {
        const p: Vec3 = [rand(), rand(), rand()];
        const bd = Math.hypot(p[0] - b.c[0], p[1] - b.c[1], p[2] - b.c[2]) - b.r;
        if (bd > 0) expect(single(p).d, n.kind).toBeGreaterThan(-1e-6);
      }
    }
    expect(f([0, 50, 0]).d).toBeGreaterThan(0);
  });

  it("picks what the pointer is over: the nearest surface, or nothing", () => {
    const s = sceneOf(
      node("sphere", "front", { transform: { position: [0, 0, 2], rotation: [0, 0, 0], scale: [1, 1, 1] } }),
      node("sphere", "back", { transform: { position: [0, 0, -2], rotation: [0, 0, 0], scale: [1, 1, 1] } }),
    );
    const view: View = { eye: [0, 0, 10], target: [0, 0, 0], fov: 40 };
    const f = buildField(s);
    const hit = march(f, pixelRay(view, 400, 300, 800, 600));
    expect(hit?.id).toBe("front");
    close(hit!.t, 7.5, 1e-3);
    expect(march(f, pixelRay(view, 5, 5, 800, 600))).toBeNull();
    // The cut face of a subtraction belongs to the cutter.
    const cut = sceneOf(
      node("box", "block", { params: { size: [2, 2, 2] } }),
      node("box", "cutter", { params: { size: [3, 1, 1] }, transform: { position: [0, 0, 1], rotation: [0, 0, 0], scale: [1, 1, 1] }, op: { type: "subtract", k: 0 } }),
    );
    expect(march(buildField(cut), { o: [0, 0, 10], d: [0, 0, -1] })?.id).toBe("cutter");
  });
});

describe("camera and projection", () => {
  it("projects a point back to the pixel whose ray passes through it", () => {
    const view: View = { eye: [3, 2, 5], target: [0, 0.5, 0], fov: 50 };
    const p: Vec3 = [0.4, 1.1, -0.7];
    const s = project(view, p, 1200, 700);
    const r = pixelRay(view, s.x, s.y, 1200, 700);
    const t = Math.hypot(p[0] - view.eye[0], p[1] - view.eye[1], p[2] - view.eye[2]);
    closeV([r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t, r.o[2] + r.d[2] * t], p, 1e-6);
  });

  it("round-trips Euler angles and frames a sphere", () => {
    for (const e of [
      [10, 20, 30],
      [-75, 40, 120],
      [0, 0, -90],
    ] as Vec3[])
      closeV(mat3ToEuler(eulerToMat3(e)), e, 1e-3);
    const cam = lookFrom([0, 0, 10], [0, 0, 0], 60);
    closeV(viewOf(cam).eye, [0, 0, 10], 1e-9);
    const f = focus(cam, [1, 1, 1], 1);
    expect(f.target).toEqual([1, 1, 1]);
    close(f.distance, 2.3, 1e-9);
  });
});

describe("gizmos", () => {
  const view: View = { eye: [0, 0, 10], target: [0, 0, 0], fov: 50 };
  const W = 1000;
  const H = 800;
  const start = (mode: Drag["mode"], handle: Drag["handle"], x0: number, y0: number): Drag => {
    const world = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] as Vec3 };
    return {
      mode,
      handle,
      frame: gizmoFrame(world, "world", mode, view, H),
      start: rayAt(view, x0, y0, W, H),
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      parent: AFFINE_IDENTITY,
      world,
      view,
      w: W,
      h: H,
      x0,
      y0,
    };
  };

  it("finds the handle under the pointer", () => {
    const f = gizmoFrame(AFFINE_IDENTITY, "world", "translate", view, H);
    const tip = project(view, [f.size, 0, 0], W, H);
    expect(hitHandle(f, "translate", view, W, H, tip.x - 3, tip.y + 2)).toBe("x");
    expect(hitHandle(f, "translate", view, W, H, W / 2, H / 2)).toBe("view");
    expect(hitHandle(f, "translate", view, W, H, 20, 20)).toBeNull();
    const mid = project(view, [f.size * 0.39, f.size * 0.39, 0], W, H);
    expect(hitHandle(f, "translate", view, W, H, mid.x, mid.y)).toBe("xy");
  });

  it("moves along an axis exactly as far as the pointer, and snaps", () => {
    const d = start("translate", "x", 500, 400);
    const at = project(view, [1.3, 0, 0], W, H);
    const t = dragTransform(d, rayAt(view, at.x, at.y, W, H), at.x, at.y, false)!;
    closeV(t.position, [1.3, 0, 0], 1e-6);
    // Off the axis, the handle follows the point on the axis nearest the pointer's ray.
    const off = project(view, [1.3, 0.6, 0], W, H);
    const t2 = dragTransform(d, rayAt(view, off.x, off.y, W, H), off.x, off.y, false)!;
    expect(t2.position[1]).toBe(0);
    const snapped = dragTransform(d, rayAt(view, at.x, at.y, W, H), at.x, at.y, true)!;
    closeV(snapped.position, [1.25, 0, 0], 1e-9);
  });

  it("moves in a plane, and into the parent's space", () => {
    const d = { ...start("translate", "xy", 500, 400), parent: { m: [2, 0, 0, 0, 2, 0, 0, 0, 2], t: [5, 0, 0] as Vec3 } };
    const at = project(view, [0.6, -0.8, 0], W, H);
    const t = dragTransform(d, rayAt(view, at.x, at.y, W, H), at.x, at.y, false)!;
    closeV(t.position, [0.3, -0.4, 0], 1e-6);
  });

  it("rotates by the angle swept about the axis", () => {
    const d = start("rotate", "z", 700, 400);
    const at = project(view, [0, 2, 0], W, H);
    const angle = rotateAngle(d, rayAt(view, at.x, at.y, W, H), false)!;
    close(angle, Math.PI / 2, 1e-6);
    const t = dragTransform(d, rayAt(view, at.x, at.y, W, H), at.x, at.y, false)!;
    closeV(t.rotation, [0, 0, 90], 1e-3);
    closeV(mat3Vec(eulerToMat3(t.rotation), [1, 0, 0]), [0, 1, 0], 1e-6);
  });

  it("scales by the ratio along the axis", () => {
    const a = project(view, [0.5, 0, 0], W, H);
    const d = start("scale", "x", a.x, a.y);
    const b = project(view, [1, 0, 0], W, H);
    const t = dragTransform(d, rayAt(view, b.x, b.y, W, H), b.x, b.y, false)!;
    closeV(t.scale, [2, 1, 1], 1e-6);
  });
});

describe("timeline expressions", () => {
  it("evaluates expressions in t", () => {
    close(parseExpr("sin(t * 0.5) * 2 + 1")(Math.PI), 3);
    close(parseExpr("-2^2")(0), -4);
    close(parseExpr("clamp(t, 0, 1) + mod(t, 3) + pi")(5), 1 + 2 + Math.PI);
    close(parseExpr("1 / 0")(0), 0);
  });

  it("names the mistake and where it is", () => {
    expect(() => parseExpr("sin(t")).toThrow(ExprError);
    expect(() => parseExpr("foo(1)")).toThrow(/Unknown name "foo"/);
    expect(() => parseExpr("max(1)")).toThrow(/takes 2 arguments/);
    expect(() => parseExpr("t; alert(1)")).toThrow(/Unexpected ";"/);
  });

  it("animates the scene as drawn, not the document", () => {
    const s = defaultScene();
    const orbit = s.nodes.find((n) => n.name === "Orbit")!;
    const later = animated(s, 2);
    expect(find(later, orbit.id)!.node.transform.rotation[1]).toBeCloseTo(48);
    expect(orbit.transform.rotation[1]).toBe(0);
    expect(compile(later).source).toBe(compile(s).source);
  });
});

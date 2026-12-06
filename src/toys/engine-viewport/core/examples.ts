// The built-in scenes, written as the same data a visitor can edit in the
// scene file panel. The first one is the default (and the page's still).

import type { Material } from "./kinds";
import type { Scene, SceneNode, Transform } from "./scene";

const T = (position: Transform["position"], rotation: Transform["rotation"] = [0, 0, 0], scale: Transform["scale"] = [1, 1, 1]): Transform => ({
  position,
  rotation,
  scale,
});

const M = (color: string, roughness: number, metalness = 0, emission = 0, emissive = "#ff6a1f"): Material => ({
  color,
  roughness,
  metalness,
  emissive,
  emission,
});

let counter = 0;
function shape(
  name: string,
  kind: string,
  params: SceneNode["params"],
  transform: Transform,
  material: Material,
  op: SceneNode["op"] = { type: "union", k: 0 },
  extra: Partial<SceneNode> = {},
): SceneNode {
  return { id: `n${++counter}`, name, kind, transform, params, op, material, ...extra };
}
function container(
  name: string,
  kind: string,
  params: SceneNode["params"],
  transform: Transform,
  children: SceneNode[],
  op: SceneNode["op"] = { type: "union", k: 0 },
  extra: Partial<SceneNode> = {},
): SceneNode {
  return { id: `n${++counter}`, name, kind, transform, params, op, children, ...extra };
}
function node(name: string, kind: string, params: SceneNode["params"], transform: Transform, extra: Partial<SceneNode> = {}): SceneNode {
  return { id: `n${++counter}`, name, kind, transform, params, ...extra };
}

const GOLD = M("#e7b877", 0.2, 1);
const CHROME = M("#d9dee4", 0.07, 1);
const CERAMIC = M("#ebe5da", 0.32);

function workbench(): Scene {
  counter = 0;
  return {
    version: 1,
    name: "Workbench",
    environment: { zenith: "#28507f", horizon: "#c39a72", ground: "#241f1b", sky: 0.8, fog: 0.012, exposure: 0 },
    nodes: [
      shape("Floor", "plane", {}, T([0, 0, 0]), M("#26282c", 0.85)),
      shape("Plinth", "cylinder", { height: 0.24, radius: 1.6 }, T([0, 0.12, 0]), M("#3b3e44", 0.42)),
      container("Core", "group", {}, T([0, 0.98, 0]), [
        shape("Shell", "sphere", { radius: 0.6 }, T([0, 0, 0]), GOLD),
        shape("Slot", "box", { size: [1.6, 0.14, 1.6] }, T([0, 0.02, 0], [0, 0, -12]), M("#1c1d20", 0.5), {
          type: "subtract",
          k: 0.03,
        }),
        shape("Window", "cylinder", { height: 2, radius: 0.27 }, T([0, 0, 0], [90, 0, 0]), M("#1c1d20", 0.5), {
          type: "subtract",
          k: 0.04,
        }),
        shape("Heart", "sphere", { radius: 0.34 }, T([0, 0, 0]), M("#2a140a", 0.4, 0, 9)),
      ]),
      shape("Orbit", "torus", { major: 1.02, minor: 0.032 }, T([0, 0.98, 0], [64, 0, 16]), CHROME, { type: "union", k: 0 }, {
        animate: { "transform.rotation.y": "t * 24" },
      }),
      container("Cairn", "group", {}, T([-1.02, 0.24, 0.5]), [
        shape("Base stone", "sphere", { radius: 0.27 }, T([0, 0.22, 0]), CERAMIC),
        shape("Middle stone", "sphere", { radius: 0.19 }, T([0.03, 0.58, -0.02]), CERAMIC, { type: "union", k: 0.12 }),
        shape("Top stone", "sphere", { radius: 0.13 }, T([-0.01, 0.84, 0.01]), CERAMIC, { type: "union", k: 0.09 }),
      ]),
      container("Column", "twist", { rate: 140 }, T([1.0, 0.24, -0.5]), [
        shape("Shaft", "roundBox", { size: [0.34, 1.5, 0.34], radius: 0.03 }, T([0, 0.75, 0]), M("#183a40", 0.22)),
      ]),
      container("Die", "group", {}, T([0.95, 0.47, 0.72], [0, 28, 0]), [
        shape("Cube", "box", { size: [0.46, 0.46, 0.46] }, T([0, 0, 0]), M("#d24a1c", 0.5)),
        shape("Round", "sphere", { radius: 0.31 }, T([0, 0, 0]), M("#d24a1c", 0.5), { type: "intersect", k: 0.02 }),
      ]),
      node("Sun", "directionalLight", { color: "#ffd6aa", intensity: 3.2, angle: 2.5, shadows: true }, T([-3, 4, 3], [60, -39.4, 0])),
      node("Core glow", "pointLight", { color: "#ff7a33", intensity: 3.5, size: 0.3, range: 3.5, shadows: false }, T([0, 0.98, 0])),
      node("Camera", "camera", { fov: 34 }, T([5.0, 2.5, 6.0], [-12.6, 39.8, 0])),
    ],
  };
}

function primer(): Scene {
  counter = 100;
  const blob = (x: number, op: "union" | "subtract" | "intersect", k: number, name: string): SceneNode =>
    container(name, "group", {}, T([x, 0.55, 0]), [
      shape("Box", "roundBox", { size: [0.8, 0.8, 0.8], radius: 0.06 }, T([0, 0, 0]), M("#c9c4bb", 0.45)),
      shape("Sphere", "sphere", { radius: 0.5 }, T([0.32, 0.25, 0.3]), M("#ff6a1f", 0.35), { type: op, k }),
    ]);
  return {
    version: 1,
    name: "CSG primer",
    environment: { zenith: "#36577f", horizon: "#b9c2c9", ground: "#2a2a2a", sky: 1, fog: 0.01, exposure: 0 },
    nodes: [
      shape("Floor", "plane", {}, T([0, 0, 0]), M("#2b2d31", 0.8)),
      blob(-2.4, "union", 0.2, "Union, smooth"),
      blob(-0.8, "subtract", 0.05, "Subtract"),
      blob(0.8, "intersect", 0.05, "Intersect"),
      container("Machined part", "group", {}, T([2.5, 0.6, 0], [0, 20, 0]), [
        shape("Block", "roundBox", { size: [0.9, 0.9, 0.9], radius: 0.05 }, T([0, 0, 0]), M("#aeb4bb", 0.3, 1)),
        shape("Hull", "sphere", { radius: 0.62 }, T([0, 0, 0]), M("#aeb4bb", 0.3, 1), { type: "intersect", k: 0.03 }),
        shape("Bore X", "cylinder", { height: 2, radius: 0.24 }, T([0, 0, 0], [0, 0, 90]), M("#ff6a1f", 0.4), { type: "subtract", k: 0.02 }),
        shape("Bore Y", "cylinder", { height: 2, radius: 0.24 }, T([0, 0, 0]), M("#ff6a1f", 0.4), { type: "subtract", k: 0.02 }),
        shape("Bore Z", "cylinder", { height: 2, radius: 0.24 }, T([0, 0, 0], [90, 0, 0]), M("#ff6a1f", 0.4), { type: "subtract", k: 0.02 }),
      ]),
      node("Sun", "directionalLight", { color: "#fff1dc", intensity: 3, angle: 3, shadows: true }, T([0, 4, 0], [55, -30, 0])),
      node("Camera", "camera", { fov: 40 }, T([0.4, 2.6, 6.2], [-17, 4, 0])),
    ],
  };
}

function materials(): Scene {
  counter = 200;
  const row: SceneNode[] = [];
  for (let i = 0; i < 5; i++) {
    const r = 0.05 + i * 0.22;
    row.push(shape(`Gold ${r.toFixed(2)}`, "sphere", { radius: 0.32 }, T([-1.6 + i * 0.8, 0.32, -0.5]), M("#e7b877", r, 1)));
    row.push(shape(`Plastic ${r.toFixed(2)}`, "sphere", { radius: 0.32 }, T([-1.6 + i * 0.8, 0.32, 0.5]), M("#3d6fb6", r, 0)));
  }
  return {
    version: 1,
    name: "Material sweep",
    environment: { zenith: "#2c4467", horizon: "#9aa7b4", ground: "#26231f", sky: 1.1, fog: 0.008, exposure: 0 },
    nodes: [
      shape("Floor", "plane", {}, T([0, 0, 0]), M("#1f2124", 0.6)),
      container("Spheres", "group", {}, T([0, 0, 0]), row),
      shape("Lamp", "capsule", { height: 3.6, radius: 0.05 }, T([0, 1.6, -1.4], [0, 0, 90]), M("#111111", 0.5, 0, 14, "#ffe2c0")),
      node("Key", "directionalLight", { color: "#fff4e6", intensity: 2.6, angle: 4, shadows: true }, T([0, 4, 0], [50, 30, 0])),
      node("Rim", "pointLight", { color: "#ffd2a0", intensity: 6, size: 0.2, range: 6, shadows: true }, T([0, 1.6, -1.2])),
      node("Camera", "camera", { fov: 36 }, T([0, 1.9, 4.6], [-19, 0, 0])),
    ],
  };
}

function modifiers(): Scene {
  counter = 300;
  return {
    version: 1,
    name: "Modifiers",
    environment: { zenith: "#203a5c", horizon: "#c3a88c", ground: "#2a2622", sky: 0.9, fog: 0.015, exposure: 0 },
    nodes: [
      shape("Floor", "plane", {}, T([0, 0, 0]), M("#25272b", 0.8)),
      container("Field of posts", "repeat", { spacing: [0.5, 1, 0.5], count: [6, 1, 4] }, T([0, 0, -1.6]), [
        shape("Post", "capsule", { height: 0.5, radius: 0.09 }, T([0, 0.34, 0]), M("#c9c4bb", 0.4)),
      ]),
      container("Twisted column", "twist", { rate: 160 }, T([-1.6, 0, 0.3]), [
        shape("Shaft", "box", { size: [0.4, 1.6, 0.4] }, T([0, 0.8, 0]), M("#ff6a1f", 0.35)),
      ]),
      container("Bent beam", "bend", { rate: 50 }, T([0.1, 0.5, 0.4]), [
        shape("Beam", "roundBox", { size: [1.6, 0.18, 0.3], radius: 0.04 }, T([0, 0, 0]), M("#aeb4bb", 0.25, 1)),
      ]),
      container("Mirrored rings", "mirror", { x: true, y: false, z: false }, T([1.7, 0.45, 0.3]), [
        shape("Ring", "torus", { major: 0.3, minor: 0.08 }, T([0.25, 0, 0], [70, 0, 0]), M("#e7b877", 0.2, 1)),
      ]),
      shape("Cone", "cone", { height: 0.9, radius: 0.32, top: 0.05 }, T([0.1, 0.45, 1.5]), CERAMIC),
      node("Sun", "directionalLight", { color: "#ffe0bd", intensity: 3.2, angle: 3, shadows: true }, T([0, 4, 0], [62, -120, 0])),
      node("Swinging lamp", "pointLight", { color: "#7fc4ff", intensity: 5, size: 0.1, range: 5, shadows: true }, T([0, 1.4, 0.6]), {
        animate: { "transform.position.x": "sin(t * 0.9) * 1.8" },
      }),
      node("Camera", "camera", { fov: 42 }, T([2.4, 2.5, 4.6], [-22, 28, 0])),
    ],
  };
}

export const EXAMPLES: { id: string; label: string; make: () => Scene }[] = [
  { id: "workbench", label: "Workbench (default)", make: workbench },
  { id: "primer", label: "CSG primer", make: primer },
  { id: "materials", label: "Material sweep", make: materials },
  { id: "modifiers", label: "Modifiers", make: modifiers },
];

export const defaultScene = workbench;

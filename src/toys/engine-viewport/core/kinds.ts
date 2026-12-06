// The node types, as data: every kind of node the editor knows, with its
// parameters (what the details panel shows and the JSON validator checks),
// how its parameters pack into the shader's uniform block, and its distance
// function twice: once in GLSL (named here, defined in render/glsl.ts) and once
// in TypeScript, so picking and the tests evaluate the same field the GPU
// draws. Adding a primitive means adding one entry here and one GLSL function.
//
// Categories: a shape is a distance field; a container combines its children
// (in order, each by its own boolean op) and may warp the space they are
// evaluated in (mirror, repeat, twist, bend); lights and the camera are not
// part of the field.

import type { Vec3 } from "./math";

export type ParamSpec =
  | { key: string; label: string; type: "number"; min: number; max: number; step: number; default: number; unit?: string }
  | { key: string; label: string; type: "vec3"; min: number; max: number; step: number; default: Vec3; unit?: string }
  | { key: string; label: string; type: "bool"; default: boolean }
  | { key: string; label: string; type: "color"; default: string };

export type ParamValue = number | boolean | string | Vec3;
export type Params = Record<string, ParamValue>;

export type Category = "shape" | "container" | "light" | "camera";

type Vec4 = [number, number, number, number];

export type ShapeKind = {
  category: "shape";
  kind: string;
  label: string;
  glyph: string;
  params: ParamSpec[];
  /** The GLSL function: float name(vec3 p, vec4 a). */
  glsl: string;
  pack: (p: Params) => Vec4;
  /** The same field in TypeScript, on the packed parameters. */
  sdf: (p: Vec3, a: Vec4) => number;
  /** Radius of a sphere about the local origin that holds the shape; Infinity when unbounded. */
  radius: (a: Vec4) => number;
};

export type ContainerKind = {
  category: "container";
  kind: string;
  label: string;
  glyph: string;
  params: ParamSpec[];
  /** The GLSL function that warps the point in place: void name(inout vec3 p, vec4 a, vec4 b); "" for none. */
  glsl: string;
  pack: (p: Params) => [Vec4, Vec4];
  warp: (p: Vec3, a: Vec4, b: Vec4) => Vec3;
  /** The children's bounding sphere (centre, radius) in this node's space, before → after the warp. */
  bound: (c: Vec3, r: number, a: Vec4, b: Vec4) => [Vec3, number];
  /** How much the warp can stretch distances, for a field reaching `extent` from the origin (≥ 1). */
  lipschitz: (a: Vec4, extent: number) => number;
};

export type LightKind = {
  category: "light";
  kind: string;
  label: string;
  glyph: string;
  params: ParamSpec[];
};

export type CameraKind = { category: "camera"; kind: string; label: string; glyph: string; params: ParamSpec[] };

export type Kind = ShapeKind | ContainerKind | LightKind | CameraKind;

const num = (p: Params, k: string) => Number(p[k] ?? 0);
const v3 = (p: Params, k: string) => (p[k] as Vec3) ?? [0, 0, 0];
const bool = (p: Params, k: string) => (p[k] ? 1 : 0);

const len2 = (x: number, y: number) => Math.hypot(x, y);
const len3 = (x: number, y: number, z: number) => Math.hypot(x, y, z);

function box(p: Vec3, hx: number, hy: number, hz: number): number {
  const qx = Math.abs(p[0]) - hx;
  const qy = Math.abs(p[1]) - hy;
  const qz = Math.abs(p[2]) - hz;
  return len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, Math.max(qy, qz)), 0);
}

const SIZE = (d: Vec3): ParamSpec => ({ key: "size", label: "Size", type: "vec3", min: 0.02, max: 20, step: 0.01, default: d });

const shapes: ShapeKind[] = [
  {
    category: "shape",
    kind: "sphere",
    label: "Sphere",
    glyph: "○",
    params: [{ key: "radius", label: "Radius", type: "number", min: 0.01, max: 20, step: 0.01, default: 0.5 }],
    glsl: "sdSphere",
    pack: (p) => [num(p, "radius"), 0, 0, 0],
    sdf: (p, a) => len3(p[0], p[1], p[2]) - a[0],
    radius: (a) => a[0],
  },
  {
    category: "shape",
    kind: "box",
    label: "Box",
    glyph: "□",
    params: [SIZE([1, 1, 1])],
    glsl: "sdBox",
    pack: (p) => {
      const s = v3(p, "size");
      return [s[0] / 2, s[1] / 2, s[2] / 2, 0];
    },
    sdf: (p, a) => box(p, a[0], a[1], a[2]),
    radius: (a) => len3(a[0], a[1], a[2]),
  },
  {
    category: "shape",
    kind: "roundBox",
    label: "Rounded box",
    glyph: "▢",
    params: [
      SIZE([1, 1, 1]),
      { key: "radius", label: "Corner radius", type: "number", min: 0, max: 5, step: 0.005, default: 0.1 },
    ],
    glsl: "sdRoundBox",
    pack: (p) => {
      const s = v3(p, "size");
      const r = Math.min(num(p, "radius"), s[0] / 2, s[1] / 2, s[2] / 2);
      return [s[0] / 2 - r, s[1] / 2 - r, s[2] / 2 - r, r];
    },
    sdf: (p, a) => box(p, a[0], a[1], a[2]) - a[3],
    radius: (a) => len3(a[0], a[1], a[2]) + a[3],
  },
  {
    category: "shape",
    kind: "torus",
    label: "Torus",
    glyph: "◎",
    params: [
      { key: "major", label: "Major radius", type: "number", min: 0.01, max: 20, step: 0.01, default: 0.5 },
      { key: "minor", label: "Minor radius", type: "number", min: 0.005, max: 10, step: 0.005, default: 0.15 },
    ],
    glsl: "sdTorus",
    pack: (p) => [num(p, "major"), num(p, "minor"), 0, 0],
    sdf: (p, a) => len2(len2(p[0], p[2]) - a[0], p[1]) - a[1],
    radius: (a) => a[0] + a[1],
  },
  {
    category: "shape",
    kind: "capsule",
    label: "Capsule",
    glyph: "⬭",
    params: [
      { key: "height", label: "Height", type: "number", min: 0, max: 20, step: 0.01, default: 1 },
      { key: "radius", label: "Radius", type: "number", min: 0.01, max: 10, step: 0.01, default: 0.25 },
    ],
    glsl: "sdCapsule",
    pack: (p) => [num(p, "height") / 2, num(p, "radius"), 0, 0],
    sdf: (p, a) => {
      const y = p[1] - Math.min(Math.max(p[1], -a[0]), a[0]);
      return len3(p[0], y, p[2]) - a[1];
    },
    radius: (a) => a[0] + a[1],
  },
  {
    category: "shape",
    kind: "cylinder",
    label: "Cylinder",
    glyph: "⌭",
    params: [
      { key: "height", label: "Height", type: "number", min: 0.01, max: 20, step: 0.01, default: 1 },
      { key: "radius", label: "Radius", type: "number", min: 0.01, max: 10, step: 0.01, default: 0.4 },
    ],
    glsl: "sdCylinder",
    pack: (p) => [num(p, "height") / 2, num(p, "radius"), 0, 0],
    sdf: (p, a) => {
      const dx = len2(p[0], p[2]) - a[1];
      const dy = Math.abs(p[1]) - a[0];
      return Math.min(Math.max(dx, dy), 0) + len2(Math.max(dx, 0), Math.max(dy, 0));
    },
    radius: (a) => len2(a[0], a[1]),
  },
  {
    category: "shape",
    kind: "cone",
    label: "Cone",
    glyph: "△",
    params: [
      { key: "height", label: "Height", type: "number", min: 0.01, max: 20, step: 0.01, default: 1 },
      { key: "radius", label: "Base radius", type: "number", min: 0, max: 10, step: 0.01, default: 0.5 },
      { key: "top", label: "Top radius", type: "number", min: 0, max: 10, step: 0.01, default: 0 },
    ],
    glsl: "sdCone",
    pack: (p) => [num(p, "height") / 2, num(p, "radius"), num(p, "top"), 0],
    // Quilez's exact capped cone: h is the half height, r1 the radius at -h, r2 at +h.
    sdf: (p, a) => {
      const [h, r1, r2] = a;
      const qx = len2(p[0], p[2]);
      const qy = p[1];
      const k2x = r2 - r1;
      const k2y = 2 * h;
      const cax = qx - Math.min(qx, qy < 0 ? r1 : r2);
      const cay = Math.abs(qy) - h;
      const t = Math.min(Math.max(((r2 - qx) * k2x + (h - qy) * k2y) / (k2x * k2x + k2y * k2y), 0), 1);
      const cbx = qx - r2 + k2x * t;
      const cby = qy - h + k2y * t;
      const s = cbx < 0 && cay < 0 ? -1 : 1;
      return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
    },
    radius: (a) => len2(Math.max(a[1], a[2]), a[0]),
  },
  {
    category: "shape",
    kind: "plane",
    label: "Plane",
    glyph: "▭",
    params: [],
    glsl: "sdPlane",
    pack: () => [0, 0, 0, 0],
    sdf: (p) => p[1],
    radius: () => Infinity,
  },
];

/** Rotates (x, y) the way GLSL's mat2(c, -s, s, c) * v does. */
function rot2(x: number, y: number, angle: number): [number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c * x + s * y, -s * x + c * y];
}

const containers: ContainerKind[] = [
  {
    category: "container",
    kind: "group",
    label: "Group",
    glyph: "▤",
    params: [],
    glsl: "",
    pack: () => [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    warp: (p) => p,
    bound: (c, r) => [c, r],
    lipschitz: () => 1,
  },
  {
    category: "container",
    kind: "mirror",
    label: "Mirror",
    glyph: "⧓",
    params: [
      { key: "x", label: "Mirror X", type: "bool", default: true },
      { key: "y", label: "Mirror Y", type: "bool", default: false },
      { key: "z", label: "Mirror Z", type: "bool", default: false },
    ],
    glsl: "wMirror",
    pack: (p) => [
      [bool(p, "x"), bool(p, "y"), bool(p, "z"), 0],
      [0, 0, 0, 0],
    ],
    warp: (p, a) => [a[0] ? Math.abs(p[0]) : p[0], a[1] ? Math.abs(p[1]) : p[1], a[2] ? Math.abs(p[2]) : p[2]],
    // The children's sphere and its mirror images, held by one sphere about the mirrored centre.
    bound: (c, r, a) => {
      const m: Vec3 = [a[0] ? 0 : c[0], a[1] ? 0 : c[1], a[2] ? 0 : c[2]];
      return [m, r + len3(c[0] - m[0], c[1] - m[1], c[2] - m[2])];
    },
    lipschitz: () => 1,
  },
  {
    category: "container",
    kind: "repeat",
    label: "Repeat",
    glyph: "⁞",
    params: [
      { key: "spacing", label: "Spacing", type: "vec3", min: 0.05, max: 20, step: 0.01, default: [1, 1, 1] },
      { key: "count", label: "Count", type: "vec3", min: 1, max: 16, step: 1, default: [3, 1, 1] },
    ],
    glsl: "wRepeat",
    pack: (p) => {
      const s = v3(p, "spacing").map((x) => Math.max(0.05, x)) as Vec3;
      const n = v3(p, "count").map((x) => Math.max(1, Math.round(x))) as Vec3;
      return [
        [s[0], s[1], s[2], 0],
        [n[0], n[1], n[2], 0],
      ];
    },
    // Limited repetition: the nearest cell's index, clamped to the grid; each copy centred on the origin.
    warp: (p, a, b) =>
      [0, 1, 2].map((i) => {
        const half = (b[i] - 1) / 2;
        const id = Math.min(Math.max(Math.round(p[i] / a[i] + half), 0), b[i] - 1);
        return p[i] - a[i] * (id - half);
      }) as Vec3,
    bound: (c, r, a, b) => [c, r + len3((a[0] * (b[0] - 1)) / 2, (a[1] * (b[1] - 1)) / 2, (a[2] * (b[2] - 1)) / 2)],
    lipschitz: () => 1,
  },
  {
    category: "container",
    kind: "twist",
    label: "Twist",
    glyph: "⟲",
    params: [{ key: "rate", label: "Twist", type: "number", min: -720, max: 720, step: 1, default: 90, unit: "°/m" }],
    glsl: "wTwist",
    pack: (p) => [
      [(num(p, "rate") * Math.PI) / 180, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    warp: (p, a) => {
      const [x, z] = rot2(p[0], p[2], a[0] * p[1]);
      return [x, p[1], z];
    },
    // Turning about Y keeps each point's distance from the axis and its height.
    bound: (c, r) => [[0, c[1], 0], r + len2(c[0], c[2])],
    lipschitz: (a, extent) => Math.sqrt(1 + (a[0] * extent) ** 2),
  },
  {
    category: "container",
    kind: "bend",
    label: "Bend",
    glyph: "⌒",
    params: [{ key: "rate", label: "Bend", type: "number", min: -360, max: 360, step: 1, default: 45, unit: "°/m" }],
    glsl: "wBend",
    pack: (p) => [
      [(num(p, "rate") * Math.PI) / 180, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    warp: (p, a) => {
      const [x, y] = rot2(p[0], p[1], a[0] * p[0]);
      return [x, y, p[2]];
    },
    // Turning in the XY plane about the origin keeps each point's distance from the Z axis.
    bound: (c, r) => [[0, 0, c[2]], r + len2(c[0], c[1])],
    lipschitz: (a, extent) => Math.sqrt(1 + (a[0] * extent) ** 2),
  },
];

const lights: LightKind[] = [
  {
    category: "light",
    kind: "directionalLight",
    label: "Directional light",
    glyph: "☀",
    params: [
      { key: "color", label: "Colour", type: "color", default: "#fff1dc" },
      { key: "intensity", label: "Intensity", type: "number", min: 0, max: 20, step: 0.05, default: 3 },
      { key: "angle", label: "Angular size", type: "number", min: 0.1, max: 30, step: 0.1, default: 3, unit: "°" },
      { key: "shadows", label: "Cast shadows", type: "bool", default: true },
    ],
  },
  {
    category: "light",
    kind: "pointLight",
    label: "Point light",
    glyph: "✦",
    params: [
      { key: "color", label: "Colour", type: "color", default: "#ffb27a" },
      { key: "intensity", label: "Intensity", type: "number", min: 0, max: 200, step: 0.1, default: 8 },
      { key: "size", label: "Source radius", type: "number", min: 0.01, max: 2, step: 0.01, default: 0.1 },
      { key: "range", label: "Range", type: "number", min: 0.1, max: 50, step: 0.1, default: 8 },
      { key: "shadows", label: "Cast shadows", type: "bool", default: true },
    ],
  },
];

const cameras: CameraKind[] = [
  {
    category: "camera",
    kind: "camera",
    label: "Camera",
    glyph: "▸",
    params: [{ key: "fov", label: "Field of view", type: "number", min: 10, max: 120, step: 0.5, default: 50, unit: "°" }],
  },
];

export const KINDS: Kind[] = [...shapes, ...containers, ...lights, ...cameras];
const BY_KIND = new Map(KINDS.map((k) => [k.kind, k]));

export function kindOf(kind: string): Kind {
  const k = BY_KIND.get(kind);
  if (!k) throw new Error(`Unknown node kind "${kind}"`);
  return k;
}

export function isKind(kind: unknown): kind is string {
  return typeof kind === "string" && BY_KIND.has(kind);
}

export function defaultParams(kind: string): Params {
  const out: Params = {};
  for (const p of kindOf(kind).params) out[p.key] = Array.isArray(p.default) ? ([...p.default] as Vec3) : p.default;
  return out;
}

/** The surface: base colour (sRGB hex), roughness, metalness, and emission (colour × strength). */
export type Material = { color: string; roughness: number; metalness: number; emissive: string; emission: number };

export const DEFAULT_MATERIAL: Material = {
  color: "#c9c4bb",
  roughness: 0.5,
  metalness: 0,
  emissive: "#ff6a1f",
  emission: 0,
};

export const MATERIAL_PARAMS: ParamSpec[] = [
  { key: "color", label: "Base colour", type: "color", default: DEFAULT_MATERIAL.color },
  { key: "roughness", label: "Roughness", type: "number", min: 0.02, max: 1, step: 0.01, default: 0.5 },
  { key: "metalness", label: "Metalness", type: "number", min: 0, max: 1, step: 0.01, default: 0 },
  { key: "emissive", label: "Emissive colour", type: "color", default: DEFAULT_MATERIAL.emissive },
  { key: "emission", label: "Emission", type: "number", min: 0, max: 50, step: 0.05, default: 0 },
];

/** How a node combines with what its earlier siblings built. */
export type BlendOp = "union" | "subtract" | "intersect";
export const OPS: { op: BlendOp; label: string; glyph: string }[] = [
  { op: "union", label: "Union", glyph: "∪" },
  { op: "subtract", label: "Subtract", glyph: "−" },
  { op: "intersect", label: "Intersect", glyph: "∩" },
];

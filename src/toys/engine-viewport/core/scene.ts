// The scene document: plain data, a tree of nodes under an environment. A
// node has a kind (core/kinds.ts), a transform relative to its parent, the
// kind's parameters, a boolean op (how it joins what its earlier siblings
// built), a material (shapes) and children (containers). Everything here is
// immutable: an edit returns a new scene that shares the untouched branches,
// which keeps undo cheap and lets the panels compare by reference.

import { kindOf, defaultParams, DEFAULT_MATERIAL, type BlendOp, type Material, type Params } from "./kinds";
import {
  AFFINE_IDENTITY,
  affineMul,
  compose,
  type Affine,
  type Vec3,
} from "./math";

export type Transform = { position: Vec3; rotation: Vec3; scale: Vec3 };

export type SceneNode = {
  id: string;
  name: string;
  kind: string;
  transform: Transform;
  params: Params;
  /** Shapes and containers: how this node joins its earlier siblings, and the smooth-blend radius. */
  op?: { type: BlendOp; k: number };
  material?: Material;
  hidden?: boolean;
  children?: SceneNode[];
  /** Property path → expression in t (seconds), evaluated every frame while playing (core/expr.ts). */
  animate?: Record<string, string>;
};

export type Environment = {
  /** Sky colours (sRGB hex): straight up, at the horizon, and the ground's bounce. */
  zenith: string;
  horizon: string;
  ground: string;
  /** Sky light strength. */
  sky: number;
  /** Exponential fog density per metre. */
  fog: number;
  /** Exposure in stops. */
  exposure: number;
};

export type Scene = {
  version: 1;
  name: string;
  environment: Environment;
  nodes: SceneNode[];
};

/** The most nodes a scene may hold: what fits the shader's uniform block on any WebGL 2 device. */
export const MAX_NODES = 64;
/** The most lights the shader loops over. */
export const MAX_LIGHTS = 4;

export const DEFAULT_ENVIRONMENT: Environment = {
  zenith: "#3b5d8c",
  horizon: "#c9b9a6",
  ground: "#2a2622",
  sky: 1,
  fog: 0.012,
  exposure: 0,
};

export const IDENTITY_TRANSFORM: Transform = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };

// ---------- reading the tree ----------

export type Located = { node: SceneNode; parent: SceneNode | null; index: number; depth: number };

/** Every node, depth first, in outliner order. */
export function walk(nodes: SceneNode[], visit: (n: SceneNode, parent: SceneNode | null, index: number, depth: number) => void) {
  const go = (list: SceneNode[], parent: SceneNode | null, depth: number) =>
    list.forEach((n, i) => {
      visit(n, parent, i, depth);
      if (n.children) go(n.children, n, depth + 1);
    });
  go(nodes, null, 0);
}

export function flatten(scene: Scene): Located[] {
  const out: Located[] = [];
  walk(scene.nodes, (node, parent, index, depth) => out.push({ node, parent, index, depth }));
  return out;
}

export function find(scene: Scene, id: string): Located | null {
  let hit: Located | null = null;
  walk(scene.nodes, (node, parent, index, depth) => {
    if (!hit && node.id === id) hit = { node, parent, index, depth };
  });
  return hit;
}

export function countNodes(scene: Scene): number {
  let n = 0;
  walk(scene.nodes, () => n++);
  return n;
}

/** The ids from the root down to the node (its ancestors, then itself). */
export function pathTo(scene: Scene, id: string): string[] | null {
  const trail: string[] = [];
  const go = (list: SceneNode[]): boolean => {
    for (const n of list) {
      trail.push(n.id);
      if (n.id === id) return true;
      if (n.children && go(n.children)) return true;
      trail.pop();
    }
    return false;
  };
  return go(scene.nodes) ? trail : null;
}

export function isAncestor(scene: Scene, ancestor: string, id: string): boolean {
  const path = pathTo(scene, id);
  return !!path && path.slice(0, -1).includes(ancestor);
}

export function canHaveChildren(node: SceneNode): boolean {
  return kindOf(node.kind).category === "container";
}

/** A node's transform in world space: its parents' transforms, then its own. */
export function worldTransform(scene: Scene, id: string): Affine {
  const path = pathTo(scene, id);
  if (!path) return AFFINE_IDENTITY;
  let m = AFFINE_IDENTITY;
  let list = scene.nodes;
  for (const step of path) {
    const n = list.find((x) => x.id === step)!;
    m = affineMul(m, localTransform(n));
    list = n.children ?? [];
  }
  return m;
}

export function parentWorld(scene: Scene, id: string): Affine {
  const loc = find(scene, id);
  return loc?.parent ? worldTransform(scene, loc.parent.id) : AFFINE_IDENTITY;
}

export function localTransform(n: SceneNode): Affine {
  return compose(n.transform.position, n.transform.rotation, n.transform.scale);
}

// ---------- making nodes ----------

export function nextId(scene: Scene): string {
  let max = 0;
  walk(scene.nodes, (n) => {
    const m = /^n(\d+)$/.exec(n.id);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return `n${max + 1}`;
}

/** A node of a kind with its defaults. Ids come from the caller (nextId or reId). */
export function makeNode(kind: string, id: string, name?: string): SceneNode {
  const k = kindOf(kind);
  const node: SceneNode = {
    id,
    name: name ?? k.label,
    kind,
    transform: structuredClone(IDENTITY_TRANSFORM),
    params: defaultParams(kind),
  };
  if (k.category === "shape" || k.category === "container") node.op = { type: "union", k: 0 };
  if (k.category === "shape") node.material = { ...DEFAULT_MATERIAL };
  if (k.category === "container") node.children = [];
  return node;
}

/** A copy of a subtree with fresh ids from `start` on; returns the copy and the next free number. */
export function reId(node: SceneNode, start: number): { node: SceneNode; next: number } {
  let n = start;
  const go = (x: SceneNode): SceneNode => {
    const { children, ...rest } = x;
    const out: SceneNode = { ...structuredClone(rest), id: `n${n++}` };
    if (children) out.children = children.map(go);
    return out;
  };
  return { node: go(node), next: n };
}

/** A name not yet used in the scene: "Sphere", "Sphere 2", … */
export function uniqueName(scene: Scene, base: string): string {
  const names = new Set<string>();
  walk(scene.nodes, (n) => names.add(n.name));
  const stem = base.replace(/\s+\d+$/, "");
  if (!names.has(stem)) return stem;
  for (let i = 2; ; i++) if (!names.has(`${stem} ${i}`)) return `${stem} ${i}`;
}

// ---------- immutable edits (the commands use these) ----------

/** Replaces one node by id, returning a new scene that shares every other branch. */
export function mapNode(scene: Scene, id: string, f: (n: SceneNode) => SceneNode): Scene {
  let done = false;
  const go = (list: SceneNode[]): SceneNode[] => {
    let changed = false;
    const out = list.map((n) => {
      if (done) return n;
      if (n.id === id) {
        done = true;
        changed = true;
        return f(n);
      }
      if (n.children) {
        const kids = go(n.children);
        if (kids !== n.children) {
          changed = true;
          return { ...n, children: kids };
        }
      }
      return n;
    });
    return changed ? out : list;
  };
  const nodes = go(scene.nodes);
  return nodes === scene.nodes ? scene : { ...scene, nodes };
}

/** The list a parent holds (null: the scene's top level). */
function childrenOf(scene: Scene, parent: string | null): SceneNode[] {
  if (parent === null) return scene.nodes;
  return find(scene, parent)?.node.children ?? [];
}

function withChildren(scene: Scene, parent: string | null, kids: SceneNode[]): Scene {
  if (parent === null) return { ...scene, nodes: kids };
  return mapNode(scene, parent, (n) => ({ ...n, children: kids }));
}

export function insertNode(scene: Scene, parent: string | null, index: number, node: SceneNode): Scene {
  const kids = [...childrenOf(scene, parent)];
  kids.splice(Math.max(0, Math.min(index, kids.length)), 0, node);
  return withChildren(scene, parent, kids);
}

export function removeNode(scene: Scene, id: string): Scene {
  const loc = find(scene, id);
  if (!loc) return scene;
  const parent = loc.parent?.id ?? null;
  const kids = childrenOf(scene, parent).filter((n) => n.id !== id);
  return withChildren(scene, parent, kids);
}

/** Reads a property by path ("transform.position", "params.radius", "material.roughness", "op.k"). */
export function getPath(node: SceneNode, path: string): unknown {
  let v: unknown = node;
  for (const key of path.split(".")) {
    if (v === null || typeof v !== "object") return undefined;
    v = (v as Record<string, unknown>)[key];
  }
  return v;
}

export function setPath(node: SceneNode, path: string, value: unknown): SceneNode {
  const keys = path.split(".");
  const go = (obj: Record<string, unknown>, i: number): Record<string, unknown> => {
    const k = keys[i];
    if (i === keys.length - 1) {
      const out = { ...obj };
      if (value === undefined) delete out[k];
      else out[k] = value;
      return out;
    }
    const inner = (obj[k] ?? {}) as Record<string, unknown>;
    return { ...obj, [k]: go(inner, i + 1) };
  };
  return go(node as unknown as Record<string, unknown>, 0) as unknown as SceneNode;
}

/** Lights in the scene, in outliner order (only the first MAX_LIGHTS light the scene). */
export function lightsOf(scene: Scene): SceneNode[] {
  const out: SceneNode[] = [];
  walk(scene.nodes, (n) => {
    if (!n.hidden && kindOf(n.kind).category === "light") out.push(n);
  });
  return out;
}

export function cameraOf(scene: Scene): SceneNode | null {
  let cam: SceneNode | null = null;
  walk(scene.nodes, (n) => {
    if (!cam && n.kind === "camera") cam = n;
  });
  return cam;
}

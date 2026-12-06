// The timeline's effect on the scene: each node's `animate` map names a
// number (a path such as "transform.rotation.y" or "params.intensity") and an
// expression in t. At time t the editor draws the scene with those numbers
// replaced; the document itself keeps the values typed in. Only numbers
// change, never structure, so animation never recompiles the shader.

import { kindOf } from "./kinds";
import { parseExpr, type Expr } from "./expr";
import { mapNode, walk, type Scene, type SceneNode } from "./scene";

const AXES: Record<string, number> = { x: 0, y: 1, z: 2 };

/** Every number of a node that an expression may drive. */
export function animatablePaths(node: SceneNode): string[] {
  const k = kindOf(node.kind);
  const out: string[] = [];
  for (const t of ["position", "rotation", "scale"]) for (const a of "xyz") out.push(`transform.${t}.${a}`);
  for (const p of k.params) {
    if (p.type === "number") out.push(`params.${p.key}`);
    if (p.type === "vec3") for (const a of "xyz") out.push(`params.${p.key}.${a}`);
  }
  if (node.op) out.push("op.k");
  if (node.material) out.push("material.roughness", "material.metalness", "material.emission");
  return out;
}

const cache = new Map<string, Expr | null>();
function compiled(src: string): Expr | null {
  if (!cache.has(src)) {
    try {
      cache.set(src, parseExpr(src));
    } catch {
      cache.set(src, null);
    }
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
  }
  return cache.get(src)!;
}

/** Writes a number at a path, copying what it passes through. */
function setNumber(node: SceneNode, path: string, value: number): SceneNode {
  const keys = path.split(".");
  const go = (obj: unknown, i: number): unknown => {
    const k = keys[i];
    if (Array.isArray(obj)) {
      const copy = [...obj];
      const idx = AXES[k] ?? Number(k);
      copy[idx] = i === keys.length - 1 ? value : go(copy[idx], i + 1);
      return copy;
    }
    const o = (obj ?? {}) as Record<string, unknown>;
    return { ...o, [k]: i === keys.length - 1 ? value : go(o[k], i + 1) };
  };
  return go(node, 0) as SceneNode;
}

/** True when some node has an expression: the timeline has something to play. */
export function hasAnimation(scene: Scene): boolean {
  let any = false;
  walk(scene.nodes, (n) => {
    if (n.animate && Object.keys(n.animate).length) any = true;
  });
  return any;
}

/** The scene as drawn at time t. */
export function animated(scene: Scene, t: number): Scene {
  let out = scene;
  walk(scene.nodes, (n) => {
    if (!n.animate) return;
    const entries = Object.entries(n.animate);
    if (!entries.length) return;
    out = mapNode(out, n.id, (node) => {
      let x = node;
      for (const [path, src] of entries) {
        const e = compiled(src);
        if (e) x = setNumber(x, path, e(t));
      }
      return x;
    });
  });
  return out;
}

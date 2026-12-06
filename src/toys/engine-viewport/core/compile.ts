// The scene compiler: the scene's structure in, GLSL out. Structure is what
// the shader's code depends on (which nodes, their kinds, their order and
// nesting, their boolean ops, which are hidden, how many lights); values
// (transforms, sizes, materials, blend radii, the selection) live in one
// uniform block, so editing a value never recompiles. The output is a pure
// function of the structure: the same scene always gives the same source, and
// the editor compares sources to know whether it must recompile.
//
// Each node gets a run of vec4 slots in the block N[] (see the layout below).
// The generated `map` evaluates the tree: for each node, its bit in the
// ray's culling mask (set before a march, for the nodes whose bounding
// sphere the ray passes through), the parent-to-node transform, the
// container's warp, the children combined in order, and the node's op into
// its parent's running distance. `mapMat` is the same walk carrying the
// material and the id of the surface that wins each blend; the shader calls
// it once per pixel, at the hit.

import { kindOf, type ContainerKind, type ShapeKind } from "./kinds";
import { walk, type Scene, type SceneNode } from "./scene";

/**
 * Slots per node, from its offset o:
 *   o+0..2  the parent-to-node transform, as three rows (inverse rotation and scale, translation in w)
 *   o+3     x: distance factor (smallest scale over the warp's Lipschitz bound), y: blend radius k,
 *           z: selected (1/0)
 *   o+4     the shape's parameters, or a container's first warp vector
 *   o+5     shapes: base colour (linear) and roughness; containers: the second warp vector
 *   o+6     shapes: metalness and emission (linear colour × strength)
 * After the nodes: three slots per light, then one bounding sphere per node in world space (the
 * per-ray culling test, and the bounds view), in the order of `order`: node i is bit i of the mask.
 */
export const SHAPE_SLOTS = 7;
export const CONTAINER_SLOTS = 6;
/** Per light: (direction toward it or position, type), (radiance, shadows), (penumbra k, range, size, 0). */
export const LIGHT_SLOTS = 3;

export type Layout = {
  /** Offset of each compiled node's first slot. */
  offsets: Map<string, number>;
  /** The compiled nodes in order (shapes and containers, not hidden). */
  order: string[];
  lights: { id: string; o: number }[];
  /** One vec4 per node with a bound, in world space, for the bounds view. */
  bounds: { id: string; o: number }[];
  slots: number;
};

export type Compiled = { source: string; layout: Layout; shapes: number; containers: number };

const isField = (n: SceneNode) => {
  const c = kindOf(n.kind).category;
  return c === "shape" || c === "container";
};

export function compile(scene: Scene, maxLights = 4): Compiled {
  const offsets = new Map<string, number>();
  const order: string[] = [];
  let next = 0;
  let shapes = 0;
  let containers = 0;

  // Assign slots depth first, in outliner order, skipping hidden subtrees.
  const assign = (list: SceneNode[]) => {
    for (const n of list) {
      if (n.hidden || !isField(n)) continue;
      offsets.set(n.id, next);
      order.push(n.id);
      const shape = kindOf(n.kind).category === "shape";
      next += shape ? SHAPE_SLOTS : CONTAINER_SLOTS;
      if (shape) shapes++;
      else {
        containers++;
        assign(n.children ?? []);
      }
    }
  };
  assign(scene.nodes);

  const lights: Layout["lights"] = [];
  walk(scene.nodes, (n) => {
    if (n.hidden || kindOf(n.kind).category !== "light" || lights.length >= maxLights) return;
    lights.push({ id: n.id, o: next });
    next += LIGHT_SLOTS;
  });
  const bounds: Layout["bounds"] = order.map((id) => ({ id, o: next++ }));
  const slots = Math.max(next, 1);
  const layout: Layout = { offsets, order, lights, bounds, slots };

  const out: string[] = [];
  out.push(`// Generated from the scene's structure: ${shapes} shapes, ${containers} containers, ${lights.length} lights.`);
  out.push(`layout(std140) uniform Nodes { vec4 N[${slots}]; };`);
  out.push(`#define NUM_LIGHTS ${lights.length}`);
  out.push(`#define LIGHT_BASE ${lights[0]?.o ?? 0}`);
  out.push(`#define NUM_BOUNDS ${bounds.length}`);
  out.push(`#define BOUND_BASE ${bounds[0]?.o ?? 0}`);
  out.push("");
  const bits = new Map(order.map((id, i) => [id, i]));
  out.push(...fieldFunction(scene.nodes, offsets, bits, false));
  out.push("");
  out.push(...fieldFunction(scene.nodes, offsets, bits, true));
  return { source: out.join("\n") + "\n", layout, shapes, containers };
}

function fieldFunction(nodes: SceneNode[], offsets: Map<string, number>, bits: Map<string, number>, mat: boolean): string[] {
  const lines: string[] = [];
  const emit = (indent: number, s: string) => lines.push("  ".repeat(indent + 1) + s);
  lines.push(mat ? "float mapMat(vec3 p0, out vec4 m0, out vec4 m1, out float id) {" : "float map(vec3 p0) {");
  emit(0, "float d0 = 1e9;");
  if (mat) emit(0, "vec4 a0 = vec4(.5, .5, .5, .5), b0 = vec4(0.); float i0 = -1.;");
  list(nodes, 0, 0);
  if (mat) emit(0, "m0 = a0; m1 = b0; id = i0;");
  emit(0, "return d0;");
  lines.push("}");
  return lines;

  /** Writes the blocks of one child list; depth names the variables, ind is the indentation. */
  function list(children: SceneNode[], depth: number, ind: number) {
    const p = `p${depth}`;
    const d = `d${depth}`;
    let first = true;
    for (const n of children) {
      const o = offsets.get(n.id);
      if (o === undefined) continue;
      const k = kindOf(n.kind);
      const q = `p${depth + 1}`;
      const op = first ? "first" : (n.op?.type ?? "union");
      emit(ind, `{ // ${n.id} ${n.kind} ${op}`);
      const x = ind + 1;
      emit(x, mat ? "float c = 1e9; vec4 c0 = vec4(0.), c1 = vec4(0.); float ci = -1.;" : "float c = 1e9;");
      // A node the ray's bounding test ruled out is skipped: it adds nothing to a union and takes
      // nothing from a subtraction. An intersection cannot be skipped (missing it would leave the rest).
      const bit = bits.get(n.id)!;
      const gated = op !== "intersect";
      const inner = gated ? x + 1 : x;
      if (gated) emit(x, `if ((gMask.${bit < 32 ? "x" : "y"} & ${(2 ** (bit % 32)) >>> 0}u) != 0u) {`);
      emit(inner, "gEval++;");
      emit(inner, `vec3 ${q} = vec3(dot(N[${o}].xyz, ${p}) + N[${o}].w, dot(N[${o + 1}].xyz, ${p}) + N[${o + 1}].w, dot(N[${o + 2}].xyz, ${p}) + N[${o + 2}].w);`);
      if (k.category === "shape") {
        emit(inner, `c = ${(k as ShapeKind).glsl}(${q}, N[${o + 4}]) * N[${o + 3}].x;`);
        if (mat) emit(inner, `c0 = N[${o + 5}]; c1 = N[${o + 6}]; ci = ${o}.;`);
      } else {
        const ck = k as ContainerKind;
        if (ck.glsl) emit(inner, `${ck.glsl}(${q}, N[${o + 4}], N[${o + 5}]);`);
        const e = depth + 1;
        emit(inner, `float d${e} = 1e9;`);
        if (mat) emit(inner, `vec4 a${e} = vec4(.5), b${e} = vec4(0.); float i${e} = -1.;`);
        list(n.children ?? [], e, inner);
        emit(inner, `c = d${e} * N[${o + 3}].x;`);
        if (mat) emit(inner, `c0 = a${e}; c1 = b${e}; ci = i${e};`);
      }
      if (!mat) emit(inner, `if (gTrack && N[${o + 3}].z > .5) gSel = min(gSel, c);`);
      if (gated) emit(x, "}");
      if (op === "first") {
        emit(x, `${d} = c;`);
        if (mat) emit(x, `a${depth} = c0; b${depth} = c1; i${depth} = ci;`);
      } else {
        const kk = `N[${o + 3}].y`;
        if (!mat) {
          const f = op === "subtract" ? "opS" : op === "intersect" ? "opI" : "opU";
          emit(x, `${d} = ${f}(${d}, c, ${kk});`);
        } else {
          const call = op === "subtract" ? `sminH(-${d}, c, ${kk})` : op === "intersect" ? `sminH(-${d}, -c, ${kk})` : `sminH(${d}, c, ${kk})`;
          emit(x, `vec2 r = ${call};`);
          emit(x, `${d} = ${op === "union" ? "r.x" : "-r.x"};`);
          emit(x, `a${depth} = mix(c0, a${depth}, r.y); b${depth} = mix(c1, b${depth}, r.y); i${depth} = r.y > .5 ? i${depth} : ci;`);
        }
      }
      emit(ind, "}");
      first = false;
    }
  }
}

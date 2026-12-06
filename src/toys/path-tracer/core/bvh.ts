// A bounding volume hierarchy over the primitives, built on the CPU with the
// surface area heuristic (binned: 12 bins per axis over the centroids), then
// laid out for the shader. Each node holds its two children's boxes, so one
// visit tests both without fetching the children:
//
//   texel 0: left box min.xyz, left ref     texel 2: right box min.xyz, right ref
//   texel 1: left box max.xyz, left count   texel 3: right box max.xyz, right count
//
// A child with count > 0 is a leaf: primitives [ref, ref + count) of the
// reordered primitive list. Count 0: an inner node, at index ref. Count −1:
// no child (a scene of one leaf has only a left child). The builder reorders
// the primitive records to match, so a leaf's primitives are contiguous.

import { intersectPrim, slab, type Ray } from "./intersect";
import { PRIM_FLOATS, primBounds, type Primitives } from "./primitives";
import type { Vec3 } from "./vec";

export const NODE_FLOATS = 16;
/** The binary tree as the builder makes it: 8 floats per node (min, first; max, count). */
const TREE_FLOATS = 8;
const BINS = 12;
const MAX_LEAF = 4;
/** Cost of one node visit relative to one primitive test, in the heuristic. */
const TRAVERSAL_COST = 1;

export type Bvh = {
  /** NODE_FLOATS per node, in the layout above. */
  nodes: Float32Array;
  nodeCount: number;
  /** The primitives in leaf order. */
  prims: Primitives;
  /** prims' index → the index it had in the input. */
  order: Uint32Array;
  depth: number;
};

type Box = { lo: Vec3; hi: Vec3 };

const emptyBox = (): Box => ({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
const grow = (b: Box, lo: Vec3, hi: Vec3) => {
  for (let k = 0; k < 3; k++) {
    if (lo[k] < b.lo[k]) b.lo[k] = lo[k];
    if (hi[k] > b.hi[k]) b.hi[k] = hi[k];
  }
};
const area = (b: Box) => {
  const x = b.hi[0] - b.lo[0];
  const y = b.hi[1] - b.lo[1];
  const z = b.hi[2] - b.lo[2];
  return x < 0 ? 0 : 2 * (x * y + y * z + z * x);
};

export function buildBvh(input: Primitives): Bvh {
  const n = input.count;
  const lo = new Float32Array(n * 3);
  const hi = new Float32Array(n * 3);
  const cen = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const b = primBounds(input, i);
    for (let k = 0; k < 3; k++) {
      lo[i * 3 + k] = b.min[k];
      hi[i * 3 + k] = b.max[k];
      cen[i * 3 + k] = (b.min[k] + b.max[k]) / 2;
    }
  }
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;

  const maxNodes = Math.max(1, 2 * n);
  const tree = new Float32Array(maxNodes * TREE_FLOATS);
  let used = 1;
  let depth = 0;

  const boundsOf = (first: number, count: number): Box => {
    const b = emptyBox();
    for (let j = first; j < first + count; j++) {
      const i = idx[j];
      grow(b, [lo[i * 3], lo[i * 3 + 1], lo[i * 3 + 2]], [hi[i * 3], hi[i * 3 + 1], hi[i * 3 + 2]]);
    }
    return b;
  };
  const writeNode = (node: number, b: Box, first: number, count: number) => {
    const o = node * TREE_FLOATS;
    tree[o] = b.lo[0];
    tree[o + 1] = b.lo[1];
    tree[o + 2] = b.lo[2];
    tree[o + 3] = first;
    tree[o + 4] = b.hi[0];
    tree[o + 5] = b.hi[1];
    tree[o + 6] = b.hi[2];
    tree[o + 7] = count;
  };

  // An explicit stack: a deep recursion over thousands of triangles is fine, but this reads as the loop it is.
  const stack: { node: number; first: number; count: number; level: number }[] = [{ node: 0, first: 0, count: n, level: 1 }];
  while (stack.length) {
    const { node, first, count, level } = stack.pop()!;
    depth = Math.max(depth, level);
    const box = boundsOf(first, count);
    writeNode(node, box, first, count);
    if (count <= MAX_LEAF) continue;

    // Centroid bounds pick the bins.
    const cb = emptyBox();
    for (let j = first; j < first + count; j++) {
      const i = idx[j];
      const c: Vec3 = [cen[i * 3], cen[i * 3 + 1], cen[i * 3 + 2]];
      grow(cb, c, c);
    }
    let bestAxis = -1;
    let bestSplit = 0;
    let bestCost = Infinity;
    for (let axis = 0; axis < 3; axis++) {
      const extent = cb.hi[axis] - cb.lo[axis];
      if (extent <= 0) continue;
      const bins = Array.from({ length: BINS }, () => ({ box: emptyBox(), count: 0 }));
      const scale = BINS / extent;
      for (let j = first; j < first + count; j++) {
        const i = idx[j];
        const b = Math.min(BINS - 1, Math.floor((cen[i * 3 + axis] - cb.lo[axis]) * scale));
        bins[b].count++;
        grow(bins[b].box, [lo[i * 3], lo[i * 3 + 1], lo[i * 3 + 2]], [hi[i * 3], hi[i * 3 + 1], hi[i * 3 + 2]]);
      }
      // Sweep: the cost of splitting after bin s is A_left·N_left + A_right·N_right.
      const leftArea = new Float64Array(BINS - 1);
      const leftCount = new Int32Array(BINS - 1);
      const acc = emptyBox();
      let sum = 0;
      for (let s = 0; s < BINS - 1; s++) {
        sum += bins[s].count;
        if (bins[s].count) grow(acc, bins[s].box.lo, bins[s].box.hi);
        leftCount[s] = sum;
        leftArea[s] = area(acc);
      }
      const accR = emptyBox();
      sum = 0;
      for (let s = BINS - 1; s > 0; s--) {
        sum += bins[s].count;
        if (bins[s].count) grow(accR, bins[s].box.lo, bins[s].box.hi);
        const cost = leftArea[s - 1] * leftCount[s - 1] + area(accR) * sum;
        if (leftCount[s - 1] > 0 && sum > 0 && cost < bestCost) {
          bestCost = cost;
          bestAxis = axis;
          bestSplit = cb.lo[axis] + (s / BINS) * extent;
        }
      }
    }
    // Partition idx[first, first + count) about the best plane, or, when every
    // centroid sits in one place, split the list in half. Stay a leaf when no
    // split pays for its traversal (costs in units of this node's area).
    let mid = first;
    if (bestAxis < 0) {
      mid = first + (count >> 1);
    } else {
      const splitCost = TRAVERSAL_COST + bestCost / Math.max(area(box), 1e-12);
      if (splitCost >= count && count <= 16) continue;
      let j = first + count - 1;
      while (mid <= j) {
        if (cen[idx[mid] * 3 + bestAxis] < bestSplit) mid++;
        else {
          [idx[mid], idx[j]] = [idx[j], idx[mid]];
          j--;
        }
      }
      if (mid === first || mid === first + count) mid = first + (count >> 1);
    }

    const left = used;
    used += 2;
    writeNode(node, box, left, 0);
    stack.push({ node: left, first, count: mid - first, level: level + 1 });
    stack.push({ node: left + 1, first: mid, count: first + count - mid, level: level + 1 });
  }

  const data = new Float32Array(n * PRIM_FLOATS);
  for (let j = 0; j < n; j++) data.set(input.data.subarray(idx[j] * PRIM_FLOATS, (idx[j] + 1) * PRIM_FLOATS), j * PRIM_FLOATS);
  const nodes = layOut(tree);
  return { nodes, nodeCount: nodes.length / NODE_FLOATS, prims: { data, count: n }, order: idx, depth };
}

/** The binary tree → nodes that carry their children's boxes (the layout in the header). */
function layOut(tree: Float32Array): Float32Array {
  const out: number[] = [];
  /** One child's slot: its box, and its leaf range or (patched below) its node index. */
  const slot = (treeNode: number | null): number[] => {
    if (treeNode === null) return [1, 1, 1, 0, -1, -1, -1, -1];
    const o = treeNode * TREE_FLOATS;
    const count = tree[o + 7];
    return [tree[o], tree[o + 1], tree[o + 2], count > 0 ? tree[o + 3] : 0, tree[o + 4], tree[o + 5], tree[o + 6], count > 0 ? count : 0];
  };
  // A root that is itself a leaf becomes a node with only a left child.
  if (tree[7] > 0) return new Float32Array([...slot(0), ...slot(null)]);
  // Breadth first; each inner child's slot in its parent gets the index the child is given.
  const queue: { treeNode: number; patch: number }[] = [{ treeNode: 0, patch: -1 }];
  while (queue.length) {
    const { treeNode, patch } = queue.shift()!;
    const at = out.length;
    if (patch >= 0) out[patch] = at / NODE_FLOATS;
    const first = tree[treeNode * TREE_FLOATS + 3];
    out.push(...slot(first), ...slot(first + 1));
    for (const k of [0, 1]) {
      if (tree[(first + k) * TREE_FLOATS + 7] === 0) queue.push({ treeNode: first + k, patch: at + k * 8 + 3 });
    }
  }
  return new Float32Array(out);
}

/** Closest hit through the BVH: the shader's walk (both children tested at once, leaves at once, the nearer inner child first). */
export function traverse(bvh: Bvh, ray: Ray): { t: number; prim: number; visits: number } {
  const inv: Vec3 = [1 / ray.d[0], 1 / ray.d[1], 1 / ray.d[2]];
  const N = bvh.nodes;
  let best = Infinity;
  let prim = -1;
  let visits = 0;
  const stack: { node: number; t: number }[] = [];
  let node = 0;
  for (;;) {
    visits++;
    const o = node * NODE_FLOATS;
    const kids = [0, 8].map((k) => ({
      t: N[o + k + 7] < 0 ? Infinity : slab([N[o + k], N[o + k + 1], N[o + k + 2]], [N[o + k + 4], N[o + k + 5], N[o + k + 6]], ray, inv, best),
      ref: N[o + k + 3],
      count: N[o + k + 7],
    }));
    for (const c of kids) {
      if (c.count > 0 && c.t < best) {
        for (let j = c.ref; j < c.ref + c.count; j++) {
          const t = intersectPrim(bvh.prims, j, ray);
          if (t < best) {
            best = t;
            prim = j;
          }
        }
      }
    }
    const inner = kids.filter((c) => c.count === 0 && c.t < best).sort((a, b) => a.t - b.t);
    if (inner.length === 2) stack.push({ node: inner[1].ref, t: inner[1].t });
    if (inner.length) {
      node = inner[0].ref;
      continue;
    }
    let next = -1;
    while (stack.length) {
      const e = stack.pop()!;
      if (e.t < best) {
        next = e.node;
        break;
      }
    }
    if (next < 0) break;
    node = next;
  }
  return { t: best, prim, visits };
}

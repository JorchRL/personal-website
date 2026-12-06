// The messages between the page and the solver's worker. The page owns the
// clock and asks for whole fixed steps; the worker answers each request with
// the positions before and after its last step, so the page can draw any
// moment between them. Topology (triangles, edges) is sent only when it
// changes, under a version number.

import type { Shape, Vec3 } from "./colliders";
import type { Look, SceneId, SceneInfo } from "./scenes";
import type { Params } from "./solver";

export type ToWorker =
  | { t: "init"; scene: SceneId; res: number; params?: Partial<Params>; preroll: boolean }
  | { t: "params"; params: Params }
  | { t: "step"; n: number; h: number; target: Vec3 | null }
  | { t: "grab"; tri: number; bary: [number, number, number]; target: Vec3 }
  | { t: "release" }
  | { t: "pin"; particle: number }
  | { t: "throw"; from: Vec3; velocity: Vec3 }
  | { t: "cut"; particles: Int32Array; normal: Vec3; point: Vec3 };

export type Group = { start: number; count: number; look: Look; kind: "cloth" | "jelly" | "balloon" };

export type Topology = {
  t: "topology";
  version: number;
  /** Triangles, 3 indices each, ordered by body. */
  indices: Uint32Array;
  groups: Group[];
  /** Texture coordinates, in metres of fabric. */
  uv: Float32Array;
  /** Cloth edges (stretch and shear), 2 indices each, with their rest lengths and kinds. */
  edges: Uint32Array;
  rest: Float32Array;
  kinds: Uint8Array;
  particles: number;
};

export type Stats = {
  /** Milliseconds the solver spent on the last request, per step. */
  solverMs: number;
  steps: number;
  substeps: number;
  distance: number;
  bending: number;
  tethers: number;
  tets: number;
  volumes: number;
  selfPairs: number;
  particles: number;
  triangles: number;
  maxStrain: number;
  kinetic: number;
  potential: number;
  elastic: number;
  /** A balloon's volume over its rest volume (1 = kept). */
  volumeRatio: number | null;
};

export type State = {
  t: "state";
  version: number;
  /** Simulated time at `curr`, s. */
  time: number;
  prev: Float32Array;
  curr: Float32Array;
  /** Pinned particles. */
  pins: Uint32Array;
  /** Thrown balls: x, y, z, radius for each, before and after. */
  ballsPrev: Float32Array;
  balls: Float32Array;
  stats: Stats;
};

export type Ready = { t: "ready"; info: SceneInfo; params: Params; shapes: Shape[] };

export type FromWorker = Ready | Topology | State | { t: "error"; message: string };

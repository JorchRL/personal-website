// The renderer's fixed numbers: the LOD quadtree's shape, the quality
// levels (what a weak GPU or a phone gives up), and the scene's scales.

import { WORLD } from "../core/field";
import type { LodConfig } from "../core/lod";

/**
 * The terrain quadtree: 9 levels over 10.24 km, so the finest patches are
 * 40 m across. Each level's range is 5 of its nodes: CDLOD needs the range
 * long enough that a coarser neighbour's vertices have not started to morph
 * where a finer patch meets them (the LOD test checks it).
 */
export const LOD_CONFIG: LodConfig = {
  world: WORLD,
  levels: 9,
  grid: 16,
  range0: 200,
  morphStart: 0.7,
};

/** Metres the shader's fine detail noise can move the ground, up or down. */
export const DETAIL_AMPLITUDE = 3.2;

export type Quality = "low" | "medium" | "high";

export type QualitySettings = {
  /** Most device pixels per CSS pixel. */
  pixelRatio: number;
  /** How far trees, bushes and rocks are drawn, metres. */
  scatterDistance: number;
  /** The grass patch's tiles around the camera, per side (odd). */
  grassTiles: number;
  /** Planar reflections in the sea. */
  reflections: boolean;
  /** Texels per side of the baked sun-shadow and occlusion maps (set when the toy starts). */
  bake: number;
};

export const QUALITY: Record<Quality, QualitySettings> = {
  low: { pixelRatio: 1, scatterDistance: 1600, grassTiles: 3, reflections: false, bake: 512 },
  medium: { pixelRatio: 1.5, scatterDistance: 2600, grassTiles: 5, reflections: false, bake: 1024 },
  high: { pixelRatio: 2, scatterDistance: 3600, grassTiles: 5, reflections: true, bake: 1024 },
};

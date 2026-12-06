// Stage 5: water on the finished relief. Lakes are where priority-flood
// (epsilon 0) has to raise the land: the filled surface is the lake's level,
// the difference its depth. Rivers come from D8 flow accumulation on the
// surface filled with a small epsilon, so they cross lakes and reach the sea;
// a cell whose drainage area passes `riverCells` is river. Moisture falls off
// with distance to any water (sea, lake or river) over `reach` metres, plus a
// little low-frequency noise for rainfall that varies from place to place.

import { CELL, type Grid } from "./field";
import { accumulate, d8Receivers, distanceTo, priorityFlood } from "./flow";
import { fbm } from "./noise";

export type WaterParams = {
  /** Drainage area, in cells, at which a stream shows as a river. */
  riverCells: number;
  /** Metres over which moisture falls to about a third. */
  reach: number;
  /** The shallowest pit that counts as a lake, in metres. */
  minLakeDepth: number;
};

export const WATER_DEFAULTS: WaterParams = {
  riverCells: 900,
  reach: 900,
  minLakeDepth: 0.6,
};

export type WaterResult = {
  /** The water's surface where there is water (sea: 0; lakes: their level); NaN on dry land. */
  level: Grid;
  /** Lake depth in metres (0 where there is no lake). */
  lake: Grid;
  /** Drainage area in cells. */
  flow: Grid;
  /** How much of a river a cell is, 0–1 (grows with the log of its drainage area past the threshold). */
  river: Grid;
  /** Distance to water, metres. */
  distance: Grid;
  /** 0 (dry) to 1 (wet). */
  moisture: Grid;
  lakeCells: number;
  riverCells: number;
};

export function waterStage(h: Grid, n: number, p: WaterParams, seed: number): WaterResult {
  const flat = priorityFlood(h, n, 0, 0);
  const sloped = priorityFlood(h, n, 0, 1e-3);
  const recv = d8Receivers(sloped.filled, n);
  const flow = accumulate(recv, sloped.order);

  const level = new Float32Array(n * n);
  const lake = new Float32Array(n * n);
  const river = new Float32Array(n * n);
  const wet = new Uint8Array(n * n);
  let lakeCells = 0;
  let riverCells = 0;
  const logMin = Math.log(p.riverCells);
  const logSpan = Math.log(64);
  for (let i = 0; i < h.length; i++) {
    const depth = flat.filled[i] - h[i];
    if (h[i] <= 0) {
      level[i] = 0;
      wet[i] = 1;
    } else if (depth > p.minLakeDepth) {
      level[i] = flat.filled[i];
      lake[i] = depth;
      wet[i] = 1;
      lakeCells++;
    } else {
      level[i] = NaN;
    }
    if (h[i] > 0 && flow[i] >= p.riverCells) {
      river[i] = Math.min(1, 0.25 + (Math.log(flow[i]) - logMin) / logSpan);
      wet[i] = 1;
      if (!lake[i]) riverCells++;
    }
  }

  const distance = distanceTo(wet, n, CELL);
  const moisture = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const rain = 0.5 + 0.5 * fbm((x + 0.5) / n, (y + 0.5) / n, 3, 4, seed);
      const m = 0.78 * Math.exp(-distance[i] / p.reach) + 0.32 * rain;
      moisture[i] = Math.min(1, Math.max(0, m));
    }
  }
  return { level, lake, flow, river, distance, moisture, lakeCells, riverCells };
}

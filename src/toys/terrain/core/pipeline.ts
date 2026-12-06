// The generation pipeline: seven stages, each a pure function of the stage
// before it, its own settings and its own seed stream. `generate` runs the
// stages from a given one onward, as a generator: it yields as it goes (each
// octave, each batch of droplets, each pass) so a caller can show the world
// being made, and it records how long each stage took. Re-running from stage
// k reuses everything before k.

import { BASE_DEFAULTS, type BaseParams, baseField, partialSum } from "./base";
import { CLIMATE_DEFAULTS, type ClimateParams, type ClimateResult, climateStage } from "./climate";
import { DROPLET_DEFAULTS, DropletEroder, type DropletParams } from "./droplets";
import { type Grid, N } from "./field";
import { hashString, subSeed } from "./rng";
import { SCATTER_DEFAULTS, type ScatterParams, type ScatterResult, scatterStage } from "./scatter";
import { SHAPE_DEFAULTS, type ShapeParams, shapeContinent } from "./shape";
import { STREAM_DEFAULTS, StreamPowerEroder, type StreamParams } from "./streamPower";
import { THERMAL_DEFAULTS, ThermalEroder, type ThermalParams } from "./thermal";
import { WATER_DEFAULTS, type WaterParams, type WaterResult, waterStage } from "./water";

export const STAGES = [
  { id: "base", name: "Noise", long: "Base heightfield" },
  { id: "shape", name: "Continent", long: "Continent and sea level" },
  { id: "hydraulic", name: "Hydraulic", long: "Hydraulic erosion" },
  { id: "thermal", name: "Thermal", long: "Thermal erosion" },
  { id: "water", name: "Water", long: "Rivers, lakes, moisture" },
  { id: "climate", name: "Biomes", long: "Climate and biomes" },
  { id: "scatter", name: "Scatter", long: "Trees, rocks, grass" },
] as const;

export type StageId = (typeof STAGES)[number]["id"];
export const STAGE_COUNT = STAGES.length;

export type HydraulicModel = "droplets" | "stream";

export type Params = {
  base: BaseParams;
  shape: ShapeParams;
  hydraulic: { model: HydraulicModel; droplets: DropletParams; stream: StreamParams };
  thermal: ThermalParams;
  water: WaterParams;
  climate: ClimateParams;
  scatter: ScatterParams;
};

export const DEFAULTS: Params = {
  base: BASE_DEFAULTS,
  shape: SHAPE_DEFAULTS,
  hydraulic: { model: "droplets", droplets: DROPLET_DEFAULTS, stream: STREAM_DEFAULTS },
  thermal: THERMAL_DEFAULTS,
  water: WATER_DEFAULTS,
  climate: CLIMATE_DEFAULTS,
  scatter: SCATTER_DEFAULTS,
};

export const DEFAULT_SEED = "kestrel";

/** Everything the pipeline has made so far. `heights[k]` is the heightfield after stage k. */
export type World = {
  seed: string;
  n: number;
  /** Heightfield after each height-changing stage (0–3); stages 4–6 keep stage 3's. */
  heights: Grid[];
  octaves: Grid[];
  mask: Grid | null;
  /** Hydraulic erosion's tally. */
  erosion: { eroded: Grid; deposited: Grid; exported: number; model: HydraulicModel } | null;
  thermal: { eroded: Grid; deposited: Grid } | null;
  water: WaterResult | null;
  climate: ClimateResult | null;
  scatter: ScatterResult | null;
  /** Milliseconds per stage (null until it has run). */
  times: (number | null)[];
};

export function emptyWorld(seed: string, n = N): World {
  return {
    seed,
    n,
    heights: [],
    octaves: [],
    mask: null,
    erosion: null,
    thermal: null,
    water: null,
    climate: null,
    scatter: null,
    times: STAGES.map(() => null),
  };
}

/** The heightfield as of the end of stage `k` (the last height-changing stage at or before it). */
export function heightAt(world: World, k: number): Grid | undefined {
  return world.heights[Math.min(k, 3)];
}

export type Progress = {
  stage: number;
  /** 0–1 through the stage. */
  fraction: number;
  /** The heightfield as it stands, when it changed. */
  height?: Grid;
  /** Stage 1: how many octaves are summed in `height`. */
  octave?: number;
  /** Set on the stage's last yield. */
  done?: boolean;
};

/**
 * Runs stages `from`…6 on `world` (stages before `from` must be there),
 * yielding progress. `batches` sets how finely the erosion stages yield.
 */
export function* generate(world: World, params: Params, from = 0, batches = 24): Generator<Progress> {
  const seed = hashString(world.seed);
  const n = world.n;
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  for (let k = from; k < STAGE_COUNT; k++) world.times[k] = null;

  for (let stage = from; stage < STAGE_COUNT; stage++) {
    const t0 = now();
    let paused = 0; // time spent outside the generator, between yields
    const pause = function* (p: Progress): Generator<Progress> {
      const t = now();
      yield p;
      paused += now() - t;
    };

    switch (STAGES[stage].id) {
      case "base": {
        const base = baseField(params.base, subSeed(seed, "base"), n);
        world.octaves = base.octaves;
        world.heights[0] = base.height;
        for (let o = 1; o < base.octaves.length; o++) {
          yield* pause({ stage, fraction: o / base.octaves.length, octave: o, height: partialSum(base.octaves, o) });
        }
        break;
      }
      case "shape": {
        const shaped = shapeContinent(world.heights[0], params.shape, subSeed(seed, "shape"), n);
        world.mask = shaped.mask;
        world.heights[1] = shaped.height;
        break;
      }
      case "hydraulic": {
        const height = Float32Array.from(world.heights[1]);
        const { model } = params.hydraulic;
        if (model === "droplets") {
          const eroder = new DropletEroder(height, n, params.hydraulic.droplets, subSeed(seed, "droplets"));
          const batch = Math.ceil(params.hydraulic.droplets.droplets / batches);
          while (!eroder.finished) {
            eroder.run(batch);
            world.erosion = { eroded: eroder.eroded, deposited: eroder.deposited, exported: eroder.exported, model };
            if (!eroder.finished) yield* pause({ stage, fraction: eroder.done / eroder.p.droplets, height });
          }
        } else {
          const eroder = new StreamPowerEroder(height, n, params.hydraulic.stream);
          const batch = Math.max(1, Math.ceil(params.hydraulic.stream.steps / batches));
          while (!eroder.finished) {
            eroder.run(batch);
            world.erosion = { eroded: eroder.eroded, deposited: eroder.deposited, exported: 0, model };
            if (!eroder.finished) yield* pause({ stage, fraction: eroder.done / eroder.p.steps, height });
          }
        }
        world.heights[2] = height;
        break;
      }
      case "thermal": {
        const height = Float32Array.from(world.heights[2]);
        const eroder = new ThermalEroder(height, n, params.thermal);
        const batch = Math.max(1, Math.ceil(params.thermal.iterations / 6));
        while (!eroder.finished) {
          eroder.run(batch);
          world.thermal = { eroded: eroder.eroded, deposited: eroder.deposited };
          if (!eroder.finished) yield* pause({ stage, fraction: eroder.done / eroder.p.iterations, height });
        }
        world.heights[3] = height;
        break;
      }
      case "water":
        world.water = waterStage(world.heights[3], n, params.water, subSeed(seed, "water"));
        break;
      case "climate":
        world.climate = climateStage(world.heights[3], n, world.water!, params.climate);
        break;
      case "scatter":
        world.scatter = scatterStage(world.heights[3], n, world.climate!.biome, params.scatter, seed);
        break;
    }
    world.times[stage] = now() - t0 - paused;
    yield { stage, fraction: 1, height: heightAt(world, stage), done: true };
  }
}

/** Runs every stage to the end at once (tests, and the first world). */
export function generateAll(seed: string, params: Params = DEFAULTS, n = N): World {
  const world = emptyWorld(seed, n);
  for (const progress of generate(world, params, 0)) void progress;
  return world;
}

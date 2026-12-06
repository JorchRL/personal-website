// Stage 7: scattering. Trees, bushes and rocks are Poisson-disc points over
// the whole map, each kept with a probability set by the biome under it and
// thinned on steep ground (trees) or favoured there (rocks). Grass is one
// small Poisson patch that tiles (wrap-around sampling), repeated around the
// camera by the renderer and thinned per blade by a grass-density map, so the
// grass never has to be stored for the whole island.
//
// Each instance is 4 floats: x and z in metres, scale, and rotation in
// radians. Heights are not stored: the renderer reads them from the
// heightfield, so instances follow the ground.

import { BIOMES, type BiomeId } from "./climate";
import { CELL, type Grid, slopeMap } from "./field";
import { poissonDisc } from "./poisson";
import { Rng, subSeed } from "./rng";

export type ScatterParams = {
  /** Least distance between trees, metres. */
  spacing: number;
  /** Scales every biome's chance of keeping a point (0–2). */
  density: number;
};

export const SCATTER_DEFAULTS: ScatterParams = {
  spacing: 15,
  density: 1,
};

export const KINDS = ["conifer", "broadleaf", "bush", "rock"] as const;
export type Kind = (typeof KINDS)[number];

/** Per biome: the chance a Poisson point becomes each kind (they are tried in this order). */
const CHANCE: Partial<Record<BiomeId, Partial<Record<Kind, number>>>> = {
  tundra: { conifer: 0.02, bush: 0.12, rock: 0.05 },
  boreal: { conifer: 0.85, bush: 0.04 },
  grassland: { broadleaf: 0.015, bush: 0.05, rock: 0.01 },
  shrubland: { broadleaf: 0.1, conifer: 0.04, bush: 0.4 },
  temperate: { broadleaf: 0.62, conifer: 0.12, bush: 0.06 },
  rainforest: { conifer: 0.62, broadleaf: 0.28 },
  desert: { bush: 0.03, rock: 0.03 },
  savanna: { broadleaf: 0.07, bush: 0.09 },
  seasonal: { broadleaf: 0.7, bush: 0.08 },
  tropical: { broadleaf: 0.92 },
  rock: { rock: 0.3 },
  snow: { rock: 0.02 },
  beach: { rock: 0.01 },
};

/** Grass density per biome (0–1), for the grass patch's thinning map. */
export const GRASS: Partial<Record<BiomeId, number>> = {
  grassland: 1,
  savanna: 0.85,
  shrubland: 0.65,
  temperate: 0.55,
  tundra: 0.45,
  boreal: 0.3,
  seasonal: 0.5,
  rainforest: 0.4,
  tropical: 0.35,
  desert: 0.06,
  beach: 0.04,
};

/** The grass patch's side, metres: it repeats around the camera. */
export const GRASS_TILE = 96;
/** Least distance between grass tufts, metres. */
export const GRASS_SPACING = 2.1;

export type ScatterResult = Record<Kind, Float32Array> & {
  grass: Float32Array;
  /** Grass density per cell, 0–1. */
  grassDensity: Grid;
  counts: Record<Kind | "grass", number>;
};

export function scatterStage(h: Grid, n: number, biome: Uint8Array, p: ScatterParams, seed: number): ScatterResult {
  const rng = new Rng(subSeed(seed, "scatter"));
  // Sample only the rectangle round the land: the sea would only reject points.
  let x0 = n;
  let y0 = n;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (h[y * n + x] > 1) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x + 1);
        y1 = Math.max(y1, y + 1);
      }
    }
  }
  const ox = x0 * CELL;
  const oz = y0 * CELL;
  const raw = x1 > x0 ? poissonDisc((x1 - x0) * CELL, (y1 - y0) * CELL, p.spacing, rng, { tries: 12 }) : new Float32Array(0);
  const points = raw.map((v, k) => v + (k % 2 === 0 ? ox : oz));
  const slope = slopeMap(h, n, CELL);
  const out: Record<Kind, number[]> = { conifer: [], broadleaf: [], bush: [], rock: [] };
  for (let k = 0; k < points.length; k += 2) {
    const x = points[k];
    const z = points[k + 1];
    const cx = Math.min(n - 1, Math.floor(x / CELL));
    const cy = Math.min(n - 1, Math.floor(z / CELL));
    const i = cy * n + cx;
    const b = BIOMES[biome[i]].id;
    const chances = CHANCE[b];
    const roll = rng.next();
    const scaleRoll = rng.next();
    const rotation = rng.next() * Math.PI * 2;
    if (!chances || h[i] <= 1) continue;
    const s = slope[i];
    let acc = 0;
    for (const kind of KINDS) {
      let c = (chances[kind] ?? 0) * p.density;
      if (kind === "rock") c *= 1 + 3 * Math.min(1, s);
      else c *= s > 0.75 ? 0 : 1 - s;
      acc += c;
      if (roll < acc) {
        const big = b === "tropical" || b === "rainforest" ? 1.35 : b === "tundra" ? 0.55 : 1;
        const scale = (kind === "rock" ? 0.6 + 1.6 * scaleRoll * scaleRoll : 0.7 + 0.6 * scaleRoll) * big;
        out[kind].push(x, z, scale, rotation);
        break;
      }
    }
  }
  const grass = poissonDisc(GRASS_TILE, GRASS_TILE, GRASS_SPACING, new Rng(subSeed(seed, "grass")), {
    tries: 20,
    wrap: true,
  });
  const grassInstances = new Float32Array((grass.length / 2) * 4);
  const grassRng = new Rng(subSeed(seed, "grass-shape"));
  for (let k = 0; k < grass.length / 2; k++) {
    grassInstances[4 * k] = grass[2 * k];
    grassInstances[4 * k + 1] = grass[2 * k + 1];
    grassInstances[4 * k + 2] = 0.6 + 0.8 * grassRng.next();
    grassInstances[4 * k + 3] = grassRng.next() * Math.PI * 2;
  }
  const grassDensity = new Float32Array(n * n);
  for (let i = 0; i < grassDensity.length; i++) {
    const g = GRASS[BIOMES[biome[i]].id] ?? 0;
    grassDensity[i] = h[i] > 0.5 ? g * Math.max(0, 1 - slope[i] * 1.4) : 0;
  }
  const result = {
    conifer: Float32Array.from(out.conifer),
    broadleaf: Float32Array.from(out.broadleaf),
    bush: Float32Array.from(out.bush),
    rock: Float32Array.from(out.rock),
    grass: grassInstances,
    grassDensity,
    counts: {
      conifer: out.conifer.length / 4,
      broadleaf: out.broadleaf.length / 4,
      bush: out.bush.length / 4,
      rock: out.rock.length / 4,
      grass: grass.length / 2,
    },
  };
  return result;
}

// Stage 6: climate and biomes. Temperature falls toward the north (the map
// is treated as if it spanned a band of latitude, so a 10 km island can hold
// several climates) and with height, by the lapse rate. Precipitation is the
// moisture map scaled to centimetres a year. A Whittaker-style lookup (after
// Whittaker's 1975 diagram of biomes by mean temperature and precipitation,
// its boundaries simplified to straight lines here) gives each land cell a
// biome; steep slopes are bare rock, the coldest ground is snow and ice, and
// low flat ground by the sea is beach, whatever the climate.

import { CELL, type Grid } from "./field";
import { slopeMap } from "./field";
import type { WaterResult } from "./water";

export type ClimateParams = {
  /** Sea-level temperature at the map's south edge, °C. */
  south: number;
  /** How much colder the north edge is, °C. */
  spread: number;
  /** Cooling with height, °C per km. */
  lapse: number;
  /** Precipitation at full moisture, cm a year. */
  rain: number;
};

export const CLIMATE_DEFAULTS: ClimateParams = {
  south: 19,
  spread: 16,
  lapse: 6.5,
  rain: 260,
};

export const BIOMES = [
  { id: "sea", name: "Sea", color: "#2f5f7d" },
  { id: "lake", name: "Lake", color: "#4a86a6" },
  { id: "beach", name: "Beach", color: "#d9caa0" },
  { id: "tundra", name: "Tundra", color: "#9c9c80" },
  { id: "boreal", name: "Boreal forest", color: "#46603f" },
  { id: "grassland", name: "Temperate grassland", color: "#b1aa62" },
  { id: "shrubland", name: "Woodland and shrubland", color: "#94894f" },
  { id: "temperate", name: "Temperate seasonal forest", color: "#5d7f3a" },
  { id: "rainforest", name: "Temperate rainforest", color: "#3b6b40" },
  { id: "desert", name: "Subtropical desert", color: "#d6b57c" },
  { id: "savanna", name: "Savanna", color: "#b6a54f" },
  { id: "seasonal", name: "Tropical seasonal forest", color: "#71913a" },
  { id: "tropical", name: "Tropical rainforest", color: "#2f6c33" },
  { id: "rock", name: "Bare rock", color: "#6e6b66" },
  { id: "snow", name: "Snow and ice", color: "#eef1f4" },
] as const;

export type BiomeId = (typeof BIOMES)[number]["id"];
export const BIOME_INDEX = Object.fromEntries(BIOMES.map((b, i) => [b.id, i])) as Record<BiomeId, number>;

/** The Whittaker lookup: a biome from mean temperature (°C) and precipitation (cm/yr). */
export function whittaker(t: number, p: number): BiomeId {
  if (t < -5) return "tundra";
  if (t < 4) return p < 30 ? "grassland" : "boreal";
  if (t < 19) {
    if (p < 25 + 1.5 * t) return "grassland";
    if (p < 60 + 3 * t) return "shrubland";
    if (p < 200 + 2 * t) return "temperate";
    return "rainforest";
  }
  if (p < 70) return "desert";
  if (p < 140) return "savanna";
  if (p < 260) return "seasonal";
  return "tropical";
}

/** The most precipitation the diagram shows at a temperature (its sloping upper edge). */
export function whittakerCeiling(t: number): number {
  return Math.min(450, Math.max(40, 60 + (t + 10) * 9.5));
}

export type ClimateResult = {
  temperature: Grid;
  precipitation: Grid;
  /** An index into BIOMES per cell. */
  biome: Uint8Array;
  /** Cells per biome. */
  counts: number[];
};

export function climateStage(h: Grid, n: number, water: WaterResult, p: ClimateParams): ClimateResult {
  const temperature = new Float32Array(n * n);
  const precipitation = new Float32Array(n * n);
  const biome = new Uint8Array(n * n);
  const counts = BIOMES.map(() => 0);
  const slope = slopeMap(h, n, CELL);
  for (let y = 0; y < n; y++) {
    const north = 1 - (y + 0.5) / n;
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const t = p.south - p.spread * north - (p.lapse * Math.max(0, h[i])) / 1000;
      const rain = water.moisture[i] * p.rain;
      temperature[i] = t;
      precipitation[i] = rain;
      let b: BiomeId;
      if (h[i] <= 0) b = "sea";
      else if (water.lake[i] > 0) b = "lake";
      else if (t < -7) b = slope[i] < 1.1 ? "snow" : "rock";
      else if (slope[i] > 1.1) b = "rock";
      else if (h[i] < 5 && slope[i] < 0.12 && water.distance[i] < 80) b = "beach";
      else b = whittaker(t, Math.min(rain, whittakerCeiling(t)));
      biome[i] = BIOME_INDEX[b];
      counts[biome[i]]++;
    }
  }
  return { temperature, precipitation, biome, counts };
}

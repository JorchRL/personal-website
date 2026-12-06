// The map views: each layer of the world as an RGBA image, one pixel per
// cell, in the site's print colours. Magnitudes use one hue from paper to
// ink-dark (sequential); temperature uses two hues about a grey midpoint at
// 0 °C (diverging); biomes use their own colours with a legend. Every map is
// shaded a little by the relief, so it still reads as the island. The same
// images show in the panel and, draped, on the terrain.

import { BIOMES } from "../core/climate";
import { CELL, type Grid, slopeMap } from "../core/field";
import { heightAt, type World } from "../core/pipeline";

export const MAPS = [
  { id: "height", name: "Height", stage: 0, unit: "m" },
  { id: "slope", name: "Slope", stage: 0, unit: "°" },
  { id: "flow", name: "Flow", stage: 4, unit: "cells" },
  { id: "eroded", name: "Erosion", stage: 2, unit: "m" },
  { id: "deposited", name: "Deposition", stage: 2, unit: "m" },
  { id: "moisture", name: "Moisture", stage: 4, unit: "" },
  { id: "temperature", name: "Temperature", stage: 5, unit: "°C" },
  { id: "biome", name: "Biome", stage: 5, unit: "" },
] as const;

export type MapId = (typeof MAPS)[number]["id"];

type RGB = [number, number, number];
const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Piecewise-linear colour ramp through `stops` at evenly spaced positions. */
function ramp(stops: string[]): (t: number) => RGB {
  const cols = stops.map(hex);
  return (t) => {
    const x = Math.min(1, Math.max(0, t)) * (cols.length - 1);
    const i = Math.min(cols.length - 2, Math.floor(x));
    return mix(cols[i], cols[i + 1], x - i);
  };
}

const PAPER = "#eef1f2";
/** Sequential ramps, paper to a dark step of one hue. */
const SEQ = {
  ink: ramp([PAPER, "#b9bec4", "#6c737b", "#2a2f35", "#0b0c0e"]),
  orange: ramp([PAPER, "#f6c3ad", "#ef8357", "#d3471b", "#7a2208"]),
  blue: ramp([PAPER, "#b7d0df", "#6b9dbd", "#2f6690", "#103552"]),
  teal: ramp([PAPER, "#b4dbd3", "#5fae9f", "#23786a", "#0b4038"]),
};
const DIVERGE = ramp(["#2b5d8a", "#8fb3cf", "#d9dcde", "#e8a183", "#a8391a"]);
const SEA = ramp(["#9fb9c8", "#6f93ab", "#3d6682"]);
const LAND = ramp(["#c9cfa4", "#a7b07a", "#9a8e63", "#8a7a64", "#b7ada3", "#f2f2ef"]);

/** Lambertian relief shading from the north-west, 0.55–1.15. */
function relief(h: Grid, n: number): Float32Array {
  const out = new Float32Array(n * n);
  const lx = -0.5;
  const lz = -0.5;
  const ly = 0.7;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = (h[y * n + Math.min(n - 1, x + 1)] - h[y * n + Math.max(0, x - 1)]) / (2 * CELL);
      const dz = (h[Math.min(n - 1, y + 1) * n + x] - h[Math.max(0, y - 1) * n + x]) / (2 * CELL);
      const len = Math.sqrt(dx * dx + 1 + dz * dz);
      const d = (-dx * lx + ly - dz * lz) / len;
      out[i] = 0.55 + 0.6 * Math.max(0, d);
    }
  }
  return out;
}

export type MapImage = { data: Uint8ClampedArray; n: number; legend: Legend };
export type Legend =
  | { kind: "scale"; from: string; to: string; colors: string[]; label: string }
  | { kind: "classes"; items: { name: string; color: string }[] };

function css(c: RGB) {
  return `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;
}

/** Renders map `id` of the world as of stage `stage`; null if that stage has not made it yet. */
export function renderMap(world: World, id: MapId, stage: number): MapImage | null {
  const h = heightAt(world, stage);
  if (!h) return null;
  const n = world.n;
  const shade = relief(stage === 0 ? scaled(h, 600) : h, n);
  const data = new Uint8ClampedArray(n * n * 4);
  const put = (i: number, c: RGB, s = shade[i]) => {
    data[4 * i] = c[0] * s;
    data[4 * i + 1] = c[1] * s;
    data[4 * i + 2] = c[2] * s;
    data[4 * i + 3] = 255;
  };
  const sea = (i: number) => stage >= 1 && h[i] <= 0;
  let legend: Legend;
  switch (id) {
    case "height": {
      let hi = 1;
      for (let i = 0; i < h.length; i++) hi = Math.max(hi, h[i]);
      for (let i = 0; i < h.length; i++) {
        if (stage === 0) put(i, SEQ.ink(0.15 + 0.7 * (h[i] * 0.5 + 0.5)));
        else put(i, h[i] <= 0 ? SEA(-h[i] / 320) : LAND(h[i] / hi));
      }
      legend =
        stage === 0
          ? { kind: "scale", from: "−1", to: "+1", colors: [0.15, 0.5, 0.85].map((t) => css(SEQ.ink(t))), label: "Fractal value" }
          : { kind: "scale", from: "0 m", to: `${Math.round(hi)} m`, colors: [0, 0.3, 0.6, 1].map((t) => css(LAND(t))), label: "Height above sea" };
      break;
    }
    case "slope": {
      const s = slopeMap(stage === 0 ? scaled(h, 600) : h, n, CELL);
      for (let i = 0; i < h.length; i++) put(i, sea(i) ? hex("#dfe4e7") : SEQ.orange(Math.atan(s[i]) / (Math.PI / 3)), 1);
      legend = { kind: "scale", from: "0°", to: "60°", colors: [0, 0.5, 1].map((t) => css(SEQ.orange(t))), label: "Slope" };
      break;
    }
    case "flow": {
      const f = world.water?.flow;
      if (!f) return null;
      const top = Math.log(n * n * 0.05);
      for (let i = 0; i < h.length; i++) put(i, sea(i) ? hex("#dfe4e7") : SEQ.blue(Math.log(f[i]) / top), sea(i) ? 1 : 0.85 + 0.15 * shade[i]);
      legend = { kind: "scale", from: "1 cell", to: "13,000+", colors: [0.1, 0.5, 1].map((t) => css(SEQ.blue(t))), label: "Drainage area (log)" };
      break;
    }
    case "eroded":
    case "deposited": {
      const src = id === "eroded" ? (stage >= 3 && world.thermal ? sum(world.erosion?.eroded, world.thermal.eroded) : world.erosion?.eroded) : stage >= 3 && world.thermal ? sum(world.erosion?.deposited, world.thermal.deposited) : world.erosion?.deposited;
      if (!src || stage < 2) return null;
      const scale = id === "eroded" ? SEQ.orange : SEQ.teal;
      for (let i = 0; i < h.length; i++) put(i, scale(Math.sqrt(src[i] / 40)), 0.8 + 0.2 * shade[i]);
      legend = { kind: "scale", from: "0 m", to: "40 m", colors: [0, 0.5, 1].map((t) => css(scale(t))), label: id === "eroded" ? "Material removed" : "Material laid down" };
      break;
    }
    case "moisture": {
      const m = world.water?.moisture;
      if (!m || stage < 4) return null;
      for (let i = 0; i < h.length; i++) put(i, sea(i) ? hex("#dfe4e7") : SEQ.teal(m[i]), sea(i) ? 1 : shade[i] * 0.4 + 0.6);
      legend = { kind: "scale", from: "dry", to: "wet", colors: [0, 0.5, 1].map((t) => css(SEQ.teal(t))), label: "Moisture" };
      break;
    }
    case "temperature": {
      const t = world.climate?.temperature;
      if (!t || stage < 5) return null;
      for (let i = 0; i < h.length; i++) put(i, sea(i) ? hex("#dfe4e7") : DIVERGE(0.5 + t[i] / 40), sea(i) ? 1 : shade[i] * 0.4 + 0.6);
      legend = { kind: "scale", from: "−20 °C", to: "+20 °C", colors: [0, 0.25, 0.5, 0.75, 1].map((v) => css(DIVERGE(v))), label: "Mean temperature" };
      break;
    }
    case "biome": {
      const b = world.climate?.biome;
      if (!b || stage < 5) return null;
      const cols = BIOMES.map((x) => hex(x.color));
      for (let i = 0; i < h.length; i++) put(i, cols[b[i]], 0.7 + 0.3 * shade[i]);
      const present = new Set(b);
      legend = { kind: "classes", items: BIOMES.filter((_, k) => present.has(k)).map((x) => ({ name: x.name, color: x.color })) };
      break;
    }
  }
  return { data, n, legend };
}

function scaled(h: Grid, k: number): Grid {
  const out = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) out[i] = h[i] * k;
  return out;
}

function sum(a: Grid | undefined, b: Grid): Grid | undefined {
  if (!a) return undefined;
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] + b[i];
  return out;
}

/** One octave layer of stage 1 as a small grey image (for the octave strip). */
export function renderOctave(layer: Grid, n: number, step: number, amplitude: number): Uint8ClampedArray {
  const m = Math.floor(n / step);
  const data = new Uint8ClampedArray(m * m * 4);
  for (let y = 0; y < m; y++) {
    for (let x = 0; x < m; x++) {
      const v = layer[y * step * n + x * step] / amplitude;
      const c = SEQ.ink(0.5 + 0.45 * Math.max(-1, Math.min(1, v)));
      const i = y * m + x;
      data[4 * i] = c[0];
      data[4 * i + 1] = c[1];
      data[4 * i + 2] = c[2];
      data[4 * i + 3] = 255;
    }
  }
  return data;
}

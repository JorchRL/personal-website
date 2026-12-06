// Every texture and sprite, generated at start-up from seeded noise into the
// indexed palette: 64 × 64 palette indices each, no image files. The names
// here are the materials a level can use; the schema (level.ts) reads them.

import { CLEAR, SIGNAL, SLATE, STONE, TIMBER } from "./palette";

export const SIZE = 64;
const N = SIZE * SIZE;

export const WALLS = ["brick", "stone", "panel", "plank", "glyph"] as const;
export const DOORS = ["oak", "gate"] as const;
export const FLOORS = ["flag", "tile", "grate", "boards"] as const;
export const CEILINGS = ["plaster", "beams", "rock", "sky"] as const;
/** Things a level can place: decor (solid or not) and pickups. */
export const THINGS = {
  lamp: { solid: 0.18, scale: 1, z: 0, pickup: false },
  pillar: { solid: 0.3, scale: 1, z: 0, pickup: false },
  urn: { solid: 0.24, scale: 0.55, z: 0, pickup: false },
  gem: { solid: 0, scale: 0.36, z: 0.22, pickup: true },
  key: { solid: 0, scale: 0.34, z: 0.22, pickup: true },
} as const;
export type ThingType = keyof typeof THINGS;
export const THING_TYPES = Object.keys(THINGS) as ThingType[];

/** Square textures in atlas order: walls, doors, the door jamb, floors, ceilings (the sky is separate). */
export const SURFACES = [...WALLS, ...DOORS, "jamb", ...FLOORS, "plaster", "beams", "rock"] as const;
export type Surface = (typeof SURFACES)[number];
export const surfaceIndex = (name: Surface) => SURFACES.indexOf(name);

/** The sky: a 256 × 64 strip that wraps around the horizon twice. */
export const SKY_W = 256;
export const SKY_H = 64;

// ---- noise ----

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise that tiles with period `p` cells. */
function noise(x: number, y: number, p: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const m = (v: number) => ((v % p) + p) % p;
  const a = hash(m(xi), m(yi), seed);
  const b = hash(m(xi + 1), m(yi), seed);
  const c = hash(m(xi), m(yi + 1), seed);
  const d = hash(m(xi + 1), m(yi + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Fractal noise over a 64-texel tile, `cells` lattice cells across at the lowest octave. */
function fbm(x: number, y: number, cells: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const p = cells << o;
    sum += amp * noise((x / SIZE) * p, (y / SIZE) * p, p, seed + o * 31);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** A shade within a ramp, clamped to its 16 entries. */
const shade = (ramp: number, v: number) => ramp + clamp(Math.round(v), 0, 15);

function texture(fn: (x: number, y: number) => number): Uint8Array {
  const t = new Uint8Array(N);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) t[y * SIZE + x] = fn(x, y);
  return t;
}

// ---- walls ----

function brick() {
  return texture((x, y) => {
    const course = y >> 3;
    const bx = (x + (course & 1 ? 8 : 0)) & 63;
    const id = (bx >> 4) + course * 4;
    const n = fbm(x, y, 8, 3) - 0.5;
    if ((y & 7) === 0 || (bx & 15) === 0) return shade(STONE, 4 + n * 3);
    const base = 6 + hash(id, 1, 7) * 2.5;
    const edge = (y & 7) === 1 || (bx & 15) === 1 ? 1.5 : (y & 7) === 7 || (bx & 15) === 15 ? -1.5 : 0;
    return shade(TIMBER, base + edge + n * 4);
  });
}

/** Stone blocks: three courses, each with its own joint offset. */
function blocks(seed: number) {
  const courses = [0, 21, 43, 64];
  return (x: number, y: number) => {
    const c = y < 21 ? 0 : y < 43 ? 1 : 2;
    const top = courses[c];
    const bottom = courses[c + 1];
    const off = Math.floor(hash(c, 0, seed) * 32);
    const bx = (x + off) & 63;
    const block = (bx >> 5) + c * 2;
    const n = fbm(x, y, 4, seed + 1, 4) - 0.5;
    if (y === top || (bx & 31) === 0) return shade(STONE, 2 + n * 2);
    let v = 6.5 + hash(block, 2, seed) * 2 + n * 5;
    if (y === top + 1 || (bx & 31) === 1) v += 2;
    if (y === bottom - 1 || (bx & 31) === 31) v -= 2;
    return shade(STONE, v);
  };
}

function stone() {
  return texture(blocks(11));
}

function panel() {
  return texture((x, y) => {
    const px = x & 31;
    const py = y & 31;
    if (px === 0 || py === 0) return shade(SLATE, 2);
    if (px === 1 || py === 1) return shade(SLATE, 11);
    if (px === 31 || py === 31) return shade(SLATE, 4);
    const rx = px === 5 || px === 26;
    const ry = py === 5 || py === 26;
    if (rx && ry) return shade(SLATE, 13);
    if ((px === 6 || px === 27) && (py === 6 || py === 27)) return shade(SLATE, 3);
    const streak = noise(x * 0.9, y / 16, 64, 5) - 0.5;
    return shade(SLATE, 7 + streak * 2.5 + (fbm(x, y, 8, 6) - 0.5) * 2);
  });
}

function planks(vertical: boolean, seed: number) {
  return (x: number, y: number) => {
    const across = vertical ? x : y;
    const along = vertical ? y : x;
    const board = across >> 4;
    if ((across & 15) === 0) return shade(TIMBER, 2);
    // Board ends, staggered.
    const end = Math.floor(hash(board, 3, seed) * 64);
    if (!vertical && (along & 63) === end) return shade(TIMBER, 3);
    const grain = noise(across / 3 + board * 7, along / 18, 64, seed) - 0.5;
    const knot = hash(board, 9, seed) > 0.5 ? Math.hypot((across & 15) - 8, ((along - end * 0.7) & 63) - 30) : 99;
    let v = 7 + hash(board, 4, seed) * 2 + grain * 5;
    if (knot < 3) v -= 3 - knot;
    if ((across & 15) === 1) v += 1.5;
    return shade(TIMBER, v);
  };
}

function plank() {
  return texture(planks(true, 21));
}

/** A stone wall with an engraved emblem: a diamond, a ring, a dot. The groove is lit. */
function glyph() {
  const base = blocks(41);
  return texture((x, y) => {
    const dx = x - 31.5;
    const dy = y - 31.5;
    const d = Math.abs(dx) + Math.abs(dy);
    const r = Math.hypot(dx, dy);
    if (d > 19 && d < 21.5) return shade(SIGNAL, 9);
    if (d >= 21.5 && d < 23 && dx + dy > 0) return shade(STONE, 3);
    if (r > 8 && r < 10) return shade(SIGNAL, 11);
    if (r < 3) return shade(SIGNAL, 14);
    return base(x, y);
  });
}

// ---- doors ----

function oak() {
  const wood = planks(true, 33);
  return texture((x, y) => {
    const band = (y >= 10 && y <= 14) || (y >= 49 && y <= 53);
    if (band) {
      if ((x & 7) === 4 && (y === 12 || y === 51)) return shade(SLATE, 12);
      return shade(SLATE, y === 10 || y === 49 ? 8 : 5);
    }
    const ring = Math.hypot(x - 50, y - 33);
    if (ring > 2.5 && ring < 4.2) return shade(SLATE, ring < 3.3 ? 11 : 4);
    return wood(x, y);
  });
}

/** The locked gate: slate with a band of signal chevrons. */
function gate() {
  return texture((x, y) => {
    if (x < 3 || x > 60 || y < 3 || y > 60) return shade(SLATE, x < 2 || y < 2 ? 11 : 4);
    if (y >= 26 && y <= 37) {
      if (y === 26 || y === 37) return shade(STONE, 2);
      return ((x + Math.abs(y - 31.5) * 1.6) & 15) < 8 ? shade(SIGNAL, 10) : shade(STONE, 2);
    }
    if ((x & 15) === 8) return shade(SLATE, 3);
    if ((x & 15) === 9) return shade(SLATE, 10);
    return shade(SLATE, 6 + (fbm(x, y, 8, 51) - 0.5) * 3);
  });
}

function jamb() {
  return texture((x, y) => shade(SLATE, (x & 15) < 2 ? 3 : 6 + (noise(x / 4, y / 4, 16, 61) - 0.5) * 3));
}

// ---- floors ----

/** Flagstones: a Voronoi pattern over ten seeds, tiled. */
function flag() {
  const seeds = Array.from({ length: 10 }, (_, i) => [hash(i, 1, 71) * 64, hash(i, 2, 71) * 64]);
  return texture((x, y) => {
    let d1 = 1e9;
    let d2 = 1e9;
    let id = 0;
    for (let i = 0; i < seeds.length; i++) {
      for (let oy = -64; oy <= 64; oy += 64) {
        for (let ox = -64; ox <= 64; ox += 64) {
          const d = Math.hypot(x - seeds[i][0] - ox, y - seeds[i][1] - oy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            id = i;
          } else if (d < d2) d2 = d;
        }
      }
    }
    const n = fbm(x, y, 8, 72) - 0.5;
    if (d2 - d1 < 1.6) return shade(STONE, 2 + n * 2);
    return shade(STONE, 5.5 + hash(id, 3, 71) * 2.5 + n * 3.5);
  });
}

function tile() {
  return texture((x, y) => {
    if ((x & 15) === 0 || (y & 15) === 0) return shade(STONE, 4);
    const dark = ((x >> 4) + (y >> 4)) & 1;
    const n = (fbm(x, y, 16, 81) - 0.5) * 2;
    return dark ? shade(SLATE, 5 + n) : shade(STONE, 10 + n);
  });
}

function grate() {
  return texture((x, y) => {
    const gx = x & 7;
    const gy = y & 7;
    if (gx === 0 || gy === 0) return shade(SLATE, 9);
    if (gx === 1 || gy === 1) return shade(SLATE, 6);
    return shade(STONE, 1 + (fbm(x, y, 4, 91) - 0.5) * 2);
  });
}

function boards() {
  return texture(planks(false, 101));
}

// ---- ceilings ----

function plaster() {
  return texture((x, y) => shade(STONE, 10.5 + (fbm(x, y, 4, 111, 4) - 0.5) * 3.5));
}

function beams() {
  return texture((x, y) => {
    const bx = x & 31;
    if (bx < 12) {
      if (bx === 0 || bx === 11) return shade(TIMBER, 2);
      return shade(TIMBER, 5 + (noise(bx / 3, y / 16, 64, 121) - 0.5) * 4 + (bx === 1 ? 2 : 0));
    }
    return shade(STONE, 9.5 + (fbm(x, y, 4, 122) - 0.5) * 2);
  });
}

function rock() {
  return texture((x, y) => shade(STONE, 1.5 + fbm(x, y, 4, 131, 4) * 6));
}

/** The sky: paper-pale at the zenith to the accent at the horizon, with a ridge of hills. */
function sky(): Uint8Array {
  const t = new Uint8Array(SKY_W * SKY_H);
  for (let x = 0; x < SKY_W; x++) {
    const ridge = 46 + (noise(x / 32, 0, 8, 141) - 0.5) * 16 + (noise(x / 8, 0, 32, 142) - 0.5) * 5;
    for (let y = 0; y < SKY_H; y++) {
      let v: number;
      if (y > ridge) v = shade(SLATE, 2 + (y - ridge) * 0.08);
      else {
        const t2 = y / ridge;
        v = t2 < 0.55 ? shade(SLATE, 12 - t2 * 4) : shade(SIGNAL, 15 - (t2 - 0.55) * 9);
      }
      t[y * SKY_W + x] = v;
    }
  }
  return t;
}

// ---- sprites ----

function sprite(fn: (x: number, y: number) => number): Uint8Array {
  return texture(fn);
}

function lamp() {
  return sprite((x, y) => {
    const cx = x - 31.5;
    if (y >= 59 && Math.abs(cx) < 9) return shade(SLATE, y === 59 ? 9 : 4);
    if (y >= 28 && y < 59 && Math.abs(cx) < 2) return shade(SLATE, cx < 0 ? 9 : 5);
    if (y >= 21 && y < 28) {
      const w = 4 + (y - 21) * -0.4 + 7;
      if (Math.abs(cx) < w) return shade(SLATE, y === 21 ? 10 : 6 - Math.abs(cx) * 0.2);
    }
    if (y >= 4 && y < 21) {
      // A teardrop flame.
      const t = (y - 4) / 17;
      const w = 7.5 * Math.sin(Math.PI * Math.pow(t, 0.8)) + (noise(y / 3, 0, 8, 151) - 0.5) * 2;
      const a = Math.abs(cx) / Math.max(w, 0.1);
      if (a < 1) return shade(SIGNAL, a < 0.35 && t > 0.4 ? 15 : a < 0.7 ? 13 : 11);
    }
    return CLEAR;
  });
}

function pillar() {
  return sprite((x, y) => {
    const cx = x - 31.5;
    const capital = y < 7 || y >= 57;
    const half = capital ? 16 : 11;
    if (Math.abs(cx) >= half) return CLEAR;
    const lit = Math.cos((cx / half) * 1.3 - 0.35);
    let v = 3 + lit * 9;
    if (capital && (y === 0 || y === 57)) v += 2;
    if (capital && (y === 6 || y === 63)) v -= 3;
    if (!capital && (Math.round(cx) & 3) === 0) v -= 1.5;
    return shade(STONE, v + (fbm(x, y, 8, 161) - 0.5) * 2);
  });
}

function urn() {
  return sprite((x, y) => {
    const cx = x - 31.5;
    let half = 0;
    if (y >= 20 && y < 23) half = 9;
    else if (y >= 23 && y < 30) half = 5;
    else if (y >= 30) half = 15 * Math.sqrt(Math.max(0, 1 - ((y - 47) / 17) ** 2));
    if (Math.abs(cx) >= half) return CLEAR;
    if (y >= 40 && y <= 42) return shade(SIGNAL, 7);
    const lit = Math.cos((cx / Math.max(half, 1)) * 1.3 - 0.4);
    return shade(TIMBER, 3 + lit * 8 + (y < 23 ? 2 : 0));
  });
}

function gem() {
  return sprite((x, y) => {
    const dx = x - 31.5;
    const dy = y - 31.5;
    const d = Math.abs(dx) / 20 + Math.abs(dy) / 30;
    if (d > 1) return CLEAR;
    if (d > 0.9) return shade(SIGNAL, 6);
    const upper = dy < 0;
    const left = dx < 0;
    return shade(SIGNAL, upper ? (left ? 15 : 12) : left ? 10 : 7);
  });
}

function key() {
  return sprite((x, y) => {
    const ring = Math.hypot(x - 19, y - 32);
    if (ring > 6 && ring < 11) return shade(SIGNAL, y < 31 ? 14 : 10);
    if (x >= 28 && x <= 54 && y >= 30 && y <= 35) return shade(SIGNAL, y < 32 ? 14 : 9);
    if (((x >= 44 && x <= 47) || (x >= 50 && x <= 54)) && y > 35 && y <= 42) return shade(SIGNAL, 9);
    return CLEAR;
  });
}

const SURFACE_MAKERS: Record<Surface, () => Uint8Array> = {
  brick,
  stone,
  panel,
  plank,
  glyph,
  oak,
  gate,
  jamb,
  flag,
  tile,
  grate,
  boards,
  plaster,
  beams,
  rock,
};
const SPRITE_MAKERS: Record<ThingType, () => Uint8Array> = { lamp, pillar, urn, gem, key };

export type Assets = {
  /** Every surface, 4096 indices each, in SURFACES order. */
  surfaces: Uint8Array;
  /** Each surface's most common index: its colour with textures off. */
  flat: Uint8Array;
  /** Every sprite, 4096 indices each, in THING_TYPES order. */
  sprites: Uint8Array;
  sky: Uint8Array;
};

/** Generates every texture. Deterministic: the same bytes on every run. */
export function makeAssets(): Assets {
  const surfaces = new Uint8Array(SURFACES.length * N);
  const flat = new Uint8Array(SURFACES.length + 1);
  SURFACES.forEach((name, i) => {
    const t = SURFACE_MAKERS[name]();
    surfaces.set(t, i * N);
    const counts = new Uint32Array(256);
    for (const v of t) counts[v]++;
    flat[i] = counts.indexOf(Math.max(...counts));
  });
  // The sky's flat colour.
  flat[SURFACES.length] = SLATE + 10;
  const sprites = new Uint8Array(THING_TYPES.length * N);
  THING_TYPES.forEach((name, i) => sprites.set(SPRITE_MAKERS[name](), i * N));
  return { surfaces, flat, sprites, sky: sky() };
}

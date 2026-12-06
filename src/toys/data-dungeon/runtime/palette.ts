// The indexed palette: 64 colours in four ramps of 16, dark to light, and the
// light table that shades them. Every texel in the world is a palette index;
// shading a texel is one lookup, light level × index → packed RGBA, the way
// software renderers of the early 1990s did it.
//
//   0–15  stone   cold greys, from ink to the site's paper
//  16–31  slate   blue-greys
//  32–47  timber  desaturated browns
//  48–63  signal  rust to the site's accent orange, then pale
//
// Index 255 in a sprite is transparent.

export const STONE = 0;
export const SLATE = 16;
export const TIMBER = 32;
export const SIGNAL = 48;
export const CLEAR = 255;

/** Indices from here up are full-bright: no light level darkens them. */
export const GLOW = SIGNAL + 11;

/** Light levels in the table: 0 is black ink, LEVELS − 1 is full light. */
export const LEVELS = 32;

type RGB = [number, number, number];

const hex = (h: string): RGB => [0, 2, 4].map((i) => parseInt(h.slice(1 + i, 3 + i), 16)) as RGB;

/** A ramp through a few stops, sampled at 16 evenly spaced points. */
function ramp(stops: string[]): RGB[] {
  const cs = stops.map(hex);
  return Array.from({ length: 16 }, (_, i) => {
    const t = (i / 15) * (cs.length - 1);
    const k = Math.min(cs.length - 2, Math.floor(t));
    const f = t - k;
    return cs[k].map((v, j) => Math.round(v + (cs[k + 1][j] - v) * f)) as RGB;
  });
}

export const PALETTE: RGB[] = [
  ...ramp(["#121417", "#3b4047", "#7d848c", "#eef1f2"]),
  ...ramp(["#0f151c", "#2c3b4a", "#62798d", "#c4d2dc"]),
  ...ramp(["#170f0a", "#4a3523", "#8c6d4c", "#e0cfb2"]),
  ...ramp(["#260a03", "#8a2208", "#ff3f0f", "#ffd9c7"]),
];

/** What light fades into: the site's ink, a shade bluer. */
export const DARK: RGB = hex("#07090c");

const pack = ([r, g, b]: RGB) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;

/**
 * The light table: LEVELS rows of 64 packed colours (little-endian RGBA, as
 * a Uint32Array over ImageData reads them). Row l mixes each colour toward
 * DARK by l / (LEVELS − 1), with a slight curve so the dark end stays dark.
 */
export function lightTable(): Uint32Array {
  const table = new Uint32Array(LEVELS * 64);
  for (let l = 0; l < LEVELS; l++) {
    const t = Math.pow(l / (LEVELS - 1), 1.1);
    for (let i = 0; i < 64; i++) {
      const c = PALETTE[i];
      // The brightest signal colours glow: flames, gems, the lit grooves.
      const k = i >= GLOW ? 1 : t;
      table[l * 64 + i] = pack(c.map((v, j) => Math.round(DARK[j] + (v - DARK[j]) * k)) as RGB);
    }
  }
  return table;
}

/** The colour of a palette index at full light, as CSS. */
export function css(index: number): string {
  const [r, g, b] = PALETTE[index];
  return `rgb(${r} ${g} ${b})`;
}

// Seeds and random numbers. A world is made from one seed string: it is
// hashed to 32 bits, and every stage draws its random numbers from its own
// stream (the seed mixed with the stage's name), so changing one stage's
// settings never changes another stage's dice. Only integer arithmetic, so
// every JavaScript engine gives the same numbers.

/** FNV-1a: a 32-bit hash of a string (the seed box's text). */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mixes a seed with a salt (a stage's name) into an independent seed. */
export function subSeed(seed: number, salt: string): number {
  return mix32(seed ^ hashString(salt));
}

/** A 32-bit finaliser (from MurmurHash3): every input bit flips about half the output bits. */
export function mix32(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** A small, fast generator (mulberry32): uniform floats in [0, 1). */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  /** The next 32-bit integer. */
  u32(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  /** A float in [0, 1). */
  next(): number {
    return this.u32() / 4294967296;
  }
  /** A float in [a, b). */
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  /** An integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}

const SYLLABLES = ["ka", "lo", "ve", "ri", "mun", "dra", "sel", "ta", "gor", "en", "vi", "ash", "bel", "or", "ny", "th", "ul", "fen"];

/** A pronounceable seed for the New world button. */
export function randomSeedName(rng: Rng): string {
  let name = "";
  const parts = 2 + rng.int(2);
  for (let i = 0; i < parts; i++) name += SYLLABLES[rng.int(SYLLABLES.length)];
  return name;
}

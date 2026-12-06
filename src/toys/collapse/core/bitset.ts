// Sets of tiles as bits. A cell's domain (the tiles it may still become) is a
// run of 32-bit words inside one big Uint32Array, `words` words per cell, so the
// whole wave is a single flat array that copies and compares cheaply.

/** How many 32-bit words hold `n` bits. */
export const wordsFor = (n: number) => Math.max(1, Math.ceil(n / 32));

export function popcount32(x: number): number {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24) & 0xff;
}

/** Number of bits set in a[off .. off+words). */
export function count(a: Uint32Array, off: number, words: number): number {
  let n = 0;
  for (let w = 0; w < words; w++) n += popcount32(a[off + w]);
  return n;
}

export function has(a: Uint32Array, off: number, bit: number): boolean {
  return (a[off + (bit >>> 5)] & (1 << (bit & 31))) !== 0;
}

export function set(a: Uint32Array, off: number, bit: number) {
  a[off + (bit >>> 5)] |= 1 << (bit & 31);
}

export function clear(a: Uint32Array, off: number, bit: number) {
  a[off + (bit >>> 5)] &= ~(1 << (bit & 31));
}

/** The lowest set bit, or -1. */
export function first(a: Uint32Array, off: number, words: number): number {
  for (let w = 0; w < words; w++) {
    const v = a[off + w];
    if (v) return w * 32 + (31 - Math.clz32(v & -v));
  }
  return -1;
}

/** Calls fn for every set bit, in ascending order. */
export function forEach(a: Uint32Array, off: number, words: number, fn: (bit: number) => void) {
  for (let w = 0; w < words; w++) {
    let v = a[off + w];
    while (v) {
      const low = v & -v;
      fn(w * 32 + (31 - Math.clz32(low)));
      v ^= low;
    }
  }
}

/** The set bits as a list. */
export function bits(a: Uint32Array, off: number, words: number): number[] {
  const out: number[] = [];
  forEach(a, off, words, (b) => out.push(b));
  return out;
}

export function equal(a: Uint32Array, ao: number, b: Uint32Array, bo: number, words: number): boolean {
  for (let w = 0; w < words; w++) if (a[ao + w] !== b[bo + w]) return false;
  return true;
}

export function isEmpty(a: Uint32Array, off: number, words: number): boolean {
  for (let w = 0; w < words; w++) if (a[off + w]) return false;
  return true;
}

/** True when every bit of a is also in b. */
export function subset(a: Uint32Array, ao: number, b: Uint32Array, bo: number, words: number): boolean {
  for (let w = 0; w < words; w++) if ((a[ao + w] & ~b[bo + w]) !== 0) return false;
  return true;
}

/** True when a and b share a bit. */
export function intersects(a: Uint32Array, ao: number, b: Uint32Array, bo: number, words: number): boolean {
  for (let w = 0; w < words; w++) if ((a[ao + w] & b[bo + w]) !== 0) return true;
  return false;
}

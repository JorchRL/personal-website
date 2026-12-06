// A seeded random source, for anything that must run the same way twice: the netcode
// lab's network (NL1), and later the walker's gait, the terrain and the tiles.
// Math.random cannot be seeded, so a run that used it could never be replayed.

/**
 * mulberry32: 32 bits of state, one add and a few multiply-xorshifts a number. Fast,
 * and good enough for simulation; not for cryptography, and its period is only 2³².
 * Returns a function that gives the next number in [0, 1) at each call.
 */
export function mulberry32(seed: number): () => number {
  // the state is an unsigned 32-bit integer; >>> 0 keeps it one
  let a = seed >>> 0;
  return () => {
    // step the state by an odd constant: every one of the 2³² states is visited once
    a = (a + 0x6d2b79f5) >>> 0;
    // then scramble a copy of it, so neighbouring states give unrelated outputs
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    // 32 bits over 2³²: a number in [0, 1)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seeded generator's type, for code that is handed one (the walker's steering). */
export type Rng = ReturnType<typeof mulberry32>;

// Seeded randomness: a small PRNG (mulberry32) for the terrain's rocks and the
// creature's wandering, and 2D gradient noise built on a seeded permutation
// table for the ground's shape. The same seed gives the same moor and the same
// walk: nothing reads Math.random or the clock. (Math.sin and friends may round
// differently between JavaScript engines, so "the same" is per engine.)

/** A seeded generator of floats in [0, 1). */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rng = ReturnType<typeof mulberry32>;

/** 2D gradient (Perlin-style) noise in about [−1, 1], from a seeded permutation of 256. */
export function gradientNoise(seed: number) {
  const rng = mulberry32(seed);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  // Eight unit gradients around the circle.
  const gx = [1, -1, 0, 0, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2];
  const gy = [0, 0, 1, -1, Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, -Math.SQRT1_2];
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (ix: number, iy: number, dx: number, dy: number) => {
    const h = perm[(perm[ix & 255] + iy) & 511] & 7;
    return gx[h] * dx + gy[h] * dy;
  };
  return (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fade(fx);
    const v = fade(fy);
    const a = grad(ix, iy, fx, fy);
    const b = grad(ix + 1, iy, fx - 1, fy);
    const c = grad(ix, iy + 1, fx, fy - 1);
    const d = grad(ix + 1, iy + 1, fx - 1, fy - 1);
    const ab = a + (b - a) * u;
    const cd = c + (d - c) * u;
    return (ab + (cd - ab) * v) * 1.41;
  };
}

/** Fractal sum of octaves of a noise, each at twice the frequency and `gain` the amplitude. */
export function fbm(noise: (x: number, y: number) => number, x: number, y: number, octaves: number, gain = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    // A rotation between octaves hides the grid's axes.
    const rx = x * f * 0.8 - y * f * 0.6;
    const ry = x * f * 0.6 + y * f * 0.8;
    sum += amp * noise(rx + i * 17.3, ry - i * 9.1);
    norm += amp;
    amp *= gain;
    f *= 2.03;
  }
  return sum / norm;
}

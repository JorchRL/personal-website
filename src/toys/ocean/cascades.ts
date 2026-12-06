// The cascades: the same spectrum cut into three bands of wave number, each
// simulated on its own square patch. A big patch carries the long swells, a
// small one the ripples near the camera; their sizes share no common factor,
// so the tiling of one is broken up by the others. Each band starts six
// waves per patch into the next patch's range, so no wave is counted twice
// and each patch carries at least ~6 texels per wavelength at its short end.

import type { Band } from "./spectrum";

/** Patch sizes, metres. */
export const PATCH_SIZES = [997, 151, 23] as const;

/** Where one band ends and the next begins: six wavelengths across the smaller patch. */
const OVERLAP_WAVES = 6;

export function bands(sizes: readonly number[] = PATCH_SIZES): Band[] {
  return sizes.map((L, i) => ({
    L,
    kLow: i === 0 ? 0 : ((2 * Math.PI) / L) * OVERLAP_WAVES,
    kHigh: i === sizes.length - 1 ? Infinity : ((2 * Math.PI) / sizes[i + 1]) * OVERLAP_WAVES,
  }));
}

/** The highest wave number an n-texel patch of size L represents (its Nyquist limit). */
export function nyquist(n: number, L: number): number {
  return (Math.PI * n) / L;
}

/** The FFT sizes on offer. */
export const FFT_SIZES = [128, 256, 512] as const;
export type FftSize = (typeof FFT_SIZES)[number];

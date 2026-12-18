// Copied from the toys project (src/toys/paint-with-waves/targets.ts) by its tools/sync-site.mjs: change it there.
// A target: a circle on the plate where a level asks the water to swing hard
// (loud) or hardly at all (calm). Its measure is the swing of the water in it,
// √(2 × the mean of the energy over its cells), as a share of the height the
// sources drive the water to. The GPU measures it every frame (meter.ts,
// targets.wgsl); this is the twin it is checked against, and what the levels'
// tests run.

/** At most this many targets in a level: the meter's uniform holds four. */
export const MAX_TARGETS = 4;

export interface Target {
  /** The centre, in plate coordinates (0 to 1 each way). */
  at: [number, number];
  /** The radius, as a share of the plate's width. */
  radius: number;
  kind: "loud" | "calm";
  /** Loud: the swing must reach this share of the drive. Calm: stay at or under it. */
  share: number;
}

/** A target on a grid: centre and radius in cells. */
export interface CellTarget {
  x: number;
  y: number;
  r: number;
}

export function targetCells(
  target: Target,
  width: number,
  height: number,
): CellTarget {
  return {
    x: target.at[0] * width,
    y: target.at[1] * height,
    r: target.radius * width,
  };
}

/** The mean energy over the cells whose centres lie in the circle (0 if none). */
export function meanEnergy(
  energy: Float32Array,
  width: number,
  height: number,
  t: CellTarget,
): number {
  const x0 = Math.max(0, Math.floor(t.x - t.r));
  const x1 = Math.min(width - 1, Math.ceil(t.x + t.r));
  const y0 = Math.max(0, Math.floor(t.y - t.r));
  const y1 = Math.min(height - 1, Math.ceil(t.y + t.r));
  let sum = 0;
  let count = 0;
  for (let y = y0; y <= y1; y += 1)
    for (let x = x0; x <= x1; x += 1) {
      const dx = x + 0.5 - t.x;
      const dy = y + 0.5 - t.y;
      if (dx * dx + dy * dy > t.r * t.r) continue;
      sum += energy[y * width + x]!;
      count += 1;
    }
  return count > 0 ? sum / count : 0;
}

/** The swing a mean energy stands for, as a share of the drive's height. */
export function swingShare(mean: number, amplitude: number): number {
  return Math.sqrt(2 * Math.max(0, mean)) / amplitude;
}

/** Whether a target's condition holds at this swing. */
export function holds(target: Target, share: number): boolean {
  return target.kind === "loud" ? share >= target.share : share <= target.share;
}

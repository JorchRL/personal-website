// How much the toy asks of the device. Three levels set the FFT size, the
// projected grid's resolution and the starting render scale; "auto" picks
// one from the GPU's name and the screen (a phone, a known weak GPU, or
// software rendering get the lower levels). A governor then moves the
// render scale toward a GPU budget, as meter.ts's does: down by the square
// root of budget over time when over it (cost goes with pixels), up 6% when
// well under; without a GPU timer it can trust, by the frame interval.

import type { FftSize } from "./cascades";

export type Quality = "low" | "medium" | "high";
export type QualitySetting = Quality | "auto";

export type Level = {
  fft: FftSize;
  /** Grid columns × rows of the projected grid. */
  grid: [number, number];
  /** Starting render scale, of the canvas's CSS pixels × its pixel ratio (capped at 2). */
  scale: number;
  /** Most pixels rendered, whatever the screen. */
  maxPixels: number;
};

export const LEVELS: Record<Quality, Level> = {
  low: { fft: 128, grid: [128, 168], scale: 0.55, maxPixels: 650_000 },
  medium: { fft: 256, grid: [200, 256], scale: 0.75, maxPixels: 1_300_000 },
  high: { fft: 256, grid: [320, 380], scale: 0.9, maxPixels: 2_700_000 },
};

const WEAK_GPU = /mali-[gt][0-9]{1,2}\b|adreno \(tm\) [3-5]\d\d|powervr|intel\(r\) (hd|uhd) graphics [0-9]{3}\b|swiftshader|llvmpipe|software|microsoft basic/i;

export function detectQuality(gpu: string, phone: boolean): Quality {
  if (WEAK_GPU.test(gpu)) return "low";
  if (phone) return "medium";
  return "high";
}

export class ScaleGovernor {
  private frames = 0;
  private coolDown = 0;
  private patience = 2;
  constructor(
    public scale: number,
    private min: number,
    private max: number,
    private budgetMs: number,
  ) {}

  reset(scale: number, max: number) {
    this.scale = scale;
    this.max = max;
  }

  /** Every 20 frames; true when the scale changed. */
  update(gpuMs: number | null, frameMs: number | null): boolean {
    if (++this.frames < 20) return false;
    this.frames = 0;
    const before = this.scale;
    if (gpuMs !== null) {
      const ratio = this.budgetMs / Math.max(gpuMs, 0.05);
      if (ratio < 0.87) this.scale *= Math.max(0.7, Math.sqrt(ratio));
      else if (ratio > 1.6) this.scale *= 1.06;
    } else if (frameMs !== null) {
      // By the frame interval alone it cannot see headroom, only its absence:
      // it steps down when the median frame runs past 19.5 ms, and back up slowly,
      // waiting longer after each step up that did not hold.
      if (frameMs > 19.5) {
        this.scale *= 0.88;
        this.patience = Math.min(12, this.patience * 2);
        this.coolDown = this.patience;
      } else if (frameMs < 17.4) {
        if (this.coolDown > 0) this.coolDown--;
        else this.scale *= 1.03;
      }
    }
    this.scale = Math.min(this.max, Math.max(this.min, this.scale));
    return Math.abs(this.scale - before) > 0.005;
  }
}

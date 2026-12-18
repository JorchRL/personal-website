// Copied from the toys project (src/toys/paint-with-waves/scenes.ts) by its tools/sync-site.mjs: change it there.
// The presets: the four starting designs. Each paints its walls and lens into
// the medium (medium.ts) in cells, y down, and gives its starting sources in
// plate coordinates for the design (document.ts) to keep.
import type { PlacedSource } from "./document";

export type SceneName = "slit" | "lens" | "array" | "open";

export const SCENES: { name: SceneName; label: string }[] = [
  { name: "slit", label: "Double slit" },
  { name: "lens", label: "Lens" },
  { name: "array", label: "Phased array" },
  { name: "open", label: "Open tank" },
];

export const WAVELENGTH = 20; // cells

export interface Scene {
  /** Paints the medium: black a wall, white open water, grey slower water. */
  paint(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  /** How strongly the print inks a height while sources drive the water. */
  gain: number;
}

/** A preset's sources at its start, in plate coordinates (0 to 1). */
export interface PresetSources {
  sources: PlacedSource[];
  /** The delays sweep a beam back and forth, as the phased array's. */
  sweep: boolean;
}

/** What the preset paints for a grid of this size, and how it prints. */
export function makeScene(
  name: SceneName,
  width: number,
  height: number,
  glass = 0.6,
): Scene {
  const middle = height / 2;
  switch (name) {
    case "slit":
      return {
        paint(ctx) {
          const x = Math.round(width * 0.3);
          const apart = Math.round(Math.min(height * 0.3, 96));
          const gap = 7;
          ctx.fillStyle = "#000";
          ctx.fillRect(x - 2, 0, 4, height);
          ctx.fillStyle = "#fff";
          ctx.fillRect(x - 3, middle - apart / 2 - gap / 2, 6, gap);
          ctx.fillRect(x - 3, middle + apart / 2 - gap / 2, 6, gap);
        },
        gain: 2.5,
      };
    case "lens": {
      // A lens of slower water, shaped as the meeting of two circles of radius
      // R. A thin lens of that shape focuses at f with 1/f = (n − 1) · 2/R,
      // the lens maker's formula. Its shape is made for glass of speed 0.6
      // (n = 1/0.6); the glass knob changes n, so the focus moves.
      const left = Math.round(width * 0.3);
      const focus = width * 0.36;
      const n = 1 / 0.6;
      const R = focus * 2 * (n - 1);
      const half = Math.min(height * 0.38, R * 0.62); // half its height
      const bulge = R - Math.sqrt(R * R - half * half);
      return {
        paint(ctx) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(left + R - bulge, middle, R, 0, Math.PI * 2);
          ctx.clip();
          const grey = Math.round(glass * 255); // the speed, as a grey
          ctx.fillStyle = `rgb(${grey},${grey},${grey})`;
          ctx.beginPath();
          ctx.arc(left - R + bulge, middle, R, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
        gain: 1.6,
      };
    }
    case "array":
      return { paint() {}, gain: 1.4 };
    case "open":
      return { paint() {}, gain: 2.5 };
  }
}

/** The preset's sources for a grid of this size, as plate coordinates. */
export function presetSources(
  name: SceneName,
  width: number,
  height: number,
  spongeCells: number,
): PresetSources {
  const x = (spongeCells + 6) / width;
  const bar: PlacedSource = { from: [x, 0], to: [x, 1], delay: 0 };
  switch (name) {
    case "slit":
    case "lens":
      return { sources: [bar], sweep: false };
    case "array": {
      // Emitters half a wavelength apart; the sweep delays each by
      // 2π (y − middle) sin θ / λ, so their waves add up in one beam at θ.
      const pitch = WAVELENGTH / 2;
      let count = 14;
      while (count > 4 && (count - 1) * pitch > height * 0.62) count -= 1;
      const ax = (spongeCells + 18) / width;
      return {
        sources: Array.from({ length: count }, (_, i) => {
          const y = (height / 2 + (i - (count - 1) / 2) * pitch) / height;
          return { from: [ax, y], to: [ax, y], delay: 0 };
        }),
        sweep: true,
      };
    }
    case "open":
      return { sources: [], sweep: false };
  }
}

/** The sweep's beam angle at step n: a slow swing of ±35°. */
export function sweepAngle(steps: number): number {
  return 0.62 * Math.sin(steps * 0.0011);
}

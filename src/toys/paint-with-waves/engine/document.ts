// Copied from the toys project (src/toys/paint-with-waves/document.ts) by its tools/sync-site.mjs: change it there.
// The document: a design as data, not pixels. It names the preset it starts
// from and lists what the visitor painted on top, in plate coordinates (0 to
// 1 across and down), so it can be painted onto a grid of any size: a resize
// repaints it, undo is an older document, and a link carries it.
import { presetSources, type SceneName, sweepAngle } from "./scenes";
import type { Source } from "./wave";

/** What a brush paints into the medium. */
export type Brush = "wall" | "glass" | "erase";

export interface Stroke {
  brush: Brush;
  /** The brush's width, as a share of the plate's height. */
  width: number;
  /** The path, each point [x, y] in plate coordinates. */
  points: [number, number][];
}

/** A source placed in the design: a pin when its ends are the same, else a bar. */
export interface PlacedSource {
  from: [number, number]; // plate coordinates
  to: [number, number];
  /** How far behind the others it runs, in turns of its cycle (0 to 1). */
  delay: number;
}

export interface Design {
  preset: SceneName;
  strokes: Stroke[];
  sources: PlacedSource[];
  /** The delays sweep a beam back and forth (the phased array). */
  sweep: boolean;
  /** The knobs: the sources' wavelength in cells (8 to 40). */
  wavelength: number;
  /** The wave speed in glass, 0.35 to 0.8 (index 1/speed, 2.86 to 1.25). */
  glass: number;
  /** How strongly the edges swallow waves, 0 (they reflect) to 1. */
  absorb: number;
}

/** The knobs as each preset starts them: sprint 1's values. */
export const KNOBS = { wavelength: 20, glass: 0.6, absorb: 1 } as const;
export const WAVELENGTH_FLOOR = 8; // below it the grid's own error bends the waves
export const WAVELENGTH_MOST = 40;
export const GLASS_SLOWEST = 0.35; // above the wall's 0.3
export const GLASS_FASTEST = 0.8; // below where the print stops hatching

/** An empty open tank, keeping the knobs of `from`. */
export function emptyDesign(from: Design): Design {
  return {
    preset: "open",
    strokes: [],
    sources: [],
    sweep: false,
    wavelength: from.wavelength,
    glass: from.glass,
    absorb: from.absorb,
  };
}

/**
 * What the level select shows: a source sending waves at a wall with two gaps,
 * and a piece of glass past it, low on the plate where the cards leave room.
 * The wavelength is long on purpose: a spot of water swings 120 / wavelength
 * times a second, so at 72 cells it is 1.7, under WCAG's limit of three
 * flashes a second, which a wavelength of 20 is far over (pnpm flash).
 */
export function showcaseDesign(): Design {
  const wall = (from: number, to: number): Stroke => ({
    brush: "wall",
    width: 0.022,
    points: [
      [0.3, from],
      [0.3, to],
    ],
  });
  return {
    preset: "open",
    strokes: [
      wall(0, 0.56),
      wall(0.66, 0.84),
      wall(0.94, 1),
      {
        brush: "glass",
        width: 0.18,
        points: [
          [0.78, 0.68],
          [0.78, 0.82],
        ],
      },
    ],
    sources: [{ from: [0.05, 0], to: [0.05, 1], delay: 0 }],
    sweep: false,
    ...KNOBS,
    wavelength: 72,
  };
}

/** A preset's design, its sources placed for a grid of this size. */
export function presetDesign(
  preset: SceneName,
  width: number,
  height: number,
  spongeCells: number,
): Design {
  return {
    preset,
    strokes: [],
    ...presetSources(preset, width, height, spongeCells),
    ...KNOBS,
  };
}

/**
 * The design's sources in cells, for the tank. A pin is kept `margin` cells
 * inside the plate, so one dropped in the sponge still drives the water at its
 * edge; a bar may cross the sponge, as the presets' bars do, and only loses
 * its ends there. With the sweep, each source runs a further
 * 2π (y − middle) sin θ / λ behind, which steers their waves into one beam.
 */
export function sourcesInCells(
  design: Design,
  width: number,
  height: number,
  margin: number,
  steps: number,
): Source[] {
  const wavelength = design.wavelength;
  const steer = design.sweep ? Math.sin(sweepAngle(steps)) : 0;
  return design.sources.map((s) => {
    const pin = s.from[0] === s.to[0] && s.from[1] === s.to[1];
    const inside = pin ? margin : 0;
    const keep = (v: number, size: number): number =>
      Math.min(size - 1 - inside, Math.max(inside, v * size));
    const x = keep(s.from[0], width);
    const y = keep(s.from[1], height);
    const toX = keep(s.to[0], width);
    const toY = keep(s.to[1], height);
    const along =
      (2 * Math.PI * ((y + toY) / 2 - height / 2) * steer) / wavelength;
    return { x, y, toX, toY, delay: 2 * Math.PI * s.delay + along };
  });
}

/**
 * The source nearest a point, if within `reach`: all three in CSS pixels,
 * the plate being `width` by `height` of them. Returns its index or -1.
 */
export function sourceNear(
  design: Design,
  point: [number, number],
  width: number,
  height: number,
  reach: number,
): number {
  let best = -1;
  let bestDistance = reach * reach;
  design.sources.forEach((s, k) => {
    const ax = s.from[0] * width;
    const ay = s.from[1] * height;
    const bx = s.to[0] * width - ax;
    const by = s.to[1] * height - ay;
    const px = point[0] * width - ax;
    const py = point[1] * height - ay;
    const length2 = bx * bx + by * by;
    const t =
      length2 > 0 ? Math.min(1, Math.max(0, (px * bx + py * by) / length2)) : 0;
    const d = (px - bx * t) ** 2 + (py - by * t) ** 2;
    if (d <= bestDistance) {
      best = k;
      bestDistance = d;
    }
  });
  return best;
}

/** A brush's grey on the medium canvas: its wave speed times 255; glass is the knob's. */
export function brushGrey(brush: Brush, glass: number): number {
  return brush === "wall"
    ? 0
    : brush === "erase"
      ? 255
      : Math.round(glass * 255);
}

/** Draws a stroke, or the part of it from point `from` on, in grid cells. */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number,
  glass: number,
  from = 0,
): void {
  const grey = brushGrey(stroke.brush, glass);
  const [first, ...rest] = stroke.points.slice(Math.max(0, from - 1));
  if (!first) return;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = `rgb(${grey},${grey},${grey})`;
  ctx.lineWidth = Math.max(1, stroke.width * height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (rest.length === 0) {
    // A dab: a round spot the brush's width.
    ctx.beginPath();
    ctx.arc(
      first[0] * width,
      first[1] * height,
      ctx.lineWidth / 2,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(first[0] * width, first[1] * height);
    for (const [x, y] of rest) ctx.lineTo(x * width, y * height);
    ctx.stroke();
  }
  ctx.restore();
}

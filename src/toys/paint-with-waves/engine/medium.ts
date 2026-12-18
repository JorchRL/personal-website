// Copied from the toys project (src/toys/paint-with-waves/medium.ts) by its tools/sync-site.mjs: change it there.
// The medium: what the waves meet, as one wave speed per cell, kept on a 2D
// canvas the size of the grid in grey: black (0) a wall, white (255) open
// water, a grey between slower water. A design (document.ts) is painted on it:
// its preset's drawing (scenes.ts), then the visitor's strokes. Painting it
// means a new scene is a drawing, not new shader code.
import { type Design, drawStroke, type Stroke } from "./document";

export class Medium {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly speed: Float32Array<ArrayBuffer>;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no 2D canvas for the medium");
    this.ctx = ctx;
    this.speed = new Float32Array(width * height);
  }

  /** Paints the whole design from scratch: the preset, then every stroke. */
  paint(
    design: Design,
    preset: (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number,
    ) => void,
  ): void {
    const { ctx, width, height } = this;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    preset(ctx, width, height);
    for (const stroke of design.strokes)
      drawStroke(ctx, stroke, width, height, design.glass);
  }

  /** Paints a stroke's newest part only, from point `from` on: cheap while drawing. */
  extend(stroke: Stroke, from: number, glass: number): void {
    drawStroke(this.ctx, stroke, this.width, this.height, glass, from);
  }

  /** The canvas read back as speeds, 0 to 1 a cell. */
  read(): Float32Array<ArrayBuffer> {
    const pixels = this.ctx.getImageData(0, 0, this.width, this.height).data;
    for (let i = 0; i < this.speed.length; i += 1)
      this.speed[i] = pixels[4 * i]! / 255;
    return this.speed;
  }
}

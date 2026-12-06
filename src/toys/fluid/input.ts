// The visitor's hands: pointer events (mouse, pen, and every finger at once,
// each tracked by its pointer id) and the keyboard's pen, turned into
// domain units (x from 0 to W, y from 0 at the bottom to 1 at the top).
// Stirring makes splats (splat.ts); the wall and erase tools make rounded
// segments (obstacles.ts). The engine drains both queues every step.

import type { Shape } from "./obstacles";
import type { Ink, Tool } from "./params";
import { STROKE_INK, dropSplat, strokeSplats, type Sample, type Splat } from "./splat";

export type InputState = { tool: Tool; ink: Ink; smoke: boolean };

/** Stroke radius and the fastest flow a stroke gives, in units and units/s. */
export const STIR_RADIUS = 0.032;
export const MAX_SPEED = 4;
export const WALL_RADIUS = 0.011;
export const ERASE_RADIUS = 0.035;
/** How far one arrow key moves the keyboard's pen, and the time that move is taken to last. */
export const PEN_STEP = 0.035;
const PEN_TIME = 0.05;

export class Input {
  splats: Splat[] = [];
  shapes: Shape[] = [];
  /** Set by any of the visitor's own input (the engine stops its scripted pen). */
  touched = false;
  pen = { x: 0.5, y: 0.5 };
  private down = new Map<number, Sample & { moved: boolean }>();

  constructor(
    private canvas: HTMLCanvasElement,
    private width: () => number,
    private state: () => InputState,
    private wake: () => void,
  ) {
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onUp);
  }

  /** A pointer event's position in domain units, and its time in seconds. */
  private sample(e: PointerEvent): Sample {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * this.width(),
      y: 1 - (e.clientY - r.top) / r.height,
      t: e.timeStamp / 1000,
    };
  }

  private ink(): [number, number, number, number] {
    const s = this.state();
    const c = STROKE_INK[s.ink];
    return [c[0], c[1], c[2], s.smoke ? 1.2 : 0];
  }

  /** A move from a to b with the current tool. */
  private stroke(a: Sample, b: Sample) {
    const { tool } = this.state();
    if (tool === "stir") {
      this.splats.push(...strokeSplats(a, b, { radius: STIR_RADIUS, maxSpeed: MAX_SPEED, ink: this.ink() }));
    } else {
      const wall = tool === "wall";
      this.shapes.push({
        kind: "segment",
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        r: wall ? WALL_RADIUS : ERASE_RADIUS,
        solid: wall,
      });
    }
    this.touched = true;
    this.wake();
  }

  private onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone.
    }
    const s = this.sample(e);
    this.down.set(e.pointerId, { ...s, moved: false });
    if (this.state().tool !== "stir") this.stroke(s, s);
    this.touched = true;
    this.wake();
  };

  private onMove = (e: PointerEvent) => {
    const last = this.down.get(e.pointerId);
    if (!last) return;
    // Coalesced events: a fast stroke keeps the shape the pointer drew between frames.
    const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    let prev: Sample = last;
    for (const ev of events.length ? events : [e]) {
      const s = this.sample(ev);
      this.stroke(prev, s);
      prev = s;
    }
    this.down.set(e.pointerId, { ...prev, moved: true });
  };

  private onUp = (e: PointerEvent) => {
    const last = this.down.get(e.pointerId);
    this.down.delete(e.pointerId);
    // A tap that never moved leaves a drop of ink.
    if (last && !last.moved && this.state().tool === "stir") this.drop(last.x, last.y);
  };

  drop(x: number, y: number) {
    const ink = this.ink();
    this.splats.push(dropSplat(x, y, STIR_RADIUS * 1.4, [ink[0] * 1.4, ink[1] * 1.4, ink[2] * 1.4, ink[3]]));
    this.touched = true;
    this.wake();
  }

  /** Moves the keyboard's pen by (dx, dy) steps, stirring or drawing along the way. */
  movePen(dx: number, dy: number) {
    const W = this.width();
    const a = { x: this.pen.x * W, y: this.pen.y, t: 0 };
    this.pen.x = Math.max(0.02, Math.min(0.98, this.pen.x + (dx * PEN_STEP) / W));
    this.pen.y = Math.max(0.02, Math.min(0.98, this.pen.y + dy * PEN_STEP));
    this.stroke(a, { x: this.pen.x * W, y: this.pen.y, t: PEN_TIME });
  }

  dropAtPen() {
    this.drop(this.pen.x * this.width(), this.pen.y);
  }

  dispose() {
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointercancel", this.onUp);
  }
}

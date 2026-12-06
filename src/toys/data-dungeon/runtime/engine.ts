// The runtime as its host sees it: load a level's text, take input, step the
// world at a fixed 60 Hz, draw between steps, and run the plugins' hooks. It
// knows no level and no plugin: both are handed to it.
//
// A level that does not parse or validate is refused with its errors, and
// the world goes on with the last level that did. A plugin that throws is
// switched off and reported; the world goes on.

import type { Cell, Context, Plugin, Ray, Target, View, World as WorldApi, WorldEvent } from "./api";
import { DOOR, WALL, parseLevel, type LevelError } from "./level";
import { lightTable } from "./palette";
import { DEFAULT_OPTIONS, Frame, PLANE, render, type Options } from "./render";
import { SURFACES, THINGS, makeAssets, type Assets } from "./textures";
import { TICK, World, type Input } from "./world";

/** The internal picture's default width in pixels; its height follows the view's shape. */
export const WIDTH = 320;
const MAX_TICKS = 6;

export type LoadResult = { ok: true; name: string } | { ok: false; errors: LevelError[] };

export type Hooks = {
  /** A line for the HUD, from the runtime or a plugin. */
  say?: (text: string) => void;
  /** A plugin threw and was switched off. */
  pluginFailed?: (id: string, error: unknown) => void;
};

/** The plugins' read-only view of the world, read through at each access. */
class WorldView implements WorldApi {
  constructor(
    private world: () => World | null,
    private pose: () => { x: number; y: number; angle: number },
    readonly cell: (x: number, y: number) => Cell,
  ) {}
  get name() {
    return this.world()?.level.name ?? "";
  }
  get width() {
    return this.world()?.level.w ?? 0;
  }
  get height() {
    return this.world()?.level.h ?? 0;
  }
  get player() {
    const { x, y, angle } = this.pose();
    return { x, y, angle };
  }
  get things() {
    return (this.world()?.things ?? []).map((t) => ({ ...t, pickup: THINGS[t.type].pickup }));
  }
  get gems() {
    return this.world()?.gems ?? 0;
  }
  get keys() {
    return this.world()?.keys ?? 0;
  }
  get time() {
    return this.world()?.time ?? 0;
  }
}

let shared: { assets: Assets; table: Uint32Array } | null = null;
/** The textures and the light table, made once a page. */
function assets() {
  shared ??= { assets: makeAssets(), table: lightTable() };
  return shared;
}

export class Engine {
  world: World | null = null;
  options: Options = { ...DEFAULT_OPTIONS };
  /** The picture's width in pixels (set it, then resize). */
  width = WIDTH;
  readonly input: Input = { forward: 0, strafe: 0, turn: 0, run: false };
  frame: Frame;
  /** Seconds of real time not yet simulated. */
  private debt = 0;
  private last = 0;
  private plugins: Plugin[] = [];
  private ctx: Context;
  private rays: Ray[] = [];
  private view: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; image: ImageData } | null = null;
  private overlay: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; dirty: boolean } | null = null;
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;
  private pose = { x: 0, y: 0, angle: 0 };
  /** Averages, for a readout. */
  frameMs = 0;
  renderMs = 0;
  /** The last frame's own numbers, for plugins. */
  private lastFrame = 0;
  private lastRender = 0;

  constructor(private hooks: Hooks = {}) {
    this.frame = new Frame(this.width, 200);
    const world = new WorldView(
      () => this.world,
      () => this.pose,
      (x, y) => this.cell(x, y),
    );
    this.ctx = { world, commands: { say: (text) => this.hooks.say?.(String(text).slice(0, 120)) } };
  }

  // ---- levels ----

  /** Parses and loads a level. With `keep`, the player keeps their place (an edit); without, it starts over. */
  load(text: string, keep = true): LoadResult {
    const result = parseLevel(text);
    if (!result.ok) return result;
    if (!this.world) this.world = new World(result.level);
    else this.world.load(result.level, keep);
    if (!keep || !this.last) this.copyPose(1);
    this.flushEvents();
    return { ok: true, name: result.level.name };
  }

  cell(x: number, y: number): Cell {
    const w = this.world;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    if (!w || cx < 0 || cy < 0 || cx >= w.level.w || cy >= w.level.h) return { kind: "wall", material: "stone" };
    const i = cy * w.level.w + cx;
    const k = w.level.kind[i];
    if (k === WALL) return { kind: "wall", material: SURFACES[w.level.wall[i]] };
    if (k === DOOR)
      return {
        kind: "door",
        material: SURFACES[w.level.wall[i]],
        open: w.open[i],
        locked: !!w.level.locked[i] && !w.unlocked[i],
      };
    return { kind: "open", light: w.level.light[i] };
  }

  // ---- plugins ----

  setPlugin(plugin: Plugin, on: boolean) {
    const has = this.plugins.includes(plugin);
    if (on && !has) {
      this.plugins.push(plugin);
      this.call(plugin, () => plugin.attach?.(this.ctx));
    } else if (!on && has) {
      this.plugins = this.plugins.filter((p) => p !== plugin);
      try {
        plugin.detach?.(this.ctx);
      } catch {
        // Already off.
      }
      if (this.overlay) this.overlay.dirty = true;
    }
  }

  get active(): readonly Plugin[] {
    return this.plugins;
  }

  private call(plugin: Plugin, fn: () => void) {
    try {
      fn();
    } catch (error) {
      this.setPlugin(plugin, false);
      this.hooks.pluginFailed?.(plugin.id, error);
    }
  }

  private emit(event: WorldEvent) {
    if (event.type === "pickup") {
      const w = this.world!;
      const total = w.things.filter((t) => t.type === "gem").length;
      this.hooks.say?.(event.thing === "gem" ? `Gem ${w.gems} of ${total}` : "A key. It opens one locked gate.");
    } else if (event.type === "locked") this.hooks.say?.("Locked. A key opens it.");
    for (const p of [...this.plugins]) if (p.onEvent) this.call(p, () => p.onEvent!(this.ctx, event));
  }

  private flushEvents() {
    if (!this.world) return;
    for (const e of this.world.drain()) this.emit(e);
  }

  // ---- input ----

  /** Turns the view at once (a mouse or a finger), outside the fixed step. */
  look(radians: number) {
    if (!this.world) return;
    this.world.angle += radians;
    this.world.pangle += radians;
  }

  use() {
    const w = this.world;
    if (!w) return;
    w.use();
    this.flushEvents();
    // What the centre ray sees, for plugins.
    const mid = this.frame.w >> 1;
    const target: Target = {
      x: this.frame.hitX[mid],
      y: this.frame.hitY[mid],
      cell: this.cell(this.frame.hitX[mid] + Math.cos(w.angle) * 0.01, this.frame.hitY[mid] + Math.sin(w.angle) * 0.01),
      distance: this.frame.depth[mid],
    };
    for (const p of [...this.plugins]) if (p.onInteract) this.call(p, () => p.onInteract!(this.ctx, target));
  }

  /** True while something moves without input: a door, or the player. */
  busy(): boolean {
    const w = this.world;
    if (!w) return false;
    const i = this.input;
    return !!(i.forward || i.strafe || i.turn) || w.moving.some((m) => m !== 0);
  }

  // ---- time ----

  /** Steps the world by whole ticks: the simulation never depends on the frame rate. */
  step(ticks: number) {
    const w = this.world;
    if (!w) return;
    for (let k = 0; k < ticks; k++) {
      w.tick(this.input, TICK);
      this.flushEvents();
      for (const p of [...this.plugins]) if (p.onTick) this.call(p, () => p.onTick!(this.ctx, TICK));
    }
  }

  private copyPose(alpha: number) {
    const w = this.world;
    if (!w) return;
    this.pose.x = w.px + (w.x - w.px) * alpha;
    this.pose.y = w.py + (w.y - w.py) * alpha;
    this.pose.angle = w.pangle + (w.angle - w.pangle) * alpha;
  }

  /** One displayed frame at time `now` (ms): the ticks due, then the picture between the last two. */
  tick(now: number) {
    if (!this.world) return;
    const started = performance.now();
    if (this.last) {
      const dt = Math.min(0.25, (now - this.last) / 1000);
      this.lastFrame = dt * 1000;
      this.frameMs = this.frameMs ? this.frameMs + (dt * 1000 - this.frameMs) * 0.1 : dt * 1000;
      this.debt += dt;
    }
    this.last = now;
    const due = Math.min(MAX_TICKS, Math.floor(this.debt / TICK));
    this.debt = due === MAX_TICKS ? 0 : this.debt - due * TICK;
    this.step(due);
    this.copyPose(this.debt / TICK);
    this.draw();
    const spent = performance.now() - started;
    this.lastRender = spent;
    this.renderMs = this.renderMs ? this.renderMs + (spent - this.renderMs) * 0.1 : spent;
  }

  /** The loop stopped (off screen, a hidden tab): the next interval is not a frame. */
  pause() {
    this.last = 0;
    this.debt = 0;
  }

  /** Draws the world at the current pose into the frame, then to the canvases if there are any. */
  draw() {
    const w = this.world;
    if (!w) return;
    const { assets: a, table } = assets();
    render(
      { level: w.level, open: w.open, things: w.things, x: this.pose.x, y: this.pose.y, angle: this.pose.angle, time: w.time },
      this.frame,
      a,
      table,
      this.options,
    );
    if (this.view) this.view.g.putImageData(this.view.image, 0, 0);
    this.drawOverlay();
  }

  // ---- canvases ----

  /** Attaches the view (the picture) and the overlay (the plugins' layer). */
  attach(view: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    const g = view.getContext("2d", { alpha: false });
    const o = overlay.getContext("2d");
    if (!g || !o) throw new Error("No 2D canvas");
    this.view = { canvas: view, g, image: this.imageFor(this.frame) };
    this.overlay = { canvas: overlay, g: o, dirty: true };
  }

  private imageFor(frame: Frame) {
    return new ImageData(new Uint8ClampedArray(frame.pixels.buffer as ArrayBuffer), frame.w, frame.h);
  }

  /** The view's CSS size changed: a new frame of the same shape, `width` pixels across. */
  resize(cssW: number, cssH: number, dpr: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.dpr = Math.min(dpr, 2);
    const w = this.width;
    const h = Math.max(2, Math.round((w * this.cssH) / this.cssW / 2) * 2);
    if (h !== this.frame.h || w !== this.frame.w) this.frame = new Frame(w, h);
    if (this.view) {
      this.view.canvas.width = w;
      this.view.canvas.height = this.frame.h;
      this.view.image = this.imageFor(this.frame);
    }
    if (this.overlay) {
      this.overlay.canvas.width = Math.round(this.cssW * this.dpr);
      this.overlay.canvas.height = Math.round(this.cssH * this.dpr);
      this.overlay.dirty = true;
    }
  }

  private drawOverlay() {
    const o = this.overlay;
    if (!o) return;
    const drawing = this.plugins.filter((p) => p.onRenderOverlay);
    if (!drawing.length && !o.dirty) return;
    o.g.setTransform(1, 0, 0, 1, 0, 0);
    o.g.clearRect(0, 0, o.canvas.width, o.canvas.height);
    o.dirty = drawing.length > 0;
    if (!drawing.length) return;
    const f = this.frame;
    if (this.rays.length !== f.w) this.rays = Array.from({ length: f.w }, () => ({ x: 0, y: 0, distance: 0, side: 0 as 0 | 1 }));
    for (let x = 0; x < f.w; x++) {
      const r = this.rays[x];
      r.x = f.hitX[x];
      r.y = f.hitY[x];
      r.distance = f.depth[x];
      r.side = f.side[x] as 0 | 1;
    }
    const view = this.viewApi();
    for (const p of drawing) {
      o.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      o.g.save();
      this.call(p, () => p.onRenderOverlay!(this.ctx, o.g, view));
      o.g.restore();
    }
  }

  private viewApi(): View {
    const f = this.frame;
    const { x: px, y: py, angle } = this.pose;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const planeX = -dirY * PLANE;
    const planeY = dirX * PLANE;
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const sx = this.cssW / f.w;
    const sy = this.cssH / f.h;
    return {
      width: this.cssW,
      height: this.cssH,
      rays: this.rays,
      frameMs: this.lastFrame,
      renderMs: this.lastRender,
      project: (x, y, z) => {
        const dx = x - px;
        const dy = y - py;
        const ty = invDet * (-planeY * dx + planeX * dy);
        if (ty < 0.1) return null;
        const tx = invDet * (dirY * dx - dirX * dy);
        const col = (f.w / 2) * (1 + tx / ty);
        const row = f.h / 2 + ((0.5 - z) * f.unit) / ty;
        const c = Math.floor(col);
        const occluded = c >= 0 && c < f.w ? ty > f.depth[c] : false;
        return { x: col * sx, y: row * sy, depth: ty, occluded };
      },
    };
  }

  dispose() {
    for (const p of [...this.plugins]) this.setPlugin(p, false);
    this.view = null;
    this.overlay = null;
    this.world = null;
  }
}

// Drawing, in Canvas 2D: the circuit as a plan, the car, the tyre marks and
// the ghost; the four tyres' friction circles, the Fy–α curves, the g-g
// diagram and the balance gauge; the traces. Everything is ink on paper with
// hairlines; the accent marks only what is past the tyre's peak, and "now".

import { wheelPositions } from "./car";
import { axleDistances, coefficients, G, pureLateral, type TyreParams } from "./model";
import { GG_N, type Ring, type Sim, TRAIL_N } from "./sim";
import { KERB, type Track } from "./track";

export type Palette = {
  paper: string;
  paper2: string;
  ink: string;
  ink2: string;
  ink3: string;
  hair: string;
  guide: string;
  accent: string;
  accentInk: string;
  mono: string;
};

export function readPalette(el: Element): Palette {
  const s = getComputedStyle(el);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    paper: v("--paper", "#eef1f2"),
    paper2: v("--paper-2", "#e4e8ea"),
    ink: v("--ink", "#0b0c0e"),
    ink2: v("--ink-2", "#464b52"),
    ink3: v("--ink-3", "#666c74"),
    hair: v("--hair", "rgba(11,12,14,0.16)"),
    guide: v("--guide", "rgba(11,12,14,0.055)"),
    accent: v("--accent", "#ff3f0f"),
    accentInk: v("--accent-ink", "#b8300a"),
    mono: s.getPropertyValue("--mono").trim() || "ui-monospace, Menlo, monospace",
  };
}

/** A view of the world: metres to CSS pixels, y up in the world, down on screen. */
export type View = { cx: number; cy: number; scale: number; w: number; h: number };

export const toScreen = (v: View, x: number, y: number): [number, number] => [
  (x - v.cx) * v.scale + v.w / 2,
  -(y - v.cy) * v.scale + v.h / 2,
];

/** The circuit fitted to a box, with a margin. */
export function circuitView(track: Track, w: number, h: number, margin = 26): View {
  const b = track.bounds;
  const pad = track.width / 2 + KERB + 2;
  const ww = b.maxX - b.minX + 2 * pad;
  const hh = b.maxY - b.minY + 2 * pad;
  const scale = Math.min((w - 2 * margin) / ww, (h - 2 * margin) / hh);
  return { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, scale, w, h };
}

/** Sets a transform so the context draws in metres. */
function worldTransform(ctx: CanvasRenderingContext2D, v: View, dpr: number) {
  ctx.setTransform(v.scale * dpr, 0, 0, -v.scale * dpr, (v.w / 2 - v.cx * v.scale) * dpr, (v.h / 2 + v.cy * v.scale) * dpr);
}

function edgePath(ctx: CanvasRenderingContext2D, t: Track, offset: number, i0: number, count: number, move = true) {
  for (let o = 0; o <= count; o++) {
    const i = (i0 + o) % t.n;
    const x = t.x[i] - t.ty[i] * offset;
    const y = t.y[i] + t.tx[i] * offset;
    if (o === 0 && move) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

function edgePathBack(ctx: CanvasRenderingContext2D, t: Track, offset: number, i0: number, count: number) {
  for (let o = count; o >= 0; o--) {
    const i = (i0 + o) % t.n;
    ctx.lineTo(t.x[i] - t.ty[i] * offset, t.y[i] + t.tx[i] * offset);
  }
}

/**
 * The circuit as a plan: a faint 10 m grid, the racing surface, its edges,
 * kerbs, the centre line, the start line and the bends' numbers. `range`
 * limits it to the samples around one (the follow view); otherwise all.
 */
export function drawCircuit(
  ctx: CanvasRenderingContext2D,
  t: Track,
  v: View,
  dpr: number,
  pal: Palette,
  range?: { from: number; count: number },
) {
  const px = 1 / v.scale; // one CSS pixel in metres
  const whole = !range;
  const i0 = range ? range.from : 0;
  const count = range ? range.count : t.n;
  ctx.save();
  worldTransform(ctx, v, dpr);

  // The grid: every 10 m, stronger every 50 m.
  const left = v.cx - v.w / 2 / v.scale;
  const right = v.cx + v.w / 2 / v.scale;
  const bottom = v.cy - v.h / 2 / v.scale;
  const top = v.cy + v.h / 2 / v.scale;
  for (const [step, colour] of [
    [10, pal.guide],
    [50, pal.hair],
  ] as const) {
    if (step === 10 && v.scale < 2.2) continue;
    ctx.beginPath();
    for (let x = Math.ceil(left / step) * step; x <= right; x += step) {
      ctx.moveTo(x, bottom);
      ctx.lineTo(x, top);
    }
    for (let y = Math.ceil(bottom / step) * step; y <= top; y += step) {
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
    }
    ctx.strokeStyle = colour;
    ctx.lineWidth = px;
    ctx.stroke();
  }

  const half = t.width / 2;
  // The racing surface.
  ctx.beginPath();
  if (whole) {
    edgePath(ctx, t, half, 0, t.n);
    ctx.closePath();
    edgePath(ctx, t, -half, 0, t.n);
    ctx.closePath();
    ctx.fillStyle = pal.paper2;
    ctx.fill("evenodd");
  } else {
    edgePath(ctx, t, half, i0, count);
    edgePathBack(ctx, t, -half, i0, count);
    ctx.closePath();
    ctx.fillStyle = pal.paper2;
    ctx.fill();
  }

  // Kerbs: blocks 2 m long, alternately ink and paper, outside each edge.
  for (const side of [1, -1]) {
    let run = false;
    for (let o = 0; o <= count; o++) {
      const i = (i0 + o) % t.n;
      if (!t.kerb[i]) {
        run = false;
        continue;
      }
      const j = (i + 1) % t.n;
      if (!t.kerb[j]) continue;
      const a0 = half * side;
      const a1 = (half + KERB) * side;
      ctx.beginPath();
      ctx.moveTo(t.x[i] - t.ty[i] * a0, t.y[i] + t.tx[i] * a0);
      ctx.lineTo(t.x[j] - t.ty[j] * a0, t.y[j] + t.tx[j] * a0);
      ctx.lineTo(t.x[j] - t.ty[j] * a1, t.y[j] + t.tx[j] * a1);
      ctx.lineTo(t.x[i] - t.ty[i] * a1, t.y[i] + t.tx[i] * a1);
      ctx.closePath();
      ctx.fillStyle = Math.floor(i / 2) % 2 ? pal.ink : pal.paper;
      ctx.fill();
      if (!run) run = true;
    }
    // The kerbs' outer line.
    ctx.beginPath();
    let open = false;
    for (let o = 0; o <= count; o++) {
      const i = (i0 + o) % t.n;
      const off = (half + KERB) * side;
      const x = t.x[i] - t.ty[i] * off;
      const y = t.y[i] + t.tx[i] * off;
      if (t.kerb[i]) {
        if (open) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        open = true;
      } else open = false;
    }
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 0.75 * px;
    ctx.stroke();
  }

  // The edges.
  ctx.beginPath();
  edgePath(ctx, t, half, i0, count);
  if (whole) ctx.closePath();
  edgePath(ctx, t, -half, i0, count);
  if (whole) ctx.closePath();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.4 * px;
  ctx.stroke();

  // The centre line, dashed.
  ctx.beginPath();
  edgePath(ctx, t, 0, i0, count);
  ctx.setLineDash([6 * px, 6 * px]);
  ctx.strokeStyle = pal.hair;
  ctx.lineWidth = px;
  ctx.stroke();
  ctx.setLineDash([]);

  // The start line: a chequer two squares deep across the track.
  {
    const i = 0;
    const sq = t.width / 8;
    for (let row = 0; row < 2; row++)
      for (let k = 0; k < 8; k++) {
        if ((row + k) % 2) continue;
        const a = -half + k * sq;
        const along = row * sq;
        const x0 = t.x[i] + t.tx[i] * along - t.ty[i] * a;
        const y0 = t.y[i] + t.ty[i] * along + t.tx[i] * a;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 - t.ty[i] * sq, y0 + t.tx[i] * sq);
        ctx.lineTo(x0 - t.ty[i] * sq + t.tx[i] * sq, y0 + t.tx[i] * sq + t.ty[i] * sq);
        ctx.lineTo(x0 + t.tx[i] * sq, y0 + t.ty[i] * sq);
        ctx.closePath();
        ctx.fillStyle = pal.ink;
        ctx.fill();
      }
  }
  ctx.restore();

  // Labels, in screen space: the bends' numbers outside each apex, S/F.
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = `600 10px ${pal.mono}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.ink2;
  for (const c of t.corners) {
    if (range && (c.i - i0 + t.n) % t.n > count) continue;
    const off = -c.sign * (half + KERB + 3 + 9 / v.scale);
    const [sx, sy] = toScreen(v, t.x[c.i] - t.ty[c.i] * off, t.y[c.i] + t.tx[c.i] * off);
    ctx.fillText(String(c.no), sx, sy);
  }
  if (!range || (t.n - i0) % t.n <= count || i0 === 0) {
    const off = -(half + 5 + 10 / v.scale);
    const [sx, sy] = toScreen(v, t.x[0] - t.ty[0] * off, t.y[0] + t.tx[0] * off);
    ctx.fillText("S/F", sx, sy);
  }
  ctx.restore();
}

/** A scale bar, bottom left (or bottom centre, clear of the touch pads): 20 or 50 m. */
export function drawScale(ctx: CanvasRenderingContext2D, v: View, dpr: number, pal: Palette, centre = false) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const metres = v.scale > 5 ? 20 : 50;
  const len = metres * v.scale;
  const x = centre ? Math.round((v.w - len) / 2) : 14;
  const y = v.h - 14;
  ctx.fillStyle = pal.ink;
  ctx.fillRect(x, y - 3, len / 2, 3);
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y - 2.5, len - 1, 3);
  ctx.font = `10px ${pal.mono}`;
  ctx.textBaseline = "bottom";
  ctx.textAlign = "left";
  ctx.fillText("0", x, y - 5);
  ctx.textAlign = "right";
  ctx.fillText(`${metres} m`, x + len, y - 5);
  ctx.restore();
}

/** The marks layer: a world-space canvas the tyre marks are drawn into, and faded from. */
export class Marks {
  canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  readonly ppm = 5;
  readonly x0: number;
  readonly y1: number;
  private faded = 0;

  constructor(track: Track) {
    const b = track.bounds;
    this.x0 = b.minX - 40;
    this.y1 = b.maxY + 40;
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.ceil((b.maxX - b.minX + 80) * this.ppm);
    this.canvas.height = Math.ceil((b.maxY - b.minY + 80) * this.ppm);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas for the tyre marks");
    this.ctx = ctx;
    ctx.lineCap = "round";
  }

  /** Draws the queued segments (x0, y0, x1, y1, strength) and empties the queue. */
  drain(queue: number[], ink: string) {
    const { ctx, ppm } = this;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.28 * ppm;
    for (let k = 0; k < queue.length; k += 5) {
      ctx.globalAlpha = 0.07 + 0.3 * queue[k + 4];
      ctx.beginPath();
      ctx.moveTo((queue[k] - this.x0) * ppm, (this.y1 - queue[k + 1]) * ppm);
      ctx.lineTo((queue[k + 2] - this.x0) * ppm, (this.y1 - queue[k + 3]) * ppm);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    queue.length = 0;
  }

  /** Fades every mark a little, every 2 s of simulated time. */
  fade(time: number) {
    if (time - this.faded < 2) return;
    this.faded = time;
    const { ctx } = this;
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,0.05)";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.globalCompositeOperation = "source-over";
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.faded = 0;
  }

  draw(target: CanvasRenderingContext2D, v: View, dpr: number) {
    target.save();
    worldTransform(target, v, dpr);
    // The layer's pixels are 1/ppm m; its top-left is (x0, y1) with y down.
    target.transform(1 / this.ppm, 0, 0, -1 / this.ppm, this.x0, this.y1);
    target.imageSmoothingEnabled = true;
    target.drawImage(this.canvas, 0, 0);
    target.restore();
  }
}

/**
 * The car in plan at a pose, `exaggerate` times life size (the whole-circuit
 * view draws it larger than its 4.3 m so it can be seen). Tyres past their
 * peak (ρ > 1) are drawn in the accent. With `forces`, each tyre's force as
 * an arrow, 1 m per kN.
 */
export function drawCar(
  ctx: CanvasRenderingContext2D,
  sim: Sim,
  pose: { x: number; y: number; heading: number },
  v: View,
  dpr: number,
  pal: Palette,
  exaggerate: number,
  forces: boolean,
) {
  const p = sim.params;
  const s = sim.car.state;
  const { a, b } = axleDistances(p);
  const px = 1 / v.scale;
  ctx.save();
  worldTransform(ctx, v, dpr);
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.heading);
  ctx.scale(exaggerate, exaggerate);
  const len = 4.3;
  const wid = 1.8;
  const front = a + 0.85;
  const rear = -(b + 0.85);
  const lw = px / exaggerate;
  // Body.
  ctx.beginPath();
  ctx.moveTo(rear, -wid / 2);
  ctx.lineTo(front - 0.35, -wid / 2);
  ctx.quadraticCurveTo(front, -wid / 2, front, 0);
  ctx.quadraticCurveTo(front, wid / 2, front - 0.35, wid / 2);
  ctx.lineTo(rear, wid / 2);
  ctx.closePath();
  ctx.fillStyle = pal.paper;
  ctx.fill();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.5 * lw;
  ctx.stroke();
  // Cabin: windscreen and rear window.
  ctx.beginPath();
  ctx.moveTo(0.55, -wid / 2 + 0.22);
  ctx.lineTo(0.75, 0);
  ctx.lineTo(0.55, wid / 2 - 0.22);
  ctx.moveTo(-1.2, -wid / 2 + 0.25);
  ctx.lineTo(-1.25, wid / 2 - 0.25);
  ctx.lineWidth = lw;
  ctx.stroke();
  // Centre of gravity mark.
  ctx.beginPath();
  ctx.arc(0, 0, 0.18, 0, Math.PI * 2);
  ctx.fillStyle = pal.ink;
  ctx.fill();
  void len;
  // Tyres.
  const pos = wheelPositions(p);
  for (let i = 0; i < 4; i++) {
    const w = s.wheels[i];
    ctx.save();
    ctx.translate(pos[i][0], pos[i][1]);
    ctx.rotate(w.delta);
    ctx.fillStyle = w.rho > 1 || (w.omega === 0 && Math.abs(w.vx) > 1) ? pal.accent : pal.ink;
    ctx.fillRect(-0.32, -0.12, 0.64, 0.24);
    if (forces) {
      // The force on the car from this tyre, in the wheel's axes: 1 m per kN.
      const fx = w.Fx / 1000 / exaggerate;
      const fy = w.Fy / 1000 / exaggerate;
      const l = Math.hypot(fx, fy);
      if (l > 0.08) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(fx, fy);
        const ux = fx / l;
        const uy = fy / l;
        const head = Math.min(0.35, l * 0.4);
        ctx.moveTo(fx - ux * head - uy * head * 0.5, fy - uy * head + ux * head * 0.5);
        ctx.lineTo(fx, fy);
        ctx.lineTo(fx - ux * head + uy * head * 0.5, fy - uy * head - ux * head * 0.5);
        ctx.strokeStyle = w.rho > 1 ? pal.accent : pal.ink;
        ctx.lineWidth = 1.25 * lw;
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** The ghost: the best lap's car, as a dashed outline. */
export function drawGhost(
  ctx: CanvasRenderingContext2D,
  pose: { x: number; y: number; heading: number },
  sim: Sim,
  v: View,
  dpr: number,
  pal: Palette,
  exaggerate: number,
) {
  const { a, b } = axleDistances(sim.params);
  const px = 1 / v.scale / exaggerate;
  ctx.save();
  worldTransform(ctx, v, dpr);
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.heading);
  ctx.scale(exaggerate, exaggerate);
  ctx.setLineDash([3 * px, 2.5 * px]);
  ctx.strokeStyle = pal.ink2;
  ctx.lineWidth = 1.2 * px;
  ctx.strokeRect(-(b + 0.85), -0.9, a + b + 1.7, 1.8);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Telemetry.

type Box = { x: number; y: number; w: number; h: number };

function label(ctx: CanvasRenderingContext2D, pal: Palette, text: string, x: number, y: number, opts: { align?: CanvasTextAlign; weight?: string; colour?: string; size?: number } = {}) {
  ctx.font = `${opts.weight ?? "400"} ${opts.size ?? 10}px ${pal.mono}`;
  ctx.textAlign = opts.align ?? "left";
  ctx.fillStyle = opts.colour ?? pal.ink2;
  ctx.fillText(text, x, y);
}

function rule(ctx: CanvasRenderingContext2D, colour: string, x0: number, y0: number, x1: number, y1: number, width = 1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

const NAMES = ["FL", "FR", "RL", "RR"];
const deg = (r: number) => (r * 180) / Math.PI;
const signed = (x: number, digits: number) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(digits);

/** The load at which a friction circle fills its panel, N. */
const FULL_LOAD = 5800;

/** One tyre: its friction circle at its load, the force and its trail, and its numbers. */
function tyrePanel(ctx: CanvasRenderingContext2D, sim: Sim, i: number, box: Box, pal: Palette) {
  const w = sim.car.state.wheels[i];
  const p = sim.params;
  const pad = 8;
  const top = box.y + 18;
  const size = Math.max(40, Math.min(box.h - 26, box.w * 0.56));
  const R = size / 2;
  const cx = box.x + pad + R;
  const cy = top + R + 2;
  // Head: the name, and past the peak a mark.
  label(ctx, pal, NAMES[i], box.x + pad, box.y + 12, { weight: "600", colour: pal.ink, size: 11 });
  const past = w.rho > 1;
  const locked = w.omega === 0 && Math.abs(w.vx) > 1;
  if (past || locked) {
    ctx.fillStyle = pal.accent;
    ctx.fillRect(box.x + pad + 22, box.y + 5, 7, 7);
    label(ctx, pal, locked ? "locked" : "past peak", box.x + pad + 33, box.y + 12, { colour: pal.accentInk });
  }
  // Axes.
  rule(ctx, pal.hair, cx - R, cy, cx + R, cy);
  rule(ctx, pal.hair, cx, cy - R, cx, cy + R);
  // The static load's circle, dashed; the circle at this load, solid.
  const k = R / (p.tyre.mu * FULL_LOAD);
  const staticFz = (p.mass * G * (i < 2 ? p.frontWeight : 1 - p.frontWeight)) / 2;
  const staticMu = coefficients(p.tyre, staticFz, sim.settings.flags.loadSensitivity).mu;
  ctx.beginPath();
  ctx.arc(cx, cy, staticMu * staticFz * k, 0, Math.PI * 2);
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = pal.ink3;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
  const limit = w.mu * w.Fz * k;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(0.5, limit), 0, Math.PI * 2);
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  // Trail: forward is up, left is left (the car seen from above).
  const tx = sim.trailX[i];
  const ty = sim.trailY[i];
  ctx.fillStyle = pal.ink3;
  for (let j = Math.min(tx.count, TRAIL_N) - 1; j >= 1; j -= 2) {
    const fx = tx.back(j);
    const fy = ty.back(j);
    ctx.globalAlpha = 0.65 * (1 - j / TRAIL_N);
    ctx.fillRect(cx - fy * k - 1, cy - fx * k - 1, 2, 2);
  }
  ctx.globalAlpha = 1;
  // The force now.
  const ex = cx - w.Fy * k;
  const ey = cy - w.Fx * k;
  rule(ctx, past ? pal.accent : pal.ink, cx, cy, ex, ey, 2);
  ctx.beginPath();
  ctx.arc(ex, ey, 3, 0, Math.PI * 2);
  ctx.fillStyle = past ? pal.accent : pal.ink;
  ctx.fill();
  // Numbers.
  const nx = cx + R + 10;
  const rows: [string, string][] = [
    ["α", `${signed(deg(w.alpha), 1)}°`],
    ["κ", `${signed(w.kappa * 100, 1)}%`],
    ["Fz", `${(w.Fz / 1000).toFixed(2)} kN`],
    ["|F|/μFz", w.Fz > 1 ? (Math.hypot(w.Fx, w.Fy) / (w.mu * w.Fz)).toFixed(2) : "—"],
  ];
  const room = box.x + box.w - nx;
  // Side by side down to 84 px of room (a 360 px phone has 91): the stacked
  // form needs more height than a phone's tyre cell has.
  const compact = room < 84;
  const lineH = compact ? 13 : 14;
  rows.forEach(([name, value], r) => {
    const y = top + 10 + r * lineH * (compact ? 2 : 1);
    if (compact) {
      label(ctx, pal, name, nx, y, { colour: pal.ink3 });
      label(ctx, pal, value, nx, y + lineH - 1, { colour: pal.ink });
    } else {
      label(ctx, pal, name, nx, y, { colour: pal.ink3 });
      label(ctx, pal, value, box.x + box.w - pad, y, { align: "right", colour: pal.ink });
    }
  });
}

/** The pure lateral curves at each tyre's load now, and each tyre's operating point. */
function curvePanel(ctx: CanvasRenderingContext2D, sim: Sim, box: Box, pal: Palette) {
  const t: TyreParams = sim.params.tyre;
  const flags = sim.settings.flags;
  const pad = 8;
  label(ctx, pal, "Fy–α", box.x + pad, box.y + 12, { colour: pal.ink, weight: "600" });
  const sub = box.w > 300 ? "pure curves at each load · ● now" : "● now";
  label(ctx, pal, sub, box.x + pad + 36, box.y + 12, { colour: pal.ink3, size: 9 });
  const plot: Box = { x: box.x + pad + 30, y: box.y + 24, w: box.w - pad * 2 - 34, h: box.h - 44 };
  const maxA = 14;
  const maxF = 7000;
  const X = (a: number) => plot.x + plot.w / 2 + (a / maxA) * (plot.w / 2);
  const Y = (f: number) => plot.y + plot.h / 2 - (f / maxF) * (plot.h / 2);
  // Grid.
  for (const a of [-10, -5, 5, 10]) rule(ctx, pal.guide, X(a), plot.y, X(a), plot.y + plot.h);
  for (const f of [-5000, 5000]) rule(ctx, pal.guide, plot.x, Y(f), plot.x + plot.w, Y(f));
  rule(ctx, pal.ink3, plot.x, Y(0), plot.x + plot.w, Y(0));
  rule(ctx, pal.ink3, X(0), plot.y, X(0), plot.y + plot.h);
  ctx.textBaseline = "alphabetic";
  for (const a of [-10, -5, 5, 10]) label(ctx, pal, `${a}°`, X(a), plot.y + plot.h + 12, { align: "center", colour: pal.ink3 });
  label(ctx, pal, "α", plot.x + plot.w, plot.y + plot.h + 12, { align: "right", colour: pal.ink3 });
  for (const f of [-5, 5]) label(ctx, pal, `${f > 0 ? "+" : "−"}${Math.abs(f)}`, plot.x - 6, Y(f * 1000) + 3, { align: "right", colour: pal.ink3 });
  label(ctx, pal, "kN", plot.x - 6, plot.y + 8, { align: "right", colour: pal.ink3 });
  // The curves.
  const wheels = sim.car.state.wheels;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();
  for (let i = 0; i < 4; i++) {
    const c = coefficients(t, wheels[i].Fz, flags.loadSensitivity, wheels[i].surface);
    ctx.beginPath();
    for (let s = 0; s <= 56; s++) {
      const a = -maxA + (2 * maxA * s) / 56;
      const f = pureLateral(t, c, (a * Math.PI) / 180);
      if (s === 0) ctx.moveTo(X(a), Y(f));
      else ctx.lineTo(X(a), Y(f));
    }
    ctx.strokeStyle = i < 2 ? pal.ink2 : pal.ink3;
    ctx.lineWidth = 1;
    ctx.setLineDash(i < 2 ? [] : [3, 2]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
  // Operating points.
  for (let i = 0; i < 4; i++) {
    const w = wheels[i];
    const a = Math.max(-maxA, Math.min(maxA, deg(w.alpha)));
    const x = X(a);
    const y = Y(Math.max(-maxF, Math.min(maxF, w.Fy)));
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = w.rho > 1 ? pal.accent : pal.ink;
    ctx.fill();
    // Fronts label above their dots, rears below; lefts and rights to either side.
    const side = i % 2 ? 1 : -1;
    label(ctx, pal, NAMES[i], x + side * 6, y + (i < 2 ? -5 : 12), {
      align: side > 0 ? "left" : "right",
      colour: pal.ink,
      size: 9,
    });
  }
  // The key, lower right: no curve passes there (Fy > 0 for α > 0).
  const kx = plot.x + plot.w - 4;
  const ky = plot.y + plot.h - 6;
  label(ctx, pal, "front", kx - 30, ky - 12, { align: "right", colour: pal.ink3, size: 9 });
  rule(ctx, pal.ink2, kx - 24, ky - 15, kx, ky - 15);
  label(ctx, pal, "rear", kx - 30, ky, { align: "right", colour: pal.ink3, size: 9 });
  ctx.setLineDash([3, 2]);
  rule(ctx, pal.ink3, kx - 24, ky - 3, kx, ky - 3);
  ctx.setLineDash([]);
}

/** The g-g diagram (the car's accelerations, forward up and left left) and the balance gauge. */
function ggPanel(ctx: CanvasRenderingContext2D, sim: Sim, box: Box, pal: Palette) {
  const pad = 8;
  const s = sim.car.state;
  label(ctx, pal, "g-g", box.x + pad, box.y + 12, { colour: pal.ink, weight: "600" });
  const gaugeH = 46;
  const R = Math.max(20, Math.min((box.w - pad * 2) / 2 - 4, (box.h - 30 - gaugeH) / 2));
  const cx = box.x + box.w / 2;
  const cy = box.y + 22 + R;
  const k = R / 1.25; // 1.25 g at the edge
  for (const g of [0.5, 1]) {
    ctx.beginPath();
    ctx.arc(cx, cy, g * k, 0, Math.PI * 2);
    ctx.strokeStyle = g === 1 ? pal.ink3 : pal.hair;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  label(ctx, pal, "1 g", cx + k * 0.72 + 2, cy - k * 0.72, { colour: pal.ink3, size: 9 });
  rule(ctx, pal.hair, cx - R, cy, cx + R, cy);
  rule(ctx, pal.hair, cx, cy - R, cx, cy + R);
  // The grip level's circle, dashed: μ·g.
  ctx.beginPath();
  ctx.arc(cx, cy, sim.params.tyre.mu * k, 0, Math.PI * 2);
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = pal.ink2;
  ctx.stroke();
  ctx.setLineDash([]);
  const gx = sim.ggX;
  const gy = sim.ggY;
  ctx.beginPath();
  const n = Math.min(gx.count, GG_N);
  for (let j = n - 1; j >= 0; j--) {
    const x = cx - gy.back(j) * k;
    const y = cy - gx.back(j) * k;
    if (j === n - 1) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = pal.ink3;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - (s.ay / G) * k, cy - (s.ax / G) * k, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = pal.ink;
  ctx.fill();
  label(ctx, pal, `${(Math.hypot(s.ax, s.ay) / G).toFixed(2)} g`, box.x + box.w - pad, box.y + 12, {
    align: "right",
    colour: pal.ink,
  });

  // Balance: front minus rear slip angle, + understeer.
  const gy0 = box.y + box.h - gaugeH + 8;
  const gx0 = box.x + pad;
  const gw = box.w - pad * 2;
  label(ctx, pal, "αf − αr", gx0, gy0, { colour: pal.ink, weight: "600" });
  const b = sim.balance;
  label(ctx, pal, b === null ? "straight" : `${signed(b, 1)}°`, gx0 + gw, gy0, {
    align: "right",
    colour: b === null ? pal.ink3 : pal.ink,
  });
  const by = gy0 + 14;
  const range = 6;
  const BX = (d: number) => gx0 + gw / 2 + (d / range) * (gw / 2);
  rule(ctx, pal.ink, gx0, by, gx0 + gw, by);
  for (let d = -range; d <= range; d += 2) rule(ctx, pal.ink3, BX(d), by - (d === 0 ? 6 : 3), BX(d), by + 3);
  label(ctx, pal, "oversteer", gx0, by + 14, { colour: pal.ink3, size: 9 });
  label(ctx, pal, "understeer", gx0 + gw, by + 14, { align: "right", colour: pal.ink3, size: 9 });
  if (b !== null) {
    const x = BX(Math.max(-range, Math.min(range, b)));
    ctx.beginPath();
    ctx.moveTo(x, by - 1);
    ctx.lineTo(x - 5, by - 9);
    ctx.lineTo(x + 5, by - 9);
    ctx.closePath();
    ctx.fillStyle = Math.abs(b) > 1.5 ? pal.accent : pal.ink;
    ctx.fill();
  }
}

/** The telemetry panel: four tyres in the car's layout, then the curve and the g-g. */
export function drawTelemetry(ctx: CanvasRenderingContext2D, sim: Sim, w: number, h: number, dpr: number, pal: Palette) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = pal.paper;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "alphabetic";
  const tyresH = Math.round(h * 0.54);
  const cellW = w / 2;
  const cellH = tyresH / 2;
  for (let i = 0; i < 4; i++) {
    const box = { x: (i % 2) * cellW, y: Math.floor(i / 2) * cellH, w: cellW, h: cellH };
    tyrePanel(ctx, sim, i, box, pal);
  }
  rule(ctx, pal.hair, cellW + 0.5, 0, cellW + 0.5, tyresH);
  rule(ctx, pal.hair, 0, cellH + 0.5, w, cellH + 0.5);
  rule(ctx, pal.ink, 0, tyresH + 0.5, w, tyresH + 0.5);
  const split = Math.round(w * 0.6);
  curvePanel(ctx, sim, { x: 0, y: tyresH, w: split, h: h - tyresH }, pal);
  rule(ctx, pal.hair, split + 0.5, tyresH, split + 0.5, h);
  ggPanel(ctx, sim, { x: split, y: tyresH, w: w - split, h: h - tyresH }, pal);
}

type Channel = { name: string; ring: Ring; min: number; max: number; unit: string; digits: number; zero?: boolean };

/** The traces: the last ten seconds of speed, steering, throttle, brake and yaw rate. */
export function drawTraces(ctx: CanvasRenderingContext2D, sim: Sim, w: number, h: number, dpr: number, pal: Palette, seconds: number, hz: number) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = pal.paper;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "alphabetic";
  const channels: Channel[] = [
    { name: "speed", ring: sim.speed, min: 0, max: 160, unit: "km/h", digits: 0 },
    { name: "steer", ring: sim.steering, min: -20, max: 20, unit: "°", digits: 1, zero: true },
    { name: "throttle", ring: sim.throttleTrace, min: 0, max: 1, unit: "", digits: 2 },
    { name: "brake", ring: sim.brakeTrace, min: 0, max: 1, unit: "", digits: 2 },
    { name: "yaw rate", ring: sim.yaw, min: -80, max: 80, unit: "°/s", digits: 0, zero: true },
  ];
  const labelW = w < 420 ? 62 : 78;
  const valueW = w < 420 ? 64 : 78;
  const plotX = labelW;
  const plotW = w - labelW - valueW;
  const top = 4;
  const bottom = 16;
  const rowH = (h - top - bottom) / channels.length;
  const n = seconds * hz;
  // Seconds.
  for (let s = 1; s < seconds; s++) {
    const x = plotX + plotW - (s / seconds) * plotW;
    rule(ctx, pal.guide, x, top, x, h - bottom);
  }
  label(ctx, pal, `−${seconds} s`, plotX, h - 4, { colour: pal.ink3, size: 9 });
  label(ctx, pal, "now", plotX + plotW, h - 4, { align: "right", colour: pal.ink3, size: 9 });
  channels.forEach((c, r) => {
    const y0 = top + r * rowH;
    const pad = 4;
    const Y = (v: number) => y0 + rowH - pad - ((Math.max(c.min, Math.min(c.max, v)) - c.min) / (c.max - c.min)) * (rowH - 2 * pad);
    rule(ctx, pal.hair, 0, y0 + rowH + 0.5, w, y0 + rowH + 0.5);
    label(ctx, pal, c.name, 0, y0 + rowH / 2 + 4, { colour: pal.ink2 });
    if (c.zero) rule(ctx, pal.hair, plotX, Y(0), plotX + plotW, Y(0));
    const count = Math.min(c.ring.count, n);
    if (count > 1) {
      ctx.beginPath();
      for (let j = count - 1; j >= 0; j--) {
        const x = plotX + plotW - (j / n) * plotW;
        const y = Y(c.ring.back(j));
        if (j === count - 1) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.25;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.fillRect(plotX + plotW - 2, Y(c.ring.back(0)) - 2, 4, 4);
    }
    const now = c.ring.count ? c.ring.back(0) : 0;
    const text = c.max === 1 ? `${Math.round(now * 100)}%` : `${now.toFixed(c.digits)}${c.unit ? " " + c.unit : ""}`;
    label(ctx, pal, text, w, y0 + rowH / 2 + 4, { align: "right", colour: pal.ink });
  });
  rule(ctx, pal.ink3, plotX + plotW + 0.5, top, plotX + plotW + 0.5, h - bottom);
}

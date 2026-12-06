// Drawing the lab with Canvas 2D: the three arenas and the two packet
// timelines. Everything is read from the simulation; nothing here changes it.

import { ARENA, RADIUS, interpDelay, type Sim, type Vec } from "./sim";

export type Inks = {
  paper: string;
  ink: string;
  ink2: string;
  ink3: string;
  hair: string;
  guide: string;
  accent: string;
  mono: string;
};

export function readInks(el: Element, monoProbe: Element): Inks {
  const s = getComputedStyle(el);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return {
    paper: v("--paper"),
    ink: v("--ink"),
    ink2: v("--ink-2"),
    ink3: v("--ink-3"),
    hair: v("--hair"),
    guide: v("--guide"),
    accent: v("--accent"),
    mono: getComputedStyle(monoProbe).fontFamily,
  };
}

/** Sizes a canvas's buffer to its box at the pixel ratio (capped at 2); returns its CSS size. */
export function fit(canvas: HTMLCanvasElement): { w: number; h: number; dpr: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  return { w, h, dpr };
}

/** How long a correction's ghost and a shot's marks stay, in simulated ms. */
const GHOST_MS = 700;
const SHOT_MS = 1400;

function disc(ctx: CanvasRenderingContext2D, k: Inks, p: Vec, s: number, who: 0 | 1) {
  const r = RADIUS * s;
  const size = Math.min(11, Math.round(r * 1.3));
  ctx.beginPath();
  ctx.arc(p.x * s, p.y * s, r, 0, Math.PI * 2);
  if (who === 0) {
    ctx.fillStyle = k.ink;
    ctx.fill();
  } else {
    ctx.fillStyle = k.paper;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = k.ink;
    ctx.stroke();
  }
  ctx.fillStyle = who === 0 ? k.paper : k.ink;
  ctx.font = `600 ${size}px ${k.mono}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(who + 1), p.x * s, p.y * s + 0.5);
}

function ring(ctx: CanvasRenderingContext2D, p: Vec, s: number, color: string, dash: number[], width = 1, r = RADIUS) {
  ctx.beginPath();
  ctx.arc(p.x * s, p.y * s, r * s, 0, Math.PI * 2);
  ctx.setLineDash(dash);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.setLineDash([]);
}

function cross(ctx: CanvasRenderingContext2D, p: Vec, s: number, color: string, n = 5) {
  const x = p.x * s;
  const y = p.y * s;
  ctx.beginPath();
  ctx.moveTo(x - n, y);
  ctx.lineTo(x + n, y);
  ctx.moveTo(x, y - n);
  ctx.lineTo(x, y + n);
  ctx.lineWidth = 1;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function label(ctx: CanvasRenderingContext2D, k: Inks, text: string, x: number, y: number, color = k.ink, align: CanvasTextAlign = "left") {
  ctx.font = `10px ${k.mono}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width;
  const left = align === "left" ? x : align === "right" ? x - w : x - w / 2;
  ctx.fillStyle = k.paper;
  ctx.fillRect(left - 2, y - 6, w + 4, 12);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function grid(ctx: CanvasRenderingContext2D, k: Inks, w: number, h: number, s: number) {
  ctx.fillStyle = k.paper;
  ctx.fillRect(0, 0, w, h);
  ctx.beginPath();
  for (let x = 1; x < ARENA.w; x++) {
    ctx.moveTo(Math.round(x * s) + 0.5, 0);
    ctx.lineTo(Math.round(x * s) + 0.5, h);
  }
  for (let y = 1; y < ARENA.h; y++) {
    ctx.moveTo(0, Math.round(y * s) + 0.5);
    ctx.lineTo(w, Math.round(y * s) + 0.5);
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = k.guide;
  ctx.stroke();
}

/** A client's view: its own player, the other as it shows it, and the machinery behind both. */
export function drawClient(ctx: CanvasRenderingContext2D, k: Inks, w: number, h: number, sim: Sim, me: 0 | 1) {
  const s = w / ARENA.w;
  const c = sim.clients[me];
  const t = sim.techniques;
  const v = sim.view(me);
  const now = sim.now;
  grid(ctx, k, w, h, s);

  // The other player's snapshot buffer: every snapshot in the last delay and a
  // half, the pair being blended joined by a rule.
  if (t.interpolation) {
    const b = c.buffer;
    const oldest = v.renderTime - interpDelay(sim.config.tickRate) * 0.5;
    ctx.fillStyle = k.ink3;
    for (let i = 0; i < b.length; i++) {
      if (b[i].time < oldest) continue;
      ctx.fillRect(b[i].pos.x * s - 1.5, b[i].pos.y * s - 1.5, 3, 3);
    }
    if (v.from !== v.to) {
      const a = b[v.from].pos;
      const d = b[v.to].pos;
      ctx.beginPath();
      ctx.moveTo(a.x * s, a.y * s);
      ctx.lineTo(d.x * s, d.y * s);
      ctx.lineWidth = 1;
      ctx.strokeStyle = k.ink2;
      ctx.stroke();
    }
  }
  disc(ctx, k, v.remote, s, c.other);
  const age = Math.round(now - v.renderTime);
  label(ctx, k, `${v.starved ? "held " : ""}−${age} ms`, v.remote.x * s, v.remote.y * s + RADIUS * s + 10, v.starved ? k.accent : k.ink3, "center");

  // Its own player: where the server last put it (dashed), the last correction
  // (accent: where it was, and the jump), then where it draws it.
  if (t.prediction) ring(ctx, c.serverSelf, s, k.ink3, [2, 3]);
  const fix = c.corrections[c.corrections.length - 1];
  if (fix && now - fix.time < GHOST_MS && t.prediction) {
    const fade = 1 - (now - fix.time) / GHOST_MS;
    ctx.globalAlpha = 0.35 + 0.65 * fade;
    ring(ctx, fix.from, s, k.accent, [3, 2], 1.5);
    ctx.beginPath();
    ctx.moveTo(fix.from.x * s, fix.from.y * s);
    ctx.lineTo(fix.to.x * s, fix.to.y * s);
    ctx.strokeStyle = k.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Shots: the line to where it aimed, then the server's verdict when it arrives.
  for (const f of c.fired) {
    if (now - f.time > SHOT_MS) continue;
    ctx.beginPath();
    ctx.moveTo(f.from.x * s, f.from.y * s);
    ctx.lineTo(f.target.x * s, f.target.y * s);
    ctx.lineWidth = 1;
    ctx.strokeStyle = k.ink;
    ctx.setLineDash([1, 2]);
    ctx.stroke();
    ctx.setLineDash([]);
    cross(ctx, f.target, s, k.accent, 6);
  }
  for (const r of c.results) {
    if (now - r.seen > SHOT_MS) continue;
    if (r.shooter === me) {
      label(ctx, k, r.hit ? "hit" : "miss", r.aim.x * s + 9, r.aim.y * s - 10, r.hit ? k.ink : k.accent);
    } else if (r.hit) {
      ring(ctx, v.self, s, k.accent, [], 1.5, RADIUS * 1.6);
    }
  }
  disc(ctx, k, v.self, s, me);
}

/** The server's view: the truth, its recent ticks, and each shot as it judged it. */
export function drawServer(ctx: CanvasRenderingContext2D, k: Inks, w: number, h: number, sim: Sim) {
  const s = w / ARENA.w;
  const srv = sim.server;
  const now = sim.now;
  grid(ctx, k, w, h, s);
  // The positions it recorded at its last ticks: the rewind history.
  ctx.fillStyle = k.ink3;
  for (const e of srv.history) {
    if (e.time < now - 600) continue;
    for (const p of e.pos) ctx.fillRect(p.x * s - 1, p.y * s - 1, 2, 2);
  }
  for (const shot of srv.shots) {
    if (now - shot.time > SHOT_MS) continue;
    if (shot.rewound) {
      ctx.beginPath();
      ctx.moveTo(shot.rewound.x * s, shot.rewound.y * s);
      ctx.lineTo(shot.current.x * s, shot.current.y * s);
      ctx.setLineDash([1, 2]);
      ctx.strokeStyle = k.ink2;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      ring(ctx, shot.rewound, s, k.accent, [3, 2], 1.5);
      label(ctx, k, `rewound ${Math.round(shot.time - shot.viewTime)} ms`, shot.rewound.x * s, shot.rewound.y * s - RADIUS * s - 9, k.ink2, "center");
    }
    cross(ctx, shot.aim, s, k.accent, 6);
    label(ctx, k, shot.hit ? "HIT" : "MISS", shot.aim.x * s + 9, shot.aim.y * s + 10, shot.hit ? k.ink : k.accent);
  }
  disc(ctx, k, srv.pos[1], s, 1);
  disc(ctx, k, srv.pos[0], s, 0);
}

/**
 * CSS pixels per simulated ms on the timelines: one scale for a wide one and
 * one for a narrow one (under NARROW_PX), so a wider one of either shows more
 * time, never a squeezed picture.
 */
export const NARROW_PX = 600;
export const pxPerMs = (w: number) => (w < NARROW_PX ? 0.5 : 1);
const RIGHT = 10;

/**
 * A connection as a space-time diagram: the client's lane above, the
 * server's below, time running right to "now". Each packet is a line from
 * where it left to where it landed (or, in flight, to where it is now); a lost
 * one stops halfway at a cross.
 */
export function drawTimeline(ctx: CanvasRenderingContext2D, k: Inks, w: number, h: number, sim: Sim, link: 0 | 1) {
  const now = sim.now;
  const yc = 14;
  const ys = h - 24;
  const PX_PER_MS = pxPerMs(w);
  const xAt = (t: number) => w - RIGHT - (now - t) * PX_PER_MS;
  const since = now - (w - RIGHT) / PX_PER_MS - 600;
  ctx.fillStyle = k.paper;
  ctx.fillRect(0, 0, w, h);

  // The grid: a rule every 100 ms back from now, a label every 500 ms.
  ctx.beginPath();
  for (let d = 0; w - RIGHT - d * PX_PER_MS > 0; d += 100) {
    const x = Math.round(w - RIGHT - d * PX_PER_MS) + 0.5;
    ctx.moveTo(x, yc);
    ctx.lineTo(x, ys);
  }
  ctx.strokeStyle = k.guide;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = `9px ${k.mono}`;
  ctx.fillStyle = k.ink3;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  for (let d = 500; w - RIGHT - d * PX_PER_MS > 40; d += 500) {
    const x = w - RIGHT - d * PX_PER_MS;
    const text = `−${d} ms`;
    const tw = ctx.measureText(text).width;
    if (x - tw / 2 < 34) break; // clear of the lane labels
    ctx.fillStyle = k.ink3;
    ctx.fillText(text, x, h - 7);
  }

  // The lanes.
  ctx.beginPath();
  ctx.moveTo(0, yc + 0.5);
  ctx.lineTo(w - RIGHT, yc + 0.5);
  ctx.moveTo(0, ys + 0.5);
  ctx.lineTo(w - RIGHT, ys + 0.5);
  ctx.strokeStyle = k.ink;
  ctx.stroke();
  // The server's ticks.
  ctx.beginPath();
  for (const t of sim.ticks) {
    if (t < since) continue;
    const x = Math.round(xAt(t)) + 0.5;
    ctx.moveTo(x, ys);
    ctx.lineTo(x, ys + 4);
  }
  ctx.stroke();

  // Packets.
  const up = new Path2D();
  const down = new Path2D();
  const lost: [number, number][] = [];
  const fires: number[] = [];
  const heads: [number, number][] = [];
  for (const p of sim.log) {
    if (p.link !== link || p.arrive < since) continue;
    const [y0, y1] = p.up ? [yc, ys] : [ys, yc];
    const x0 = xAt(p.sent);
    const x1 = xAt(p.arrive);
    const span = Math.max(1, p.arrive - p.sent);
    const path = p.up ? up : down;
    if (p.fire) fires.push(x0);
    if (p.lost) {
      const mid = p.sent + span / 2;
      const f = Math.min(1, (now - p.sent) / span);
      const end = Math.min(0.5, f);
      path.moveTo(x0, y0);
      path.lineTo(x0 + (x1 - x0) * end, y0 + (y1 - y0) * end);
      if (now >= mid) lost.push([x0 + (x1 - x0) * 0.5, (y0 + y1) / 2]);
      continue;
    }
    if (now >= p.arrive) {
      path.moveTo(x0, y0);
      path.lineTo(x1, y1);
    } else {
      const f = (now - p.sent) / span;
      const x = x0 + (x1 - x0) * f;
      const y = y0 + (y1 - y0) * f;
      path.moveTo(x0, y0);
      path.lineTo(x, y);
      heads.push([x, y]);
    }
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = k.ink;
  ctx.stroke(up);
  ctx.strokeStyle = k.ink3;
  ctx.setLineDash([3, 2]);
  ctx.stroke(down);
  ctx.setLineDash([]);
  ctx.fillStyle = k.ink;
  for (const [x, y] of heads) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  ctx.strokeStyle = k.accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const [x, y] of lost) {
    ctx.moveTo(x - 3.5, y - 3.5);
    ctx.lineTo(x + 3.5, y + 3.5);
    ctx.moveTo(x + 3.5, y - 3.5);
    ctx.lineTo(x - 3.5, y + 3.5);
  }
  ctx.stroke();
  ctx.fillStyle = k.accent;
  for (const x of fires) {
    ctx.beginPath();
    ctx.moveTo(x, yc - 5);
    ctx.lineTo(x + 3.5, yc - 1.5);
    ctx.lineTo(x, yc + 2);
    ctx.lineTo(x - 3.5, yc - 1.5);
    ctx.fill();
  }
  // Corrections on the client's lane.
  for (const c of sim.clients[link].corrections) {
    if (c.time < since) continue;
    const x = xAt(c.time);
    ctx.beginPath();
    ctx.moveTo(x - 3.5, yc - 9);
    ctx.lineTo(x + 3.5, yc - 9);
    ctx.lineTo(x, yc - 3);
    ctx.fill();
  }
  // Now.
  ctx.fillStyle = k.ink;
  ctx.fillRect(w - RIGHT, yc - 4, 1, ys - yc + 8);
  ctx.font = `9px ${k.mono}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText("now", w - RIGHT + 1, h - 7);
}

// The gait diagram, in the site's print style: one row per leg, time running
// right to the present, an ink bar wherever that foot is on the ground (its
// stance) and paper where it swings. A step that had to break the clock (an
// emergency step) is marked in orange; a change of pattern gets a hairline and
// its name. It reads from a ring buffer the simulation fills once per step.

import type { FixedPattern } from "../core/gait";

/** Seconds of history kept (at the simulation's 120 steps a second). */
export const HISTORY_STEPS = 120 * 6;

export class GaitHistory {
  /** contact[step * legs + leg]: 1 on the ground, 0 in the air, 2 lifted out of turn. */
  contact: Uint8Array;
  pattern: (FixedPattern | null)[];
  head = 0;
  filled = 0;
  constructor(public legs: number) {
    this.contact = new Uint8Array(HISTORY_STEPS * legs);
    this.pattern = new Array(HISTORY_STEPS).fill(null);
  }
  push(contacts: boolean[], emergency: boolean[], pattern: FixedPattern) {
    const row = this.head * this.legs;
    for (let i = 0; i < this.legs; i++) this.contact[row + i] = contacts[i] ? 1 : emergency[i] ? 2 : 0;
    this.pattern[this.head] = pattern;
    this.head = (this.head + 1) % HISTORY_STEPS;
    this.filled = Math.min(HISTORY_STEPS, this.filled + 1);
  }
}

const INK = "#0b0c0e";
const INK3 = "#5b6169";
const HAIR = "rgba(11,12,14,0.16)";
const ACCENT = "#ff3f0f";
const PAPER = "#eef1f2";

export function drawGaitChart(
  canvas: HTMLCanvasElement,
  h: GaitHistory,
  names: string[],
  /** How many seconds to show, from the right edge back. */
  seconds: number,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  const n = h.legs;
  const left = 26;
  const right = 6;
  const top = 4;
  const bottom = 14;
  const rowH = (H - top - bottom) / n;
  const plotW = W - left - right;
  const steps = Math.min(h.filled, Math.round(seconds * 120));
  const span = Math.round(seconds * 120);
  const x0 = left + plotW * (1 - steps / span);
  const dx = plotW / span;

  ctx.font = "9px ui-monospace, 'IBM Plex Mono', Menlo, monospace";
  ctx.textBaseline = "middle";
  // Rows: label, hairline.
  for (let i = 0; i < n; i++) {
    const y = top + i * rowH;
    ctx.fillStyle = INK3;
    ctx.fillText(names[i], 2, y + rowH / 2);
    ctx.fillStyle = HAIR;
    ctx.fillRect(left, y + rowH - 0.5, plotW, 0.5);
  }
  // Seconds ticks along the bottom.
  ctx.fillStyle = INK3;
  ctx.textBaseline = "alphabetic";
  for (let s = 0; s <= seconds; s++) {
    const x = left + plotW - s * 120 * dx;
    ctx.fillStyle = HAIR;
    ctx.fillRect(x, top, 0.5, H - top - bottom);
    ctx.fillStyle = INK3;
    ctx.fillText(s === 0 ? "now" : `−${s}s`, Math.max(left, x - (s === 0 ? 18 : 10)), H - 3);
  }
  // Bars: runs of stance per leg.
  for (let i = 0; i < n; i++) {
    const y = top + i * rowH + rowH * 0.18;
    const bh = rowH * 0.64;
    let runStart = -1;
    for (let k = 0; k <= steps; k++) {
      const idx = (h.head - steps + k + HISTORY_STEPS) % HISTORY_STEPS;
      const v = k < steps ? h.contact[idx * n + i] : 0;
      if (v === 1 && runStart < 0) runStart = k;
      if ((v !== 1 || k === steps) && runStart >= 0) {
        ctx.fillStyle = INK;
        ctx.fillRect(x0 + runStart * dx, y, Math.max(1, (k - runStart) * dx), bh);
        runStart = -1;
      }
      if (v === 2) {
        ctx.fillStyle = ACCENT;
        ctx.fillRect(x0 + k * dx, y + bh * 0.35, Math.max(1, dx), bh * 0.3);
      }
    }
  }
  // Pattern changes.
  ctx.font = "8.5px ui-monospace, 'IBM Plex Mono', Menlo, monospace";
  let last: FixedPattern | null = null;
  for (let k = 0; k < steps; k++) {
    const idx = (h.head - steps + k + HISTORY_STEPS) % HISTORY_STEPS;
    const p = h.pattern[idx];
    if (last && p !== last) {
      const x = x0 + k * dx;
      ctx.fillStyle = ACCENT;
      ctx.fillRect(x, top, 1, H - top - bottom);
      const label = p ?? "";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = PAPER;
      ctx.fillRect(x + 1, top, tw + 6, 11);
      ctx.fillStyle = INK;
      ctx.fillText(label, x + 4, top + 8.5);
    }
    last = p;
  }
}

// The plan: the wave seen from above on a 2D canvas, printed like the site.
// A decided cell shows its tile's drawing; an undecided one is shaded by its
// entropy (paler: more tiles left) with the count written in it; the
// propagation wave glows orange as it passes; a cell left with nothing is
// filled orange. The visitor's constraints are marked in the corners.

import { count, first } from "../core/bitset";
import type { Rules } from "../core/rules";

export type PlanView = {
  size: number;
  rules: Rules;
  domains: Uint32Array;
  heat: Float32Array;
  selected: number;
  cursor: number;
  showCursor: boolean;
  entropy: boolean;
  numbers: boolean;
  paint: [number, number][];
  forbid: [number, number][];
  path: [number, number] | null;
  /** A contradiction in the step under the playhead, or -1. */
  contradiction: number;
  /** A path end chosen while the other is not yet. */
  pending: { end: number; cell: number } | null;
};

const PAPER = "#eef1f2";
const INK = "#0b0c0e";
const ACCENT = "#ff3f0f";

/** Shade of an undecided cell: paper for all tiles left, darker toward one. */
function shade(f: number): string {
  const a = [238, 241, 242];
  const b = [150, 156, 163];
  const t = 1 - Math.pow(f, 0.8);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
}

export function drawPlan(ctx: CanvasRenderingContext2D, cssSize: number, dpr: number, v: PlanView) {
  const { size: n, rules, domains } = v;
  const w = rules.words;
  const theme = rules.theme;
  const cell = cssSize / n;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, cssSize, cssSize);
  const logN = Math.log(Math.max(2, count(rules.all, 0, w)));
  const fontPx = Math.max(7, Math.min(13, cell * 0.42));
  ctx.font = `${fontPx}px "IBM Plex Mono", ui-monospace, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let c = 0; c < n * n; c++) {
    const x = (c % n) * cell;
    const y = Math.floor(c / n) * cell;
    const k = count(domains, c * w, w);
    if (k === 1) {
      const grid = rules.variants[first(domains, c * w, w)].grid;
      const s = cell / 3;
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = theme.colors[grid[j][i]] ?? "#999";
          ctx.fillRect(x + i * s, y + j * s, s + 0.4, s + 0.4);
        }
      }
    } else if (k === 0) {
      ctx.fillStyle = ACCENT;
      ctx.fillRect(x, y, cell, cell);
    } else {
      ctx.fillStyle = v.entropy ? shade(Math.log(k) / logN) : PAPER;
      ctx.fillRect(x, y, cell, cell);
    }
    const heat = v.heat[c];
    if (heat > 0.02 && k !== 1) {
      ctx.fillStyle = `rgba(255,63,15,${Math.min(1, heat) * 0.75})`;
      ctx.fillRect(x, y, cell, cell);
    }
    if (k !== 1 && v.numbers && cell >= 15) {
      ctx.fillStyle = k === 0 ? PAPER : heat > 0.5 ? PAPER : INK;
      ctx.fillText(String(k), x + cell / 2, y + cell / 2 + 0.5);
    }
  }
  // Hairlines between cells.
  ctx.strokeStyle = "rgba(11,12,14,0.16)";
  ctx.lineWidth = 1 / dpr;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = Math.round(i * cell * dpr) / dpr;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, cssSize);
    ctx.moveTo(0, p);
    ctx.lineTo(cssSize, p);
  }
  ctx.stroke();
  // Constraints.
  const corner = (c: number) => [(c % n) * cell, Math.floor(c / n) * cell] as const;
  const mark = Math.max(5, cell * 0.32);
  for (const [c] of v.paint) {
    const [x, y] = corner(c);
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + mark, y);
    ctx.lineTo(x, y + mark);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  for (const [c] of v.forbid) {
    const [x, y] = corner(c);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    const m = mark * 0.8;
    ctx.beginPath();
    ctx.moveTo(x + cell - m - 2, y + 2);
    ctx.lineTo(x + cell - 2, y + m + 2);
    ctx.moveTo(x + cell - 2, y + 2);
    ctx.lineTo(x + cell - m - 2, y + m + 2);
    ctx.stroke();
  }
  if (v.path) {
    v.path.forEach((c, i) => {
      const [x, y] = corner(c);
      const r = Math.max(6, cell * 0.3);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(x + cell / 2, y + cell / 2, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PAPER;
      ctx.font = `600 ${Math.round(r * 1.2)}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.fillText(i ? "B" : "A", x + cell / 2, y + cell / 2 + 0.5);
    });
  }
  if (v.pending) {
    const [x, y] = corner(v.pending.cell);
    const r = Math.max(6, cell * 0.3);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.arc(x + cell / 2, y + cell / 2, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = INK;
    ctx.font = `600 ${Math.round(r * 1.2)}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.fillText(v.pending.end ? "B" : "A", x + cell / 2, y + cell / 2 + 0.5);
  }
  // The cell where the step under the playhead hit a contradiction (emptied, or cut off from the walk).
  if (v.contradiction >= 0) {
    const [x, y] = corner(v.contradiction);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
    ctx.fillStyle = ACCENT;
    ctx.font = `600 ${Math.round(Math.max(9, cell * 0.5))}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.fillText("!", x + cell / 2, y + cell / 2 + 0.5);
  }
  // Selection and keyboard cursor.
  if (v.selected >= 0) {
    const [x, y] = corner(v.selected);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x + 1.25, y + 1.25, cell - 2.5, cell - 2.5);
  }
  if (v.showCursor && v.cursor >= 0) {
    const [x, y] = corner(v.cursor);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(x - 1, y - 1, cell + 2, cell + 2);
    ctx.setLineDash([]);
  }
}

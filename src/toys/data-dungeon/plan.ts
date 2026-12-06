// The plan on a canvas: the level drawn from its data (each cell's map
// character, its light as a grey, doors across their recess, things), then
// the player and the brush's cursor on top. The static part is drawn once a
// level into a layer; each frame copies it and adds what moves. PlanSvg in
// Workspace.tsx draws the same picture for the face.

import type { Level } from "./runtime/level";
import type { World } from "./runtime/world";

const PAPER = "#eef1f2";
const INK = "#0b0c0e";
const ACCENT = "#ff3f0f";
const FAINT = "#666c74";

export function drawPlanLayer(layer: HTMLCanvasElement, level: Level, text: string, cssW: number, dpr: number, font: string) {
  const s = cssW / level.w;
  layer.width = Math.round(cssW * dpr);
  layer.height = Math.round(level.h * s * dpr);
  const g = layer.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, cssW, level.h * s);
  g.font = `${Math.max(7, s * 0.62)}px ${font}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (let y = 0; y < level.h; y++) {
    for (let x = 0; x < level.w; x++) {
      const i = y * level.w + x;
      const k = level.kind[i];
      const ch = text[level.source.rows[y] + x];
      if (k === 1) {
        g.fillStyle = INK;
        g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
        g.fillStyle = "#5b6169";
      } else {
        const shade = (1 - level.light[i]) * 0.22;
        if (shade > 0.005) {
          g.fillStyle = `rgba(11,12,14,${shade})`;
          g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
        }
        if (k === 2) {
          g.fillStyle = level.locked[i] ? ACCENT : INK;
          if (level.axis[i] === 1) g.fillRect(x * s, y * s + s * 0.38, s, s * 0.24);
          else g.fillRect(x * s + s * 0.38, y * s, s * 0.24, s);
        }
        g.fillStyle = "#9aa0a7";
      }
      if (k !== 2) g.fillText(ch, x * s + s / 2, y * s + s * 0.55);
    }
  }
}

export function drawPlan(
  canvas: HTMLCanvasElement,
  layer: HTMLCanvasElement,
  world: World,
  pose: { x: number; y: number; angle: number },
  cursor: { x: number; y: number } | null,
  stale: boolean,
  dpr: number,
) {
  const g = canvas.getContext("2d")!;
  if (canvas.width !== layer.width || canvas.height !== layer.height) {
    canvas.width = layer.width;
    canvas.height = layer.height;
  }
  const level = world.level;
  const s = layer.width / dpr / level.w;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalAlpha = stale ? 0.45 : 1;
  g.drawImage(layer, 0, 0);
  g.globalAlpha = 1;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let i = 0; i < level.kind.length; i++) {
    if (level.kind[i] !== 2 || world.open[i] === 0) continue;
    // An opening door: clear the part that has slid away.
    const x = i % level.w;
    const y = (i / level.w) | 0;
    g.fillStyle = PAPER;
    const o = world.open[i];
    if (level.axis[i] === 1) g.fillRect(x * s, y * s + s * 0.36, s * o, s * 0.28);
    else g.fillRect(x * s + s * 0.36, y * s, s * 0.28, s * o);
  }
  for (const t of world.things) {
    if (t.taken) continue;
    const glow = t.type === "gem" || t.type === "key" || t.type === "lamp";
    g.fillStyle = glow ? ACCENT : FAINT;
    g.beginPath();
    g.arc(t.x * s, t.y * s, Math.max(1.6, s * (glow ? 0.17 : 0.22)), 0, Math.PI * 2);
    g.fill();
  }
  const px = pose.x * s;
  const py = pose.y * s;
  g.fillStyle = "rgba(255, 63, 15, 0.16)";
  g.beginPath();
  g.moveTo(px, py);
  g.arc(px, py, s * 3, pose.angle - 0.58, pose.angle + 0.58);
  g.closePath();
  g.fill();
  g.save();
  g.translate(px, py);
  g.rotate(pose.angle);
  g.fillStyle = ACCENT;
  g.strokeStyle = INK;
  g.lineWidth = 1;
  const k = Math.max(4, s * 0.45);
  g.beginPath();
  g.moveTo(k, 0);
  g.lineTo(-k * 0.7, -k * 0.65);
  g.lineTo(-k * 0.7, k * 0.65);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  if (cursor) {
    g.strokeStyle = ACCENT;
    g.lineWidth = 2;
    g.strokeRect(cursor.x * s + 1, cursor.y * s + 1, s - 2, s - 2);
  }
}

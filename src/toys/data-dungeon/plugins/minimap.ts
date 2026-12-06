// Minimap: the level from above in the view's top-left corner, with the
// player's heading and field of view, doors as they open, and the things.

import type { Plugin } from "../runtime/api";

const PAPER = "rgba(238, 241, 242, 0.92)";
const INK = "#0b0c0e";
const ACCENT = "#ff3f0f";

const minimap: Plugin = {
  id: "minimap",
  name: "Minimap",
  onRenderOverlay({ world }, g, view) {
    const cell = Math.max(3, Math.min(7, Math.floor(Math.min(view.width * 0.3, 168) / world.width)));
    const w = world.width * cell;
    const h = world.height * cell;
    const x0 = 10;
    const y0 = 10;
    g.fillStyle = PAPER;
    g.fillRect(x0 - 4, y0 - 4, w + 8, h + 8);
    for (let y = 0; y < world.height; y++) {
      for (let x = 0; x < world.width; x++) {
        const c = world.cell(x, y);
        if (c.kind === "wall") {
          g.fillStyle = INK;
          g.fillRect(x0 + x * cell, y0 + y * cell, cell, cell);
        } else if (c.kind === "door") {
          g.fillStyle = c.locked ? ACCENT : INK;
          g.globalAlpha = 1 - c.open * 0.8;
          g.fillRect(x0 + x * cell + 1, y0 + y * cell + 1, cell - 2, cell - 2);
          g.globalAlpha = 1;
        }
      }
    }
    for (const t of world.things) {
      if (t.taken) continue;
      g.fillStyle = t.pickup ? ACCENT : "#666c74";
      g.fillRect(x0 + t.x * cell - 1, y0 + t.y * cell - 1, 2, 2);
    }
    const { x, y, angle } = world.player;
    const px = x0 + x * cell;
    const py = y0 + y * cell;
    const reach = cell * 3;
    g.fillStyle = "rgba(255, 63, 15, 0.18)";
    g.beginPath();
    g.moveTo(px, py);
    g.arc(px, py, reach, angle - 0.58, angle + 0.58);
    g.closePath();
    g.fill();
    g.fillStyle = ACCENT;
    g.beginPath();
    g.moveTo(px + Math.cos(angle) * 5, py + Math.sin(angle) * 5);
    g.lineTo(px + Math.cos(angle + 2.5) * 4, py + Math.sin(angle + 2.5) * 4);
    g.lineTo(px + Math.cos(angle - 2.5) * 4, py + Math.sin(angle - 2.5) * 4);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1;
    g.strokeRect(x0 - 3.5, y0 - 3.5, w + 7, h + 7);
  },
};

export default minimap;

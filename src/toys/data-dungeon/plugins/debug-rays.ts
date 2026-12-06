// Debug rays: the renderer's rays from above, around the player: every
// eighth ray drawn, every hit marked (x-faces orange, y-faces grey), and
// the depth buffer as a strip along the view's foot. Use names what the
// centre ray hit.

import type { Plugin } from "../runtime/api";

const INK = "#0b0c0e";
const ACCENT = "#ff3f0f";
const SCALE = 13; // pixels a cell
const R = 70; // the inset's half-size

const debugRays: Plugin = {
  id: "debug-rays",
  name: "Debug rays",
  onRenderOverlay({ world }, g, view) {
    const cx = view.width - R - 10;
    const cy = R + 10;
    const { x: px, y: py } = world.player;
    g.fillStyle = "rgba(238, 241, 242, 0.92)";
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    g.save();
    g.beginPath();
    g.rect(cx - R, cy - R, R * 2, R * 2);
    g.clip();
    // The grid around the player.
    const span = Math.ceil(R / SCALE) + 1;
    for (let y = Math.floor(py) - span; y <= Math.floor(py) + span; y++) {
      for (let x = Math.floor(px) - span; x <= Math.floor(px) + span; x++) {
        const c = world.cell(x, y);
        const sx = cx + (x - px) * SCALE;
        const sy = cy + (y - py) * SCALE;
        if (c.kind !== "open") {
          g.fillStyle = c.kind === "door" ? "rgba(11, 12, 14, 0.35)" : "rgba(11, 12, 14, 0.8)";
          g.fillRect(sx, sy, SCALE, SCALE);
        }
        g.strokeStyle = "rgba(11, 12, 14, 0.12)";
        g.strokeRect(sx + 0.5, sy + 0.5, SCALE, SCALE);
      }
    }
    g.lineWidth = 1;
    view.rays.forEach((ray, i) => {
      const hx = cx + (ray.x - px) * SCALE;
      const hy = cy + (ray.y - py) * SCALE;
      if (i % 8 === 0 || i === view.rays.length - 1) {
        g.strokeStyle = "rgba(255, 63, 15, 0.55)";
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(hx, hy);
        g.stroke();
      }
      g.fillStyle = ray.side ? "#666c74" : ACCENT;
      g.fillRect(hx - 1, hy - 1, 2, 2);
    });
    g.restore();
    g.strokeStyle = INK;
    g.strokeRect(cx - R + 0.5, cy - R + 0.5, R * 2 - 1, R * 2 - 1);
    g.fillStyle = INK;
    g.fillRect(cx - 2, cy - 2, 4, 4);

    // The depth buffer: near is dark, far is pale.
    const n = view.rays.length;
    const bar = view.width / n;
    for (let i = 0; i < n; i++) {
      const d = Math.min(1, view.rays[i].distance / 12);
      const v = Math.round(20 + d * 215);
      g.fillStyle = `rgb(${v} ${v} ${v})`;
      g.fillRect(i * bar, view.height - 8, bar + 0.5, 8);
    }
  },
  onInteract({ commands }, target) {
    const what = target.cell.kind === "open" ? "nothing" : `${target.cell.material} ${target.cell.kind}`;
    commands.say(`Centre ray: ${what} at ${target.distance.toFixed(2)} cells`);
  },
};

export default debugRays;

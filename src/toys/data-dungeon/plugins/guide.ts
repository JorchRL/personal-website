// Guide: marks the nearest pickup not yet taken. In sight, a bracket around
// it; behind a wall or out of view, an arrow on a ring around the view's
// centre pointing the way (up is ahead). With the distance in cells.

import type { Plugin, Thing } from "../runtime/api";

const ACCENT = "#ff3f0f";
let nearest: Thing | null = null;

const guide: Plugin = {
  id: "guide",
  name: "Guide",
  onTick({ world }) {
    const { x, y } = world.player;
    let best = Infinity;
    nearest = null;
    for (const t of world.things) {
      if (!t.pickup || t.taken) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < best) {
        best = d;
        nearest = t;
      }
    }
  },
  detach() {
    nearest = null;
  },
  onRenderOverlay({ world }, g, view) {
    if (!nearest) return;
    const { x, y, angle } = world.player;
    const distance = Math.hypot(nearest.x - x, nearest.y - y);
    const label = `${nearest.type} ${distance.toFixed(1)}`;
    g.font = "600 11px ui-monospace, Menlo, monospace";
    g.lineWidth = 2;
    g.strokeStyle = ACCENT;
    g.fillStyle = ACCENT;
    const p = view.project(nearest.x, nearest.y, 0.25);
    const inView = p && !p.occluded && p.x > 0 && p.x < view.width;
    if (p && inView) {
      const s = Math.max(10, Math.min(60, (view.height * 0.35) / p.depth));
      const corner = s * 0.35;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        g.beginPath();
        g.moveTo(p.x + sx * s, p.y + sy * s - sy * corner);
        g.lineTo(p.x + sx * s, p.y + sy * s);
        g.lineTo(p.x + sx * s - sx * corner, p.y + sy * s);
        g.stroke();
      }
      g.fillText(label, p.x + s + 4, p.y - s + 10);
      return;
    }
    // Out of sight: an arrow on a ring around the view's centre, toward it.
    let rel = Math.atan2(nearest.y - y, nearest.x - x) - angle;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const cx = view.width / 2;
    const cy = view.height / 2;
    const r = Math.min(cx, cy) * 0.78;
    // Up the screen is ahead.
    const a = rel - Math.PI / 2;
    const ax = cx + Math.cos(a) * r;
    const ay = cy + Math.sin(a) * r;
    g.save();
    g.translate(ax, ay);
    g.rotate(a);
    g.beginPath();
    g.moveTo(10, 0);
    g.lineTo(-6, -7);
    g.lineTo(-6, 7);
    g.closePath();
    g.fill();
    g.restore();
    g.textAlign = ax > cx ? "right" : "left";
    g.fillText(label, ax + (ax > cx ? -14 : 14), ay + 4);
  },
};

export default guide;

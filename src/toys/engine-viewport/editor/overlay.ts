// The viewport's 2D overlay, drawn over the render on its own canvas at the
// screen's pixel ratio: the transform gizmo of the selection, an icon for
// each light and the camera (what the pointer picks for nodes that have no
// surface), and the axis triad in the corner. Lines stay crisp whatever the
// render scale. The geometry comes from core/gizmo.ts.

import { gizmoFrame, planeSquare, ringPoints, type GizmoMode, type Handle, type Space } from "../core/gizmo";
import { kindOf } from "../core/kinds";
import { add, column, madd, mat3Vec, normalize, project, scale, viewBasis, type Vec3, type View } from "../core/math";
import { walk, worldTransform, type Scene } from "../core/scene";

export const AXIS_COLORS = ["#ee4b4b", "#6fd13a", "#3d8bff"];
const SIG = "#ff6a1f";
const HOT = "#ffd84a";

export type Icon = { id: string; x: number; y: number; kind: string };

/** Screen positions of the nodes drawn as icons (lights, camera). */
export function icons(scene: Scene, view: View, w: number, h: number): Icon[] {
  const out: Icon[] = [];
  walk(scene.nodes, (n) => {
    const c = kindOf(n.kind).category;
    if (n.hidden || (c !== "light" && c !== "camera")) return;
    const p = project(view, worldTransform(scene, n.id).t, w, h);
    if (p.z > 0.05 && p.x > -20 && p.y > -20 && p.x < w + 20 && p.y < h + 20) out.push({ id: n.id, x: p.x, y: p.y, kind: n.kind });
  });
  return out;
}

/** The corner triad: centre, and each axis's end, front to back. */
export function triad(view: View, h: number) {
  const { right, up, forward } = viewBasis(view);
  const cx = 44;
  const cy = h - 44;
  const len = 26;
  return {
    cx,
    cy,
    axes: [0, 1, 2]
      .map((i) => {
        const a: Vec3 = [0, 0, 0];
        a[i] = 1;
        return { i, x: cx + (a[0] * right[0] + a[1] * right[1] + a[2] * right[2]) * len, y: cy - (a[0] * up[0] + a[1] * up[1] + a[2] * up[2]) * len, z: a[0] * forward[0] + a[1] * forward[1] + a[2] * forward[2] };
      })
      .sort((p, q) => q.z - p.z),
  };
}

export type OverlayInput = {
  scene: Scene;
  view: View;
  w: number;
  h: number;
  dpr: number;
  selection: string | null;
  gizmo: GizmoMode;
  space: Space;
  hot: Handle | null;
  active: Handle | null;
  showGizmo: boolean;
};

export function drawOverlay(ctx: CanvasRenderingContext2D, o: OverlayInput) {
  const { view, w, h, dpr } = o;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const P = (p: Vec3) => project(view, p, w, h);

  // ---- lights and the camera ----
  for (const ic of icons(o.scene, view, w, h)) {
    const sel = ic.id === o.selection;
    ctx.strokeStyle = sel ? SIG : "rgba(230,232,235,.85)";
    ctx.fillStyle = sel ? SIG : "rgba(230,232,235,.85)";
    ctx.lineWidth = sel ? 1.6 : 1.2;
    const world = worldTransform(o.scene, ic.id);
    if (ic.kind === "pointLight") {
      ctx.beginPath();
      ctx.arc(ic.x, ic.y, 5, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(ic.x + Math.cos(a) * 8, ic.y + Math.sin(a) * 8);
        ctx.lineTo(ic.x + Math.cos(a) * 11, ic.y + Math.sin(a) * 11);
        ctx.stroke();
      }
    } else if (ic.kind === "directionalLight") {
      ctx.beginPath();
      ctx.arc(ic.x, ic.y, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ic.x, ic.y, 2, 0, Math.PI * 2);
      ctx.fill();
      // Its direction: an arrow down its local −Y.
      const dir = normalize(mat3Vec(world.m, [0, -1, 0]));
      const tip = P(madd(world.t, dir, 1.2));
      if (tip.z > 0) {
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(ic.x, ic.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      // The camera: its frustum's near end, pointing down its −Z.
      const f = normalize(mat3Vec(world.m, [0, 0, -1]));
      const r = normalize(mat3Vec(world.m, [1, 0, 0]));
      const u = normalize(mat3Vec(world.m, [0, 1, 0]));
      const d = 0.5;
      const s = 0.22;
      const c = madd(world.t, f, d);
      const corners = [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ].map(([a, b]) => P(add(c, add(scale(r, a * s * 1.5), scale(u, b * s)))));
      if (corners.every((q) => q.z > 0)) {
        ctx.beginPath();
        corners.forEach((q) => {
          ctx.moveTo(ic.x, ic.y);
          ctx.lineTo(q.x, q.y);
        });
        corners.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.closePath();
        ctx.stroke();
      }
      ctx.fillRect(ic.x - 3, ic.y - 3, 6, 6);
    }
  }

  // ---- the gizmo ----
  if (o.showGizmo && o.selection) {
    const world = worldTransform(o.scene, o.selection);
    const f = gizmoFrame(world, o.space, o.gizmo, view, h);
    const c = P(f.origin);
    if (c.z > 0) {
      const color = (i: number, handle: Handle) => (o.active === handle || o.hot === handle ? HOT : AXIS_COLORS[i]);
      if (o.gizmo === "rotate") {
        for (const i of [0, 1, 2] as const) {
          const name = (["x", "y", "z"] as const)[i];
          const pts = ringPoints(f, i, 64);
          ctx.strokeStyle = color(i, name);
          // The near half bold, the far half faint.
          for (let k = 1; k < pts.length; k++) {
            const a = P(pts[k - 1]);
            const b = P(pts[k]);
            const mid = scale(add(pts[k - 1], pts[k]), 0.5);
            const front = (mid[0] - f.origin[0]) * (view.eye[0] - f.origin[0]) + (mid[1] - f.origin[1]) * (view.eye[1] - f.origin[1]) + (mid[2] - f.origin[2]) * (view.eye[2] - f.origin[2]) >= 0;
            ctx.globalAlpha = front || o.active === name ? 1 : 0.3;
            ctx.lineWidth = o.active === name || o.hot === name ? 3 : 2;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(c.x, c.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        if (o.gizmo === "translate") {
          for (const [plane, i] of [
            ["xy", 2],
            ["yz", 0],
            ["zx", 1],
          ] as const) {
            const sq = planeSquare(f, plane).map(P);
            ctx.fillStyle = o.hot === plane || o.active === plane ? "rgba(255,216,74,.55)" : `${AXIS_COLORS[i]}55`;
            ctx.strokeStyle = o.hot === plane || o.active === plane ? HOT : AXIS_COLORS[i];
            ctx.lineWidth = 1;
            ctx.beginPath();
            sq.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }
        for (const i of [0, 1, 2] as const) {
          const name = (["x", "y", "z"] as const)[i];
          const tip = P(madd(f.origin, f.axes[i], f.size));
          if (tip.z <= 0) continue;
          ctx.strokeStyle = color(i, name);
          ctx.fillStyle = color(i, name);
          ctx.lineWidth = o.hot === name || o.active === name ? 3 : 2;
          ctx.beginPath();
          ctx.moveTo(c.x, c.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.stroke();
          const dx = tip.x - c.x;
          const dy = tip.y - c.y;
          const l = Math.hypot(dx, dy) || 1;
          const ux = dx / l;
          const uy = dy / l;
          if (o.gizmo === "translate") {
            ctx.beginPath();
            ctx.moveTo(tip.x + ux * 9, tip.y + uy * 9);
            ctx.lineTo(tip.x - uy * 5, tip.y + ux * 5);
            ctx.lineTo(tip.x + uy * 5, tip.y - ux * 5);
            ctx.closePath();
            ctx.fill();
          } else ctx.fillRect(tip.x - 4.5, tip.y - 4.5, 9, 9);
        }
        ctx.strokeStyle = o.hot === "view" || o.active === "view" ? HOT : "#e6e8eb";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (o.gizmo === "scale") ctx.rect(c.x - 6, c.y - 6, 12, 12);
        else ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      // The local axes, faint, when the gizmo shows world axes on a turned node.
      if (o.space === "world" && o.gizmo === "translate") {
        ctx.globalAlpha = 0.25;
        for (const i of [0, 1, 2]) {
          const tip = P(madd(f.origin, normalize(column(world.m, i)), f.size * 0.5));
          ctx.strokeStyle = AXIS_COLORS[i];
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(c.x, c.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  // ---- the triad ----
  const t = triad(view, h);
  ctx.fillStyle = "rgba(8,9,11,.55)";
  ctx.beginPath();
  ctx.arc(t.cx, t.cy, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "600 9.5px ui-monospace, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const a of t.axes) {
    ctx.strokeStyle = AXIS_COLORS[a.i];
    ctx.lineWidth = 2;
    ctx.globalAlpha = a.z > 0.2 ? 0.55 : 1;
    ctx.beginPath();
    ctx.moveTo(t.cx, t.cy);
    ctx.lineTo(a.x, a.y);
    ctx.stroke();
    ctx.fillStyle = AXIS_COLORS[a.i];
    ctx.beginPath();
    ctx.arc(a.x, a.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#08090b";
    ctx.fillText("XYZ"[a.i], a.x, a.y + 0.5);
    ctx.globalAlpha = 1;
  }
}

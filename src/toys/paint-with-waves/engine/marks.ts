// Copied from the toys project (src/toys/paint-with-waves/marks.ts) by its tools/sync-site.mjs: change it there.
// The marks: what the visitor edits but the water doesn't show, drawn on a
// 2D canvas laid over the print. Sources are pins (a ring) and bars (a line),
// in ink with a halo of paper so they read on any print; the selected one is
// in the accent colour. The marks take no pointer events: the print's canvas
// below gets them. A level's targets are rings: dashed for calm, solid for
// loud, with what they ask and the swing now beside them, in the accent
// colour while their condition holds. Inside each ring a disc is the swing:
// the ring is the line, so a loud target wants the disc to fill its ring and
// a calm one wants it to stay inside. The disc breathes slowly, in the
// toy's time, and a solved level sends a ripple out of each ring, unless the
// visitor asked for less motion.
import type { Design } from "./document";
import { holds, type Target } from "./targets";

/** A target as drawn: what it asks, and the swing measured in it (null before the first measure). */
export interface ShownTarget {
  target: Target;
  share: number | null;
}

export interface Marks {
  draw(
    design: Design,
    selected: number,
    targets?: readonly ShownTarget[],
    /** The waves' rhythm now, -1 to 1: the discs breathe with it. */
    beat?: number,
  ): void;
  /** The solved moment: a ripple out of every ring. */
  celebrate(): void;
  /** Lays the marks over the same box as the print's canvas. */
  box(css: string): void;
  dispose(): void;
}

export function createMarks(
  host: HTMLElement,
  colours: { ink: string; paper: string; accent: string },
  /** Less motion: no breathing, no ripple. */
  still = false,
): Marks {
  const canvas = document.createElement("canvas");
  const base = "pointer-events:none;";
  canvas.style.cssText = `${base}position:absolute;inset:0;width:100%;height:100%`;
  host.append(canvas);
  const ctx = canvas.getContext("2d")!;
  let celebrated = -Infinity; // when the ripple started, in ms
  const RIPPLE_MS = 700;
  return {
    celebrate() {
      if (!still) celebrated = performance.now();
    },
    box(css) {
      canvas.style.cssText = base + css;
    },
    draw(design, selected, targets = [], beat = 0) {
      const ratio = devicePixelRatio;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * ratio))
        canvas.width = Math.round(w * ratio);
      if (canvas.height !== Math.round(h * ratio))
        canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = "round";
      design.sources.forEach((s, k) => {
        const [ax, ay] = [s.from[0] * w, s.from[1] * h];
        const [bx, by] = [s.to[0] * w, s.to[1] * h];
        const pin = ax === bx && ay === by;
        const colour = k === selected ? colours.accent : colours.ink;
        for (const [style, width] of [
          [colours.paper, 6],
          [colour, k === selected ? 3 : 2],
        ] as const) {
          ctx.strokeStyle = style;
          ctx.lineWidth = width;
          ctx.beginPath();
          if (pin) ctx.arc(ax, ay, 5, 0, Math.PI * 2);
          else {
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
          }
          ctx.stroke();
        }
      });
      ctx.font = "12px ui-monospace, Menlo, monospace";
      for (const { target, share } of targets) {
        const [x, y] = [target.at[0] * w, target.at[1] * h];
        const r = target.radius * w;
        const met = share !== null && holds(target, share);
        if (share !== null) {
          const breathe = still ? 1 : 1 + 0.06 * beat;
          const disc = r * Math.min(1.3, share / target.share) * breathe;
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = met ? colours.accent : colours.ink;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0, disc), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        const since = performance.now() - celebrated;
        if (since < RIPPLE_MS) {
          const t = since / RIPPLE_MS;
          ctx.globalAlpha = 1 - t;
          ctx.strokeStyle = colours.accent;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, r * (1 + 1.5 * t), 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.setLineDash(target.kind === "calm" ? [6, 5] : []);
        for (const [style, width] of [
          [colours.paper, 6],
          [met ? colours.accent : colours.ink, met ? 3 : 2],
        ] as const) {
          ctx.strokeStyle = style;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        const ask = `${target.kind} ${target.kind === "calm" ? "≤" : "≥"} ${target.share.toFixed(2)}`;
        const now = share === null ? "…" : share.toFixed(2);
        const text = `${ask} · now ${now}`;
        const tw = ctx.measureText(text).width;
        // Centred under the ring, but kept on the plate.
        const lx = Math.min(Math.max(x, tw / 2 + 6), w - tw / 2 - 6);
        ctx.fillStyle = colours.paper;
        ctx.fillRect(lx - tw / 2 - 4, y + r + 6, tw + 8, 18);
        ctx.fillStyle = met ? colours.accent : colours.ink;
        ctx.fillText(text, lx - tw / 2, y + r + 19);
      }
    },
    dispose() {
      canvas.remove();
    },
  };
}

// The two printed graphs, drawn on 2D canvases in the site's ink:
//
//   Energy   the craft's specific orbital energy over the last stretch of
//            flight, as its relative change since the last burn or sphere
//            change. Coasting, it should be flat: what it does instead is
//            the integrator's error (on rails it is flat by construction).
//   Lab      the integrator lab's three traces of |Δε/ε| on a log scale,
//            against revolutions flown.

import type { LabTrace } from "../sim/lab";

const INK = "#0b0c0e";
const INK2 = "#464b52";
const INK3 = "#666c74";
const HAIR = "rgba(11,12,14,0.16)";
const ACCENT = "#ff3f0f";

function fit(canvas: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number; d: number } | null {
  const box = canvas.getBoundingClientRect();
  const d = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(box.width * d);
  const h = Math.round(box.height * d);
  if (!w || !h) return null;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.clearRect(0, 0, w, h);
  return { g, w, h, d };
}

export type EnergySample = { t: number; rel: number; mark?: boolean };

function sciLabel(x: number): string {
  if (x === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(x)));
  const m = x / 10 ** e;
  return `${m.toFixed(1)}e${e < 0 ? "−" : ""}${Math.abs(e)}`;
}

export function drawEnergy(canvas: HTMLCanvasElement, samples: EnergySample[], label: string) {
  const f = fit(canvas);
  if (!f) return;
  const { g, w, h, d } = f;
  const padL = 46 * d;
  const padB = 14 * d;
  g.font = `${9.5 * d}px "IBM Plex Mono", ui-monospace, monospace`;
  g.fillStyle = INK3;
  g.strokeStyle = HAIR;
  g.lineWidth = d;
  const plotW = w - padL - 4 * d;
  const plotH = h - padB - 6 * d;
  const y0 = 6 * d + plotH / 2;
  let span = 0;
  for (const s of samples) span = Math.max(span, Math.abs(s.rel));
  span = span > 0 ? 10 ** Math.ceil(Math.log10(span)) : 1e-12;
  // Axes and the zero line.
  g.beginPath();
  g.moveTo(padL, 6 * d);
  g.lineTo(padL, 6 * d + plotH);
  g.moveTo(padL, y0);
  g.lineTo(w - 4 * d, y0);
  g.stroke();
  g.textAlign = "right";
  g.fillText(`+${sciLabel(span)}`, padL - 4 * d, 6 * d + 8 * d);
  g.fillText("0", padL - 4 * d, y0 + 3 * d);
  g.fillText(`−${sciLabel(span)}`, padL - 4 * d, 6 * d + plotH);
  g.textAlign = "left";
  g.fillText(label, padL + 4 * d, h - 3 * d);
  if (samples.length < 2) return;
  const t0 = samples[0].t;
  const t1 = samples[samples.length - 1].t;
  const tx = (t: number) => padL + ((t - t0) / Math.max(1e-9, t1 - t0)) * plotW;
  const ty = (v: number) => y0 - (v / span) * (plotH / 2);
  g.strokeStyle = ACCENT;
  for (const s of samples)
    if (s.mark) {
      g.beginPath();
      g.moveTo(tx(s.t), 6 * d);
      g.lineTo(tx(s.t), 6 * d + plotH);
      g.stroke();
    }
  g.strokeStyle = INK;
  g.lineWidth = 1.25 * d;
  g.beginPath();
  samples.forEach((s, i) => (i ? g.lineTo(tx(s.t), ty(s.rel)) : g.moveTo(tx(s.t), ty(s.rel))));
  g.stroke();
}

const STYLE: Record<string, { color: string; dash: number[]; name: string }> = {
  euler: { color: ACCENT, dash: [], name: "Euler" },
  verlet: { color: INK, dash: [], name: "Verlet" },
  rk4: { color: INK2, dash: [4, 3], name: "RK4" },
};

export function drawLab(canvas: HTMLCanvasElement, traces: LabTrace[] | null, perOrbitSamples: number, orbits: number) {
  const f = fit(canvas);
  if (!f) return;
  const { g, w, h, d } = f;
  const padL = 40 * d;
  const padB = 16 * d;
  const top = 6 * d;
  const plotW = w - padL - 6 * d;
  const plotH = h - padB - top;
  const lo = -16;
  const hi = 0;
  g.font = `${9.5 * d}px "IBM Plex Mono", ui-monospace, monospace`;
  g.lineWidth = d;
  g.strokeStyle = HAIR;
  g.fillStyle = INK3;
  g.textAlign = "right";
  for (let e = lo; e <= hi; e += 4) {
    const y = top + ((hi - e) / (hi - lo)) * plotH;
    g.beginPath();
    g.moveTo(padL, y);
    g.lineTo(w - 6 * d, y);
    g.stroke();
    g.fillText(e === 0 ? "1" : `1e${e < 0 ? "−" : ""}${Math.abs(e)}`, padL - 4 * d, y + 3 * d);
  }
  g.textAlign = "left";
  g.fillText(`revolutions → ${orbits}`, padL, h - 3 * d);
  if (!traces) return;
  const total = perOrbitSamples * orbits;
  let lx = padL + 6 * d;
  for (const tr of traces) {
    const st = STYLE[tr.id];
    g.strokeStyle = st.color;
    g.setLineDash(st.dash.map((x) => x * d));
    g.lineWidth = 1.5 * d;
    g.beginPath();
    tr.err.forEach((e, i) => {
      const x = padL + (i / total) * plotW;
      const v = Math.max(lo, Math.min(hi, Math.log10(Math.max(e, 1e-17))));
      const y = top + ((hi - v) / (hi - lo)) * plotH;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.stroke();
    g.setLineDash([]);
    // Legend, top left.
    g.fillStyle = st.color;
    g.fillRect(lx, top + 6 * d, 10 * d, 2 * d);
    g.fillStyle = INK2;
    g.fillText(st.name, lx + 13 * d, top + 10 * d);
    lx += 62 * d;
  }
}

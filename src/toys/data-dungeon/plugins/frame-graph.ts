// Frame graph: the last 120 frames as bars in the view's bottom-right
// corner, each the time since the frame before (grey, orange over 20 ms),
// with the runtime's own time on it in ink and a rule at 16.7 ms (60 a
// second). The label: frame / runtime milliseconds.

import type { Plugin } from "../runtime/api";

const N = 120;
const frames = new Float32Array(N);
const work = new Float32Array(N);
let head = 0;

const frameGraph: Plugin = {
  id: "frame-graph",
  name: "Frame graph",
  attach() {
    frames.fill(0);
    work.fill(0);
  },
  onRenderOverlay(_ctx, g, view) {
    frames[head] = view.frameMs;
    work[head] = view.renderMs;
    head = (head + 1) % N;
    const w = N;
    const h = 48;
    const x0 = view.width - w - 10;
    const y0 = view.height - h - 18;
    const scale = h / 33.3; // the graph's top is 33.3 ms
    g.fillStyle = "rgba(238, 241, 242, 0.92)";
    g.fillRect(x0 - 4, y0 - 16, w + 8, h + 20);
    for (let i = 0; i < N; i++) {
      const k = (head + i) % N;
      const fh = Math.min(h, frames[k] * scale);
      const wh = Math.min(h, work[k] * scale);
      g.fillStyle = frames[k] > 20 ? "#ff3f0f" : "#c9ced2";
      g.fillRect(x0 + i, y0 + h - fh, 1, fh);
      g.fillStyle = "#0b0c0e";
      g.fillRect(x0 + i, y0 + h - wh, 1, wh);
    }
    g.fillStyle = "#0b0c0e";
    g.fillRect(x0, y0 + h - 16.7 * scale, w, 1);
    g.font = "10px ui-monospace, Menlo, monospace";
    g.fillText(`${view.frameMs.toFixed(1)} / ${view.renderMs.toFixed(2)} ms`, x0, y0 - 5);
  },
};

export default frameGraph;

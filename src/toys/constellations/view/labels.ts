// Labels over the sky, as plain DOM text: the site's mono type stays crisp at
// any pixel ratio, and a screen reader can skip it (the layer is aria-hidden;
// the catalogue card carries the same facts as text). Each frame lists the
// labels it wants by key; a pool of spans is reused, so nothing is created
// or destroyed while the sky turns.

export type Label = {
  key: string;
  text: string;
  /** CSS pixels from the stage's top left. */
  x: number;
  y: number;
  kind: "constellation" | "star" | "planet" | "cardinal" | "sun" | "selected" | "arrow";
  opacity: number;
  /** For an arrow at the edge: the angle it points, radians (0 = right). */
  angle?: number;
};

export function createLabelLayer(layer: HTMLElement) {
  const spans = new Map<string, HTMLSpanElement>();
  const used = new Set<string>();

  return {
    update(labels: Label[]) {
      used.clear();
      for (const l of labels) {
        used.add(l.key);
        let span = spans.get(l.key);
        if (!span) {
          span = document.createElement("span");
          span.className = `cx-label cx-label-${l.kind}`;
          layer.append(span);
          spans.set(l.key, span);
        }
        if (span.textContent !== l.text) span.textContent = l.text;
        const rotate = l.angle !== undefined ? ` rotate(${l.angle}rad)` : "";
        span.style.transform = `translate3d(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px, 0)${rotate}`;
        span.style.opacity = l.opacity.toFixed(3);
        span.hidden = false;
      }
      for (const [key, span] of spans) {
        if (used.has(key)) continue;
        // Kept for reuse while it might come back; removed once the pool grows large.
        if (spans.size > 160) {
          span.remove();
          spans.delete(key);
        } else span.hidden = true;
      }
    },
    dispose() {
      for (const span of spans.values()) span.remove();
      spans.clear();
    },
  };
}

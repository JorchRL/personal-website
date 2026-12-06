// The HTML layer over the canvas: the map's labels (bodies, apsides, nodes,
// encounters, closest approach) and the flight view's direction markers
// (prograde, retrograde, normal, radial, target, the node's burn, the nose).
// Text in HTML stays sharp and takes the site's fonts; it costs one
// transform per label per frame.
//
// Each label is a pooled element keyed by an id; a frame places the ones it
// needs and the rest are hidden. Where two labels' text would overlap, the
// less important one (higher rank) keeps its glyph and drops its text.

export type Placement = {
  x: number;
  y: number;
  /** Label text (set only when it changes). */
  text?: string;
  /** A glyph class: "pro", "retro", "normal", "anti", "rout", "rin", "target", "node", "nose", "dot", "tick"… */
  glyph?: string;
  className?: string;
  /** Lower ranks win when text overlaps. */
  rank?: number;
};

type Item = { el: HTMLElement; text: string; cls: string; used: boolean; x: number; y: number; rank: number; hushed: boolean };

/** Rough width of a mono label at 10.5 px (the overlay's font). */
const CHAR = 6.4;

export class Overlay {
  private root: HTMLElement;
  private pool = new Map<string, Item>();

  constructor(root: HTMLElement) {
    this.root = root;
  }

  begin() {
    for (const item of this.pool.values()) item.used = false;
  }

  place(id: string, p: Placement) {
    let item = this.pool.get(id);
    if (!item) {
      const el = document.createElement("div");
      el.setAttribute("aria-hidden", "true");
      this.root.append(el);
      item = { el, text: "", cls: "", used: false, x: 0, y: 0, rank: 0, hushed: false };
      this.pool.set(id, item);
    }
    item.used = true;
    item.x = p.x;
    item.y = p.y;
    item.rank = p.rank ?? 5;
    const cls = `ob-lab ${p.glyph ? `g-${p.glyph}` : ""} ${p.className ?? ""}`.trim();
    if (cls !== item.cls) {
      item.el.className = cls;
      item.cls = cls;
      item.hushed = false;
    }
    const text = p.text ?? "";
    if (text !== item.text || !item.el.firstChild) {
      item.el.replaceChildren();
      if (p.glyph) item.el.append(document.createElement("i"));
      if (text) {
        const s = document.createElement("span");
        s.textContent = text;
        item.el.append(s);
      }
      item.text = text;
    }
    item.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    item.el.style.visibility = "visible";
  }

  end() {
    const kept: [number, number, number, number][] = [];
    const shown = [...this.pool.values()].filter((i) => i.used && i.text).sort((a, b) => a.rank - b.rank);
    for (const item of shown) {
      const glyph = item.el.firstElementChild?.tagName === "I";
      const x0 = item.x + (glyph ? 7 : 0);
      const box: [number, number, number, number] = [x0, item.y - 8, x0 + item.text.length * CHAR + 8, item.y + 8];
      const hit = kept.some((k) => box[0] < k[2] && box[2] > k[0] && box[1] < k[3] && box[3] > k[1]);
      if (hit !== item.hushed) {
        item.el.classList.toggle("hush", hit);
        item.hushed = hit;
      }
      if (!hit) kept.push(box);
    }
    for (const item of this.pool.values()) if (!item.used) item.el.style.visibility = "hidden";
  }

  clear() {
    for (const item of this.pool.values()) item.el.remove();
    this.pool.clear();
  }
}

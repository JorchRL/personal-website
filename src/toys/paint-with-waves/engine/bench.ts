// Copied from the toys project (src/toys/paint-with-waves/bench.ts) by its tools/sync-site.mjs: change it there.
// The bench: every control of the toy, in plain DOM over the plate. It holds
// no state of its own: it shows what index.ts tells it, and calls a handler
// when the visitor acts. On a narrow screen (a phone) it becomes a simple
// viewer of the presets: the preset, the print and Play, with strikes by
// touch, since painting with a finger on a small plate is more frustration
// than play.
import {
  type Brush,
  GLASS_FASTEST,
  GLASS_SLOWEST,
  WAVELENGTH_FLOOR,
  WAVELENGTH_MOST,
} from "./document";
import { type SceneName, SCENES } from "./scenes";

export type Tool = "strike" | Brush | "source";

export const TOOLS: { tool: Tool; label: string; key: string }[] = [
  { tool: "strike", label: "Strike", key: "s" },
  { tool: "wall", label: "Wall", key: "w" },
  { tool: "glass", label: "Glass", key: "g" },
  { tool: "erase", label: "Erase", key: "e" },
  { tool: "source", label: "Source", key: "p" },
];

export const PRINTS = ["halftone", "contours", "tones", "intensity"] as const;
export type Print = (typeof PRINTS)[number];

const NARROW = 560; // CSS pixels: below this the bench is the simple viewer

/** The knobs, as the design keeps them. */
export interface Knobs {
  wavelength: number;
  glass: number;
  absorb: number;
}
export type Knob = keyof Knobs;

export interface BenchHandlers {
  preset(name: SceneName): void;
  tool(tool: Tool): void;
  print(print: Print): void;
  /** Play or pause; false if there was nothing to play, so Space stays the page's. */
  play(): boolean;
  /** A knob moved; `done` once it is let go. */
  knob(knob: Knob, value: number, done: boolean): void;
  undo(): void;
  redo(): void;
  clear(): void;
  /** Puts a link to the design in the address and on the clipboard. */
  share(): void;
  /** The selected source's delay, in turns; `done` once the slider is let go. */
  delay(turns: number, done: boolean): void;
  remove(): void;
  /** In a level: the next level (the N key). Restart is Clear (the R key). */
  next(): void;
}

export interface Bench {
  readonly simple: boolean;
  showTool(tool: Tool): void;
  showPlaying(playing: boolean): void;
  showPrint(print: Print): void;
  showKnobs(knobs: Knobs): void;
  showHistory(canUndo: boolean, canRedo: boolean): void;
  /** The selected source's delay, or null with none selected. */
  showSource(delay: number | null): void;
  /**
   * A level's tools, or null on the free bench. In a level only its tools
   * show, the knobs hide (the level sets them) and Clear restarts it. Bare:
   * the game draws its own bar, so the bench shows the level's tools only.
   */
  showLevel(tools: readonly Tool[] | null, bare?: boolean): void;
  /** The readout's text; a note stays two seconds before the pace returns. */
  readout(text: string): void;
  note(text: string): void;
  dispose(): void;
}

export function createBench(
  host: HTMLElement,
  colours: { ink: string; paper: string },
  on: BenchHandlers,
  /** Always the simple viewer: a page that gives the toy a strip, say. */
  alwaysSimple = false,
): Bench {
  const { ink, paper } = colours;
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    css = "",
  ): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    e.style.cssText = css;
    return e;
  };
  const look = (e: HTMLElement): void => {
    e.style.cssText +=
      ";font:inherit;padding:4px 10px;border:1px solid currentColor;border-radius:4px;cursor:pointer";
    e.style.background = paper;
    e.style.color = ink;
  };
  const press = (e: HTMLElement, on: boolean): void => {
    e.setAttribute("aria-pressed", String(on));
    e.style.background = on ? ink : paper;
    e.style.color = on ? paper : ink;
  };
  const button = (
    label: string,
    click: () => void,
    title = "",
  ): HTMLButtonElement => {
    const b = el("button");
    b.type = "button";
    b.textContent = label;
    if (title) b.title = title;
    look(b);
    b.addEventListener("click", click);
    return b;
  };
  const font = "font:13px system-ui,sans-serif";

  // The palette: the tools, then the history, on the left.
  const palette = el(
    "div",
    `position:absolute;left:12px;top:40px;width:8.5rem;display:flex;flex-direction:column;gap:6px;${font}`,
  );
  palette.setAttribute("role", "toolbar");
  palette.setAttribute("aria-label", "Tools");
  const toolButtons = new Map<Tool, HTMLButtonElement>();
  for (const { tool, label, key } of TOOLS) {
    const b = button(
      label,
      () => on.tool(tool),
      `${label} (${key.toUpperCase()})`,
    );
    b.style.textAlign = "left";
    toolButtons.set(tool, b);
    palette.append(b);
  }
  const gap = el("div", "height:6px");
  const undo = button("Undo", on.undo, "Undo (⌘Z or Ctrl+Z)");
  const redo = button("Redo", on.redo, "Redo (⇧⌘Z or Ctrl+Y)");
  const clear = button("Clear", on.clear, "Start from an empty tank");
  const share = button("Copy link", on.share, "A link that opens this design");
  palette.append(gap, undo, redo, clear, share);

  // The selected source: its delay and Delete, under the palette.
  const sourceBox = el(
    "div",
    `display:none;flex-direction:column;gap:6px;padding:6px 8px;border:1px solid currentColor;border-radius:4px;margin-top:6px`,
  );
  sourceBox.style.background = paper;
  sourceBox.style.color = ink;
  const delayLabel = el("label", "display:flex;flex-direction:column;gap:2px");
  const delayInput = el("input", "width:100%");
  delayInput.type = "range";
  delayInput.min = "0";
  delayInput.max = "1";
  delayInput.step = "0.01";
  delayInput.setAttribute("aria-label", "Delay, in turns");
  const delayValue = el("span", "font-variant-numeric:tabular-nums");
  delayLabel.append(delayValue, delayInput);
  delayInput.addEventListener("input", () =>
    on.delay(Number(delayInput.value), false),
  );
  delayInput.addEventListener("change", () =>
    on.delay(Number(delayInput.value), true),
  );
  sourceBox.append(delayLabel, button("Delete", on.remove, "Delete (⌫)"));
  palette.append(sourceBox);

  // The shelf: the examples, the print and Play, along the bottom.
  const shelf = el(
    "div",
    `position:absolute;left:12px;right:12px;bottom:12px;display:flex;flex-wrap:wrap;gap:6px;${font}`,
  );
  // The examples: each pick loads one, so the menu always reads "Examples"
  // and the same one can be picked again. An empty tank is Clear.
  const examples = el("select");
  examples.setAttribute("aria-label", "Examples");
  examples.append(new Option("Examples…", ""));
  for (const { name, label } of SCENES)
    if (name !== "open") examples.append(new Option(label, name));
  look(examples);
  examples.addEventListener("change", () => {
    const name = examples.value as SceneName;
    examples.value = "";
    examples.blur(); // the keys are the toy's again
    on.preset(name);
  });
  const printMenu = el("select");
  printMenu.setAttribute("aria-label", "Print");
  for (const name of PRINTS)
    printMenu.append(new Option(name[0]!.toUpperCase() + name.slice(1), name));
  look(printMenu);
  printMenu.addEventListener("change", () =>
    on.print(printMenu.value as Print),
  );
  const play = button("Pause", () => void on.play(), "Play or pause (space)");
  shelf.append(examples, printMenu, play);

  // The knobs, top right under the readout. Glass is shown, and moved, as its
  // refractive index n = 1 / speed: the number a physics book would give.
  const knobs = el(
    "div",
    `position:absolute;right:12px;top:34px;width:11rem;display:flex;flex-direction:column;gap:8px;padding:8px 10px;border:1px solid currentColor;border-radius:4px;${font}`,
  );
  knobs.style.background = paper;
  knobs.style.color = ink;
  knobs.setAttribute("role", "group");
  knobs.setAttribute("aria-label", "Knobs");
  const knob = (
    name: Knob,
    min: number,
    max: number,
    step: number,
    toValue: (slider: number) => number,
    title: string,
  ): { input: HTMLInputElement; text: HTMLSpanElement } => {
    const label = el("label", "display:flex;flex-direction:column;gap:2px");
    label.title = title;
    const text = el("span", "font-variant-numeric:tabular-nums");
    const input = el("input", "width:100%");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.addEventListener("input", () =>
      on.knob(name, toValue(Number(input.value)), false),
    );
    input.addEventListener("change", () =>
      on.knob(name, toValue(Number(input.value)), true),
    );
    label.append(text, input);
    knobs.append(label);
    return { input, text };
  };
  const wavelength = knob(
    "wavelength",
    WAVELENGTH_FLOOR,
    WAVELENGTH_MOST,
    1,
    (v) => v,
    `Below ${WAVELENGTH_FLOOR} cells a wave, the grid's own error bends the waves: rings turn square.`,
  );
  const glass = knob(
    "glass",
    1 / GLASS_FASTEST,
    1 / GLASS_SLOWEST,
    0.01,
    (n) => 1 / n,
    "How much slower waves run in glass: the speed in open water over the speed in glass.",
  );
  const absorb = knob(
    "absorb",
    0,
    1,
    0.05,
    (v) => v,
    "At 0 the edges reflect every wave.",
  );

  const readoutEl = el(
    "div",
    "position:absolute;right:12px;top:10px;font:12px ui-monospace,monospace;font-variant-numeric:tabular-nums;pointer-events:none",
  );
  readoutEl.style.color = ink;
  host.append(palette, shelf, knobs, readoutEl);

  // Narrow or wide: the simple viewer or the bench.
  let simple = false;
  let inLevel = false;
  let bare = false; // a level in the game: its tools only
  const fit = (): void => {
    const narrow = alwaysSimple || host.clientWidth < NARROW;
    if (narrow && !simple) on.tool("strike");
    simple = narrow;
    palette.style.display = simple ? "none" : "flex";
    knobs.style.display = simple || inLevel ? "none" : "flex";
    shelf.style.display = bare ? "none" : "flex";
    readoutEl.style.display = bare ? "none" : "";
    for (const b of [gap, undo, redo, clear, share])
      b.style.display = bare ? "none" : "";
    palette.style.top = bare ? "68px" : "40px";
  };
  const resize = new ResizeObserver(fit);
  resize.observe(host);
  fit();

  // The keys, when no text field or menu has the focus.
  const onKey = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input,select,textarea")) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (key === " " && !mod) {
      if (on.play()) event.preventDefault();
      return;
    }
    if (simple) return;
    if (mod && key === "z") {
      event.preventDefault();
      if (event.shiftKey) on.redo();
      else on.undo();
    } else if (mod && key === "y") {
      event.preventDefault();
      on.redo();
    } else if (inLevel && !mod && key === "r") {
      on.clear();
    } else if (inLevel && !mod && key === "n") {
      on.next();
    } else if (!mod && (key === "delete" || key === "backspace")) {
      on.remove();
    } else if (!mod && !event.altKey) {
      const t = TOOLS.find((t) => t.key === key);
      if (t) on.tool(t.tool);
    }
  };
  window.addEventListener("keydown", onKey);

  let noteUntil = 0;
  return {
    get simple() {
      return simple;
    },
    showTool(tool) {
      for (const [t, b] of toolButtons) press(b, t === tool);
    },
    showPrint(print) {
      printMenu.value = print;
    },
    showPlaying(playing) {
      play.textContent = playing ? "Pause" : "Play";
    },
    showKnobs(k) {
      wavelength.input.value = String(k.wavelength);
      wavelength.text.textContent = `Wavelength ${k.wavelength} cells${k.wavelength === WAVELENGTH_FLOOR ? " (the floor)" : ""}`;
      glass.input.value = String(1 / k.glass);
      glass.text.textContent = `Glass index ${(1 / k.glass).toFixed(2)}`;
      absorb.input.value = String(k.absorb);
      absorb.text.textContent =
        k.absorb === 0
          ? "Edges reflect"
          : `Edges absorb ${Math.round(k.absorb * 100)}%`;
    },
    showHistory(canUndo, canRedo) {
      undo.disabled = !canUndo;
      redo.disabled = !canRedo;
      undo.style.opacity = canUndo ? "1" : "0.45";
      redo.style.opacity = canRedo ? "1" : "0.45";
    },
    showLevel(tools, isBare = false) {
      inLevel = tools !== null;
      bare = inLevel && isBare;
      for (const [t, b] of toolButtons)
        b.style.display = !tools || tools.includes(t) ? "" : "none";
      clear.textContent = tools ? "Restart" : "Clear";
      clear.title = tools
        ? "Start the level again"
        : "Start from an empty tank";
      fit();
    },
    showSource(delay) {
      sourceBox.style.display = delay === null ? "none" : "flex";
      if (delay === null) return;
      delayInput.value = String(delay);
      delayValue.textContent = `Delay ${delay.toFixed(2)} turn`;
    },
    readout(text) {
      if (performance.now() > noteUntil) readoutEl.textContent = text;
    },
    note(text) {
      readoutEl.textContent = text;
      noteUntil = performance.now() + 2000;
    },
    dispose() {
      resize.disconnect();
      window.removeEventListener("keydown", onKey);
      palette.remove();
      shelf.remove();
      knobs.remove();
      readoutEl.remove();
    },
  };
}

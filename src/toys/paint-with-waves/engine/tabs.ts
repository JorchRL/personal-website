// Copied from the toys project (src/toys/paint-with-waves/tabs.ts) by its tools/sync-site.mjs: change it there.
// The toy's two modes as tabs, top centre: Levels and Free paint, and beside
// them a link to the essay on how the toy is built, when the page gives one.
export type Mode = "levels" | "free";

export interface Tabs {
  show(mode: Mode): void;
  /** Hidden while a level is played: its own bar has the way back. */
  hide(hidden: boolean): void;
  dispose(): void;
}

export function createTabs(
  host: HTMLElement,
  colours: { ink: string; paper: string },
  pick: (mode: Mode) => void,
  essayUrl?: string,
): Tabs {
  const bar = document.createElement("div");
  bar.style.cssText =
    "position:absolute;left:50%;top:8px;transform:translateX(-50%);width:max-content;white-space:nowrap;display:flex;align-items:center;gap:4px;font:13px system-ui,sans-serif;z-index:3";
  const list = document.createElement("div");
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-label", "Mode");
  list.style.cssText = "display:flex;gap:4px";
  const tabs = new Map<Mode, HTMLButtonElement>();
  for (const [mode, label] of [
    ["levels", "Levels"],
    ["free", "Free paint"],
  ] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "tab");
    b.textContent = label;
    b.style.cssText =
      "font:inherit;padding:3px 10px;border:1px solid currentColor;border-radius:4px;cursor:pointer";
    b.addEventListener("click", () => pick(mode));
    tabs.set(mode, b);
    list.append(b);
  }
  bar.append(list);
  if (essayUrl) {
    const a = document.createElement("a");
    a.href = essayUrl;
    a.textContent = "How it's built →";
    a.style.cssText = `margin-left:8px;padding:3px 6px;color:${colours.ink};background:${colours.paper};border-radius:4px`;
    bar.append(a);
  }
  host.append(bar);
  // On a narrow screen, below the toy's readout rather than over it.
  const fit = (): void => {
    bar.style.top = host.clientWidth < 560 ? "40px" : "8px";
  };
  const resize = new ResizeObserver(fit);
  resize.observe(host);
  fit();
  return {
    hide(hidden) {
      bar.style.display = hidden ? "none" : "flex";
    },
    show(mode) {
      for (const [m, b] of tabs) {
        const on = m === mode;
        b.setAttribute("aria-selected", String(on));
        b.style.background = on ? colours.ink : colours.paper;
        b.style.color = on ? colours.paper : colours.ink;
      }
    },
    dispose() {
      resize.disconnect();
      bar.remove();
    },
  };
}

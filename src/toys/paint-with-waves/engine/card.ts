// Copied from the toys project (src/toys/paint-with-waves/card.ts) by its tools/sync-site.mjs: change it there.
// The level card: which level, its goal, the ink and sources left, and the
// verdict, top right over the plate, with the level menu and, once solved,
// Next. Like the bench it holds no state: it shows what index.ts tells it.
import type { Level } from "./levels";
import type { Progress } from "./progress";
import type { Verdict } from "./rules";
import { HOLD_STEPS } from "./rules";

export interface CardState {
  levels: readonly Level[];
  index: number;
  progress: Progress;
  ink: number;
  sources: number;
  verdict: Verdict;
  /** Someone's solution from a link, and what it breaks of the rules, if anything. */
  viewing: { broken: string | null; whose: "shared" | "level" } | null;
  /** The ink of the solution the visitor set out to beat. */
  rival: number | null;
  /** A narrow screen: the card sits low, under the plate, full width. */
  compact: boolean;
  /**
   * A page that shows a level as an illustration (the essay): the title, the
   * ink and the verdict only, with no menu and no Next; on a narrow screen,
   * above the plate.
   */
  minimal: boolean;
  /** Building with the water still, or running it from rest. */
  phase: "build" | "running";
  /** While running: the seconds left before the targets are judged. */
  wait: number;
}

export interface CardHandlers {
  pick(index: number): void;
  /** Run, or Stop back to building. */
  run(): void;
  /** Leaves a linked solution for an empty level, its ink the score to beat. */
  beat(): void;
}

export interface Card {
  show(state: CardState | null): void;
  dispose(): void;
}

export function createCard(
  host: HTMLElement,
  colours: { ink: string; paper: string; accent: string },
  on: CardHandlers,
  /** Less motion: no fade between levels. */
  still = false,
): Card {
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    css = "",
  ): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    e.style.cssText = css;
    return e;
  };
  const mono =
    "font:12px ui-monospace,monospace;font-variant-numeric:tabular-nums";
  const box = el(
    "div",
    "position:absolute;right:12px;top:34px;width:16rem;display:none;flex-direction:column;gap:6px;padding:10px 12px;border:1px solid currentColor;border-radius:4px;font:13px/1.4 system-ui,sans-serif",
  );
  box.style.background = colours.paper;
  box.style.color = colours.ink;
  // The card sits over the plate: the pointer paints through it, and the
  // water shows a little, but its menu and button take clicks.
  box.style.pointerEvents = "none";
  box.style.opacity = "0.92";
  box.style.userSelect = "none";
  const menu = el(
    "select",
    "font:inherit;padding:2px 4px;border:1px solid currentColor;border-radius:4px",
  );
  menu.setAttribute("aria-label", "Level");
  menu.style.background = colours.paper;
  menu.style.color = colours.ink;
  menu.style.pointerEvents = "auto";
  menu.addEventListener("change", () => on.pick(Number(menu.value)));
  const title = el("strong", "font-size:15px");
  const goal = el("span");
  const meter = el(
    "div",
    `height:6px;border:1px solid ${colours.ink};border-radius:3px;overflow:hidden`,
  );
  const fill = el("div", `height:100%;width:0;background:${colours.ink}`);
  meter.append(fill);
  const ink = el("span", mono);
  const sources = el("span", mono);
  const verdict = el("span", "font-weight:600");
  verdict.setAttribute("role", "status");
  const next = el(
    "button",
    "font:inherit;padding:4px 10px;border:1px solid currentColor;border-radius:4px;cursor:pointer;align-self:flex-start",
  );
  next.type = "button";
  next.style.pointerEvents = "auto";
  next.textContent = "Next level →";
  next.style.background = colours.ink;
  next.style.color = colours.paper;
  let index = 0;
  next.addEventListener("click", () => on.pick(index + 1));
  const runButton = next.cloneNode() as HTMLButtonElement;
  runButton.addEventListener("click", () => on.run());
  const beat = next.cloneNode() as HTMLButtonElement;
  beat.textContent = "Beat it";
  beat.addEventListener("click", () => on.beat());
  const whose = el("span", "font-style:italic");
  box.append(
    menu,
    title,
    goal,
    whose,
    meter,
    ink,
    sources,
    verdict,
    runButton,
    next,
    beat,
  );
  host.append(box);

  let last = "";
  return {
    show(state) {
      const key = JSON.stringify(
        state && { ...state, levels: state.levels.length },
      );
      if (key === last) return;
      last = key;
      box.style.display = state ? "flex" : "none";
      if (!state) return;
      const top = state.minimal
        ? {
            left: "12px",
            right: "12px",
            top: "34px",
            bottom: "auto",
            width: "auto",
          }
        : null;
      Object.assign(
        box.style,
        state.compact && top
          ? top
          : state.compact
            ? {
                left: "12px",
                right: "12px",
                top: "auto",
                bottom: "64px",
                width: "auto",
              }
            : {
                left: "auto",
                right: "12px",
                top: "34px",
                bottom: "auto",
                width: "16rem",
              },
      );
      if (state.index !== index && !still)
        box.animate([{ opacity: 0 }, { opacity: 0.92 }], { duration: 220 });
      index = state.index;
      const { levels, progress, verdict: v } = state;
      const level = levels[index]!;
      const rules = level.rules;
      menu.replaceChildren(
        ...levels.map((l, k) => {
          const best = progress[l.id];
          const mark =
            best === undefined ? "" : best <= l.rules.par + 1e-9 ? " ★" : " ✓";
          return new Option(`${k + 1}. ${l.title}${mark}`, String(k));
        }),
      );
      menu.value = String(index);
      menu.style.display = state.minimal ? "none" : "";
      goal.style.display = state.minimal ? "none" : "";
      title.textContent = level.title;
      goal.textContent = level.goal;
      const inky = rules.ink > 0;
      meter.style.display = inky ? "" : "none";
      ink.style.display = inky ? "" : "none";
      fill.style.width = `${Math.min(100, (state.ink / Math.max(rules.ink, 1e-9)) * 100)}%`;
      ink.textContent = `ink ${state.ink.toFixed(2)} of ${rules.ink.toFixed(2)} · par ${rules.par.toFixed(2)}`;
      sources.style.display = rules.sources > 0 ? "" : "none";
      sources.textContent = `sources ${state.sources} of ${rules.sources}`;
      const solved = v.phase === "solved";
      runButton.textContent = state.phase === "build" ? "Run ▶" : "Stop";
      runButton.style.display = solved || state.viewing ? "none" : "";
      const mine = !state.viewing;
      whose.style.display = mine && state.rival === null ? "none" : "";
      whose.textContent = state.viewing
        ? state.viewing.whose === "shared"
          ? "A solution someone shared."
          : "The level's own solution, playing."
        : `To beat: ${state.rival?.toFixed(2)} ink.`;
      beat.style.display =
        state.viewing?.whose === "shared" && !state.viewing.broken
          ? ""
          : "none";
      verdict.style.color = solved ? colours.accent : colours.ink;
      verdict.textContent = solved
        ? inky
          ? `Solved, with ${state.ink.toFixed(2)} ink${state.ink <= rules.par + 1e-9 ? ": at par or under ★" : ". Par is " + rules.par.toFixed(2) + "."}`
          : "Solved."
        : state.viewing?.broken
          ? `It breaks the rules: ${state.viewing.broken}.`
          : state.phase === "build"
            ? "Build, then press Run (Space)."
            : state.wait > 0
              ? `The wave is on its way. Judging in ${Math.ceil(state.wait)} s…`
              : v.phase === "holding"
                ? `Holding… ${Math.round((v.held / HOLD_STEPS) * 100)}%`
                : "Not yet.";
      next.style.display =
        !state.minimal &&
        solved &&
        state.viewing?.whose !== "shared" &&
        index + 1 < levels.length
          ? ""
          : "none";
    },
    dispose() {
      box.remove();
    },
  };
}

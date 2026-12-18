// Copied from the toys project (src/toys/paint-with-waves/game.ts) by its tools/sync-site.mjs: change it there.
// The game's own interface, over the same tank as the free bench: the level
// select, the level's top bar and the solved panel. One engine, two
// interfaces: in a level nothing of the free bench shows but the level's own
// tools, so no button can drop the player into a demo. Like the bench it holds
// no state: index.ts tells it what to show, and it calls a handler when the
// player acts.
import type { Level } from "./levels";
import type { Progress } from "./progress";
import { HOLD_STEPS, type Verdict } from "./rules";

export interface GameState {
  screen: "select" | "level";
  levels: readonly Level[];
  index: number;
  progress: Progress;
  ink: number;
  sources: number;
  verdict: Verdict;
  phase: "build" | "running";
  /** While running: whole seconds left before the targets are judged. */
  wait: number;
  /** A solution not the player's own: shared by link, or the level's (phones). */
  viewing: { broken: string | null; whose: "shared" | "level" } | null;
  rival: number | null;
  canUndo: boolean;
  /** A narrow screen. */
  compact: boolean;
}

export interface GameHandlers {
  pick(index: number): void;
  back(): void;
  run(): void;
  undo(): void;
  restart(): void;
  share(): void;
  beat(): void;
}

export interface Game {
  show(state: GameState | null): void;
  /** The height of the top bar, in CSS pixels: the plate sits under it. */
  readonly barHeight: number;
  dispose(): void;
}

export const BAR_HEIGHT = 56;

export function createGame(
  host: HTMLElement,
  colours: { ink: string; paper: string; accent: string },
  on: GameHandlers,
  still = false,
): Game {
  const { ink, paper, accent } = colours;
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    css = "",
    text = "",
  ): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    e.style.cssText = css;
    if (text) e.textContent = text;
    return e;
  };
  const font = "font:13px/1.35 system-ui,sans-serif";
  const mono =
    "font:12px ui-monospace,monospace;font-variant-numeric:tabular-nums";
  const button = (
    label: string,
    click: () => void,
    strong = false,
  ): HTMLButtonElement => {
    const b = el(
      "button",
      "font:inherit;padding:5px 12px;border:1px solid currentColor;border-radius:4px;cursor:pointer;white-space:nowrap",
      label,
    );
    b.type = "button";
    b.style.background = strong ? ink : paper;
    b.style.color = strong ? paper : ink;
    b.addEventListener("click", click);
    return b;
  };

  // The level select: the levels as cards over the whole host.
  const select = el(
    "div",
    `position:absolute;inset:0;display:none;flex-direction:column;align-items:center;gap:16px;padding:56px 16px 24px;overflow:auto;pointer-events:none;${font};z-index:2`,
  );
  // Clear, so the running tank shows behind the cards and takes the clicks
  // between and below them.
  select.style.color = ink;
  const heading = el(
    "h2",
    "margin:0;font:600 22px system-ui,sans-serif",
    "Levels",
  );
  const lead = el(
    "p",
    "margin:0;max-width:34rem;text-align:center",
    "Click the water to strike it, or pick a level.",
  );
  const grid = el(
    "div",
    "display:grid;grid-template-columns:repeat(auto-fill,minmax(15rem,1fr));gap:12px;width:min(100%,52rem)",
  );
  const head = el(
    "div",
    "display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 18px;border-radius:6px",
  );
  head.style.background = paper;
  head.append(heading, lead);
  select.append(head, grid);

  // The level's top bar. A page with its own way back in that corner (the
  // toys shell's "← Toys") makes room for it with --toy-bar-left.
  const bar = el(
    "div",
    `position:absolute;left:0;right:0;top:0;height:${BAR_HEIGHT}px;display:none;align-items:center;gap:10px;padding:0 12px 0 var(--toy-bar-left,12px);box-sizing:border-box;border-bottom:1px solid currentColor;${font};z-index:2`,
  );
  bar.style.background = paper;
  bar.style.color = ink;
  const back = button("← Levels", on.back);
  back.title = "Back to the levels (Esc)";
  const titles = el(
    "div",
    "display:flex;flex-direction:column;min-width:0;flex:1",
  );
  const title = el("strong", "font-size:14px;white-space:nowrap");
  const goal = el(
    "span",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
  );
  titles.append(title, goal);
  const inkBox = el("div", "display:flex;flex-direction:column;gap:3px");
  const meter = el(
    "div",
    `width:8rem;height:6px;border:1px solid ${ink};border-radius:3px;overflow:hidden`,
  );
  const fill = el("div", `height:100%;width:0;background:${ink}`);
  meter.append(fill);
  const inkText = el("span", mono);
  inkBox.append(meter, inkText);
  const status = el(
    "span",
    "font-weight:600;white-space:nowrap;min-width:13rem;text-align:right",
  );
  status.setAttribute("role", "status");
  const undo = button("Undo", on.undo);
  undo.title = "Undo (⌘Z or Ctrl+Z)";
  const restart = button("Restart", on.restart);
  restart.title = "Start the level again (R)";
  const run = button("Run ▶", on.run, true);
  run.title = "Run the water, or stop it (Space)";
  const beat = button("Beat it", on.beat, true);
  bar.append(back, titles, inkBox, status, undo, restart, run, beat);

  // The solved panel, in the middle of the plate.
  const panel = el(
    "div",
    `position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;align-items:center;gap:10px;padding:18px 22px;border:2px solid currentColor;border-radius:6px;${font};z-index:1;text-align:center`,
  );
  panel.style.background = paper;
  panel.style.color = ink;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Solved");
  const solvedTitle = el("strong", "font-size:20px", "Solved");
  solvedTitle.style.color = accent;
  const score = el("span", mono);
  const row = el(
    "div",
    "display:flex;gap:8px;flex-wrap:wrap;justify-content:center",
  );
  let index = 0;
  const next = button("Next level →", () => on.pick(index + 1), true);
  const retry = button("Retry", on.restart);
  const copy = button("Copy link", on.share);
  copy.title = "A link that opens your solution";
  row.append(next, retry, copy);
  panel.append(solvedTitle, score, row);
  host.append(select, bar, panel);

  let last = "";
  let shownIndex = -1;
  const showAll = (state: GameState | null): void => {
    select.style.display = state?.screen === "select" ? "flex" : "none";
    bar.style.display = state?.screen === "level" ? "flex" : "none";
    if (!state) {
      panel.style.display = "none";
      return;
    }
    const { levels, progress } = state;
    index = state.index;
    if (state.screen === "select") {
      panel.style.display = "none";
      // On a narrow screen the cards are a title and a mark, two to a row, so
      // the water keeps the rest of the plate.
      const small = state.compact;
      heading.style.display = small ? "none" : "";
      lead.textContent = small
        ? "Tap the water, or pick a level."
        : "Click the water to strike it, or pick a level.";
      select.style.paddingTop = small ? "76px" : "56px"; // under the tabs
      select.style.gap = small ? "8px" : "16px";
      grid.style.gridTemplateColumns = small
        ? "1fr 1fr"
        : "repeat(auto-fill,minmax(15rem,1fr))";
      grid.style.gap = small ? "8px" : "12px";
      grid.replaceChildren(
        ...levels.map((level, k) => {
          const best = progress[level.id];
          const card = button("", () => on.pick(k));
          card.style.cssText +=
            ";display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;white-space:normal;pointer-events:auto";
          card.style.padding = small ? "6px 10px" : "12px 14px";
          card.style.opacity = "0.94";
          if (k === index) card.style.outline = `2px solid ${accent}`;
          const mark =
            best === undefined
              ? "Not solved yet"
              : best <= level.rules.par + 1e-9
                ? `★ At par: ${best.toFixed(2)} ink`
                : `✓ Solved: ${best.toFixed(2)} ink (par ${level.rules.par.toFixed(2)})`;
          if (small) {
            const sign =
              best === undefined ? "" : mark.startsWith("★") ? " ★" : " ✓";
            card.append(el("strong", "", `${k + 1}. ${level.title}${sign}`));
            return card;
          }
          card.append(
            el("span", mono, `Level ${k + 1}`),
            el("strong", "font-size:15px", level.title),
            el("span", "", level.goal),
            el(
              "span",
              mono,
              level.rules.ink > 0 ? mark : mark.replace(/: .*/, ""),
            ),
          );
          return card;
        }),
      );
      return;
    }

    const level = levels[index]!;
    const rules = level.rules;
    const solved = state.verdict.phase === "solved";
    const viewing = state.viewing;
    if (index !== shownIndex && !still)
      bar.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 220 });
    shownIndex = index;
    title.textContent = `${index + 1}. ${level.title}`;
    goal.textContent = viewing
      ? viewing.whose === "shared"
        ? "A solution someone shared."
        : "The level's own solution, playing."
      : state.rival !== null
        ? `${level.goal} To beat: ${state.rival.toFixed(2)} ink.`
        : level.goal;
    goal.style.display = state.compact && !viewing ? "none" : "";
    const inky = rules.ink > 0;
    inkBox.style.display = state.compact ? "none" : "flex";
    meter.style.display = inky ? "" : "none";
    fill.style.width = `${Math.min(100, (state.ink / Math.max(rules.ink, 1e-9)) * 100)}%`;
    inkText.textContent = inky
      ? `ink ${state.ink.toFixed(2)} of ${rules.ink.toFixed(2)} · par ${rules.par.toFixed(2)}`
      : `sources ${state.sources} of ${rules.sources}`;
    status.style.minWidth = state.compact ? "0" : "13rem";
    status.style.color = solved ? accent : ink;
    status.textContent = viewing?.broken
      ? `It breaks the rules: ${viewing.broken}.`
      : solved
        ? "Solved."
        : state.phase === "build"
          ? state.compact
            ? ""
            : "Build, then Run."
          : state.wait > 0
            ? `Judging in ${state.wait} s…`
            : state.verdict.phase === "holding"
              ? `Holding… ${Math.round((state.verdict.held / HOLD_STEPS) * 100)}%`
              : "Not yet.";
    const mine = !viewing;
    undo.style.display = mine && !state.compact ? "" : "none";
    undo.disabled = !state.canUndo;
    undo.style.opacity = state.canUndo ? "1" : "0.45";
    restart.style.display = mine ? "" : "none";
    run.style.display = mine && !solved ? "" : "none";
    run.textContent = state.phase === "build" ? "Run ▶" : "Stop";
    beat.style.display =
      viewing?.whose === "shared" && !viewing.broken ? "" : "none";

    panel.style.display =
      solved && viewing?.whose !== "shared" ? "flex" : "none";
    // On a narrow screen the plate is small: the panel goes under it.
    Object.assign(
      panel.style,
      state.compact
        ? { top: "auto", bottom: "24px", transform: "translateX(-50%)" }
        : { top: "50%", bottom: "auto", transform: "translate(-50%,-50%)" },
    );
    score.textContent = inky
      ? `${state.ink.toFixed(2)} ink · par ${rules.par.toFixed(2)}${state.ink <= rules.par + 1e-9 ? " · ★" : ""}`
      : "";
    score.style.display = inky ? "" : "none";
    next.style.display = index + 1 < levels.length ? "" : "none";
    retry.style.display = mine ? "" : "none";
    copy.style.display = mine ? "" : "none";
  };

  return {
    barHeight: BAR_HEIGHT,
    show(state) {
      // Redrawn only when something shown changes (the wait is whole seconds).
      const key = JSON.stringify(
        state && { ...state, levels: state.levels.length },
      );
      if (key === last) return;
      last = key;
      showAll(state);
    },
    dispose() {
      select.remove();
      bar.remove();
      panel.remove();
    },
  };
}

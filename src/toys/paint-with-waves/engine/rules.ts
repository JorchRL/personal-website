// Copied from the toys project (src/toys/paint-with-waves/rules.ts) by its tools/sync-site.mjs: change it there.
// A level's rules and its verdict, in plain code. The rules limit what the
// player may add: which tools, how much ink, how many sources. The verdict is
// a small state machine fed every frame with whether all the targets hold:
// playing, then holding while they hold, then solved once they have held for
// two seconds of the toy's time. Each run starts the water from rest and
// waits for it to settle, so the verdict depends on the design alone, not on
// when the player looked.
import type { Tool } from "./bench";
import type { Design, Stroke } from "./document";

/** Two seconds of the toy's time: 240 steps a second. */
export const HOLD_STEPS = 480;
/**
 * The steps a run waits, from rest, before its targets are judged: 5 seconds
 * at 240 steps a second. A wave crosses the level grid's 384 cells in 768
 * steps, and the energy's running mean remembers about 240. Measured with
 * `pnpm levels`: at 1,200 every level's lowest swing after the settle is on
 * the right side of its line; at 1,000 two dip across it; at 800 Steer the beam
 * fails.
 */
export const LEVEL_SETTLE_STEPS = 1200;

export interface Rules {
  /** The tools the player may use. */
  tools: Tool[];
  /** The ink budget: the length of all the player's strokes, in plate heights. */
  ink: number;
  /** How many sources the player may place. */
  sources: number;
  /** The ink of a good solution: solving with this much or less is the best score. */
  par: number;
  /** The width of the player's brush, in plate heights. */
  brush: number;
}

/**
 * The ink of some strokes: their length in plate heights (a plate 1.6 heights
 * wide has x scaled by 1.6), a stroke of one point counting its width. Erase
 * puts nothing down, so it costs nothing.
 */
export function inkOf(strokes: readonly Stroke[], aspect: number): number {
  let ink = 0;
  for (const stroke of strokes) {
    if (stroke.brush === "erase") continue;
    if (stroke.points.length < 2) {
      ink += stroke.width;
      continue;
    }
    for (let k = 1; k < stroke.points.length; k += 1) {
      const [ax, ay] = stroke.points[k - 1]!;
      const [bx, by] = stroke.points[k]!;
      ink += Math.hypot((bx - ax) * aspect, by - ay);
    }
  }
  return ink;
}

/**
 * What, if anything, a player's design breaks of a level's rules: a design
 * from a link may have been made anywhere, so it is checked before it counts.
 */
export function breaks(
  rules: Rules,
  added: Pick<Design, "strokes" | "sources">,
  aspect: number,
): string | null {
  if (added.strokes.some((s) => !rules.tools.includes(s.brush)))
    return "a tool this level doesn't offer";
  if (added.strokes.some((s) => Math.abs(s.width - rules.brush) > 1e-3))
    return "a brush of another width";
  if (added.sources.length > 0 && !rules.tools.includes("source"))
    return "sources, which this level doesn't offer";
  if (added.sources.length > rules.sources) return "too many sources";
  if (inkOf(added.strokes, aspect) > rules.ink + 1e-3) return "too much ink";
  return null;
}

export type Phase = "playing" | "holding" | "solved";

export interface Verdict {
  phase: Phase;
  /** Steps the targets have held for, in a row. */
  held: number;
}

export const START: Verdict = { phase: "playing", held: 0 };

/**
 * The verdict after a frame of `steps` steps. `met` is whether every target
 * holds, from a measure of this design after it settled; null when there is
 * no such measure yet, which changes nothing. Solved stays solved.
 */
export function advance(
  verdict: Verdict,
  met: boolean | null,
  steps: number,
): Verdict {
  if (verdict.phase === "solved" || met === null) return verdict;
  if (!met) return START;
  const held = verdict.held + steps;
  return held >= HOLD_STEPS
    ? { phase: "solved", held }
    : { phase: "holding", held };
}

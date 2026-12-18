// Copied from the toys project (src/toys/paint-with-waves/levels.check.ts) by its tools/sync-site.mjs: change it there.
// The levels, proven: each level's solution solves it within its rules, and
// the level as it starts does not solve itself. Run in a real browser on the
// GPU, as the player gets it: the medium is painted by the browser's 2D canvas
// (antialiased edges a Node test can't reproduce), and the GPU is checked
// against its CPU twin by gpu.check.ts. Run by the GPU test page; `pnpm
// levels` prints the same numbers for tuning.
import type { CheckResult } from "./gpu.check";
import { driveFor, DRIVE_AMPLITUDE } from "./drive";
import {
  type Level,
  LEVEL_GRID,
  LEVELS,
  levelStart,
  levelWith,
  withLevel,
} from "./levels";
import { Medium } from "./medium";
import { createMeter } from "./meter";
import {
  advance,
  breaks,
  HOLD_STEPS,
  inkOf,
  LEVEL_SETTLE_STEPS,
  START,
} from "./rules";
import { makeScene } from "./scenes";
import { createTank } from "./tank";
import { holds, swingShare, targetCells } from "./targets";
import type { Design } from "./document";

const CHUNK = 32; // steps between measures while judging
const EXTRA = 240; // judged a second past the hold, so a solution has margin

export interface Judgement {
  solved: boolean;
  /** Per target, the lowest and highest swing measured after settling. */
  low: number[];
  high: number[];
}

/** Runs `design` in `level` from rest, as the toy does after an edit, and gives the verdict. */
export async function judge(
  device: GPUDevice,
  level: Level,
  design: Design,
): Promise<Judgement> {
  const { width, height } = LEVEL_GRID;
  const full = withLevel(design, level);
  const tank = await createTank(device, width, height);
  const meter = await createMeter(device, tank.energy, width, height);
  const medium = new Medium(width, height);
  medium.paint(full, makeScene(full.preset, width, height, full.glass).paint);
  tank.setSpeed(medium.read());
  tank.absorb = full.absorb;
  meter.set(level.targets.map((t) => targetCells(t, width, height)));
  let verdict = START;
  const low = level.targets.map(() => Infinity);
  const high = level.targets.map(() => 0);
  const total = LEVEL_SETTLE_STEPS + HOLD_STEPS + EXTRA;
  for (let done = 0; done < total; done += CHUNK) {
    const encoder = device.createCommandEncoder();
    tank.drive = driveFor(full, tank);
    tank.encodeSteps(encoder, CHUNK);
    device.queue.submit([encoder.finish()]);
    if (done + CHUNK <= LEVEL_SETTLE_STEPS) continue;
    const shares = (await meter.read()).map((m) =>
      swingShare(m, DRIVE_AMPLITUDE),
    );
    shares.forEach((s, k) => {
      low[k] = Math.min(low[k]!, s);
      high[k] = Math.max(high[k]!, s);
    });
    verdict = advance(
      verdict,
      level.targets.every((t, k) => holds(t, shares[k]!)),
      CHUNK,
    );
  }
  meter.dispose();
  tank.dispose();
  return { solved: verdict.phase === "solved", low, high };
}

/** One level's proof, as a line of numbers. */
export async function proveLevel(
  device: GPUDevice,
  level: Level,
): Promise<{ ok: boolean; detail: string }> {
  const aspect = LEVEL_GRID.width / LEVEL_GRID.height;
  const ink = inkOf(level.solution.strokes, aspect);
  const rules = level.rules;
  const broken = breaks(rules, level.solution, aspect);
  const fits = broken === null;
  const solved = await judge(device, level, levelWith(level, level.solution));
  const unsolved = await judge(device, level, levelStart(level));
  const range = (j: Judgement) =>
    j.low.map((l, k) => `${l.toFixed(2)}–${j.high[k]!.toFixed(2)}`).join(" ");
  const ok = fits && solved.solved && !unsolved.solved;
  return {
    ok,
    detail: `${level.id}: solution ${solved.solved ? "solves" : "FAILS"} (${range(solved)}) with ink ${ink.toFixed(2)} of ${rules.ink} (par ${rules.par})${fits ? "" : ` BREAKS THE RULES: ${broken}`}; empty ${unsolved.solved ? "SOLVES ITSELF" : "unsolved"} (${range(unsolved)})`,
  };
}

export async function checkLevels(device: GPUDevice): Promise<CheckResult> {
  const lines: string[] = [];
  let ok = true;
  for (const level of LEVELS) {
    const result = await proveLevel(device, level);
    ok &&= result.ok;
    lines.push(result.detail);
  }
  return {
    name: `paint with waves: each of the ${LEVELS.length} levels is solved by its solution within its rules, and unsolved as it starts`,
    ok,
    detail: lines.join("; "),
  };
}

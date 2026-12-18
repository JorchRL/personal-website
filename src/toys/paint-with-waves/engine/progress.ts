// Copied from the toys project (src/toys/paint-with-waves/progress.ts) by its tools/sync-site.mjs: change it there.
// The player's progress through the levels: for each level solved, the least
// ink it was solved with. Kept in the browser's localStorage, so it stays on
// this device only, and read back with care: storage another version wrote,
// or a visitor edited, gives no progress rather than an error.
export type Progress = Record<string, number>;

const KEY = "toys:paint-with-waves:progress";

/** The progress after solving `id` with `ink`: the lower ink is kept. */
export function record(progress: Progress, id: string, ink: number): Progress {
  const best = progress[id];
  return best !== undefined && best <= ink
    ? progress
    : { ...progress, [id]: ink };
}

/** Reads progress from text that may be anything. */
export function parseProgress(text: string | null): Progress {
  if (!text) return {};
  try {
    const data: unknown = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    const out: Progress = {};
    for (const [id, ink] of Object.entries(data))
      if (typeof ink === "number" && Number.isFinite(ink) && ink >= 0)
        out[id] = ink;
    return out;
  } catch {
    return {};
  }
}

export function loadProgress(): Progress {
  try {
    return parseProgress(localStorage.getItem(KEY));
  } catch {
    return {}; // storage may be off
  }
}

export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // storage may be off or full: progress lasts the visit only
  }
}

// Everything that decides a world, and its form in the URL hash. The same
// settings give the same world, so a link reproduces it exactly:
//   #t=town&s=4021&n=16&m=b&b=0&c=1&p=3.4-12.9&paint=2.3:5&forbid=7.7:1&w=70,22,…
// Cells are written x.y, so they survive a change of grid size when they fit.

import type { Constraints, OnContradiction } from "./solver";
import { THEMES, themeById } from "./themes";

export type Settings = {
  theme: string;
  seed: number;
  size: number;
  mode: OnContradiction;
  border: boolean;
  connect: boolean;
  path: [number, number] | null;
  paint: [number, number][];
  forbid: [number, number][];
  /** Prototype weights, or null for the theme's own. */
  weights: number[] | null;
};

export const MIN_SIZE = 6;
export const MAX_SIZE = 32;
export const DEFAULT_SIZE = 16;

export function defaults(themeId = "town"): Settings {
  const theme = themeById(themeId);
  return {
    theme: theme.id,
    seed: 2026,
    size: DEFAULT_SIZE,
    mode: "backtrack",
    border: theme.borderDefault,
    connect: true,
    path: null,
    paint: [],
    forbid: [],
    weights: null,
  };
}

export function toConstraints(s: Settings): Constraints {
  return { paint: s.paint, forbid: s.forbid, border: s.border, connect: s.connect, path: s.path };
}

const MODES: Record<string, OnContradiction> = { b: "backtrack", r: "recollapse", s: "stop" };
const MODE_KEYS: Record<OnContradiction, string> = { backtrack: "b", recollapse: "r", stop: "s" };

const xy = (c: number, n: number) => `${c % n}.${Math.floor(c / n)}`;
function cellOf(text: string, n: number): number | null {
  const m = /^(\d+)\.(\d+)$/.exec(text);
  if (!m) return null;
  const x = Number(m[1]);
  const y = Number(m[2]);
  return x < n && y < n ? y * n + x : null;
}

export function encode(s: Settings): string {
  const parts = [
    `t=${s.theme}`,
    `s=${s.seed}`,
    `n=${s.size}`,
    `m=${MODE_KEYS[s.mode]}`,
    `b=${s.border ? 1 : 0}`,
    `c=${s.connect ? 1 : 0}`,
  ];
  if (s.path) parts.push(`p=${xy(s.path[0], s.size)}-${xy(s.path[1], s.size)}`);
  if (s.paint.length) parts.push(`paint=${s.paint.map(([c, p]) => `${xy(c, s.size)}:${p}`).join(",")}`);
  if (s.forbid.length) parts.push(`forbid=${s.forbid.map(([c, p]) => `${xy(c, s.size)}:${p}`).join(",")}`);
  if (s.weights) parts.push(`w=${s.weights.map((w) => Math.round(w * 100)).join(",")}`);
  return parts.join("&");
}

/** Reads a hash; anything missing or malformed falls back to the defaults. */
export function decode(hash: string): Settings {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const theme = themeById(q.get("t") ?? "town");
  const s = defaults(theme.id);
  const int = (k: string, lo: number, hi: number, fallback: number) => {
    const v = Number(q.get(k));
    return q.has(k) && Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;
  };
  s.seed = int("s", 0, 0xffffffff, s.seed);
  s.size = int("n", MIN_SIZE, MAX_SIZE, s.size);
  s.mode = MODES[q.get("m") ?? ""] ?? s.mode;
  if (q.has("b")) s.border = q.get("b") === "1";
  if (q.has("c")) s.connect = q.get("c") === "1";
  const protos = theme.protos.length;
  const pairs = (k: string): [number, number][] =>
    (q.get(k) ?? "")
      .split(",")
      .map((item) => item.split(":"))
      .flatMap(([cell, proto]) => {
        const c = cellOf(cell ?? "", s.size);
        const p = Number(proto);
        return c !== null && Number.isInteger(p) && p >= 0 && p < protos ? [[c, p] as [number, number]] : [];
      });
  s.paint = pairs("paint");
  s.forbid = pairs("forbid");
  const path = (q.get("p") ?? "").split("-").map((t) => cellOf(t, s.size));
  if (path.length === 2 && path[0] !== null && path[1] !== null && path[0] !== path[1]) s.path = [path[0], path[1]];
  const w = (q.get("w") ?? "").split(",").map(Number);
  if (w.length === protos && w.every((v) => Number.isFinite(v) && v >= 0 && v <= 2000)) s.weights = w.map((v) => v / 100);
  return s;
}

/** Moves cell constraints to a new grid size, keeping those that still fit. */
export function resize(s: Settings, size: number): Settings {
  const move = (c: number) => {
    const x = c % s.size;
    const y = Math.floor(c / s.size);
    return x < size && y < size ? y * size + x : -1;
  };
  const keep = (list: [number, number][]) =>
    list.map(([c, p]) => [move(c), p] as [number, number]).filter(([c]) => c >= 0);
  const path = s.path ? (s.path.map(move) as [number, number]) : null;
  return {
    ...s,
    size,
    paint: keep(s.paint),
    forbid: keep(s.forbid),
    path: path && path[0] >= 0 && path[1] >= 0 ? path : null,
  };
}

export { THEMES };

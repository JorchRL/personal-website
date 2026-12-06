// Edits made from the plan view, written into the level's text: the text
// stays the one source of truth, and a click changes it the way a person
// would, one character of the map or one line of the things list, leaving
// the rest of what they typed as it was.

import { OPEN, type Level } from "./runtime/level";

export type Brush = { kind: "cell"; char: string } | { kind: "thing"; type: string };

const splice = (text: string, start: number, end: number, insert = "") => text.slice(0, start) + insert + text.slice(end);

/**
 * The text with the brush applied at cell (cx, cy): a map character
 * replaced, or a thing added at the cell's centre (or, if one of that type
 * is already in the cell, removed). Unchanged when the brush cannot apply.
 */
export function applyBrush(text: string, level: Level, brush: Brush, cx: number, cy: number): string {
  if (cx < 0 || cy < 0 || cx >= level.w || cy >= level.h) return text;
  if (brush.kind === "cell") {
    const at = level.source.rows[cy] + cx;
    if (brush.char.length !== 1 || text[at] === brush.char) return text;
    return splice(text, at, at + 1, brush.char);
  }
  const list = level.source.things;
  if (!list) return text;
  const locs = level.source.thing;
  const i = level.things.findIndex((t) => t.type === brush.type && Math.floor(t.x) === cx && Math.floor(t.y) === cy);
  if (i >= 0) {
    if (locs.length === 1) return splice(text, list.start + 1, list.end - 1);
    if (i > 0) return splice(text, locs[i - 1].end, locs[i].end);
    return splice(text, locs[0].start, locs[1].start);
  }
  if (level.kind[cy * level.w + cx] !== OPEN) return text;
  const line = `{ "type": ${JSON.stringify(brush.type)}, "at": [${cx + 0.5}, ${cy + 0.5}] }`;
  if (!locs.length) return splice(text, list.start + 1, list.end - 1, `\n    ${line}\n  `);
  return splice(text, locs[locs.length - 1].end, locs[locs.length - 1].end, `,\n    ${line}`);
}

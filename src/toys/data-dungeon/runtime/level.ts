// The level schema: what a level is, checked against its JSON text with the
// line and column of every mistake, then compiled into flat typed arrays the
// world and the renderer read.
//
// A level:
//   name    a string
//   legend  one entry per map character:
//             { "wall": <wall> }
//             { "floor": <floor>, "ceil": <ceiling>, "light": 0–1 }
//             { "door": <door>, "floor", "ceil", "light", "locked": true|false }
//   map     rows of equal length, one character a cell; the map's x runs
//           right along a row, its y down the rows
//   things  [{ "type": <thing>, "at": [x, y] }], in cells (3.5 is a cell's centre)
//   start   { "at": [x, y], "facing": degrees, 0 east, 90 south }

import { parseJson, plain, JsonError, type JsonNode, type Loc } from "./json";
import { CEILINGS, DOORS, FLOORS, THING_TYPES, WALLS, surfaceIndex, type Surface, type ThingType } from "./textures";

export type LevelError = { line: number; col: number; message: string };

export const OPEN = 0;
export const WALL = 1;
export const DOOR = 2;
/** The ceiling index of an open sky. */
export const SKY = 255;
export const MAX_SIDE = 48;

export type LegendEntry =
  | { kind: "wall"; wall: string }
  | { kind: "open"; floor: string; ceil: string; light: number }
  | { kind: "door"; door: string; floor: string; ceil: string; light: number; locked: boolean };

export type Thing = { type: ThingType; x: number; y: number };

export type Level = {
  name: string;
  w: number;
  h: number;
  /** Per cell, row by row: OPEN, WALL or DOOR. */
  kind: Uint8Array;
  /** Per cell: the wall's or door's surface index. */
  wall: Uint8Array;
  floor: Uint8Array;
  /** The ceiling's surface index, or SKY. */
  ceil: Uint8Array;
  /** 0–1. */
  light: Float32Array;
  locked: Uint8Array;
  /** Per door: 1 if it spans along x (walls left and right of it), 0 if along y. */
  axis: Uint8Array;
  things: Thing[];
  start: { x: number; y: number; angle: number };
  legend: [string, LegendEntry][];
  /** Where things are in the text, for edits made from the map. */
  source: {
    /** Offset of each map row's first character. */
    rows: number[];
    /** The things array, and each thing's object. */
    things: Loc | null;
    thing: Loc[];
  };
};

export type ParseResult = { ok: true; level: Level } | { ok: false; errors: LevelError[] };

/** The Levenshtein distance, for "did you mean". */
function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}

function suggest(word: string, options: readonly string[]): string {
  const best = options
    .map((o) => [o, distance(word.toLowerCase(), o)] as const)
    .sort((a, b) => a[1] - b[1])[0];
  return best && best[1] <= 2 ? ` Did you mean "${best[0]}"?` : ` Use one of: ${options.join(", ")}.`;
}

export function parseLevel(text: string): ParseResult {
  let root: JsonNode;
  try {
    root = parseJson(text);
  } catch (error) {
    if (error instanceof JsonError) return { ok: false, errors: [{ line: error.line, col: error.col, message: error.message }] };
    throw error;
  }
  const errors: LevelError[] = [];
  const err = (loc: Loc, message: string, colOffset = 0) =>
    errors.push({ line: loc.line, col: loc.col + colOffset, message });

  type ObjectNode = Extract<JsonNode, { kind: "object" }>;
  const fields = (node: JsonNode, what: string, allowed: readonly string[]): Map<string, JsonNode> | null => {
    if (node.kind !== "object") {
      err(node.loc, `${what} should be an object in braces { }.`);
      return null;
    }
    const map = new Map<string, JsonNode>();
    for (const e of (node as ObjectNode).entries) {
      if (!allowed.includes(e.key)) err(e.keyLoc, `${what} has no "${e.key}".${suggest(e.key, allowed)}`);
      else map.set(e.key, e.value);
    }
    return map;
  };
  const need = (map: Map<string, JsonNode>, key: string, at: Loc, what: string) => {
    const v = map.get(key);
    if (!v) err(at, `${what} needs "${key}".`);
    return v;
  };
  const name = (node: JsonNode | undefined, options: readonly string[], what: string): string | null => {
    if (!node) return null;
    if (node.kind !== "string") {
      err(node.loc, `${what} should be a name in quotes.${suggest("", options)}`);
      return null;
    }
    if (!options.includes(node.value)) {
      err(node.loc, `There is no ${what} "${node.value}".${suggest(node.value, options)}`);
      return null;
    }
    return node.value;
  };
  const number = (node: JsonNode | undefined, what: string, lo: number, hi: number): number | null => {
    if (!node) return null;
    if (node.kind !== "number") {
      err(node.loc, `${what} should be a number.`);
      return null;
    }
    if (node.value < lo || node.value > hi) {
      err(node.loc, `${what} should be from ${lo} to ${hi}; it is ${node.value}.`);
      return null;
    }
    return node.value;
  };
  const point = (node: JsonNode | undefined, what: string): [number, number] | null => {
    if (!node) return null;
    if (node.kind !== "array" || node.items.length !== 2 || node.items.some((n) => n.kind !== "number")) {
      err(node.loc, `${what} should be a pair of numbers, [x, y].`);
      return null;
    }
    return node.items.map((n) => (n as { value: number }).value) as [number, number];
  };

  const top = fields(root, "A level", ["name", "legend", "map", "things", "start"]);
  if (!top) return { ok: false, errors };
  const rootLoc = root.loc;

  // ---- name ----
  let levelName = "Untitled";
  const nameNode = need(top, "name", rootLoc, "A level");
  if (nameNode) {
    if (nameNode.kind !== "string" || !nameNode.value.trim()) err(nameNode.loc, "The name should be some text in quotes.");
    else levelName = nameNode.value.slice(0, 40);
  }

  // ---- legend ----
  const legend = new Map<string, LegendEntry>();
  const legendNode = need(top, "legend", rootLoc, "A level");
  if (legendNode) {
    if (legendNode.kind !== "object") err(legendNode.loc, "The legend should be an object: { \"#\": { \"wall\": \"brick\" }, … }.");
    else {
      for (const e of legendNode.entries) {
        if ([...e.key].length !== 1 || e.key === " ") {
          err(e.keyLoc, `A legend key is one map character (not a space); "${e.key}" is not.`);
          continue;
        }
        const v = e.value;
        if (v.kind !== "object") {
          err(v.loc, `The legend entry "${e.key}" should be an object, like { "wall": "brick" }.`);
          continue;
        }
        const keys = v.entries.map((x) => x.key);
        const what = `The legend entry "${e.key}"`;
        if (keys.includes("wall")) {
          const f = fields(v, what, ["wall"]);
          const wall = f && name(f.get("wall"), WALLS, "wall");
          if (wall) legend.set(e.key, { kind: "wall", wall });
          continue;
        }
        const isDoor = keys.includes("door");
        const f = fields(v, what, isDoor ? ["door", "floor", "ceil", "light", "locked"] : ["floor", "ceil", "light"]);
        if (!f) continue;
        const floor = name(need(f, "floor", v.loc, what), FLOORS, "floor");
        const ceil = name(need(f, "ceil", v.loc, what), CEILINGS, "ceiling");
        const lightNode = f.get("light");
        const light = lightNode ? number(lightNode, "light", 0, 1) : 1;
        if (!floor || !ceil || light === null) continue;
        if (isDoor) {
          const door = name(f.get("door"), DOORS, "door");
          const lockedNode = f.get("locked");
          if (lockedNode && lockedNode.kind !== "boolean") err(lockedNode.loc, "locked should be true or false.");
          if (door)
            legend.set(e.key, {
              kind: "door",
              door,
              floor,
              ceil,
              light,
              locked: lockedNode?.kind === "boolean" && lockedNode.value,
            });
        } else legend.set(e.key, { kind: "open", floor, ceil, light });
      }
    }
  }

  // ---- map ----
  let w = 0;
  let h = 0;
  const rows: string[] = [];
  const rowStarts: number[] = [];
  const mapNode = need(top, "map", rootLoc, "A level");
  if (mapNode) {
    if (mapNode.kind !== "array" || mapNode.items.length === 0) err(mapNode.loc, "The map should be a list of rows in quotes.");
    else {
      for (const row of mapNode.items) {
        if (row.kind !== "string") {
          err(row.loc, "Each map row should be a string of map characters in quotes.");
          continue;
        }
        if (!row.raw) {
          err(row.loc, "Map rows are plain characters: no backslash escapes.");
          continue;
        }
        if (!w) w = row.value.length;
        else if (row.value.length !== w) {
          err(row.loc, `This row has ${row.value.length} cells; the first row has ${w}. Every row needs the same length.`);
          continue;
        }
        if (legendNode?.kind === "object") {
          [...row.value].forEach((c, i) => {
            if (!legend.has(c) && !legendNode.entries.some((e) => e.key === c))
              err(row.loc, `"${c}" is not in the legend.`, 1 + i);
          });
        }
        rows.push(row.value);
        rowStarts.push(row.loc.start + 1);
      }
      h = rows.length;
      if (h && (w < 3 || h < 3 || w > MAX_SIDE || h > MAX_SIDE))
        err(mapNode.loc, `A map is from 3 × 3 to ${MAX_SIDE} × ${MAX_SIDE} cells; this one is ${w} × ${h}.`);
    }
  }

  const cellAt = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? legend.get(rows[Math.floor(y)]?.[Math.floor(x)] ?? "") : undefined);
  const openAt = (x: number, y: number) => cellAt(x, y)?.kind === "open";

  // ---- things ----
  const things: Thing[] = [];
  const thingLocs: Loc[] = [];
  const thingsNode = top.get("things");
  if (thingsNode) {
    if (thingsNode.kind !== "array") err(thingsNode.loc, "things should be a list: [{ \"type\": \"gem\", \"at\": [3.5, 2.5] }, …].");
    else {
      for (const t of thingsNode.items) {
        const f = fields(t, "A thing", ["type", "at"]);
        thingLocs.push(t.loc);
        if (!f) continue;
        const type = name(need(f, "type", t.loc, "A thing"), THING_TYPES, "thing") as ThingType | null;
        const at = point(need(f, "at", t.loc, "A thing"), "at");
        if (!type || !at) continue;
        if (rows.length && !openAt(at[0], at[1]))
          err(f.get("at")!.loc, `The ${type} at [${at.join(", ")}] is not in an open cell.`);
        else things.push({ type, x: at[0], y: at[1] });
      }
    }
  }

  // ---- start ----
  let start = { x: 1.5, y: 1.5, angle: 0 };
  const startNode = need(top, "start", rootLoc, "A level");
  if (startNode) {
    const f = fields(startNode, "start", ["at", "facing"]);
    if (f) {
      const at = point(need(f, "at", startNode.loc, "start"), "at");
      const facing = number(f.get("facing") ?? { kind: "number", value: 0, loc: startNode.loc }, "facing", -360, 360);
      if (at && rows.length && !openAt(at[0], at[1])) err(f.get("at")!.loc, `The start [${at.join(", ")}] is not in an open cell.`);
      else if (at) start = { x: at[0], y: at[1], angle: ((facing ?? 0) * Math.PI) / 180 };
    }
  }

  if (errors.length) {
    errors.sort((a, b) => a.line - b.line || a.col - b.col);
    return { ok: false, errors };
  }

  // ---- compile ----
  const n = w * h;
  const level: Level = {
    name: levelName,
    w,
    h,
    kind: new Uint8Array(n),
    wall: new Uint8Array(n),
    floor: new Uint8Array(n),
    ceil: new Uint8Array(n),
    light: new Float32Array(n),
    locked: new Uint8Array(n),
    axis: new Uint8Array(n),
    things,
    start,
    legend: [...legend],
    source: { rows: rowStarts, things: thingsNode?.loc ?? null, thing: thingLocs },
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const e = legend.get(rows[y][x])!;
      if (e.kind === "wall") {
        level.kind[i] = WALL;
        level.wall[i] = surfaceIndex(e.wall as Surface);
        continue;
      }
      level.kind[i] = e.kind === "door" ? DOOR : OPEN;
      if (e.kind === "door") {
        level.wall[i] = surfaceIndex(e.door as Surface);
        level.locked[i] = e.locked ? 1 : 0;
      }
      if (e.kind === "door") {
        const solid = (cx: number, cy: number) => legend.get(rows[cy]?.[cx] ?? "#")?.kind !== "open";
        level.axis[i] = solid(x - 1, y) && solid(x + 1, y) ? 1 : solid(x, y - 1) && solid(x, y + 1) ? 0 : 1;
      }
      level.floor[i] = surfaceIndex(e.floor as Surface);
      level.ceil[i] = e.ceil === "sky" ? SKY : surfaceIndex(e.ceil as Surface);
      level.light[i] = e.light;
    }
  }
  return { ok: true, level };
}

/** The level's JSON as a plain object (for tests and the formatter). */
export function levelObject(text: string): unknown {
  return plain(parseJson(text));
}

// The data dungeon (src/toys/data-dungeon): the split the page claims
// (runtime, levels as data, plugins against the public API), the schema's
// line-accurate errors, and the runtime's core against reference results.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Plugin } from "@/toys/data-dungeon/runtime/api";
import { Engine } from "@/toys/data-dungeon/runtime/engine";
import { formatLevel } from "@/toys/data-dungeon/runtime/format";
import { JsonError, parseJson } from "@/toys/data-dungeon/runtime/json";
import { levelObject, parseLevel, type Level } from "@/toys/data-dungeon/runtime/level";
import { lightTable } from "@/toys/data-dungeon/runtime/palette";
import { DEFAULT_OPTIONS, Frame, PLANE, render } from "@/toys/data-dungeon/runtime/render";
import { makeAssets } from "@/toys/data-dungeon/runtime/textures";
import { RADIUS, World } from "@/toys/data-dungeon/runtime/world";
import { applyBrush } from "@/toys/data-dungeon/editor";

const ROOT = path.join(process.cwd(), "src/toys/data-dungeon");
const read = (...p: string[]) => readFileSync(path.join(ROOT, ...p), "utf8");
const files = (dir: string) => readdirSync(path.join(ROOT, dir)).sort();
/** Every module a file imports or re-exports. */
const imports = (source: string) =>
  [...source.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/g)].map((m) => m[1]);

/** A level from a map and a legend of the usual characters. */
function level(map: string[], extra: Record<string, unknown> = {}): string {
  return formatLevel({
    name: "Test",
    legend: {
      "#": { wall: "stone" },
      ".": { floor: "flag", ceil: "plaster", light: 1 },
      D: { door: "oak", floor: "flag", ceil: "plaster", light: 1 },
      L: { door: "gate", floor: "flag", ceil: "plaster", light: 1, locked: true },
    },
    map,
    things: [],
    start: { at: [1.5, 1.5], facing: 0 },
    ...extra,
  });
}
const compile = (text: string): Level => {
  const r = parseLevel(text);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.level;
};
const ROOM = [
  "#########",
  "#.......#",
  "#.......#",
  "#.......#",
  "#.......#",
  "#.......#",
  "#.......#",
  "#.......#",
  "#########",
];

describe("data dungeon: the split between runtime, levels and plugins", () => {
  it("keeps the runtime free of any level or plugin: it imports only its own files", () => {
    for (const file of files("runtime")) {
      for (const spec of imports(read("runtime", file))) {
        expect(spec, `runtime/${file} imports ${spec}`).toMatch(/^\.\/[\w-]+$/);
      }
    }
  });

  it("keeps levels as data: JSON files only", () => {
    const levels = files("levels");
    expect(levels.length).toBeGreaterThanOrEqual(3);
    for (const file of levels) expect(file).toMatch(/\.json$/);
  });

  it("writes plugins against the public API only: types from runtime/api, nothing else", () => {
    for (const file of files("plugins")) {
      const source = read("plugins", file);
      for (const spec of imports(source)) expect(spec, `plugins/${file}`).toBe("../runtime/api");
      expect(source, `plugins/${file} imports values`).not.toMatch(/import\s+\{[^}]*\}\s+from\s+["']\.\.\/runtime/);
      expect(source, `plugins/${file}`).toMatch(/export default \w+;/);
    }
  });
});

describe("data dungeon: levels", () => {
  for (const file of files("levels")) {
    it(`${file} validates against the schema`, () => {
      const r = parseLevel(read("levels", file));
      expect(r.ok ? [] : r.errors).toEqual([]);
    });

    it(`${file} is written in the level format (as the formatter writes it)`, () => {
      const text = read("levels", file);
      expect(formatLevel(levelObject(text) as Record<string, unknown>)).toBe(text);
    });
  }
});

describe("data dungeon: line-accurate errors", () => {
  const base = level(ROOM);
  const lineOf = (text: string, needle: string) => text.split("\n").findIndex((l) => l.includes(needle)) + 1;

  it("points at a trailing comma", () => {
    const text = base.replace('"#########"\n  ]', '"#########",\n  ]');
    const r = parseLevel(text);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    // The comma ends the line just before the map's closing bracket.
    const line = text.slice(0, text.indexOf('",\n  ]')).split("\n").length;
    expect(r.errors[0].line).toBe(line);
    expect(r.errors[0].message).toMatch(/trailing comma/);
  });

  it("points at the line and column of a map character the legend lacks", () => {
    const text = base.replace('"#.......#",\n    "#.......#",\n    "#.......#",\n    "#.......#",\n    "#.......#"', '"#.......#",\n    "#.......#",\n    "#..?....#",\n    "#.......#",\n    "#.......#"');
    const r = parseLevel(text);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const line = lineOf(text, "#..?....#");
    expect(r.errors).toEqual([{ line, col: text.split("\n")[line - 1].indexOf("?") + 1, message: '"?" is not in the legend.' }]);
  });

  it("names a misspelt material and suggests the right one", () => {
    const text = base.replace('"wall": "stone"', '"wall": "stoen"');
    const r = parseLevel(text);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0].line).toBe(lineOf(text, "stoen"));
    expect(r.errors[0].message).toBe('There is no wall "stoen". Did you mean "stone"?');
  });

  it("rejects a thing inside a wall, a row of the wrong length and a start in a wall", () => {
    const text = level(["####", "#..#", "#..", "####"], { things: [{ type: "gem", at: [0.5, 0.5] }], start: { at: [0.5, 1.5], facing: 0 } });
    const r = parseLevel(text);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => e.line)).toEqual([lineOf(text, '"#.."'), lineOf(text, '"gem"'), lineOf(text, '"start"')]);
  });

  it("gives the JSON parser's own errors a line and column", () => {
    expect(() => parseJson('{\n  "a": 1\n  "b": 2\n}')).toThrowError(JsonError);
    try {
      parseJson('{\n  "a": 1\n  "b": 2\n}');
    } catch (e) {
      expect([(e as JsonError).line, (e as JsonError).col]).toEqual([3, 3]);
    }
  });

  it("keeps the last valid level running when an edit is invalid", () => {
    const engine = new Engine();
    expect(engine.load(level(ROOM)).ok).toBe(true);
    engine.input.forward = 1;
    engine.step(30);
    const { x, y } = engine.world!;
    const before = engine.world!.level;
    const r = engine.load(base.replace("]", ""));
    expect(r.ok).toBe(false);
    expect(engine.world!.level).toBe(before);
    expect([engine.world!.x, engine.world!.y]).toEqual([x, y]);
    engine.step(10);
    expect(engine.world!.x).toBeGreaterThan(x);
  });
});

describe("data dungeon: the renderer", () => {
  const assets = makeAssets();
  const table = lightTable();
  const flatOpts = { ...DEFAULT_OPTIONS, textures: false, floors: false, sprites: false };

  /** Rows of wall in a column: the run of pixels with the colour at the horizon. */
  const wallRows = (f: Frame, x: number) => {
    const mid = f.pixels[(f.h / 2) * f.w + x];
    let n = 0;
    for (let y = 0; y < f.h; y++) if (f.pixels[y * f.w + x] === mid) n++;
    return n;
  };

  it("finds the exact distance to the wall for every column (ray against the room's faces)", () => {
    const lvl = compile(level(ROOM));
    const f = new Frame(320, 200);
    for (const angle of [0, 0.5, 1.3, 2.9, -2.2]) {
      const px = 3.3;
      const py = 5.1;
      render({ level: lvl, open: new Float32Array(81), things: [], x: px, y: py, angle, time: 0 }, f, assets, table, flatOpts);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      for (let x = 0; x < f.w; x++) {
        const cam = (2 * (x + 0.5)) / f.w - 1;
        const rx = dx - dy * PLANE * cam;
        const ry = dy + dx * PLANE * cam;
        // The room's inner faces are x = 1, x = 8, y = 1, y = 8.
        const tx = rx > 0 ? (8 - px) / rx : (1 - px) / rx;
        const ty = ry > 0 ? (8 - py) / ry : (1 - py) / ry;
        // Stored as 32-bit floats.
        expect(f.depth[x]).toBeCloseTo(Math.min(tx, ty), 5);
      }
    }
  });

  it("projects a wall facing the eye as a rectangle, and bends it into a fisheye without the correction", () => {
    const lvl = compile(level(ROOM));
    const f = new Frame(320, 200);
    const scene = { level: lvl, open: new Float32Array(81), things: [], x: 4.5, y: 4.5, angle: 0, time: 0 };
    render(scene, f, assets, table, flatOpts);
    const expected = Math.round(f.unit / 3.5);
    for (const x of [0, 80, 160, 240, 319]) expect(Math.abs(wallRows(f, x) - expected)).toBeLessThanOrEqual(1);
    render(scene, f, assets, table, { ...flatOpts, fisheyeFix: false });
    const edge = wallRows(f, 0);
    const centre = wallRows(f, 160);
    // At the edge the ray is longer by √(1 + PLANE²), so the wall is shorter by as much.
    expect(edge / centre).toBeCloseTo(1 / Math.sqrt(1 + PLANE * PLANE * (319 / 320) ** 2), 1);
  });

  it("draws the same frame from the same scene (no hidden state)", () => {
    const lvl = compile(read("levels", "cistern.json"));
    const a = new Frame(320, 200);
    const b = new Frame(320, 200);
    const scene = { level: lvl, open: new Float32Array(lvl.w * lvl.h), things: lvl.things.map((t) => ({ ...t, taken: false })), ...lvl.start, angle: lvl.start.angle, time: 1 };
    render(scene, a, assets, table, DEFAULT_OPTIONS);
    render(scene, b, assets, table, DEFAULT_OPTIONS);
    expect(Buffer.from(a.pixels.buffer).equals(Buffer.from(b.pixels.buffer))).toBe(true);
  });

  it("makes the same textures every time", () => {
    const again = makeAssets();
    expect(Buffer.from(again.surfaces).equals(Buffer.from(assets.surfaces))).toBe(true);
    expect(Buffer.from(again.sprites).equals(Buffer.from(assets.sprites))).toBe(true);
  });
});

describe("data dungeon: the world", () => {
  it("stops flush against a wall and slides along it", () => {
    const w = new World(compile(level(ROOM)));
    w.x = 7.5;
    w.y = 4.5;
    w.move(0.3, 0.3);
    expect(w.x).toBeCloseTo(8 - RADIUS, 3);
    expect(w.y).toBeCloseTo(4.8, 9);
  });

  it("never passes through a wall, however fast", () => {
    const w = new World(compile(level(["#####", "#...#", "#.#.#", "#...#", "#####"])));
    w.x = 1.5;
    w.y = 2.5;
    w.move(5, 0);
    expect(w.x).toBeLessThan(2 - RADIUS + 1e-3);
  });

  it("opens a door with Use, lets the player through, and closes it later", () => {
    const w = new World(compile(level(["#####", "#.#.#", "#.D.#", "#.#.#", "#####"], { start: { at: [1.5, 2.5], facing: 0 } })));
    expect(w.solid(2, 2)).toBe(true);
    expect(w.use()).toEqual({ x: 2, y: 2 });
    for (let i = 0; i < 40; i++) w.tick({ forward: 0, strafe: 0, turn: 0, run: false });
    expect(w.solid(2, 2)).toBe(false);
    for (let i = 0; i < 60 * 5; i++) w.tick({ forward: 0, strafe: 0, turn: 0, run: false });
    expect(w.open[2 * 5 + 2]).toBe(0);
    expect(w.drain().filter((e) => e.type === "door").map((e) => e.type === "door" && e.opening)).toEqual([true, false]);
  });

  it("opens a closed door the player walks into", () => {
    const w = new World(compile(level(["#######", "#..#..#", "#..D..#", "#..#..#", "#######"], { start: { at: [1.5, 2.5], facing: 0 } })));
    for (let i = 0; i < 120; i++) w.tick({ forward: 1, strafe: 0, turn: 0, run: false });
    expect(w.x).toBeGreaterThan(4);
  });

  it("keeps a locked door shut without a key, and opens it with one", () => {
    const text = level(["#####", "#.#.#", "#.L.#", "#.#.#", "#####"], {
      start: { at: [1.5, 2.5], facing: 0 },
      things: [{ type: "key", at: [1.5, 2.5] }],
    });
    const w = new World(compile(text));
    w.things[0].taken = true; // not yet: put it out of reach
    w.use();
    expect(w.drain().some((e) => e.type === "locked")).toBe(true);
    w.keys = 1;
    w.use();
    expect(w.keys).toBe(0);
    expect(w.moving[2 * 5 + 2]).toBe(1);
  });

  it("picks things up and keeps them taken when the level is edited", () => {
    const text = level(ROOM, { things: [{ type: "gem", at: [2.5, 1.5] }] });
    const w = new World(compile(text));
    for (let i = 0; i < 30; i++) w.tick({ forward: 1, strafe: 0, turn: 0, run: false });
    expect(w.gems).toBe(1);
    w.load(compile(text.replace('"#.......#",\n    "#.......#",\n    "#.......#"', '"#.......#",\n    "#...#...#",\n    "#.......#"')), true);
    expect(w.things[0].taken).toBe(true);
    expect(w.gems).toBe(1);
  });

  it("moves the player out of a wall an edit put them in", () => {
    const w = new World(compile(level(ROOM)));
    w.x = 4.5;
    w.y = 4.5;
    w.load(compile(level(ROOM.map((r, y) => (y === 4 ? "#...#...#" : r)))), true);
    expect(w.blocked(w.x, w.y)).toBe(false);
    expect(Math.hypot(w.x - 4.5, w.y - 4.5)).toBeLessThanOrEqual(1);
  });

  it("is deterministic: the same inputs give the same state", () => {
    const run = () => {
      const e = new Engine();
      e.load(read("levels", "cistern.json"), false);
      for (let i = 0; i < 300; i++) {
        e.input.forward = Math.sin(i / 20);
        e.input.turn = Math.cos(i / 33);
        e.step(1);
        if (i === 100) e.use();
      }
      const w = e.world!;
      return [w.x, w.y, w.angle, w.gems, ...w.open];
    };
    expect(run()).toEqual(run());
  });
});

describe("data dungeon: plugins", () => {
  it("switches off a plugin that throws, and the world goes on", () => {
    const failed: string[] = [];
    const engine = new Engine({ pluginFailed: (id) => failed.push(id) });
    engine.load(level(ROOM));
    const bad: Plugin = {
      id: "bad",
      name: "Bad",
      onTick() {
        throw new Error("no");
      },
    };
    engine.setPlugin(bad, true);
    engine.input.forward = 1;
    engine.step(5);
    expect(failed).toEqual(["bad"]);
    expect(engine.active).toEqual([]);
    expect(engine.world!.x).toBeGreaterThan(1.5);
  });

  it("hands plugins events and the world through the context", () => {
    const engine = new Engine();
    engine.load(level(ROOM, { things: [{ type: "gem", at: [2.5, 1.5] }] }));
    const seen: string[] = [];
    let gems = -1;
    engine.setPlugin(
      {
        id: "spy",
        name: "Spy",
        onEvent: (ctx, e) => {
          seen.push(e.type);
          gems = ctx.world.gems;
        },
      },
      true,
    );
    engine.input.forward = 1;
    engine.step(40);
    expect(seen).toContain("pickup");
    expect(seen).toContain("step");
    expect(gems).toBe(1);
  });
});

describe("data dungeon: editing from the map", () => {
  it("changes one character of the map and leaves the rest of the text alone", () => {
    const text = read("levels", "cistern.json");
    const lvl = compile(text);
    const out = applyBrush(text, lvl, { kind: "cell", char: "#" }, 2, 2);
    expect(out.length).toBe(text.length);
    const diff = [...out].findIndex((c, i) => c !== text[i]);
    expect(out[diff]).toBe("#");
    expect([...out].filter((c, i) => c !== text[i]).length).toBe(1);
    expect(compile(out).kind[2 * lvl.w + 2]).toBe(1);
  });

  it("adds a thing at a cell's centre, and a second click removes it", () => {
    const text = read("levels", "cistern.json");
    const lvl = compile(text);
    const added = applyBrush(text, lvl, { kind: "thing", type: "gem" }, 3, 2);
    const withGem = compile(added);
    expect(withGem.things.length).toBe(lvl.things.length + 1);
    expect(withGem.things.at(-1)).toEqual({ type: "gem", x: 3.5, y: 2.5 });
    expect(applyBrush(added, withGem, { kind: "thing", type: "gem" }, 3, 2)).toBe(text);
  });
});

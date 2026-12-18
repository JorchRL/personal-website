// Copied from the toys project (src/toys/paint-with-waves/link.ts) by its tools/sync-site.mjs: change it there.
// A design in a link. The design is data (document.ts), so sharing it is
// writing that data into the address: made small, then made safe for a URL.
//
//   1. To the wire: plate coordinates as whole numbers of 1/2000 of the plate
//      (a third of a cell on the widest grid), each stroke's points as steps
//      from the one before (small numbers compress well). The toy simplifies
//      a stroke when it ends (`simplify`): a point that sits within 1.5/2000
//      of the line through its neighbours adds nothing you could see. So a
//      link only rounds, and a second trip through one changes nothing.
//   2. JSON, deflated by the browser's CompressionStream.
//   3. base64url: the bytes as letters, digits, - and _, which need no escaping.
//
// Reading one back checks every field, so a link someone typed or cut short
// gives null, never a broken design.
//
// The wire names its format. Version 1 is a design on the free bench; version
// 2 adds the level it was made in (`l`, the level's id), for a solution. A
// version 1 link still opens as it always did.
import { SCENES, type SceneName } from "./scenes";
import {
  type Brush,
  type Design,
  GLASS_FASTEST,
  GLASS_SLOWEST,
  type PlacedSource,
  type Stroke,
  WAVELENGTH_FLOOR,
  WAVELENGTH_MOST,
} from "./document";
import { MAX_SOURCES } from "./wave";

const Q = 2000; // plate units a whole number counts
const TOLERANCE = 1.5 / Q; // how far off its line a point may be and go
const BRUSHES: Brush[] = ["wall", "glass", "erase"];

interface Wire {
  v: 1 | 2;
  l?: string; // version 2: the level's id
  p: SceneName;
  w: 0 | 1; // the sweep
  k: [number, number, number]; // wavelength, glass speed × 1000, absorb × 100
  t: number[][]; // a stroke: brush, width × Q, x0, y0, then dx, dy, …
  o: number[][]; // a source: x, y, toX, toY (× Q), delay × 100
}

const q = (v: number): number => Math.round(v * Q);

/** Drops the points that sit within `tolerance` of the line through their neighbours (Ramer–Douglas–Peucker). */
export function simplify(
  points: [number, number][],
  tolerance = TOLERANCE,
): [number, number][] {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = points[a]!;
    const [bx, by] = points[b]!;
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    let far = -1;
    let farthest = tolerance;
    for (let i = a + 1; i < b; i += 1) {
      const [px, py] = points[i]!;
      const d =
        length > 0
          ? Math.abs(dy * (px - ax) - dx * (py - ay)) / length
          : Math.hypot(px - ax, py - ay);
      if (d > farthest) {
        far = i;
        farthest = d;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

export function toWire(design: Design, level?: string): Wire {
  return {
    v: level ? 2 : 1,
    ...(level ? { l: level } : {}),
    p: design.preset,
    w: design.sweep ? 1 : 0,
    k: [
      design.wavelength,
      Math.round(design.glass * 1000),
      Math.round(design.absorb * 100),
    ],
    t: design.strokes.map((s) => {
      const points = s.points.map(([x, y]) => [q(x), q(y)]);
      const out = [BRUSHES.indexOf(s.brush), q(s.width)];
      let [lx, ly] = [0, 0];
      for (const [x, y] of points) {
        out.push(x! - lx, y! - ly);
        [lx, ly] = [x!, y!];
      }
      return out;
    }),
    o: design.sources.map((s) => [
      q(s.from[0]),
      q(s.from[1]),
      q(s.to[0]),
      q(s.to[1]),
      Math.round(s.delay * 100),
    ]),
  };
}

const isInt = (v: unknown): v is number => Number.isInteger(v);
const isLevelId = (v: unknown): v is string =>
  typeof v === "string" && /^[a-z0-9-]{1,32}$/.test(v);

/** The level a wire was made in, or null for the free bench. */
export function levelOfWire(wire: unknown): string | null {
  const w = wire as Partial<Wire> | null;
  return w?.v === 2 && isLevelId(w.l) ? w.l : null;
}
const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

/** The design a wire describes, or null if any field is not what it should be. */
export function fromWire(wire: unknown): Design | null {
  if (typeof wire !== "object" || wire === null) return null;
  const w = wire as Partial<Wire>;
  if (w.v !== 1 && !(w.v === 2 && isLevelId(w.l))) return null;
  if (!SCENES.some((s) => s.name === w.p)) return null;
  if (!Array.isArray(w.k) || w.k.length !== 3 || !w.k.every(isInt)) return null;
  if (!Array.isArray(w.t) || !Array.isArray(w.o)) return null;
  if (w.o.length > MAX_SOURCES || w.t.length > 2000) return null;
  const strokes: Stroke[] = [];
  for (const t of w.t) {
    if (!Array.isArray(t) || t.length < 4 || t.length % 2 !== 0) return null;
    if (!t.every(isInt) || !BRUSHES[t[0]!]) return null;
    const points: [number, number][] = [];
    let [x, y] = [0, 0];
    for (let i = 2; i < t.length; i += 2) {
      x += t[i]!;
      y += t[i + 1]!;
      points.push([x / Q, y / Q]);
    }
    strokes.push({ brush: BRUSHES[t[0]!]!, width: t[1]! / Q, points });
  }
  const sources: PlacedSource[] = [];
  for (const o of w.o) {
    if (!Array.isArray(o) || o.length !== 5 || !o.every(isInt)) return null;
    sources.push({
      from: [o[0]! / Q, o[1]! / Q],
      to: [o[2]! / Q, o[3]! / Q],
      delay: clamp(o[4]! / 100, 0, 1),
    });
  }
  return {
    preset: w.p!,
    strokes,
    sources,
    sweep: w.w === 1,
    wavelength: clamp(w.k[0]!, WAVELENGTH_FLOOR, WAVELENGTH_MOST),
    glass: clamp(w.k[1]! / 1000, GLASS_SLOWEST, GLASS_FASTEST),
    absorb: clamp(w.k[2]! / 100, 0, 1),
  };
}

async function squeeze(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** The design as text safe in a URL; with `level`, a solution to that level. */
export async function encodeDesign(
  design: Design,
  level?: string,
): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(toWire(design, level)));
  const packed = await squeeze(json, new CompressionStream("deflate-raw"));
  let binary = "";
  for (const b of packed) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** The design in a link's text and the level it was made in, or null if it can't be read. */
export async function decodeLink(
  text: string,
): Promise<{ design: Design; level: string | null } | null> {
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = await squeeze(bytes, new DecompressionStream("deflate-raw"));
    const wire: unknown = JSON.parse(new TextDecoder().decode(json));
    const design = fromWire(wire);
    return design ? { design, level: levelOfWire(wire) } : null;
  } catch {
    return null;
  }
}

/** The design in a link's text, or null if it can't be read. */
export async function decodeDesign(text: string): Promise<Design | null> {
  return (await decodeLink(text))?.design ?? null;
}

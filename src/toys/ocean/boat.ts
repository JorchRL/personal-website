// The boat: a 6.4 m launch with a small wheelhouse and a mast lamp, an
// original design built from code. The hull is lofted through cross-sections
// (a V bottom, a hard chine, flared topsides, a transom stern) and drawn with
// flat faces. Its body frame: +x toward the bow, +y up, origin at the centre
// of mass. The same shape gives the points the buoyancy model samples the
// sea at, each standing for a share of the waterplane.

export const LENGTH = 6.4;
export const BEAM = 2.3;
/** How far the keel runs below the centre of mass at midships, m. */
export const KEEL = 0.5;
/** The gunwale's height above the centre of mass at midships, m. */
export const SHEER = 0.55;

/** 0 at the transom, 1 at the stem. */
function halfBeam(t: number) {
  if (t < 0.4) return (BEAM / 2) * (0.84 + 0.16 * Math.sin((t / 0.4) * (Math.PI / 2)));
  const u = (t - 0.4) / 0.6;
  return (BEAM / 2) * Math.sqrt(Math.max(0, 1 - u * u * u * 0.98));
}

/** The keel's depth below the origin: shallow at the transom, rising to the stem. */
function keelDepth(t: number) {
  if (t < 0.7) return KEEL * (0.82 + 0.18 * Math.sin((t / 0.7) * (Math.PI / 2)));
  const u = (t - 0.7) / 0.3;
  return KEEL * (1 - 1.25 * u * u);
}

/** The gunwale's height: a sheer line that lifts toward the bow. */
function sheerHeight(t: number) {
  return SHEER * (0.95 + 0.5 * Math.pow(Math.max(0, t - 0.45) / 0.55, 2)) - 0.04 * Math.sin(t * Math.PI);
}

/** A cross-section at t, from the keel up the starboard side: keel, chine, waterline, gunwale (z ≥ 0). */
function section(t: number): [number, number][] {
  const b = halfBeam(t);
  const k = keelDepth(t);
  const s = sheerHeight(t);
  return [
    [0, -k],
    [b * 0.78, -k * 0.42],
    [b * 0.97, -k * 0.05],
    [b, s],
  ];
}

const STATIONS = 22;

export type BoatMesh = {
  /** xyz per vertex, non-indexed triangles. */
  positions: Float32Array;
  normals: Float32Array;
  /** rgb and an emissive weight per vertex. */
  colors: Float32Array;
};

const COLOURS = {
  topside: [0.82, 0.8, 0.75],
  boot: [0.05, 0.06, 0.07],
  bottom: [0.33, 0.07, 0.05],
  deck: [0.42, 0.38, 0.33],
  cabin: [0.86, 0.85, 0.82],
  glass: [0.04, 0.05, 0.06],
  roof: [1.0, 0.25, 0.06],
  mast: [0.15, 0.15, 0.16],
  lamp: [1.0, 0.72, 0.38],
} as const;

type Tri = { p: [number, number, number][]; c: readonly number[]; e?: number };

function quad(a: number[], b: number[], c: number[], d: number[], colour: readonly number[], e = 0): Tri[] {
  const t = (x: number[]) => x as [number, number, number];
  return [
    { p: [t(a), t(b), t(c)], c: colour, e },
    { p: [t(a), t(c), t(d)], c: colour, e },
  ];
}

/** A box from (x0, y0, z0) to (x1, y1, z1), with a top that can lean (dx at the top's front). */
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: readonly number[], lean = 0, e = 0) {
  const p = (x: number, y: number, z: number) => [x + (y === y1 && x === x1 ? -lean : 0), y, z];
  const v = {
    a: p(x0, y0, z0),
    b: p(x1, y0, z0),
    c: p(x1, y0, z1),
    d: p(x0, y0, z1),
    e: p(x0, y1, z0),
    f: p(x1, y1, z0),
    g: p(x1, y1, z1),
    h: p(x0, y1, z1),
  };
  return [
    ...quad(v.e, v.h, v.g, v.f, colour, e),
    ...quad(v.a, v.b, v.c, v.d, colour, e),
    ...quad(v.a, v.e, v.f, v.b, colour, e),
    ...quad(v.d, v.c, v.g, v.h, colour, e),
    ...quad(v.b, v.f, v.g, v.c, colour, e),
    ...quad(v.a, v.d, v.h, v.e, colour, e),
  ];
}

function hullTris(): Tri[] {
  const tris: Tri[] = [];
  const xs = (t: number) => (t - 0.5) * LENGTH;
  for (let i = 0; i < STATIONS; i++) {
    const t0 = i / STATIONS;
    const t1 = (i + 1) / STATIONS;
    const s0 = section(t0);
    const s1 = section(t1);
    for (let j = 0; j < s0.length - 1; j++) {
      const colour = j === 0 ? COLOURS.bottom : j === 1 ? COLOURS.boot : COLOURS.topside;
      for (const side of [1, -1]) {
        const a = [xs(t0), s0[j][1], side * s0[j][0]];
        const b = [xs(t1), s1[j][1], side * s1[j][0]];
        const c = [xs(t1), s1[j + 1][1], side * s1[j + 1][0]];
        const d = [xs(t0), s0[j + 1][1], side * s0[j + 1][0]];
        tris.push(...(side > 0 ? quad(a, d, c, b, colour) : quad(a, b, c, d, colour)));
      }
    }
    // The deck, between the gunwales.
    const g0 = s0[s0.length - 1];
    const g1 = s1[s1.length - 1];
    tris.push(
      ...quad(
        [xs(t0), g0[1], -g0[0]],
        [xs(t0), g0[1], g0[0]],
        [xs(t1), g1[1], g1[0]],
        [xs(t1), g1[1], -g1[0]],
        COLOURS.deck,
      ),
    );
  }
  // The transom: the stern section closed with a fan from the keel.
  const s = section(0);
  const x = xs(0);
  for (let j = 0; j < s.length - 1; j++) {
    for (const side of [1, -1]) {
      const a = [x, s[j][1], side * s[j][0]];
      const b = [x, s[j + 1][1], side * s[j + 1][0]];
      const m = [x, s[s.length - 1][1], 0];
      tris.push({ p: (side > 0 ? [a, m, b] : [a, b, m]) as [number, number, number][], c: COLOURS.topside });
    }
  }
  return tris;
}

function superstructure(): Tri[] {
  const deck = sheerHeight(0.45);
  return [
    // The wheelhouse, its front leaning aft, glazed all round under an orange roof.
    ...box(-0.9, deck, -0.78, 0.6, deck + 0.62, 0.78, COLOURS.cabin, 0.12),
    ...box(-0.85, deck + 0.62, -0.74, 0.5, deck + 1.0, 0.74, COLOURS.glass, 0.25),
    ...box(-1.02, deck + 1.0, -0.86, 0.36, deck + 1.07, 0.86, COLOURS.roof),
    // The mast and its lamp.
    ...box(-0.38, deck + 1.07, -0.035, -0.31, deck + 2.35, 0.035, COLOURS.mast),
    ...box(-0.42, deck + 2.35, -0.07, -0.27, deck + 2.5, 0.07, COLOURS.lamp, 0, 1),
    // A coaming around the aft well.
    ...box(-3.0, deck - 0.02, -0.95, -1.0, deck + 0.12, -0.85, COLOURS.cabin),
    ...box(-3.0, deck - 0.02, 0.85, -1.0, deck + 0.12, 0.95, COLOURS.cabin),
  ];
}

/** The lamp's position in the body frame. */
export const LAMP = [-0.345, sheerHeight(0.45) + 2.43, 0] as const;

export function boatMesh(): BoatMesh {
  const tris = [...hullTris(), ...superstructure()];
  const positions = new Float32Array(tris.length * 9);
  const normals = new Float32Array(tris.length * 9);
  const colors = new Float32Array(tris.length * 12);
  tris.forEach((tri, i) => {
    const [a, b, c] = tri.p;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = n.map((x) => x / l);
    for (let k = 0; k < 3; k++) {
      positions.set(tri.p[k], i * 9 + k * 3);
      normals.set(n, i * 9 + k * 3);
      colors.set([...tri.c, tri.e ?? 0], i * 12 + k * 4);
    }
  });
  return { positions, normals, colors };
}

/** A point the buoyancy samples the sea at: body-frame x, z; the hull's bottom (y) there; its share of the waterplane, m². */
export type HullPoint = { x: number; z: number; bottom: number; top: number; area: number };

/** Five stations × three across the waterplane. */
export function hullPoints(): HullPoint[] {
  const points: HullPoint[] = [];
  const stations = [0.06, 0.26, 0.46, 0.66, 0.84];
  const dt = 0.2;
  for (const t of stations) {
    const b = halfBeam(t) * 0.97;
    for (const f of [-0.62, 0, 0.62]) {
      // The hull's depth across the V: deepest at the keel.
      const k = keelDepth(t);
      const bottom = -k + Math.abs(f) * (k * 0.58);
      points.push({
        x: (t - 0.5) * LENGTH,
        z: f * b,
        bottom,
        top: sheerHeight(t),
        area: (dt * LENGTH * 2 * b) / 3,
      });
    }
  }
  return points;
}

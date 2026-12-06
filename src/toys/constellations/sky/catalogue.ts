// The star catalogue as the page holds it, decoded from the two files the
// build script writes (data/build-catalogue.mjs):
//   sky.bin — "SKY1", the star count, then one column per field, each
//     padded to 4 bytes: ra, dec (Float32, J2000 degrees), hip (Uint32),
//     parallax (Uint16, 0.02 mas; 65535 none), its error (Uint16, 0.01 mas;
//     65535 none), V magnitude (Int16, 0.01), B−V (Int16, 0.001; −32768 none),
//     constellation (Uint8, index into the list). Stars run brightest first.
//   sky.json — names and designations, spectral types, the constellations
//     with their stick figures (pairs of star indices) and B1875 boundaries.
// It adds what every view needs: each star's unit vector, its distance as
// placed in 3D, and its absolute magnitude.

import { absoluteMagnitude, placedDistancePc } from "./photometry";
import { radecToVec, type Ring1875 } from "./spherical";

export type Constellation = {
  abbr: string;
  latin: string;
  genitive: string;
  english: string;
  /** Pairs of star indices, flattened: [a0, b0, a1, b1, …]. */
  lines: number[];
  /** Boundary rings in the B1875 equator (two for Serpens). */
  bounds1875: Ring1875[];
};

export type SkyJson = {
  format: string;
  magLimit: number;
  count: number;
  columns: [string, string][];
  /** [star index, proper name, Bayer letter, Flamsteed number]. */
  names: [number, string, string, string][];
  spectral: string;
  constellations: Constellation[];
  parallaxReferences: Record<string, number>;
  sources: { d3Celestial: string; wikidataQueried: string };
};

export type Catalogue = {
  count: number;
  ra: Float32Array;
  dec: Float32Array;
  hip: Uint32Array;
  /** Parallax and its error in mas; NaN for none. */
  plx: Float32Array;
  plxErr: Float32Array;
  mag: Float32Array;
  /** B−V; NaN for none. */
  bv: Float32Array;
  con: Uint8Array;
  /** Unit vectors, J2000, x y z per star. */
  dir: Float64Array;
  /** Distance used in 3D, parsecs. */
  dist: Float64Array;
  /** Absolute magnitude at that distance. */
  absMag: Float32Array;
  spectral: string[];
  proper: Map<number, string>;
  bayer: Map<number, string>;
  flamsteed: Map<number, string>;
  constellations: Constellation[];
  magLimit: number;
  meta: Pick<SkyJson, "parallaxReferences" | "sources">;
};

const MAGIC = 0x31594b53;

export function decodeCatalogue(bin: ArrayBuffer, json: SkyJson): Catalogue {
  const view = new DataView(bin);
  if (view.getUint32(0, true) !== MAGIC) throw new Error("sky.bin: not a SKY1 file");
  const n = view.getUint32(4, true);
  if (n !== json.count) throw new Error("sky.bin and sky.json disagree on the star count");
  let offset = 8;
  const take = <T>(make: (buf: ArrayBuffer, off: number, len: number) => T, bytes: number): T => {
    const out = make(bin, offset, n);
    offset += Math.ceil((n * bytes) / 4) * 4;
    return out;
  };
  const ra = take((b, o, l) => new Float32Array(b, o, l), 4);
  const dec = take((b, o, l) => new Float32Array(b, o, l), 4);
  const hip = take((b, o, l) => new Uint32Array(b, o, l), 4);
  const plxRaw = take((b, o, l) => new Uint16Array(b, o, l), 2);
  const errRaw = take((b, o, l) => new Uint16Array(b, o, l), 2);
  const magRaw = take((b, o, l) => new Int16Array(b, o, l), 2);
  const bvRaw = take((b, o, l) => new Int16Array(b, o, l), 2);
  const con = take((b, o, l) => new Uint8Array(b, o, l), 1);
  if (offset !== bin.byteLength) throw new Error("sky.bin: unexpected length");

  const plx = new Float32Array(n);
  const plxErr = new Float32Array(n);
  const mag = new Float32Array(n);
  const bv = new Float32Array(n);
  const dir = new Float64Array(n * 3);
  const dist = new Float64Array(n);
  const absMag = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    plx[i] = plxRaw[i] === 65535 ? NaN : plxRaw[i] * 0.02;
    plxErr[i] = errRaw[i] === 65535 ? NaN : errRaw[i] * 0.01;
    mag[i] = magRaw[i] / 100;
    bv[i] = bvRaw[i] === -32768 ? NaN : bvRaw[i] / 1000;
    const v = radecToVec(ra[i], dec[i]);
    dir.set(v, i * 3);
    dist[i] = placedDistancePc(plx[i]);
    absMag[i] = absoluteMagnitude(mag[i], dist[i]);
  }
  const proper = new Map<number, string>();
  const bayer = new Map<number, string>();
  const flamsteed = new Map<number, string>();
  for (const [i, name, b, f] of json.names) {
    if (name) proper.set(i, name);
    if (b) bayer.set(i, b);
    if (f) flamsteed.set(i, f);
  }
  return {
    count: n,
    ra,
    dec,
    hip,
    plx,
    plxErr,
    mag,
    bv,
    con,
    dir,
    dist,
    absMag,
    spectral: json.spectral.split("|"),
    proper,
    bayer,
    flamsteed,
    constellations: json.constellations,
    magLimit: json.magLimit,
    meta: { parallaxReferences: json.parallaxReferences, sources: json.sources },
  };
}

const SUPERSCRIPT: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

/** "α Ori", "π³ Ori", "58 Ori", or "HIP 27989": the star's best designation. */
export function designation(cat: Catalogue, i: number): string {
  const abbr = cat.constellations[cat.con[i]]?.abbr ?? "";
  const b = cat.bayer.get(i);
  if (b) return `${b.replace(/\d/g, (d) => SUPERSCRIPT[d])} ${abbr}`;
  const f = cat.flamsteed.get(i);
  if (f) return `${f} ${abbr}`;
  return `HIP ${cat.hip[i]}`;
}

/** The proper name if it has one, else its designation. */
export function starLabel(cat: Catalogue, i: number): string {
  return cat.proper.get(i) ?? designation(cat, i);
}

/** Index of the first star fainter than `limit`: stars [0, k) are the ones at or above it. */
export function countBrighterThan(cat: Catalogue, limit: number): number {
  let lo = 0;
  let hi = cat.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cat.mag[mid] <= limit) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Fetches and decodes the two files. */
export async function loadCatalogue(base: string, signal?: AbortSignal): Promise<Catalogue> {
  const [bin, json] = await Promise.all([
    fetch(`${base}/sky.bin`, { signal }).then((r) => {
      if (!r.ok) throw new Error(`sky.bin: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
    fetch(`${base}/sky.json`, { signal }).then((r) => {
      if (!r.ok) throw new Error(`sky.json: HTTP ${r.status}`);
      return r.json() as Promise<SkyJson>;
    }),
  ]);
  return decodeCatalogue(bin, json);
}

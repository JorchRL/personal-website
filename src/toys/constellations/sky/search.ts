// Search over the catalogue: stars by proper name, Bayer or Flamsteed
// designation (written "α Ori", "alpha Ori", "alpha Orionis" or "58 Ori"), or
// Hipparcos number; constellations by Latin, English or genitive name, or
// abbreviation. Matching ignores case and accents; an exact match beats a
// prefix, a prefix beats a word inside, and brighter stars come first.

import { designation, starLabel, type Catalogue } from "./catalogue";

export type Hit =
  | { kind: "star"; index: number; label: string; detail: string }
  | { kind: "constellation"; index: number; abbr: string; label: string; detail: string };

const GREEK: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
  iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", omicron: "ο", pi: "π", rho: "ρ",
  sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
};
const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** Lower case, no accents, Greek letter names to letters, superscript digits to digits, single spaces. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => String(SUPERSCRIPTS.indexOf(c)))
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\b(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)(\d?)\b/g, (_, g: string, d: string) => GREEK[g] + d);
}

type Entry = { keys: string[]; hit: Hit; rank: number };

const indexes = new WeakMap<Catalogue, Entry[]>();

function buildIndex(cat: Catalogue): Entry[] {
  const out: Entry[] = [];
  cat.constellations.forEach((c, k) => {
    out.push({
      keys: [c.latin, c.english, c.genitive, c.abbr].map(normalise),
      hit: { kind: "constellation", index: k, abbr: c.abbr, label: c.latin, detail: `${c.english} · ${c.abbr}` },
      rank: -100,
    });
  });
  const named = new Set<number>([...cat.proper.keys(), ...cat.bayer.keys(), ...cat.flamsteed.keys()]);
  for (const i of named) {
    const con = cat.constellations[cat.con[i]];
    const keys: string[] = [];
    const proper = cat.proper.get(i);
    if (proper) keys.push(proper);
    const b = cat.bayer.get(i);
    if (b) keys.push(`${b} ${con.abbr}`, `${b} ${con.genitive}`);
    const f = cat.flamsteed.get(i);
    if (f) keys.push(`${f} ${con.abbr}`, `${f} ${con.genitive}`);
    out.push({
      keys: keys.map(normalise),
      hit: {
        kind: "star",
        index: i,
        label: starLabel(cat, i),
        detail: `${proper ? `${designation(cat, i)} · ` : ""}mag ${cat.mag[i].toFixed(2)} · ${con.latin}`,
      },
      rank: cat.mag[i],
    });
  }
  return out;
}

/** Up to `limit` hits for a query, best first. */
export function searchSky(cat: Catalogue, query: string, limit = 8): Hit[] {
  const q = normalise(query);
  if (!q) return [];
  const hip = /^(?:hip\s*)?(\d{1,6})$/.exec(q);
  if (hip && q.startsWith("hip")) {
    const i = cat.hip.indexOf(Number(hip[1]));
    return i >= 0 ? [{ kind: "star", index: i, label: starLabel(cat, i), detail: `HIP ${cat.hip[i]} · mag ${cat.mag[i].toFixed(2)}` }] : [];
  }
  let index = indexes.get(cat);
  if (!index) {
    index = buildIndex(cat);
    indexes.set(cat, index);
  }
  const scored: { score: number; rank: number; hit: Hit }[] = [];
  for (const e of index) {
    let best = 0;
    for (const k of e.keys) {
      if (k === q) best = Math.max(best, 3);
      else if (k.startsWith(q)) best = Math.max(best, 2);
      else if (q.length > 2 && (k.includes(` ${q}`) || k.includes(q))) best = Math.max(best, 1);
    }
    if (best) scored.push({ score: best, rank: e.rank, hit: e.hit });
  }
  scored.sort((a, b) => b.score - a.score || a.rank - b.rank);
  return scored.slice(0, limit).map((s) => s.hit);
}

// How numbers read on the instruments: distances in m or km with thin
// grouping, speeds in m/s, durations as h m s or d h, angles in degrees, and a
// minus sign that is a real minus.

const MINUS = "−";

const group = (n: number, digits = 0) =>
  n.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/,/g, " ");

const sign = (s: string) => s.replace(/^-/, MINUS);

/** 412 m, 12.4 km, 9 360 km, or ∞. */
export function dist(m: number): string {
  if (!Number.isFinite(m)) return "∞";
  const a = Math.abs(m);
  if (a < 10_000) return sign(`${group(m, a < 100 ? 1 : 0)} m`);
  if (a < 1_000_000) return sign(`${group(m / 1000, 1)} km`);
  return sign(`${group(m / 1000)} km`);
}

export function speed(ms: number, digits = 1): string {
  return sign(`${group(ms, digits)} m/s`);
}

export function deg(rad: number, digits = 2): string {
  return sign(`${((rad * 180) / Math.PI).toFixed(digits)}°`);
}

/** 42 s, 12 m 05 s, 3 h 12 m, 4 d 6 h. */
export function dur(s: number): string {
  if (!Number.isFinite(s)) return "—";
  const neg = s < 0;
  s = Math.abs(s);
  let out: string;
  if (s < 60) out = `${s.toFixed(s < 10 ? 1 : 0)} s`;
  else if (s < 3600) out = `${Math.floor(s / 60)} m ${String(Math.floor(s % 60)).padStart(2, "0")} s`;
  else if (s < 86400 * 2) out = `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} m`;
  else out = `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
  return neg ? `${MINUS}${out}` : out;
}

/** Mission clock: T+ 1d 02:03:04. */
export function clock(s: number): string {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const hms = [h, m, sec].map((x) => String(x).padStart(2, "0")).join(":");
  return d > 0 ? `${d}d ${hms}` : hms;
}

/** 3.2e−7 style for small errors. */
export function sci(x: number, digits = 1): string {
  if (x === 0) return "0";
  if (!Number.isFinite(x)) return "—";
  const e = Math.floor(Math.log10(Math.abs(x)));
  if (e >= -2 && e <= 3) return sign(x.toFixed(Math.max(0, digits + 2 - Math.max(0, e))));
  const m = x / 10 ** e;
  return sign(`${m.toFixed(digits)}e${e < 0 ? MINUS : ""}${Math.abs(e)}`);
}

export function num(x: number, digits = 0): string {
  return Number.isFinite(x) ? sign(group(x, digits)) : "∞";
}

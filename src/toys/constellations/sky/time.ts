// Time for the sky: Julian dates, Greenwich mean sidereal time, local
// sidereal time, and civil time in a time zone. UTC stands in for UT1 (they
// differ by under 0.9 s, about 14″ of sky turning), and TT = UTC + 69.184 s
// (37 leap seconds since 2017, plus 32.184 s) for the Sun, Moon and planets.

import { J2000 } from "./spherical";

/** Milliseconds since 1970 (a JavaScript time) to a Julian date. */
export function julianDate(ms: number): number {
  return ms / 86400000 + 2440587.5;
}

export function msFromJulianDate(jd: number): number {
  return (jd - 2440587.5) * 86400000;
}

/** TT − UTC, in days. Fixed at its value since 2017; a leap second would add one. */
export const TT_MINUS_UTC_DAYS = 69.184 / 86400;

/** Julian centuries of TT since J2000, from a UTC Julian date. */
export function centuriesTT(jdUtc: number): number {
  return (jdUtc + TT_MINUS_UTC_DAYS - J2000) / 36525;
}

/**
 * Greenwich mean sidereal time in degrees [0, 360), from a UT Julian date
 * (Meeus 12.4, the IAU 1982 expression).
 */
export function gmstDegrees(jdUt: number): number {
  const d = jdUt - J2000;
  const T = d / 36525;
  const theta = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38710000;
  return ((theta % 360) + 360) % 360;
}

/** Local mean sidereal time in degrees; east longitude positive. */
export function lstDegrees(jdUt: number, lonDeg: number): number {
  return (((gmstDegrees(jdUt) + lonDeg) % 360) + 360) % 360;
}

/** Degrees to "HHh MMm SS.Ss". */
export function formatHours(deg: number, secondDigits = 0): string {
  let s = ((((deg % 360) + 360) % 360) / 15) * 3600;
  s = Math.round(s * 10 ** secondDigits) / 10 ** secondDigits;
  const h = Math.floor(s / 3600) % 24;
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const ss = sec.toFixed(secondDigits).padStart(secondDigits ? secondDigits + 3 : 2, "0");
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${ss}s`;
}

/** Degrees to "+DD° MM′" (or with seconds). */
export function formatDegrees(deg: number, withSeconds = false): string {
  const sign = deg < 0 ? "−" : "+";
  const unit = withSeconds ? 3600 : 60;
  const n = Math.round(Math.abs(deg) * unit);
  const d = Math.floor(n / unit);
  const pad = (x: number) => String(x).padStart(2, "0");
  if (!withSeconds) return `${sign}${pad(d)}° ${pad(n % 60)}′`;
  return `${sign}${pad(d)}° ${pad(Math.floor((n % 3600) / 60))}′ ${pad(n % 60)}″`;
}

/**
 * A time zone's offset from UTC at an instant, in minutes (east positive).
 * An IANA zone ("America/Mexico_City") goes through Intl, so summer time is
 * right; a fixed offset ("UTC-6", from a manual longitude) is returned as is.
 */
export function zoneOffsetMinutes(ms: number, zone: string): number {
  const fixed = /^UTC([+−-])(\d{1,2})(?::(\d{2}))?$/.exec(zone);
  if (fixed) {
    const sign = fixed[1] === "+" ? 1 : -1;
    return sign * (Number(fixed[2]) * 60 + Number(fixed[3] ?? 0));
  }
  if (zone === "UTC") return 0;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** The civil date and time in a zone, as numbers. */
export function civil(ms: number, zone: string) {
  const offset = zoneOffsetMinutes(ms, zone);
  const d = new Date(ms + offset * 60000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    offset,
  };
}

/** The instant of a civil date and time in a zone. */
export function fromCivil(
  zone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  // The offset at the guess, then once more at the corrected instant (a summer-time edge).
  let ms = guess - zoneOffsetMinutes(guess, zone) * 60000;
  ms = guess - zoneOffsetMinutes(ms, zone) * 60000;
  return ms;
}

/** "UTC−5" or "UTC+5:30" for an offset in minutes. */
export function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? "−" : "+";
  const a = Math.abs(minutes);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
}

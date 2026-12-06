// How the panels print numbers: dates and times in the place's zone, angles,
// distances in light-years with parsecs beside them.

import { LY_PER_PC } from "../sky/photometry";
import { civil, formatOffset } from "../sky/time";

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-21 22:00" in the zone, and its offset. */
export function localDateTime(ms: number, zone: string) {
  const c = civil(ms, zone);
  return {
    date: `${c.year}-${pad(c.month)}-${pad(c.day)}`,
    time: `${pad(c.hour)}:${pad(c.minute)}`,
    long: `${c.day} ${MONTHS[c.month - 1]} ${c.year}, ${pad(c.hour)}:${pad(c.minute)}`,
    offset: formatOffset(c.offset),
    minutes: c.hour * 60 + c.minute,
    civil: c,
  };
}

export function utcTime(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

export function signedDeg(x: number, digits = 1): string {
  return `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(digits)}°`;
}

export function lat(x: number): string {
  return `${Math.abs(x).toFixed(2)}° ${x >= 0 ? "N" : "S"}`;
}

export function lon(x: number): string {
  return `${Math.abs(x).toFixed(2)}° ${x >= 0 ? "E" : "W"}`;
}

/** Parsecs to "548 ly", "8.60 ly" or "1,300 ly". */
export function ly(pc: number): string {
  const v = pc * LY_PER_PC;
  if (!Number.isFinite(v)) return "—";
  if (v < 0.1) return `${(v * 63241).toFixed(0)} au`;
  if (v < 10) return `${v.toFixed(2)} ly`;
  if (v < 1000) return `${v.toFixed(0)} ly`;
  return `${Math.round(v).toLocaleString("en-US")} ly`;
}

export function pc(pcs: number): string {
  if (!Number.isFinite(pcs)) return "—";
  return pcs < 10 ? `${pcs.toFixed(2)} pc` : `${Math.round(pcs).toLocaleString("en-US")} pc`;
}

export function count(n: number): string {
  return n.toLocaleString("en-US");
}

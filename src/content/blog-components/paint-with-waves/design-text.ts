// A design as the inspector prints it. Plain code: the server face and the
// client part both use it.

import type { Design } from "@/toys/paint-with-waves/engine/document";

/** A design as JSON, each stroke's points cut to the first few, so it fits. */
export function designText(design: Design): string {
  const short = {
    ...design,
    strokes: design.strokes.map((s) => ({
      ...s,
      points: s.points.length > 3 ? [...s.points.slice(0, 3), `… ${s.points.length - 3} more`] : s.points,
    })),
  };
  return JSON.stringify(short, (_, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v), 2)
    .replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, "[$1, $2]");
}

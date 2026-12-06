// Solid obstacles: kept as shapes in domain units (discs, rounded segments,
// rectangles; later shapes paint over earlier ones, solid or clear), and
// rasterised into a mask of cells (1 = solid) at whatever grid the
// simulation runs, so a drawn wall survives a change of quality. A cell is
// solid when its centre is inside a solid shape. Pure. Tested in
// test/fluid.test.ts.

export type Shape =
  | { kind: "disc"; x: number; y: number; r: number; solid: boolean }
  | { kind: "segment"; ax: number; ay: number; bx: number; by: number; r: number; solid: boolean }
  | { kind: "rect"; x0: number; y0: number; x1: number; y1: number; solid: boolean };

export type Mask = { N: number; M: number; cells: Uint8Array };

/** The cells a shape can touch, clamped to the grid: [i0, j0, i1, j1], inclusive. */
function bounds(s: Shape, N: number, M: number, h: number): [number, number, number, number] {
  let x0: number, y0: number, x1: number, y1: number;
  if (s.kind === "disc") [x0, y0, x1, y1] = [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r];
  else if (s.kind === "segment")
    [x0, y0, x1, y1] = [
      Math.min(s.ax, s.bx) - s.r,
      Math.min(s.ay, s.by) - s.r,
      Math.max(s.ax, s.bx) + s.r,
      Math.max(s.ay, s.by) + s.r,
    ];
  else [x0, y0, x1, y1] = [s.x0, s.y0, s.x1, s.y1];
  const clampI = (v: number, n: number) => Math.max(0, Math.min(n - 1, v));
  return [
    clampI(Math.floor(x0 / h - 0.5), N),
    clampI(Math.floor(y0 / h - 0.5), M),
    clampI(Math.ceil(x1 / h - 0.5), N),
    clampI(Math.ceil(y1 / h - 0.5), M),
  ];
}

/** Whether the point (x, y) is inside the shape. */
export function inside(s: Shape, x: number, y: number): boolean {
  if (s.kind === "disc") return (x - s.x) ** 2 + (y - s.y) ** 2 <= s.r * s.r;
  if (s.kind === "rect") return x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1;
  const ex = s.bx - s.ax;
  const ey = s.by - s.ay;
  const len2 = ex * ex + ey * ey;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * ex + (y - s.ay) * ey) / len2)) : 0;
  return (x - s.ax - t * ex) ** 2 + (y - s.ay - t * ey) ** 2 <= s.r * s.r;
}

/**
 * Paints one shape into the mask. Returns the rows it may have changed
 * ([j0, j1], inclusive), or null when it changed nothing.
 */
export function paint(mask: Mask, s: Shape, h: number): [number, number] | null {
  const [i0, j0, i1, j1] = bounds(s, mask.N, mask.M, h);
  const value = s.solid ? 1 : 0;
  let changed = false;
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = j0; j <= j1; j++) {
    const y = (j + 0.5) * h;
    for (let i = i0; i <= i1; i++) {
      if (!inside(s, (i + 0.5) * h, y)) continue;
      const k = j * mask.N + i;
      if (mask.cells[k] !== value) {
        mask.cells[k] = value;
        changed = true;
        lo = Math.min(lo, j);
        hi = Math.max(hi, j);
      }
    }
  }
  return changed ? [lo, hi] : null;
}

/** All the shapes, in order, on an empty grid of N × M cells of size h. */
export function rasterize(shapes: Shape[], N: number, M: number, h: number): Mask {
  const mask: Mask = { N, M, cells: new Uint8Array(N * M) };
  for (const s of shapes) paint(mask, s, h);
  return mask;
}

/** The mask as one byte a cell for an R8 texture upload (255 where solid), rows j0 to j1, bottom to top as GL reads them. */
export function maskBytes(mask: Mask, rows?: [number, number]): Uint8Array {
  const [j0, j1] = rows ?? [0, mask.M - 1];
  const out = new Uint8Array(mask.N * (j1 - j0 + 1));
  for (let j = j0; j <= j1; j++) {
    for (let i = 0; i < mask.N; i++) out[(j - j0) * mask.N + i] = mask.cells[j * mask.N + i] ? 255 : 0;
  }
  return out;
}

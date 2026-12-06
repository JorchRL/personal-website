// Cloth against itself, particle against particle, through a spatial hash.
// Once per step the cloth's particles are sorted into a hashed grid of cells
// twice the thickness wide, and each particle lists the others within reach (twice
// the thickness, to cover how far they move in a step). Every substep, each
// listed pair closer than the thickness is pushed apart, and their relative
// sliding is damped (friction). Pairs that are already that close at rest
// (neighbours in the mesh, the two halves of a tear) are left alone.
//
// Its limits: it keeps particles apart, not triangles, so a fold can slip
// through between particles where they are farther apart than the thickness,
// and a particle moving more than the thickness in a substep can pass through.

import type { World } from "./world";

export class SelfCollision {
  private size = 0;
  private cellStart = new Int32Array(1);
  private cellEntries = new Int32Array(0);
  private adjStart = new Int32Array(1);
  private adjList = new Int32Array(0);
  private adjCount = 0;
  /** Pairs found in the last build. */
  pairs = 0;

  private hash(xi: number, yi: number, zi: number) {
    const h = (xi * 92837111) ^ (yi * 689287499) ^ (zi * 283923481);
    return Math.abs(h) % this.size;
  }

  /** Lists, for each cloth particle, the cloth particles after it within `reach` (cells are `reach` wide, so 27 cells cover it). */
  build(world: World, reach: number) {
    const { n, x, body, bodies } = world;
    if (this.size < 2 * n) {
      this.size = 2 * n + 1;
      this.cellStart = new Int32Array(this.size + 1);
    }
    if (this.cellEntries.length < n) this.cellEntries = new Int32Array(n * 2);
    if (this.adjStart.length < n + 1) this.adjStart = new Int32Array(n * 2 + 1);
    const inv = 1 / reach;
    const isCloth = bodies.map((b) => b.kind === "cloth");
    const cloth = (i: number) => isCloth[body[i]];
    const { cellStart, cellEntries } = this;
    cellStart.fill(0);
    for (let i = 0; i < n; i++) {
      if (!cloth(i)) continue;
      cellStart[this.hash(Math.floor(x[i * 3] * inv), Math.floor(x[i * 3 + 1] * inv), Math.floor(x[i * 3 + 2] * inv))]++;
    }
    let start = 0;
    for (let c = 0; c < this.size; c++) {
      start += cellStart[c];
      cellStart[c] = start;
    }
    cellStart[this.size] = start;
    for (let i = 0; i < n; i++) {
      if (!cloth(i)) continue;
      const h = this.hash(Math.floor(x[i * 3] * inv), Math.floor(x[i * 3 + 1] * inv), Math.floor(x[i * 3 + 2] * inv));
      cellEntries[--cellStart[h]] = i;
    }
    const r2 = reach * reach;
    let count = 0;
    for (let i = 0; i < n; i++) {
      this.adjStart[i] = count;
      if (!cloth(i)) continue;
      const px = x[i * 3], py = x[i * 3 + 1], pz = x[i * 3 + 2];
      const x0 = Math.floor((px - reach) * inv), x1 = Math.floor((px + reach) * inv);
      const y0 = Math.floor((py - reach) * inv), y1 = Math.floor((py + reach) * inv);
      const z0 = Math.floor((pz - reach) * inv), z1 = Math.floor((pz + reach) * inv);
      for (let xi = x0; xi <= x1; xi++)
        for (let yi = y0; yi <= y1; yi++)
          for (let zi = z0; zi <= z1; zi++) {
            const h = this.hash(xi, yi, zi);
            for (let e = cellStart[h]; e < cellStart[h + 1]; e++) {
              const j = cellEntries[e];
              if (j <= i) continue;
              const dx = x[j * 3] - px, dy = x[j * 3 + 1] - py, dz = x[j * 3 + 2] - pz;
              if (dx * dx + dy * dy + dz * dz > r2) continue;
              if (count >= this.adjList.length) {
                const more = new Int32Array(Math.max(1024, this.adjList.length * 2));
                more.set(this.adjList);
                this.adjList = more;
              }
              this.adjList[count++] = j;
            }
          }
    }
    this.adjStart[n] = count;
    this.adjCount = n;
    this.pairs = count;
  }

  /** Pushes listed pairs apart to `thickness`, damping their relative sliding by `friction` (0–1). */
  solve(world: World, thickness: number, friction: number) {
    const { x, p, w, r } = world;
    const t2 = thickness * thickness;
    for (let i = 0; i < this.adjCount; i++) {
      for (let e = this.adjStart[i]; e < this.adjStart[i + 1]; e++) {
        const j = this.adjList[e];
        const wi = w[i], wj = w[j];
        if (wi + wj === 0) continue;
        const i3 = i * 3, j3 = j * 3;
        const dx = x[j3] - x[i3], dy = x[j3 + 1] - x[i3 + 1], dz = x[j3 + 2] - x[i3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= t2 || d2 < 1e-18) continue;
        const rx = r[j3] - r[i3], ry = r[j3 + 1] - r[i3 + 1], rz = r[j3 + 2] - r[i3 + 2];
        if (rx * rx + ry * ry + rz * rz < t2) continue;
        const d = Math.sqrt(d2);
        const s = (thickness - d) / d / (wi + wj);
        x[i3] -= dx * s * wi; x[i3 + 1] -= dy * s * wi; x[i3 + 2] -= dz * s * wi;
        x[j3] += dx * s * wj; x[j3 + 1] += dy * s * wj; x[j3 + 2] += dz * s * wj;
        // Friction: move both toward their mean displacement this substep.
        for (let k = 0; k < 3; k++) {
          const vi = x[i3 + k] - p[i3 + k];
          const vj = x[j3 + k] - p[j3 + k];
          const mean = (vi + vj) / 2;
          if (wi > 0) x[i3 + k] += (mean - vi) * friction;
          if (wj > 0) x[j3 + k] += (mean - vj) * friction;
        }
      }
    }
  }
}

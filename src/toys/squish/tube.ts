// Turns each stroke's chain of particles into a tube of triangles, rebuilt on the CPU
// every frame. Rows of vertices run along the stroke and columns run round it. A vertex
// is eight numbers: position 3, normal 3, then u (round the tube, 0 to 1) and v (the
// distance along it, in units at rest).

import type { Pile, Stroke } from "./pile";

/** Vertices round a ring, not counting the one doubled at the seam. */
export const SIDES = 24;
/** Rings per gap between two particles. */
export const SUB = 3;
/** Rings in each rounded end. */
export const CAP = 5;
/** Numbers per vertex. */
export const STRIDE = 8;

/** A stroke's place in the mesh: how many rings it has, and its first vertex. */
export type StrokeMesh = Stroke & { rows: number; firstVertex: number };

export class Tubes {
  readonly vertices: Float32Array;
  readonly indices: Uint16Array;
  /** Each letter's share of `indices`: where it starts, and how many. */
  readonly letterRange: { start: number; count: number }[] = [];
  readonly strokes: StrokeMesh[] = [];
  private pile: Pile;
  // one entry per ring of the stroke being built
  private centre: Float32Array;   // where the ring's middle is
  private tangent: Float32Array;  // the unit vector along the stroke there
  private scale: Float32Array;    // the ring's radius as a share of the tube's: 1, less on a cap
  private along: Float32Array;    // v: how far along the stroke the ring is
  private rowSquash: Float32Array; // the squash matrix at the ring, six numbers
  // per particle: the squash smoothed in time, then also along the stroke
  private raw: Float32Array;
  private smooth: Float32Array;
  private spare: Float32Array;

  constructor(pile: Pile) {
    this.pile = pile;
    let vertexCount = 0, mostRows = 0;
    const indices: number[] = [];
    for (const s of pile.strokes) {
      const rows = CAP + (s.count - 1) * SUB + 1 + CAP;
      this.strokes.push({ ...s, rows, firstVertex: vertexCount });
      const first = indices.length;
      // two triangles for each patch between ring r and ring r + 1
      for (let r = 0; r + 1 < rows; r++) {
        for (let m = 0; m < SIDES; m++) {
          const a = vertexCount + r * (SIDES + 1) + m, b = a + SIDES + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      const range = (this.letterRange[s.letter] ??= { start: first, count: 0 });
      range.count += indices.length - first;
      vertexCount += rows * (SIDES + 1);
      mostRows = Math.max(mostRows, rows);
    }
    this.vertices = new Float32Array(vertexCount * STRIDE);
    this.indices = new Uint16Array(indices);
    this.centre = new Float32Array(mostRows * 3);
    this.tangent = new Float32Array(mostRows * 3);
    this.scale = new Float32Array(mostRows);
    this.along = new Float32Array(mostRows);
    this.rowSquash = new Float32Array(mostRows * 6);
    this.raw = new Float32Array(pile.world.n * 6);
    this.smooth = new Float32Array(pile.world.n * 6);
    this.spare = new Float32Array(pile.world.n * 6);
  }

  get triangles(): number {
    return this.indices.length / 3;
  }

  /**
   * Call once per simulated frame. The skin follows the contacts' squash smoothly: a
   * share of the way each frame, then blurred along each stroke, so one pressed
   * particle dents its neighbours too.
   */
  relax(rate = 0.3) {
    const { squash } = this.pile.world;
    for (let k = 0; k < this.raw.length; k++) this.raw[k] += (squash[k] - this.raw[k]) * rate;
    this.smooth.set(this.raw);
    // four passes of a 1-2-1 blur, each from `smooth` into `spare`, then the two swap
    for (let pass = 0; pass < 4; pass++) {
      for (const s of this.strokes) {
        for (let i = 0; i < s.count; i++) {
          const a = s.start + Math.max(0, i - 1), b = s.start + i, c = s.start + Math.min(s.count - 1, i + 1);
          for (let k = 0; k < 6; k++) {
            this.spare[b * 6 + k] = 0.25 * this.smooth[a * 6 + k] + 0.5 * this.smooth[b * 6 + k] + 0.25 * this.smooth[c * 6 + k];
          }
        }
      }
      [this.smooth, this.spare] = [this.spare, this.smooth];
    }
  }

  /** Rebuilds every vertex from where the particles are now. */
  update() {
    for (const s of this.strokes) {
      this.centreLine(s);
      this.caps(s);
      this.rings(s);
      this.normals(s);
    }
  }

  /**
   * The centre line: a smooth curve through the stroke's particles, sampled SUB times
   * per gap, with the unit tangent (the direction the curve is heading) at each sample.
   */
  private centreLine(s: StrokeMesh) {
    const { pos, p } = this.pile.world;
    const { centre, tangent } = this;
    // coordinate a of the stroke's particle i, with one mirrored point past each end
    const P = (i: number, a: number) => {
      if (i < 0) return 2 * pos[s.start * 3 + a] - pos[(s.start + 1) * 3 + a];
      if (i >= s.count) return 2 * pos[(s.start + s.count - 1) * 3 + a] - pos[(s.start + s.count - 2) * 3 + a];
      return pos[(s.start + i) * 3 + a];
    };
    let row = CAP;
    for (let i = 0; i < s.count; i++) {
      // the last particle gets one ring, not a gap's worth
      const samples = i === s.count - 1 ? 1 : SUB;
      for (let j = 0; j < samples; j++) {
        const u = j / SUB;
        for (let a = 0; a < 3; a++) {
          // Catmull-Rom: the cubic from p1 (u = 0) to p2 (u = 1) that leaves each of them
          // heading the way its two neighbours point, so the pieces join without a corner
          const p0 = P(i - 1, a), p1 = P(i, a), p2 = P(i + 1, a), p3 = P(i + 2, a);
          const k1 = p2 - p0, k2 = 2 * p0 - 5 * p1 + 4 * p2 - p3, k3 = 3 * p1 - p0 - 3 * p2 + p3;
          centre[row * 3 + a] = 0.5 * (2 * p1 + k1 * u + k2 * u * u + k3 * u * u * u);
          // its derivative in u: which way the curve is heading
          tangent[row * 3 + a] = 0.5 * (k1 + 2 * k2 * u + 3 * k3 * u * u);
        }
        const length = Math.hypot(tangent[row * 3], tangent[row * 3 + 1], tangent[row * 3 + 2]) || 1;
        for (let a = 0; a < 3; a++) tangent[row * 3 + a] /= length;
        this.scale[row] = 1;
        this.along[row] = ((row - CAP) * p.radius * p.spacing) / SUB;
        // the squash here: a blend of the two particles this ring lies between
        const A = s.start + i, B = s.start + Math.min(s.count - 1, i + 1);
        for (let k = 0; k < 6; k++) {
          this.rowSquash[row * 6 + k] = this.smooth[A * 6 + k] * (1 - u) + this.smooth[B * 6 + k] * u;
        }
        row++;
      }
    }
  }

  /** Rounded ends: past each end, CAP more rings whose radius follows a quarter circle. */
  private caps(s: StrokeMesh) {
    const { centre, tangent, scale, along } = this;
    const R = this.pile.world.p.radius;
    const last = s.rows - 1 - CAP; // the last ring of the body
    for (let k = 1; k <= CAP; k++) {
      // the angle round the cap's quarter circle: 0 at the body, 90 degrees at the tip
      const angle = ((k / CAP) * Math.PI) / 2;
      for (const [to, from, sign] of [[CAP - k, CAP, -1], [last + k, last, 1]]) {
        for (let a = 0; a < 3; a++) {
          // out past the end along the tangent, and facing the same way
          centre[to * 3 + a] = centre[from * 3 + a] + sign * tangent[from * 3 + a] * R * Math.sin(angle);
          tangent[to * 3 + a] = tangent[from * 3 + a];
        }
        scale[to] = Math.cos(angle);
        along[to] = along[from] + sign * R * angle;
        for (let q = 0; q < 6; q++) this.rowSquash[to * 6 + q] = this.rowSquash[from * 6 + q];
      }
    }
  }

  /**
   * A frame at every ring, and a ring of vertices in it. The frame is three unit
   * vectors square to each other: t along the stroke, n out to the ring's first vertex,
   * and b = t × n, a quarter turn round the ring from n.
   */
  private rings(s: StrokeMesh) {
    const { pos, p } = this.pile.world;
    const { centre, tangent, vertices } = this;
    // the first normal is the letter's own "up": from its lower helper to its upper one.
    // Without helpers, any direction will do to start from
    let nx = 0, ny = 0, nz = 1;
    const helpers = this.pile.helpers[s.letter];
    if (helpers) {
      nx = pos[helpers[0] * 3] - pos[helpers[1] * 3];
      ny = pos[helpers[0] * 3 + 1] - pos[helpers[1] * 3 + 1];
      nz = pos[helpers[0] * 3 + 2] - pos[helpers[1] * 3 + 2];
    }
    for (let r = 0; r < s.rows; r++) {
      const tx = tangent[r * 3], ty = tangent[r * 3 + 1], tz = tangent[r * 3 + 2];
      // carry n from the ring before: take out its part along the new t, make it a unit
      const lean = nx * tx + ny * ty + nz * tz;
      let ax = nx - tx * lean, ay = ny - ty * lean, az = nz - tz * lean;
      let length = Math.hypot(ax, ay, az);
      if (length < 1e-4) {
        // n lay along t (a letter folded flat): start again from an axis t is not near
        const e = Math.abs(tx) < 0.9 ? 0 : 1;
        ax = (e === 0 ? 1 : 0) - tx * tangent[r * 3 + e];
        ay = (e === 1 ? 1 : 0) - ty * tangent[r * 3 + e];
        az = -tz * tangent[r * 3 + e];
        length = Math.hypot(ax, ay, az);
      }
      nx = ax / length;
      ny = ay / length;
      nz = az / length;
      // b = t × n
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      const radius = p.radius * this.scale[r];
      const Q = this.rowSquash, q0 = r * 6;
      const trace = Q[q0] + Q[q0 + 1] + Q[q0 + 2];
      // the curvature vector: how fast t turns per unit of length. It points at the
      // centre of the bend, and its length is 1 / the bend's radius
      let kx = 0, ky = 0, kz = 0;
      if (r > CAP && r < s.rows - 1 - CAP) {
        const r0 = Math.max(CAP, r - 2), r1 = Math.min(s.rows - 1 - CAP, r + 2);
        let span = 0;
        for (let j = r0; j < r1; j++) {
          span += Math.hypot(centre[j * 3 + 3] - centre[j * 3], centre[j * 3 + 4] - centre[j * 3 + 1], centre[j * 3 + 5] - centre[j * 3 + 2]);
        }
        span ||= 1;
        kx = (tangent[r1 * 3] - tangent[r0 * 3]) / span;
        ky = (tangent[r1 * 3 + 1] - tangent[r0 * 3 + 1]) / span;
        kz = (tangent[r1 * 3 + 2] - tangent[r0 * 3 + 2]) / span;
      }
      for (let m = 0; m <= SIDES; m++) {
        const angle = (m / SIDES) * Math.PI * 2;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        // d: the unit vector from the centre line out to this vertex
        const dx = nx * cos + bx * sin, dy = ny * cos + by * sin, dz = nz * cos + bz * sin;
        // squash: dᵀQd is how hard the contacts press along d. There the skin moves in;
        // across the press, where the rest of the trace is, it bulges
        const pressed = Math.min(
          0.6,
          dx * (Q[q0] * dx + Q[q0 + 3] * dy + Q[q0 + 4] * dz) +
            dy * (Q[q0 + 3] * dx + Q[q0 + 1] * dy + Q[q0 + 5] * dz) +
            dz * (Q[q0 + 4] * dx + Q[q0 + 5] * dy + Q[q0 + 2] * dz),
        );
        let out = radius * (1 - pressed + 0.6 * Math.min(0.6, trace - pressed));
        // fold guard: out × (d · k) is 1 for a vertex that would sit on the centre of the
        // bend. Past 0.4 it is eased towards 0.7, so the inside of a bend never crosses
        const fold = out * (dx * kx + dy * ky + dz * kz);
        if (fold > 0.4) out *= (0.4 + 0.3 * (1 - Math.exp(-(fold - 0.4) / 0.3))) / fold;
        const o = (s.firstVertex + r * (SIDES + 1) + m) * STRIDE;
        vertices[o] = centre[r * 3] + dx * out;
        vertices[o + 1] = centre[r * 3 + 1] + dy * out;
        vertices[o + 2] = centre[r * 3 + 2] + dz * out;
        vertices[o + 6] = m / SIDES;
        vertices[o + 7] = this.along[r];
      }
    }
  }

  /**
   * Normals read off the finished mesh. At each vertex, one step round the ring and one
   * step along the stroke both lie in the surface, so their cross product is square to
   * it. One rule for the body, the caps and whatever squashes the tube later.
   */
  private normals(s: StrokeMesh) {
    const V = this.vertices, W = SIDES + 1;
    const at = (r: number, m: number) => (s.firstVertex + r * W + m) * STRIDE;
    for (let r = 0; r < s.rows; r++) {
      const r0 = Math.max(0, r - 1), r1 = Math.min(s.rows - 1, r + 1);
      // the two tips are single points: their normal is the tangent, out of the end
      const tip = r === 0 ? -1 : r === s.rows - 1 ? 1 : 0;
      for (let m = 0; m < W; m++) {
        const o = at(r, m);
        if (tip) {
          V[o + 3] = tip * this.tangent[r * 3];
          V[o + 4] = tip * this.tangent[r * 3 + 1];
          V[o + 5] = tip * this.tangent[r * 3 + 2];
          continue;
        }
        // round the ring: from the vertex before to the vertex after (the seam wraps)
        const a = at(r, (m + SIDES - 1) % SIDES), b = at(r, (m + 1) % SIDES);
        const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
        // along the stroke: from the ring before to the ring after
        const d = at(r0, m), e = at(r1, m);
        const vx = V[e] - V[d], vy = V[e + 1] - V[d + 1], vz = V[e + 2] - V[d + 2];
        // u × v points out of the tube
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        const length = Math.sqrt(x * x + y * y + z * z) || 1;
        V[o + 3] = x / length;
        V[o + 4] = y / length;
        V[o + 5] = z / length;
      }
    }
  }
}

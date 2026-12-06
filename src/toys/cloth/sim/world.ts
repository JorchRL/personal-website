// The simulation's state, as flat typed arrays: the particles (position,
// previous position, velocity, mass, rest position, texture coordinate, pin),
// the triangles and tetrahedra that join them, and the bodies they make up.
// The arrays grow when tearing splits a particle in two. No physics here: the
// other modules read and write these arrays.

export type BodyKind = "cloth" | "jelly" | "balloon";

export type Body = {
  kind: BodyKind;
  /** Its triangles, [triStart, triEnd): triangles are never reordered, only their corners change. */
  triStart: number;
  triEnd: number;
  /** Its tetrahedra (a jelly), [tetStart, tetEnd). */
  tetStart: number;
  tetEnd: number;
  /** Its particles, [pStart, pEnd), as built (a tear appends a cloth's new particles elsewhere). */
  pStart: number;
  pEnd: number;
  /** kg/m² for a cloth or a balloon's skin, kg/m³ for a jelly. */
  density: number;
  /** A balloon's enclosed volume at rest, m³. */
  restVolume: number;
  /** Which material the renderer gives it. */
  look: string;
};

export class World {
  /** Particles in use. */
  n = 0;
  private cap: number;
  /** Position, m (3 per particle). */
  x: Float64Array;
  /** Position at the start of the substep. */
  p: Float64Array;
  /** Velocity, m/s. */
  v: Float64Array;
  /** Mass, kg; inverse mass (0 for a pinned particle). */
  m: Float64Array;
  w: Float64Array;
  /** Rest position (the material's own coordinates), m. */
  r: Float64Array;
  /** Texture coordinate, in metres of fabric (2 per particle). */
  uv: Float64Array;
  /** The body each particle belongs to. */
  body: Uint8Array;
  /** 1 where a pin holds the particle at `pin`. */
  pinned: Uint8Array;
  pin: Float64Array;

  /** Triangles (3 corners each), counter-clockwise seen from the front. */
  tris: Int32Array = new Int32Array(0);
  nt = 0;
  /** Tetrahedra (4 corners each), positive volume at rest, and their rest volumes. */
  tets: Int32Array = new Int32Array(0);
  tetRest: Float64Array = new Float64Array(0);
  ntet = 0;

  bodies: Body[] = [];

  constructor(capacity = 1024) {
    this.cap = capacity;
    this.x = new Float64Array(capacity * 3);
    this.p = new Float64Array(capacity * 3);
    this.v = new Float64Array(capacity * 3);
    this.m = new Float64Array(capacity);
    this.w = new Float64Array(capacity);
    this.r = new Float64Array(capacity * 3);
    this.uv = new Float64Array(capacity * 2);
    this.body = new Uint8Array(capacity);
    this.pinned = new Uint8Array(capacity);
    this.pin = new Float64Array(capacity * 3);
  }

  private grow(min: number) {
    const cap = Math.max(min, this.cap * 2);
    const more = <T extends Float64Array | Uint8Array>(a: T, k: number): T => {
      const b = new (a.constructor as { new (n: number): T })(cap * k);
      b.set(a);
      return b;
    };
    this.x = more(this.x, 3);
    this.p = more(this.p, 3);
    this.v = more(this.v, 3);
    this.m = more(this.m, 1);
    this.w = more(this.w, 1);
    this.r = more(this.r, 3);
    this.uv = more(this.uv, 2);
    this.body = more(this.body, 1);
    this.pinned = more(this.pinned, 1);
    this.pin = more(this.pin, 3);
    this.cap = cap;
  }

  /** Adds a particle at rest position `rest`, placed at `pos`. Returns its index. */
  addParticle(pos: ArrayLike<number>, rest: ArrayLike<number>, u: number, v: number, body: number): number {
    if (this.n + 1 > this.cap) this.grow(this.n + 1);
    const i = this.n++;
    for (let k = 0; k < 3; k++) {
      this.x[i * 3 + k] = pos[k];
      this.p[i * 3 + k] = pos[k];
      this.v[i * 3 + k] = 0;
      this.r[i * 3 + k] = rest[k];
    }
    this.uv[i * 2] = u;
    this.uv[i * 2 + 1] = v;
    this.body[i] = body;
    this.pinned[i] = 0;
    return i;
  }

  /** A copy of particle `i` (same place, speed and rest position), not pinned. Tearing uses it. */
  cloneParticle(i: number): number {
    const j = this.addParticle(this.x.subarray(i * 3, i * 3 + 3), this.r.subarray(i * 3, i * 3 + 3), this.uv[i * 2], this.uv[i * 2 + 1], this.body[i]);
    for (let k = 0; k < 3; k++) {
      this.p[j * 3 + k] = this.p[i * 3 + k];
      this.v[j * 3 + k] = this.v[i * 3 + k];
    }
    return j;
  }

  addTriangles(list: ArrayLike<number>) {
    const t = new Int32Array(this.tris.length + list.length);
    t.set(this.tris);
    t.set(list, this.tris.length);
    this.tris = t;
    this.nt = t.length / 3;
  }

  addTets(list: ArrayLike<number>, rest: ArrayLike<number>) {
    const t = new Int32Array(this.tets.length + list.length);
    t.set(this.tets);
    t.set(list, this.tets.length);
    this.tets = t;
    const r = new Float64Array(this.tetRest.length + rest.length);
    r.set(this.tetRest);
    r.set(rest, this.tetRest.length);
    this.tetRest = r;
    this.ntet = r.length;
  }

  setPin(i: number, on: boolean) {
    this.pinned[i] = on ? 1 : 0;
    if (on) for (let k = 0; k < 3; k++) this.pin[i * 3 + k] = this.x[i * 3 + k];
    this.w[i] = on || this.m[i] <= 0 ? 0 : 1 / this.m[i];
  }
}

// Soft bodies as particles and links, stepped by position-based dynamics. Every particle
// moves where its velocity takes it, the positions are then repaired until the rules
// hold, and whatever a particle really moved becomes its new velocity. Nothing in this
// file computes a force. No DOM in here, so the same code runs on the page and in tests.

/** Every number the simulation can be tuned by. Lengths are in units: a letter is 2.2 tall. */
export type Params = {
  /** One simulated frame, in seconds. */
  dt: number;
  /** Small steps per frame. Each one predicts, repairs once, and derives velocities. */
  substeps: number;
  /** Downward acceleration, in units per second squared. */
  gravity: number;
  /** The share of every velocity lost per second. */
  damping: number;
  /** The tube's radius, which is also each particle's collision radius. */
  radius: number;
  /** The gap between neighbours on a stroke, in radii. */
  spacing: number;
  /** Compliance of the link between neighbours on a stroke. 0 is a rigid rod. */
  stretchCompliance: number;
  /** Compliance of the link to the next particle but one: it resists kinking. */
  bendCompliance: number;
  /** Compliance of the link between every other pair in a letter: how squishy it is. */
  shapeCompliance: number;
  /** Two helper particles per letter, off its plane, so it cannot fold like paper. */
  helpers: boolean;
  /** The outer share of a contact's reach that is soft. Deeper than that is rigid. */
  skin: number;
  /** Softness of the skin against the floor. */
  floorCompliance: number;
  /** A contact holds completely while the slide is under this times its push. */
  staticFriction: number;
  /** Once sliding, a contact takes back this times its push. */
  friction: number;
  /** The radius of an invisible wall that keeps the pile on the stage. */
  wallRadius: number;
  /** Softness of the skin between two letters. */
  contactCompliance: number;
  /** A letter whose particles average slower than this is calm, in units per second. */
  sleepSpeed: number;
  /** A letter calm for this many frames in a row goes to sleep. */
  sleepFrames: number;
  /** Softness of the pull on a grabbed particle. */
  grabCompliance: number;
  /** The grab never pulls from further than this, however far the pointer went. */
  maxPull: number;
};

export const DEFAULTS: Params = {
  dt: 1 / 60, substeps: 8, gravity: 14, damping: 0.4,
  radius: 0.24, spacing: 0.6, stretchCompliance: 0,
  bendCompliance: 2e-5, shapeCompliance: 4e-4, helpers: true,
  skin: 0.3, floorCompliance: 1e-3, staticFriction: 0.6, friction: 0.5, wallRadius: 5.2,
  contactCompliance: 1e-3, sleepSpeed: 0.06, sleepFrames: 30,
  grabCompliance: 2e-4, maxPull: 2.5,
};

/** What a link is for: neighbours on a stroke, next but one, or any other pair. */
export const STRETCH = 0, BEND = 1, SHAPE = 2;

export class World {
  readonly p: Params;
  /** How many particles there are. */
  n = 0;
  /** Where each particle is now: x, y, z, one particle after another. */
  pos: number[] = [];
  /** Where each particle was when the substep began. */
  prev: number[] = [];
  /** Each particle's velocity. */
  vel: number[] = [];
  /** Inverse mass, 1 / m, per particle: 1 for a free one, 0 for one nothing can move. */
  w: number[] = [];
  /** Which letter each particle belongs to, or −1 for none. */
  letter: number[] = [];
  /** Each letter's particles: the first, and one past the last. */
  ranges: [number, number][] = [];
  /** True for a helper particle: it holds the shape, touches nothing and is not drawn. */
  helper: boolean[] = [];
  // a link keeps particles linkI[c] and linkJ[c] linkRest[c] apart, more or less firmly
  linkI: number[] = [];
  linkJ: number[] = [];
  linkRest: number[] = [];
  linkCompliance: number[] = [];
  linkKind: number[] = [];
  /** True for a letter that is at rest and no longer simulated. */
  asleep: boolean[] = [];
  /** How many frames in a row each letter has been calm. */
  private calm: number[] = [];
  /** Each letter's mean squared speed at the end of the last frame. */
  private speed2: number[] = [];
  /** Pairs of particles pushed apart in the last substep. */
  contacts = 0;
  // the grid of the broad phase: see fillGrid
  private cellX: number[] = [];
  private cellY: number[] = [];
  private cellZ: number[] = [];
  private slot: number[] = [];
  private slotStart = new Int32Array(0);
  private slotEntries = new Int32Array(0);
  /** The particle the pointer holds, or −1. */
  grabbed = -1;
  /** Where the pointer wants it. */
  private target = [0, 0, 0];
  /**
   * How flat its contacts press each particle, as a symmetric 3 × 3 matrix stored as six
   * numbers (xx, yy, zz, xy, xz, yz): the sum over its contacts of depth / radius × n nᵀ.
   */
  squash: number[] = [];
  /** Frames stepped so far. */
  frame = 0;

  constructor(params: Partial<Params> = {}) {
    this.p = { ...DEFAULTS, ...params };
  }

  /** Starts a new letter: the particles added from here on belong to it. */
  beginLetter(): number {
    this.ranges.push([this.n, this.n]);
    this.asleep.push(false);
    this.calm.push(0);
    this.speed2.push(0);
    return this.ranges.length - 1;
  }

  /** Adds a particle at rest and returns its index. `w` is its inverse mass. */
  addParticle(x: number, y: number, z: number, w = 1): number {
    this.pos.push(x, y, z);
    this.prev.push(x, y, z);
    this.vel.push(0, 0, 0);
    this.w.push(w);
    const letter = this.ranges.length - 1;
    this.letter.push(letter);
    if (letter >= 0) this.ranges[letter][1] = this.n + 1;
    this.helper.push(false);
    this.squash.push(0, 0, 0, 0, 0, 0);
    return this.n++;
  }

  /** Links two particles at the distance they are apart right now. */
  addLink(i: number, j: number, compliance: number, kind = STRETCH) {
    const d = [0, 1, 2].map((a) => this.pos[j * 3 + a] - this.pos[i * 3 + a]);
    this.linkI.push(i);
    this.linkJ.push(j);
    this.linkRest.push(Math.hypot(d[0], d[1], d[2]));
    this.linkCompliance.push(compliance);
    this.linkKind.push(kind);
  }

  /** One frame: `substeps` small steps, each a prediction, one repair and new velocities. */
  step() {
    const h = this.p.dt / this.p.substeps;
    // sleeping letters keep the squash they fell asleep with
    for (let i = 0; i < this.n; i++) if (this.w[i] > 0) this.squash.fill(0, i * 6, i * 6 + 6);
    for (let s = 0; s < this.p.substeps; s++) {
      const last = s === this.p.substeps - 1;
      this.predict(h);
      this.solveLinks(h);
      this.solveGrab(h);
      this.collide(h, last);
      this.solveFloor(h, last);
      this.updateVelocities(h);
    }
    this.settle();
    this.frame++;
  }

  /** 1. Predict: gravity changes the velocity, and the velocity moves the particle. */
  private predict(h: number) {
    const { pos, prev, vel, w } = this;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      prev[k] = pos[k];
      prev[k + 1] = pos[k + 1];
      prev[k + 2] = pos[k + 2];
      if (w[i] === 0) continue;
      vel[k + 1] -= this.p.gravity * h;
      pos[k] += vel[k] * h;
      pos[k + 1] += vel[k + 1] * h;
      pos[k + 2] += vel[k + 2] * h;
    }
  }

  /** 2. Links: slide each pair along the line between them, towards the rest length. */
  private solveLinks(h: number) {
    const { pos, w, linkI, linkJ, linkRest, linkCompliance } = this;
    const h2 = h * h;
    for (let c = 0; c < linkI.length; c++) {
      const wi = w[linkI[c]], wj = w[linkJ[c]];
      if (wi + wj === 0) continue;
      const i = linkI[c] * 3, j = linkJ[c] * 3;
      // the vector from i to j, and its length
      const dx = pos[j] - pos[i], dy = pos[j + 1] - pos[i + 1], dz = pos[j + 2] - pos[i + 2];
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (length < 1e-9) continue;
      // C is the error. lambda is how far to move, per unit of inverse mass, along the
      // unit vector from i to j; dividing by length here saves normalising (dx, dy, dz)
      const C = length - linkRest[c];
      const lambda = -C / (wi + wj + linkCompliance[c] / h2) / length;
      pos[i] -= wi * lambda * dx;
      pos[i + 1] -= wi * lambda * dy;
      pos[i + 2] -= wi * lambda * dz;
      pos[j] += wj * lambda * dx;
      pos[j + 1] += wj * lambda * dy;
      pos[j + 2] += wj * lambda * dz;
    }
  }

  /** 3. The grab: a link of rest length 0 to the target, soft, and bounded in length. */
  private solveGrab(h: number) {
    if (this.grabbed < 0) return;
    const { pos, target, p } = this;
    const k = this.grabbed * 3;
    let dx = target[0] - pos[k], dy = target[1] - pos[k + 1], dz = target[2] - pos[k + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > p.maxPull) {
      // a pointer that ran far ahead pulls no harder than one maxPull away
      const f = p.maxPull / d;
      dx *= f;
      dy *= f;
      dz *= f;
    }
    // the link rule with the target immovable (w = 0) and the particle's w = 1
    const share = 1 / (1 + p.grabCompliance / (h * h));
    pos[k] += dx * share;
    pos[k + 1] += dy * share;
    pos[k + 2] += dz * share;
  }

  /** Takes hold of particle i and pulls it towards (x, y, z). */
  grab(i: number, x: number, y: number, z: number) {
    this.grabbed = i;
    this.wake(this.letter[i]);
    this.moveGrab(x, y, z);
  }

  /** Moves the point the held particle is pulled to. It never goes under the floor. */
  moveGrab(x: number, y: number, z: number) {
    this.target = [x, Math.max(y, this.p.radius), z];
  }

  release() {
    this.grabbed = -1;
  }

  /**
   * The first particle a ray hits, or −1, with every particle a ball of `radius`.
   * `origin` is where the ray starts and `direction` the unit vector it travels along.
   */
  pick(origin: number[], direction: number[], radius: number): number {
    const { pos } = this;
    let best = -1, nearest = Infinity;
    for (let i = 0; i < this.n; i++) {
      if (this.helper[i]) continue;
      // the vector from the ray's start to the ball's centre
      const cx = pos[i * 3] - origin[0], cy = pos[i * 3 + 1] - origin[1], cz = pos[i * 3 + 2] - origin[2];
      // how far along the ray the centre is; behind the start is no hit
      const along = cx * direction[0] + cy * direction[1] + cz * direction[2];
      if (along < 0) continue;
      // Pythagoras: the centre's distance from the ray, squared
      const off2 = cx * cx + cy * cy + cz * cz - along * along;
      if (off2 > radius * radius) continue;
      // the ray enters the ball this far before it passes the centre
      const hit = along - Math.sqrt(radius * radius - off2);
      if (hit < nearest) [best, nearest] = [i, hit];
    }
    return best;
  }

  /**
   * The broad phase: who could be touching whom. Every particle is dropped into a cube
   * of a grid `size` wide, and the cubes are kept in a hash table: slotStart[s] is where
   * slot s begins in slotEntries, which lists the particles slot by slot.
   */
  private fillGrid(size: number) {
    const { pos, cellX, cellY, cellZ, slot } = this;
    const slots = 2 * this.n + 1;
    if (this.slotStart.length !== slots + 1) {
      this.slotStart = new Int32Array(slots + 1);
      this.slotEntries = new Int32Array(this.n);
    }
    const start = this.slotStart, entries = this.slotEntries;
    start.fill(0);
    // first pass: each particle's cell, its slot, and how many land in every slot
    for (let i = 0; i < this.n; i++) {
      if (this.helper[i]) continue;
      cellX[i] = Math.floor(pos[i * 3] / size);
      cellY[i] = Math.floor(pos[i * 3 + 1] / size);
      cellZ[i] = Math.floor(pos[i * 3 + 2] / size);
      slot[i] = this.slotOf(cellX[i], cellY[i], cellZ[i]);
      start[slot[i]]++;
    }
    // a running total: start[s] is now one past the end of slot s
    let total = 0;
    for (let s = 0; s < slots; s++) {
      total += start[s];
      start[s] = total;
    }
    start[slots] = total;
    // second pass: each particle steps its slot's start back by one and sits there
    for (let i = 0; i < this.n; i++) {
      if (!this.helper[i]) entries[--start[slot[i]]] = i;
    }
  }

  /** A cell's slot in the table: three large primes scatter neighbouring cells. */
  private slotOf(x: number, y: number, z: number): number {
    const hash = Math.imul(x, 92837111) ^ Math.imul(y, 689287499) ^ Math.imul(z, 283923481);
    return Math.abs(hash) % (this.slotStart.length - 1);
  }

  /** 4. Contacts between letters: no two particles of different letters nearer than 2 r. */
  private collide(h: number, record: boolean) {
    const { pos, prev, w, letter, p } = this;
    const reach = 2 * p.radius;
    this.fillGrid(reach);
    const start = this.slotStart, entries = this.slotEntries;
    const alpha = p.contactCompliance / (h * h), skin = p.skin * reach;
    const held = this.grabbed >= 0 ? letter[this.grabbed] : -1;
    this.contacts = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.helper[i]) continue;
      const k = i * 3;
      // the 27 cells round this particle's own
      for (let x = this.cellX[i] - 1; x <= this.cellX[i] + 1; x++)
      for (let y = this.cellY[i] - 1; y <= this.cellY[i] + 1; y++)
      for (let z = this.cellZ[i] - 1; z <= this.cellZ[i] + 1; z++) {
        const s = this.slotOf(x, y, z);
        for (let e = start[s]; e < start[s + 1]; e++) {
          const j = entries[e];
          // each pair once, and never two particles of one letter: its links hold it apart
          if (j <= i || letter[j] === letter[i]) continue;
          // a slot can hold strangers from another cell: take only this cell's
          if (this.cellX[j] !== x || this.cellY[j] !== y || this.cellZ[j] !== z) continue;
          const m = j * 3;
          // the vector from i to j
          const dx = pos[m] - pos[k], dy = pos[m + 1] - pos[k + 1], dz = pos[m + 2] - pos[k + 2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= reach * reach || d2 < 1e-12) continue;
          if (w[i] + w[j] === 0) continue; // both asleep
          if (w[i] === 0 || w[j] === 0) {
            // one of the two sleeps: it wakes if the other is moving
            const sleeper = w[i] === 0 ? letter[i] : letter[j];
            const other = w[i] === 0 ? letter[j] : letter[i];
            if (other === held || this.speed2[other] > p.sleepSpeed ** 2) this.wake(sleeper);
          }
          const wi = w[i], wj = w[j];
          const d = Math.sqrt(d2), depth = reach - d;
          // the contact's normal: the unit vector from i to j
          const nx = dx / d, ny = dy / d, nz = dz / d;
          // deeper than the skin is repaired at once, the skin itself softly
          const hard = Math.max(0, depth - skin);
          // how far apart to move the pair, per unit of inverse mass
          const push = hard / (wi + wj) + (depth - hard) / (wi + wj + alpha);
          pos[k] -= wi * push * nx;
          pos[k + 1] -= wi * push * ny;
          pos[k + 2] -= wi * push * nz;
          pos[m] += wj * push * nx;
          pos[m + 1] += wj * push * ny;
          pos[m + 2] += wj * push * nz;
          if (record) {
            // each of the two is pressed along the normal, by its half of the dent
            const dent = (Math.min(depth, skin) * 0.5) / p.radius;
            for (const a of [i, j]) {
              if (w[a] > 0) this.press(a, dent, nx, ny, nz);
            }
          }
          // friction: how far j slid past i in this substep, less the part along the normal
          let sx = pos[m] - prev[m] - (pos[k] - prev[k]);
          let sy = pos[m + 1] - prev[m + 1] - (pos[k + 1] - prev[k + 1]);
          let sz = pos[m + 2] - prev[m + 2] - (pos[k + 2] - prev[k + 2]);
          const along = sx * nx + sy * ny + sz * nz;
          sx -= along * nx;
          sy -= along * ny;
          sz -= along * nz;
          const slide = Math.sqrt(sx * sx + sy * sy + sz * sz);
          if (slide > 1e-12) {
            // the pair was pushed apart by this much in all; friction answers to that
            const apart = (wi + wj) * push;
            const back = slide <= p.staticFriction * apart ? 1 : Math.min(1, (p.friction * apart) / slide);
            const f = back / (wi + wj);
            pos[k] += wi * f * sx;
            pos[k + 1] += wi * f * sy;
            pos[k + 2] += wi * f * sz;
            pos[m] -= wj * f * sx;
            pos[m + 1] -= wj * f * sy;
            pos[m + 2] -= wj * f * sz;
          }
          this.contacts++;
        }
      }
    }
  }

  /** Adds one contact to a particle's squash: `dent` along the unit vector n. */
  private press(i: number, dent: number, nx: number, ny: number, nz: number) {
    const q = this.squash, a = i * 6;
    q[a] += dent * nx * nx;
    q[a + 1] += dent * ny * ny;
    q[a + 2] += dent * nz * nz;
    q[a + 3] += dent * nx * ny;
    q[a + 4] += dent * nx * nz;
    q[a + 5] += dent * ny * nz;
  }

  /** 4. The floor and the wall: a soft skin over a hard core, then friction. */
  private solveFloor(h: number, record: boolean) {
    const { pos, prev, w, p } = this;
    const r = p.radius, skin = p.skin * r, wall = p.wallRadius - r;
    // the link rule against something immovable: the share of a soft error repaired now
    const soft = 1 / (1 + p.floorCompliance / (h * h));
    for (let i = 0; i < this.n; i++) {
      if (w[i] === 0 || this.helper[i]) continue;
      const k = i * 3;
      const depth = r - pos[k + 1];
      if (depth > 0) {
        // deeper than the skin is lifted out at once, the skin itself softly
        const hard = Math.max(0, depth - skin);
        const lift = hard + (depth - hard) * soft;
        pos[k + 1] += lift;
        if (record) this.press(i, Math.min(depth, skin) / r, 0, 1, 0);
        // friction: how far it slid along the floor in this substep
        const sx = pos[k] - prev[k], sz = pos[k + 2] - prev[k + 2];
        const slide = Math.sqrt(sx * sx + sz * sz);
        if (slide > 1e-12) {
          // inside the cone it holds completely; outside it takes back friction × lift
          const back = slide <= p.staticFriction * lift ? 1 : Math.min(1, (p.friction * lift) / slide);
          pos[k] -= sx * back;
          pos[k + 2] -= sz * back;
        }
      }
      // the wall: a particle too far from the middle is put back on the circle
      const out = Math.sqrt(pos[k] * pos[k] + pos[k + 2] * pos[k + 2]);
      if (out > wall) {
        pos[k] *= wall / out;
        pos[k + 2] *= wall / out;
      }
    }
  }

  /** 5. Velocities: what each particle really moved, over the time it took. */
  private updateVelocities(h: number) {
    const { pos, prev, vel } = this;
    const keep = Math.max(0, 1 - this.p.damping * h);
    for (let k = 0; k < this.n * 3; k++) vel[k] = ((pos[k] - prev[k]) / h) * keep;
  }

  /** After a frame: a letter that has been calm for long enough goes to sleep. */
  private settle() {
    const { vel, p } = this;
    const held = this.grabbed >= 0 ? this.letter[this.grabbed] : -1;
    this.ranges.forEach(([first, end], li) => {
      if (this.asleep[li]) return;
      let sum = 0;
      for (let k = first * 3; k < end * 3; k++) sum += vel[k] * vel[k];
      this.speed2[li] = sum / (end - first);
      const calm = this.speed2[li] < p.sleepSpeed ** 2 && li !== held;
      this.calm[li] = calm ? this.calm[li] + 1 : 0;
      if (this.calm[li] >= p.sleepFrames) this.sleep(li);
    });
  }

  /** Asleep is immovable: every particle's inverse mass goes to 0, the pin's trick. */
  private sleep(li: number) {
    const [first, end] = this.ranges[li];
    this.asleep[li] = true;
    for (let i = first; i < end; i++) {
      this.w[i] = 0;
      this.vel[i * 3] = this.vel[i * 3 + 1] = this.vel[i * 3 + 2] = 0;
    }
  }

  /** Gives a sleeping letter its mass back. */
  wake(li: number) {
    if (!this.asleep[li]) return;
    const [first, end] = this.ranges[li];
    this.asleep[li] = false;
    this.calm[li] = 0;
    for (let i = first; i < end; i++) this.w[i] = 1;
  }

  /** True when every letter sleeps: nothing would move in a step. */
  get resting(): boolean {
    return this.asleep.length > 0 && this.asleep.every(Boolean);
  }

  // --- measures, for the tests and the readout

  /** Total kinetic energy, with every mass 1. */
  kinetic(): number {
    let sum = 0;
    for (const v of this.vel) sum += v * v;
    return 0.5 * sum;
  }

  /** The worst length error among the links of one kind, as a share of the rest length. */
  strain(kind: number): number {
    let worst = 0;
    for (let c = 0; c < this.linkI.length; c++) {
      if (this.linkKind[c] !== kind || this.linkRest[c] < 1e-6) continue;
      worst = Math.max(worst, Math.abs(this.distance(this.linkI[c], this.linkJ[c]) / this.linkRest[c] - 1));
    }
    return worst;
  }

  /** How far apart two particles are. */
  distance(i: number, j: number): number {
    const { pos } = this;
    return Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]);
  }

  /** The deepest overlap between two letters, as a share of the reach (0 is touching). */
  overlap(): number {
    let worst = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.helper[i]) continue;
      for (let j = i + 1; j < this.n; j++) {
        if (this.helper[j] || this.letter[i] === this.letter[j]) continue;
        worst = Math.max(worst, 1 - this.distance(i, j) / (2 * this.p.radius));
      }
    }
    return worst;
  }

  /** One number that changes if any position does: for "same seed, same pile". */
  checksum(): number {
    let sum = 0;
    for (const x of this.pos) sum = (sum * 31 + Math.round(x * 1e6)) % 2147483647;
    return sum;
  }
}

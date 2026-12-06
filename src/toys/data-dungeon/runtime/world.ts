// The world's state and its rules, stepped at a fixed rate: the player's
// movement and collision, doors, pickups, and the events plugins hear. No
// DOM and no clock of its own, so a test can step it exactly.

import type { WorldEvent } from "./api";
import { DOOR, OPEN, WALL, type Level } from "./level";
import { THINGS, type ThingType } from "./textures";

export const TICK = 1 / 60;
export const RADIUS = 0.28;
const WALK = 2.8; // cells a second
const RUN = 1.7; // times WALK
const TURN = 2.4; // radians a second
const DOOR_SPEED = 1 / 0.55; // a door opens in 0.55 s
const DOOR_HOLD = 3.5; // and closes on its own after this
const STEP = 0.62; // cells between footsteps

export type Input = {
  forward: number; // −1 to 1
  strafe: number; // −1 (left) to 1
  turn: number; // −1 (left) to 1
  run: boolean;
};

export type ThingState = { type: ThingType; x: number; y: number; taken: boolean };

export class World {
  level!: Level;
  x = 0;
  y = 0;
  angle = 0;
  /** The pose at the previous tick, for drawing between ticks. */
  px = 0;
  py = 0;
  pangle = 0;
  /** Per cell: how open a door is (0–1), its direction (+1, −1, 0), seconds left before it closes. */
  open = new Float32Array(0);
  moving = new Int8Array(0);
  hold = new Float32Array(0);
  unlocked = new Uint8Array(0);
  things: ThingState[] = [];
  gems = 0;
  keys = 0;
  time = 0;
  events: WorldEvent[] = [];
  private walked = 0;
  private bumped = 0;
  /** Things taken, by type and place, so they stay taken when the level is edited. */
  private taken = new Set<string>();

  constructor(level: Level) {
    this.load(level, false);
  }

  /**
   * Loads a level. With `keep`, the player keeps their place, heading and
   * pockets, doors keep their state where a door still is, and things already
   * picked up stay picked up; a player now inside a wall moves to the nearest
   * open cell.
   */
  load(level: Level, keep: boolean) {
    const old = this.level;
    const n = level.w * level.h;
    const open = new Float32Array(n);
    const moving = new Int8Array(n);
    const hold = new Float32Array(n);
    const unlocked = new Uint8Array(n);
    if (keep && old) {
      for (let y = 0; y < Math.min(old.h, level.h); y++) {
        for (let x = 0; x < Math.min(old.w, level.w); x++) {
          const a = y * old.w + x;
          const b = y * level.w + x;
          if (old.kind[a] === DOOR && level.kind[b] === DOOR) {
            open[b] = this.open[a];
            moving[b] = this.moving[a];
            hold[b] = this.hold[a];
            unlocked[b] = this.unlocked[a];
          }
        }
      }
    } else {
      this.taken.clear();
      this.gems = 0;
      this.keys = 0;
      this.x = this.px = level.start.x;
      this.y = this.py = level.start.y;
      this.angle = this.pangle = level.start.angle;
      this.time = 0;
    }
    this.level = level;
    this.open = open;
    this.moving = moving;
    this.hold = hold;
    this.unlocked = unlocked;
    this.things = level.things.map((t) => ({ ...t, taken: this.taken.has(thingKey(t)) }));
    if (keep) this.rescue();
    this.events.push({ type: "level", name: level.name });
  }

  /** Solid for the player: a wall, outside the map, or a door not yet open enough to pass. */
  solid(cx: number, cy: number): boolean {
    const { w, h, kind } = this.level;
    if (cx < 0 || cy < 0 || cx >= w || cy >= h) return true;
    const i = cy * w + cx;
    if (kind[i] === WALL) return true;
    return kind[i] === DOOR && this.open[i] < 0.9;
  }

  /** Moves the player out of a wall the level put them in, to the nearest open cell's centre. */
  private rescue() {
    const { w, h } = this.level;
    this.x = Math.min(Math.max(this.x, 0.5), w - 0.5);
    this.y = Math.min(Math.max(this.y, 0.5), h - 0.5);
    if (!this.blocked(this.x, this.y)) return;
    const sx = Math.floor(this.x);
    const sy = Math.floor(this.y);
    const seen = new Uint8Array(w * h);
    const queue: [number, number][] = [[sx, sy]];
    seen[sy * w + sx] = 1;
    while (queue.length) {
      const [cx, cy] = queue.shift()!;
      if (this.level.kind[cy * w + cx] === OPEN) {
        this.x = this.px = cx + 0.5;
        this.y = this.py = cy + 0.5;
        return;
      }
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[ny * w + nx]) {
          seen[ny * w + nx] = 1;
          queue.push([nx, ny]);
        }
      }
    }
  }

  /** Whether a circle of RADIUS at (x, y) overlaps a solid cell. */
  blocked(x: number, y: number): boolean {
    for (let cy = Math.floor(y - RADIUS); cy <= Math.floor(y + RADIUS); cy++)
      for (let cx = Math.floor(x - RADIUS); cx <= Math.floor(x + RADIUS); cx++) if (this.solid(cx, cy)) return true;
    return false;
  }

  /**
   * Moves by (dx, dy) against the grid, one axis at a time: an axis that
   * would enter a solid cell stops flush against it and the other axis keeps
   * its motion, so the player slides along walls. Steps are split so none
   * crosses more than half a cell.
   */
  move(dx: number, dy: number): boolean {
    const parts = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.4));
    let hit = false;
    for (let k = 0; k < parts; k++) {
      const sx = dx / parts;
      const sy = dy / parts;
      if (sx) {
        const nx = this.x + sx;
        if (this.blocked(nx, this.y)) {
          hit = true;
          // Flush against the cell boundary ahead, or stay put.
          const fx = sx > 0 ? Math.floor(nx + RADIUS) - RADIUS - 1e-4 : Math.floor(nx - RADIUS) + 1 + RADIUS + 1e-4;
          if ((fx - this.x) * sx > 0 && !this.blocked(fx, this.y)) this.x = fx;
        } else this.x = nx;
      }
      if (sy) {
        const ny = this.y + sy;
        if (this.blocked(this.x, ny)) {
          hit = true;
          const fy = sy > 0 ? Math.floor(ny + RADIUS) - RADIUS - 1e-4 : Math.floor(ny - RADIUS) + 1 + RADIUS + 1e-4;
          if ((fy - this.y) * sy > 0 && !this.blocked(this.x, fy)) this.y = fy;
        } else this.y = ny;
      }
    }
    // Solid things: push the player out of their circles.
    for (const t of this.things) {
      const r = THINGS[t.type].solid;
      if (!r || t.taken) continue;
      const ex = this.x - t.x;
      const ey = this.y - t.y;
      const d = Math.hypot(ex, ey);
      const min = r + RADIUS;
      if (d < min && d > 1e-6) {
        const px = t.x + (ex / d) * min;
        const py = t.y + (ey / d) * min;
        if (!this.blocked(px, py)) {
          this.x = px;
          this.y = py;
        }
        hit = true;
      }
    }
    return hit;
  }

  /** One fixed step. */
  tick(input: Input, dt = TICK) {
    this.px = this.x;
    this.py = this.y;
    this.pangle = this.angle;
    this.time += dt;
    this.angle += input.turn * TURN * dt;
    const speed = WALK * (input.run ? RUN : 1) * dt;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    let f = input.forward;
    let r = input.strafe;
    const len = Math.hypot(f, r);
    if (len > 1) {
      f /= len;
      r /= len;
    }
    const dx = (c * f - s * r) * speed;
    const dy = (s * f + c * r) * speed;
    if (dx || dy) {
      const x0 = this.x;
      const y0 = this.y;
      const hit = this.move(dx, dy);
      const moved = Math.hypot(this.x - x0, this.y - y0);
      this.walked += moved;
      if (this.walked > STEP) {
        this.walked -= STEP;
        this.events.push({ type: "step" });
      }
      if (hit && moved < Math.hypot(dx, dy) * 0.5) {
        // Walking into a closed door opens it, as Use would.
        const n = Math.hypot(dx, dy);
        const cx = Math.floor(this.x + (dx / n) * (RADIUS + 0.2));
        const cy = Math.floor(this.y + (dy / n) * (RADIUS + 0.2));
        const i = cy * this.level.w + cx;
        const door = cx >= 0 && cy >= 0 && cx < this.level.w && cy < this.level.h && this.level.kind[i] === DOOR;
        if (door && this.moving[i] === 0 && this.open[i] < 1 && (!this.level.locked[i] || this.unlocked[i] || this.keys > 0))
          this.toggle(cx, cy);
        else if (this.time - this.bumped > 0.5) {
          this.bumped = this.time;
          this.events.push(door && this.level.locked[i] && !this.unlocked[i] ? { type: "locked", x: cx, y: cy } : { type: "bump" });
        }
      }
    }
    this.doors(dt);
    this.pickups();
  }

  private doors(dt: number) {
    const { w, kind } = this.level;
    for (let i = 0; i < kind.length; i++) {
      if (kind[i] !== DOOR) continue;
      if (this.moving[i] > 0) {
        this.open[i] = Math.min(1, this.open[i] + DOOR_SPEED * dt);
        if (this.open[i] === 1) {
          this.moving[i] = 0;
          this.hold[i] = DOOR_HOLD;
        }
      } else if (this.moving[i] < 0) {
        // A door does not close on the player.
        const cx = i % w;
        const cy = (i / w) | 0;
        if (this.overlaps(cx, cy)) {
          this.moving[i] = 1;
          continue;
        }
        this.open[i] = Math.max(0, this.open[i] - DOOR_SPEED * dt);
        if (this.open[i] === 0) this.moving[i] = 0;
      } else if (this.open[i] === 1) {
        this.hold[i] -= dt;
        if (this.hold[i] <= 0) {
          const cx = i % w;
          const cy = (i / w) | 0;
          if (this.overlaps(cx, cy)) this.hold[i] = 0.5;
          else {
            this.moving[i] = -1;
            this.events.push({ type: "door", x: cx, y: cy, opening: false });
          }
        }
      }
    }
  }

  private overlaps(cx: number, cy: number) {
    return this.x + RADIUS > cx && this.x - RADIUS < cx + 1 && this.y + RADIUS > cy && this.y - RADIUS < cy + 1;
  }

  private pickups() {
    for (const t of this.things) {
      if (t.taken || !THINGS[t.type].pickup) continue;
      if (Math.hypot(t.x - this.x, t.y - this.y) < 0.45) {
        t.taken = true;
        this.taken.add(thingKey(t));
        if (t.type === "gem") this.gems++;
        if (t.type === "key") this.keys++;
        this.events.push({ type: "pickup", thing: t.type });
      }
    }
  }

  /**
   * Use: opens (or closes) the door in the cell ahead, up to 1.5 cells away.
   * A locked door takes a key, once. Returns the door's cell, or null if
   * there was none in reach.
   */
  use(): { x: number; y: number } | null {
    const { w, h, kind } = this.level;
    for (const reach of [0.5, 1, 1.5]) {
      const cx = Math.floor(this.x + Math.cos(this.angle) * reach);
      const cy = Math.floor(this.y + Math.sin(this.angle) * reach);
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) return null;
      const k = kind[cy * w + cx];
      if (k === WALL) return null;
      if (k === DOOR) {
        this.toggle(cx, cy);
        return { x: cx, y: cy };
      }
    }
    return null;
  }

  /** Opens a closed or closing door, or closes an open one (not on the player). */
  private toggle(cx: number, cy: number) {
    const i = cy * this.level.w + cx;
    if (this.level.locked[i] && !this.unlocked[i]) {
      if (this.keys === 0) {
        this.events.push({ type: "locked", x: cx, y: cy });
        return;
      }
      this.keys--;
      this.unlocked[i] = 1;
    }
    const opening = this.moving[i] < 0 || this.open[i] < 1;
    if (opening && this.moving[i] > 0) return;
    if (!opening && this.overlaps(cx, cy)) return;
    this.moving[i] = opening ? 1 : -1;
    this.events.push({ type: "door", x: cx, y: cy, opening });
  }

  /** Takes the events since the last call. */
  drain(): WorldEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }
}

const thingKey = (t: { type: string; x: number; y: number }) => `${t.type}@${t.x},${t.y}`;

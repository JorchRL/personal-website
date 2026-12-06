// The renderer: a grid raycaster into a 32-bit pixel buffer, one column at a
// time. For each column it walks the ray through the grid cell by cell (a
// DDA), stops at the first wall or closed part of a door, draws that wall's
// texture column, then casts the floor and ceiling above and below it, pixel
// by pixel. Sprites go last, sorted far to near and clipped against each
// column's depth. Every texel is a palette index shaded through the light
// table by the cell's light level and the distance.

import { DOOR, SKY, WALL, type Level } from "./level";
import { LEVELS } from "./palette";
import { CLEAR, SIGNAL, SLATE, STONE } from "./palette";
import { SIZE, SKY_H, SKY_W, SURFACES, THINGS, THING_TYPES, surfaceIndex, type Assets } from "./textures";

/** tan(half the horizontal field of view): 66.8° across. */
export const PLANE = 0.66;
/** Light levels lost per cell of distance. */
const FALL = 1.6;
const MAX_STEPS = 200;
const JAMB = surfaceIndex("jamb");
const EDGE = surfaceIndex("stone");
const SKY_FLAT = SURFACES.length;

export type Options = {
  textures: boolean;
  floors: boolean;
  shading: boolean;
  /** Distances measured perpendicular to the view plane (on), or along each ray (off: the fisheye). */
  fisheyeFix: boolean;
  sprites: boolean;
};

export const DEFAULT_OPTIONS: Options = { textures: true, floors: true, shading: true, fisheyeFix: true, sprites: true };

export type Scene = {
  level: Level;
  /** Per cell: how open each door is. */
  open: Float32Array;
  things: readonly { type: string; x: number; y: number; taken: boolean }[];
  x: number;
  y: number;
  angle: number;
  time: number;
};

/** A frame's buffers: the pixels, and what each column's ray hit. */
export class Frame {
  pixels: Uint32Array;
  /** Per column: the hit's perpendicular distance, for sprites and plugins. */
  depth: Float32Array;
  hitX: Float32Array;
  hitY: Float32Array;
  side: Uint8Array;
  private rowDist: Float32Array;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.pixels = new Uint32Array(w * h);
    this.depth = new Float32Array(w);
    this.hitX = new Float32Array(w);
    this.hitY = new Float32Array(w);
    this.side = new Uint8Array(w);
    // A floor row's distance depends only on its height on screen.
    this.rowDist = new Float32Array(h);
    const unit = this.unit;
    for (let y = 0; y < h; y++) this.rowDist[y] = (unit * 0.5) / Math.abs(y + 0.5 - h / 2);
  }
  /** Pixels a unit tall at distance 1: square pixels whatever the aspect. */
  get unit() {
    return this.w / 2 / PLANE;
  }
  get rows() {
    return this.rowDist;
  }
}

const clampLevel = (v: number) => (v <= 0 ? 0 : v >= LEVELS - 1 ? LEVELS - 1 : v | 0);

export function render(scene: Scene, frame: Frame, assets: Assets, table: Uint32Array, opts: Options) {
  const { level, open } = scene;
  const { w: W, h: H, pixels, depth } = frame;
  const { w: MW, h: MH, kind, wall, floor, ceil, light, axis } = level;
  const rows = frame.rows;
  const unit = frame.unit;
  const half = H >> 1;
  const surfaces = assets.surfaces;
  const flat = assets.flat;
  const sky = assets.sky;
  const textured = opts.textures;
  const fall = opts.shading ? FALL : 0;
  const px = scene.x;
  const py = scene.y;
  const dirX = Math.cos(scene.angle);
  const dirY = Math.sin(scene.angle);
  const planeX = -dirY * PLANE;
  const planeY = dirX * PLANE;
  const top = LEVELS - 1;

  for (let x = 0; x < W; x++) {
    const camX = (2 * (x + 0.5)) / W - 1;
    const rdx = dirX + planeX * camX;
    const rdy = dirY + planeY * camX;
    // Along-the-ray distance per unit of perpendicular distance.
    const stretch = opts.fisheyeFix ? 1 : Math.sqrt(1 + PLANE * PLANE * camX * camX);
    let mapX = Math.floor(px);
    let mapY = Math.floor(py);
    const deltaX = rdx === 0 ? 1e30 : Math.abs(1 / rdx);
    const deltaY = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
    const stepX = rdx < 0 ? -1 : 1;
    const stepY = rdy < 0 ? -1 : 1;
    let sideX = rdx < 0 ? (px - mapX) * deltaX : (mapX + 1 - px) * deltaX;
    let sideY = rdy < 0 ? (py - mapY) * deltaY : (mapY + 1 - py) * deltaY;
    let side = 0;
    let t = 0;
    let u = 0;
    let tex = EDGE;
    let lit = 1;
    let prev = mapY * MW + mapX;
    for (let s = 0; s < MAX_STEPS; s++) {
      if (sideX < sideY) {
        sideX += deltaX;
        mapX += stepX;
        side = 0;
      } else {
        sideY += deltaY;
        mapY += stepY;
        side = 1;
      }
      if (mapX < 0 || mapY < 0 || mapX >= MW || mapY >= MH) {
        // Past the map's edge: an implicit stone wall.
        t = side === 0 ? sideX - deltaX : sideY - deltaY;
        tex = EDGE;
        u = side === 0 ? py + t * rdy : px + t * rdx;
        u -= Math.floor(u);
        lit = prev >= 0 && prev < MW * MH ? light[prev] : 1;
        break;
      }
      const i = mapY * MW + mapX;
      const k = kind[i];
      if (k === WALL) {
        t = side === 0 ? sideX - deltaX : sideY - deltaY;
        u = side === 0 ? py + t * rdy : px + t * rdx;
        u -= Math.floor(u);
        if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) u = 1 - u;
        // The side walls of a door's recess are its jamb.
        tex = kind[prev] === DOOR && axis[prev] !== side ? JAMB : wall[i];
        lit = light[prev];
        break;
      }
      if (k === DOOR) {
        // The door is a panel through the cell's middle that slides aside as it opens.
        const o = open[i];
        let dt: number;
        let along: number;
        if (axis[i] === 1) {
          if (rdy === 0) {
            prev = i;
            continue;
          }
          dt = (mapY + 0.5 - py) / rdy;
          along = px + dt * rdx - mapX;
        } else {
          if (rdx === 0) {
            prev = i;
            continue;
          }
          dt = (mapX + 0.5 - px) / rdx;
          along = py + dt * rdy - mapY;
        }
        if (dt > 0 && along >= o && along < 1) {
          t = dt;
          u = along - o;
          side = axis[i] === 1 ? 1 : 0;
          tex = wall[i];
          lit = light[i];
          break;
        }
      }
      prev = i;
    }

    // ---- the wall column ----
    const d = t * stretch;
    depth[x] = t;
    frame.hitX[x] = px + rdx * t;
    frame.hitY[x] = py + rdy * t;
    frame.side[x] = side;
    const lineH = unit / d;
    const wallTop = half - lineH * 0.5;
    const y0 = Math.max(0, Math.ceil(wallTop - 0.5));
    const y1 = Math.min(H, Math.ceil(wallTop + lineH - 0.5));
    const level = clampLevel(lit * top - d * fall - (side === 1 ? 2 : 0)) << 6;
    const tx = Math.min(SIZE - 1, (u * SIZE) | 0);
    const base = tex * SIZE * SIZE + tx;
    const texStep = SIZE / lineH;
    let tv = (y0 + 0.5 - wallTop) * texStep;
    let p = y0 * W + x;
    if (textured) {
      for (let y = y0; y < y1; y++) {
        pixels[p] = table[level + surfaces[base + (Math.min(SIZE - 1, tv | 0) << 6)]];
        tv += texStep;
        p += W;
      }
    } else {
      const c = table[level + flat[tex]];
      for (let y = y0; y < y1; y++) {
        pixels[p] = c;
        p += W;
      }
    }

    // ---- floor and ceiling ----
    if (!opts.floors) {
      // Plain fills, as before floor casting.
      const cc = table[(top - 6) * 64 + STONE + 9];
      const fc = table[(top - 10) * 64 + STONE + 5];
      for (let y = 0; y < y0; y++) pixels[y * W + x] = cc;
      for (let y = y1; y < H; y++) pixels[y * W + x] = fc;
      continue;
    }
    // A ray through this column, per unit of the row's perpendicular distance.
    const skyU = ((((scene.angle + Math.atan(camX * PLANE)) / (Math.PI * 2)) * SKY_W * 2) % SKY_W + SKY_W) % SKY_W | 0;
    for (let y = half; y < H; y++) {
      const yc = H - 1 - y;
      const drawFloor = y >= y1;
      const drawCeil = yc < y0;
      if (!drawFloor && !drawCeil) continue;
      const rd = rows[y];
      const wx = px + rdx * (rd / stretch);
      const wy = py + rdy * (rd / stretch);
      const cx = Math.floor(wx);
      const cy = Math.floor(wy);
      let fcol = 0xff000000;
      let ccol = 0xff000000;
      if (cx >= 0 && cy >= 0 && cx < MW && cy < MH) {
        const i = cy * MW + cx;
        const lv = clampLevel(light[i] * top - rd * fall) << 6;
        const t2 = ((((wy - cy) * SIZE) | 0) << 6) | (((wx - cx) * SIZE) | 0);
        if (drawFloor) fcol = table[lv + (textured ? surfaces[floor[i] * 4096 + t2] : flat[floor[i]])];
        if (drawCeil) {
          const c = ceil[i];
          if (c === SKY) {
            const v = Math.min(SKY_H - 1, ((yc / half) * SKY_H) | 0);
            ccol = table[top * 64 + (textured ? sky[v * SKY_W + skyU] : flat[SKY_FLAT])];
          } else ccol = table[lv + (textured ? surfaces[c * 4096 + t2] : flat[c])];
        }
      }
      if (drawFloor) pixels[y * W + x] = fcol;
      if (drawCeil) pixels[yc * W + x] = ccol;
    }
  }

  if (opts.sprites) drawSprites(scene, frame, assets, table, opts, dirX, dirY, planeX, planeY);
}

const order: { i: number; ty: number }[] = [];

function drawSprites(
  scene: Scene,
  frame: Frame,
  assets: Assets,
  table: Uint32Array,
  opts: Options,
  dirX: number,
  dirY: number,
  planeX: number,
  planeY: number,
) {
  const { w: W, h: H, pixels, depth } = frame;
  const { level, things } = scene;
  const half = H >> 1;
  const unit = frame.unit;
  const invDet = 1 / (planeX * dirY - dirX * planeY);
  const fall = opts.shading ? FALL : 0;
  order.length = 0;
  for (let i = 0; i < things.length; i++) {
    const t = things[i];
    if (t.taken) continue;
    const dx = t.x - scene.x;
    const dy = t.y - scene.y;
    const ty = invDet * (-planeY * dx + planeX * dy);
    if (ty > 0.15) order.push({ i, ty });
  }
  // Painter's order: far to near, so a near sprite covers a far one.
  order.sort((a, b) => b.ty - a.ty);
  for (const { i, ty } of order) {
    const t = things[i];
    const def = THINGS[t.type as keyof typeof THINGS];
    const kind = THING_TYPES.indexOf(t.type as (typeof THING_TYPES)[number]);
    const dx = t.x - scene.x;
    const dy = t.y - scene.y;
    const tx = invDet * (dirY * dx - dirX * dy);
    const screenX = (W / 2) * (1 + tx / ty);
    const size = (unit / ty) * def.scale;
    const bob = def.pickup ? Math.sin(scene.time * 3 + t.x * 2) * 0.04 : 0;
    const bottom = half + ((0.5 - def.z - bob) * unit) / ty;
    const topY = bottom - size;
    const left = screenX - size / 2;
    const x0 = Math.max(0, Math.ceil(left - 0.5));
    const x1 = Math.min(W, Math.ceil(left + size - 0.5));
    const y0 = Math.max(0, Math.ceil(topY - 0.5));
    const y1 = Math.min(H, Math.ceil(bottom - 0.5));
    if (x0 >= x1 || y0 >= y1) continue;
    const cx = Math.floor(t.x);
    const cy = Math.floor(t.y);
    const lit = cx >= 0 && cy >= 0 && cx < level.w && cy < level.h ? level.light[cy * level.w + cx] : 1;
    const lv = clampLevel(lit * (LEVELS - 1) - ty * fall) << 6;
    const base = kind * SIZE * SIZE;
    const step = SIZE / size;
    for (let x = x0; x < x1; x++) {
      if (ty >= depth[x]) continue;
      const u = Math.min(SIZE - 1, ((x + 0.5 - left) * step) | 0);
      let v = (y0 + 0.5 - topY) * step;
      let p = y0 * W + x;
      for (let y = y0; y < y1; y++) {
        const c = assets.sprites[base + (Math.min(SIZE - 1, v | 0) << 6) + u];
        if (c !== CLEAR) pixels[p] = opts.textures ? table[lv + c] : table[lv + (c >= SIGNAL ? SIGNAL + 10 : SLATE + 8)];
        v += step;
        p += W;
      }
    }
  }
}

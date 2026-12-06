// The tiles' 3D models, built in code from simple geometry. The ground comes
// from the same 3 × 3 drawing the sockets are read from: each letter is a
// column of earth, stone, lane or water, so a model always agrees with its
// sockets and neighbours always meet. Props (cottages, trees, arches, boats)
// stand on top. The style: a tabletop model in soft matte colours, layered
// earth showing at the edges, faceted trees.

import * as THREE from "three";
import type { Theme } from "../core/rules";
import { Model, notched, quarter, rect, type Layer } from "./kit";

/** Height of the hilltop (town) and of rock (dungeon). */
const HILL = 0.36;
const ROCK = 0.58;
/** The bottom of every tile's ground. */
const BASE = -0.3;
/** Sub-cell edges: the middle band (lanes, rivers, passages) is 0.36 wide. */
const BANDS = [-0.5, -0.18, 0.18, 0.5];

type Column =
  | { kind: "ground"; top: number; color: string; under: string; surface?: string }
  | { kind: "water"; bed: string; water: string; level?: number; depth?: number };

type Palette = Record<string, Column>;

const C = {
  grass: "#9cae86",
  hill: "#a9b88f",
  soil: "#b29a79",
  lane: "#ddd1b6",
  stone: "#b9b3a6",
  stoneDark: "#9a9284",
  river: "#86a5b3",
  bed: "#8f8d76",
  wall: "#f0eadc",
  roof: "#b97a5f",
  roofDark: "#a5684f",
  slate: "#7f8a92",
  timber: "#7e6650",
  window: "#55636e",
  leaf: "#7c9466",
  leafDark: "#6a845a",
  leafLight: "#94a978",
  trunk: "#7a6249",
  rockTop: "#6c6e72",
  rockSide: "#928c83",
  wallFace: "#a29b8f",
  floor: "#d5ccba",
  passage: "#c3b8a3",
  pit: "#2f2d2b",
  gold: "#c89b45",
  chest: "#8a5f3f",
  flame: "#ff8a3d",
  sea: "#8aa9b6",
  seabed: "#a8bcb9",
  sand: "#e4d7b4",
  sandSide: "#cdbd98",
  meadow: "#a6b889",
  path: "#ddcda8",
  thatch: "#cdb27a",
  white: "#f2eee6",
  red: "#b5584a",
} as const;

const PALETTES: Record<string, Palette> = {
  town: {
    g: { kind: "ground", top: 0, color: C.grass, under: C.soil },
    T: { kind: "ground", top: 0, color: C.grass, under: C.soil },
    H: { kind: "ground", top: 0, color: C.grass, under: C.soil },
    r: { kind: "ground", top: 0, color: C.grass, under: C.soil, surface: C.lane },
    w: { kind: "water", bed: C.bed, water: C.river },
    b: { kind: "water", bed: C.bed, water: C.river },
    h: { kind: "ground", top: HILL, color: C.hill, under: C.soil },
    O: { kind: "ground", top: HILL, color: C.hill, under: C.soil },
    C: { kind: "ground", top: HILL, color: C.hill, under: C.soil },
    K: { kind: "ground", top: HILL, color: C.hill, under: C.soil },
    q: { kind: "ground", top: HILL, color: C.hill, under: C.soil, surface: C.lane },
    c: { kind: "ground", top: HILL + 0.07, color: C.stone, under: C.stoneDark },
  },
  dungeon: {
    x: { kind: "ground", top: ROCK, color: C.rockTop, under: C.rockSide },
    e: { kind: "ground", top: ROCK, color: C.rockTop, under: C.wallFace },
    p: { kind: "ground", top: 0, color: C.passage, under: C.rockSide },
    S: { kind: "ground", top: -0.26, color: C.pit, under: C.pit },
    A: { kind: "ground", top: 0, color: C.passage, under: C.rockSide },
    D: { kind: "ground", top: 0, color: C.passage, under: C.rockSide },
    f: { kind: "ground", top: 0, color: C.floor, under: C.rockSide },
    P: { kind: "ground", top: 0, color: C.floor, under: C.rockSide },
    W: { kind: "water", bed: C.rockSide, water: "#6f8f9c", level: -0.06, depth: 0.16 },
  },
  island: {
    w: { kind: "water", bed: C.seabed, water: C.sea },
    R: { kind: "water", bed: C.seabed, water: C.sea },
    O: { kind: "water", bed: C.seabed, water: C.sea },
    s: { kind: "ground", top: 0.02, color: C.sand, under: C.sandSide },
    P: { kind: "ground", top: 0.02, color: C.sand, under: C.sandSide },
    g: { kind: "ground", top: 0.07, color: C.meadow, under: C.sandSide },
    T: { kind: "ground", top: 0.07, color: C.meadow, under: C.sandSide },
    H: { kind: "ground", top: 0.07, color: C.meadow, under: C.sandSide },
    L: { kind: "ground", top: 0.07, color: C.meadow, under: C.sandSide },
    p: { kind: "ground", top: 0.07, color: C.meadow, under: C.sandSide, surface: C.path },
  },
};

const same = (a: Column, b: Column) => JSON.stringify(a) === JSON.stringify(b);

/** The ground from the drawing: each row's runs of equal columns as boxes. */
function terrain(m: Model, grid: readonly string[], palette: Palette) {
  for (let j = 0; j < 3; j++) {
    let i = 0;
    while (i < 3) {
      const col = palette[grid[j][i]];
      let k = i + 1;
      while (k < 3 && same(palette[grid[j][k]], col)) k++;
      column(m, col, BANDS[i], BANDS[j], BANDS[k], BANDS[j + 1]);
      i = k;
    }
  }
}

function column(m: Model, col: Column, x0: number, z0: number, x1: number, z1: number) {
  if (col.kind === "water") {
    const level = col.level ?? -0.05;
    const depth = col.depth ?? 0.09;
    m.box(x0, BASE, z0, x1, level - depth, z1, col.bed, "solid", 0);
    m.box(x0, level - depth, z0, x1, level, z1, col.water, "water", 0);
    return;
  }
  const crust = col.top > 0.3 ? 0.05 : 0.04;
  m.box(x0, BASE, z0, x1, col.top - crust, z1, col.under, "solid", 0.22);
  m.box(x0, col.top - crust, z0, x1, col.top, z1, col.color, "solid", 0);
  if (col.surface) m.box(x0, col.top, z0, x1, col.top + 0.012, z1, col.surface, "solid", 0);
}

/**
 * Merlons along the top of the town's walls: from each wall letter's centre
 * toward each neighbouring wall letter, and out across the tile's edge where
 * the wall goes on (the sockets guarantee the neighbour continues it).
 */
function battlements(m: Model, grid: readonly string[]) {
  const mid = [-0.34, 0, 0.34];
  const top = HILL + 0.07;
  const isWall = (i: number, j: number) => grid[j]?.[i] === "c";
  const placed = new Set<string>();
  const merlon = (x: number, z: number) => {
    const key = `${x.toFixed(3)},${z.toFixed(3)}`;
    if (placed.has(key)) return;
    placed.add(key);
    m.box(x - 0.035, top, z - 0.035, x + 0.035, top + 0.06, z + 0.035, C.stone, "solid", 0);
  };
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      if (!isWall(i, j)) continue;
      const cx = mid[i];
      const cz = mid[j];
      // Merlons sit on a lattice of eighths, so they keep their spacing across tile seams.
      const lattice = Array.from({ length: 8 }, (_, k) => -0.4375 + k * 0.125);
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const ni = i + di;
        const nj = j + dj;
        const out = ni < 0 || nj < 0 || ni > 2 || nj > 2;
        if (!out && !isWall(ni, nj)) continue;
        const len = out ? 0.16 : 0.34;
        const a = di ? cx : cz;
        const b = a + (di || dj) * len;
        for (const p of lattice) {
          if (p < Math.min(a, b) - 1e-6 || p > Math.max(a, b) + 1e-6) continue;
          if (di) merlon(p, cz);
          else merlon(cx, p);
        }
      }
    }
  }
}

// ---------------------------------------------------------------- props

function tree(m: Model, x: number, z: number, y: number, s: number, kind: "round" | "pine" = "round", tone = 0) {
  m.cyl(x, y, z, 0.022 * s, 0.03 * s, 0.14 * s, C.trunk, 5);
  const leaf = [C.leaf, C.leafDark, C.leafLight][tone % 3];
  if (kind === "pine") {
    m.cone(x, y + 0.08 * s, z, 0.13 * s, 0.24 * s, leaf, 7, tone);
    m.cone(x, y + 0.2 * s, z, 0.095 * s, 0.18 * s, leaf, 7, tone + 1);
  } else {
    m.blob(x, y + 0.24 * s, z, 0.13 * s, leaf, 1.05, tone);
    m.blob(x + 0.05 * s, y + 0.3 * s, z - 0.03 * s, 0.08 * s, leaf, 1, tone + 2);
  }
}

function cottage(m: Model, y: number) {
  m.box(-0.25, y, -0.3, 0.25, y + 0.27, 0.1, C.wall);
  m.gable(0, -0.1, 0.52, 0.6, y + 0.27, 0.2, C.roof, Math.PI / 2);
  m.box(0.1, y + 0.32, -0.22, 0.17, y + 0.52, -0.15, C.roofDark);
  m.box(-0.045, y, 0.1, 0.045, y + 0.15, 0.115, C.timber, "solid", 0);
  for (const x of [-0.16, 0.16]) m.box(x - 0.035, y + 0.11, 0.1, x + 0.035, y + 0.18, 0.112, C.window, "solid", 0);
  m.box(-0.29, y, 0.1, -0.2, y + 0.06, 0.2, C.leafDark, "solid", 0.1);
}

function chapel(m: Model, y: number) {
  m.box(-0.15, y, -0.22, 0.15, y + 0.3, 0.22, C.wall);
  m.gable(0, 0, 0.36, 0.48, y + 0.3, 0.18, C.slate);
  m.box(-0.08, y, -0.4, 0.08, y + 0.56, -0.22, C.wall);
  m.cone(0, y + 0.56, -0.31, 0.12, 0.2, C.slate, 4, Math.PI / 4);
  m.box(-0.045, y, 0.22, 0.045, y + 0.17, 0.232, C.timber, "solid", 0);
  m.cyl(0, y + 0.34, -0.215, 0.035, 0.035, 0.012, C.window, 10, "solid", 0);
}

function tower(m: Model, y: number) {
  m.cyl(0, y, -0.05, 0.17, 0.19, 0.58, C.stone, 12);
  m.cyl(0, y + 0.58, -0.05, 0.2, 0.2, 0.05, C.stoneDark, 12, "solid", 0);
  m.cone(0, y + 0.63, -0.05, 0.21, 0.26, C.slate, 12);
  m.box(-0.045, y, 0.12, 0.045, y + 0.15, 0.15, C.timber, "solid", 0);
  m.box(-0.03, y + 0.36, 0.125, 0.03, y + 0.44, 0.14, C.window, "solid", 0);
}

function well(m: Model) {
  m.cyl(0, 0, 0, 0.12, 0.13, 0.11, C.stone, 12);
  m.cyl(0, 0.08, 0, 0.085, 0.085, 0.035, "#5d7480", 12, "water", 0);
  for (const x of [-0.1, 0.1]) m.box(x - 0.012, 0.1, -0.012, x + 0.012, 0.3, 0.012, C.timber, "solid", 0);
  m.gable(0, 0, 0.3, 0.12, 0.29, 0.08, C.roof, Math.PI / 2);
}

function bridge(m: Model) {
  // An arched span along x over the channel, with parapets.
  const s = new THREE.Shape();
  s.moveTo(-0.5, -0.06);
  s.lineTo(-0.5, 0.05);
  s.lineTo(0.5, 0.05);
  s.lineTo(0.5, -0.06);
  s.lineTo(0.2, -0.06);
  s.absarc(0, -0.14, 0.2, Math.atan2(0.08, 0.2), Math.PI - Math.atan2(0.08, 0.2), false);
  s.lineTo(-0.5, -0.06);
  m.profile(s, -0.17, 0.17, C.stone, 0, 0.1);
  m.box(-0.5, 0.05, -0.15, 0.5, 0.062, 0.15, C.lane, "solid", 0);
  for (const z of [-0.17, 0.15]) m.box(-0.36, 0.05, z, 0.36, 0.11, z + 0.02, C.stoneDark, "solid", 0);
}

function stairsUp(m: Model, steps: number, from: number, to: number, y0: number, y1: number) {
  // From z = from (low) to z = to (high), across the middle band.
  for (let k = 0; k < steps; k++) {
    const za = from + ((to - from) * k) / steps;
    const top = y0 + ((y1 - y0) * (k + 1)) / steps;
    m.box(-0.18, y0, za, 0.18, top, to, k % 2 ? C.stone : C.stoneDark, "solid", 0.08);
  }
}

function arch(m: Model, span: number, height: number, thickness: number, color: string, rotY = 0) {
  const s = new THREE.Shape();
  const r = span / 2 - 0.02;
  s.moveTo(-span / 2 - 0.06, 0);
  s.lineTo(-span / 2 - 0.06, height);
  s.lineTo(span / 2 + 0.06, height);
  s.lineTo(span / 2 + 0.06, 0);
  s.lineTo(r, 0);
  s.lineTo(r, height - r - 0.08);
  s.absarc(0, height - r - 0.08, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  s.closePath();
  m.profile(s, -thickness / 2, thickness / 2, color, rotY, 0.15);
}

function torch(m: Model, x: number, z: number, y: number) {
  m.box(x - 0.012, y - 0.08, z - 0.012, x + 0.012, y, z + 0.012, C.timber, "solid", 0);
  const g = new THREE.IcosahedronGeometry(0.03, 0);
  g.scale(1, 1.5, 1);
  g.translate(x, y + 0.03, z);
  m.add(g, C.flame, "glow", 0);
}

function chest(m: Model) {
  m.box(-0.1, 0, -0.08, 0.1, 0.1, 0.06, C.chest);
  const lid = new THREE.CylinderGeometry(0.07, 0.07, 0.2, 8, 1, false, 0, Math.PI);
  lid.rotateZ(Math.PI / 2);
  lid.rotateX(Math.PI / 2);
  lid.translate(0, 0.1, -0.01);
  m.add(lid, C.chest, "solid", 0);
  m.box(-0.015, 0.06, 0.06, 0.015, 0.12, 0.068, C.gold, "solid", 0);
  m.box(-0.104, 0.0, -0.02, 0.104, 0.15, 0.0, C.gold, "solid", 0);
}

function descent(m: Model) {
  // Steps down from the passage at the south into a dark pit.
  for (let k = 0; k < 5; k++) {
    const z0 = 0.18 - k * 0.07;
    m.box(-0.18, -0.26, z0 - 0.07, 0.18, -0.05 * k, z0, k % 2 ? C.passage : C.stoneDark, "solid", 0.1);
  }
}

function pillar(m: Model) {
  m.box(-0.12, 0, -0.12, 0.12, 0.05, 0.12, C.wallFace);
  m.cyl(0, 0.05, 0, 0.075, 0.085, 0.48, C.stone, 10);
  m.box(-0.12, 0.53, -0.12, 0.12, 0.58, 0.12, C.wallFace, "solid", 0);
}

function rocks(m: Model) {
  m.blob(-0.1, -0.02, 0.05, 0.12, "#8b8983", 0.7, 0.3);
  m.blob(0.12, -0.03, -0.08, 0.09, "#7a7873", 0.8, 1.1);
  m.blob(0.05, -0.04, 0.17, 0.06, "#96938c", 0.6, 2);
}

function boat(m: Model) {
  const hull = new THREE.Shape();
  hull.moveTo(-0.22, 0.05);
  hull.lineTo(0.16, 0.05);
  hull.lineTo(0.26, 0.09);
  hull.lineTo(0.2, -0.02);
  hull.lineTo(-0.18, -0.02);
  hull.closePath();
  const g = new THREE.ExtrudeGeometry(hull, { depth: 0.12, bevelEnabled: false });
  g.translate(0, -0.04, -0.06);
  g.rotateY(0.5);
  m.add(g, "#9a6b4b", "solid", 0.1);
  m.cyl(0.0, 0.0, 0.0, 0.008, 0.01, 0.34, C.timber, 5, "solid", 0);
  const sail = new THREE.Shape();
  sail.moveTo(0.01, 0.06);
  sail.lineTo(0.01, 0.32);
  sail.lineTo(0.17, 0.08);
  sail.closePath();
  const sg = new THREE.ExtrudeGeometry(sail, { depth: 0.008, bevelEnabled: false });
  sg.rotateY(0.5);
  m.add(sg, C.white, "solid", 0);
}

function palm(m: Model, x: number, z: number, y: number, lean: number) {
  let px = x;
  let py = y;
  for (let k = 0; k < 4; k++) {
    m.cyl(px, py, z, 0.018, 0.024, 0.09, "#9b8160", 5, "solid", 0);
    py += 0.085;
    px += lean * (k + 1) * 0.012;
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + lean;
    const f = new THREE.BoxGeometry(0.18, 0.012, 0.05);
    f.translate(0.09, 0, 0);
    f.rotateZ(-0.45);
    f.rotateY(a);
    f.translate(px, py + 0.01, z);
    m.add(f, k % 2 ? C.leaf : C.leafLight, "solid", 0);
  }
}

function hut(m: Model, y: number) {
  m.cyl(0, y, -0.03, 0.15, 0.16, 0.15, "#c9b48f", 10);
  m.cone(0, y + 0.13, -0.03, 0.22, 0.2, C.thatch, 10);
  m.box(-0.04, y, 0.11, 0.04, y + 0.11, 0.135, C.timber, "solid", 0);
}

function lighthouse(m: Model, y: number) {
  m.cyl(0, y, -0.05, 0.1, 0.15, 0.52, C.white, 12);
  m.cyl(0, y + 0.2, -0.05, 0.123, 0.128, 0.08, C.red, 12, "solid", 0);
  m.cyl(0, y + 0.52, -0.05, 0.12, 0.12, 0.03, C.slate, 12, "solid", 0);
  const lamp = new THREE.CylinderGeometry(0.07, 0.07, 0.09, 10);
  lamp.translate(0, y + 0.6, -0.05);
  m.add(lamp, "#ffd59a", "glow", 0);
  m.cone(0, y + 0.645, -0.05, 0.1, 0.1, C.red, 10);
  m.box(-0.035, y, 0.09, 0.035, y + 0.1, 0.11, C.timber, "solid", 0);
}

/** Island coasts are curved: sand and meadow as discs and notches over the sea. */
function coast(m: Model, kind: "beach" | "cape" | "cove", lower: "sea" | "sand") {
  if (lower === "sea") {
    m.box(-0.5, BASE, -0.5, 0.5, -0.14, 0.5, C.seabed, "solid", 0);
    m.box(-0.5, -0.14, -0.5, 0.5, -0.05, 0.5, C.sea, "water", 0);
  } else {
    m.box(-0.5, BASE, -0.5, 0.5, -0.02, 0.5, C.sandSide, "solid", 0.22);
    m.box(-0.5, -0.02, -0.5, 0.5, 0.02, 0.5, C.sand, "solid", 0);
  }
  const shape =
    kind === "beach" ? rect(-0.5, 0, 0.5, 0.5) : kind === "cape" ? quarter(0.5, 0.5, 0.5) : notched(-0.5, -0.5, 0.5);
  if (lower === "sea") {
    m.slab(shape, BASE, -0.02, C.sandSide, "solid", 0.22);
    m.slab(shape, -0.02, 0.02, C.sand, "solid", 0);
  } else {
    m.slab(shape, BASE, 0.03, C.sandSide, "solid", 0.22);
    m.slab(shape, 0.03, 0.07, C.meadow, "solid", 0);
  }
}

// ---------------------------------------------------------------- the models

type Builder = (m: Model) => void;

const PROPS: Record<string, Builder> = {
  grove(m) {
    tree(m, -0.22, -0.2, 0, 1.1, "round", 0);
    tree(m, 0.2, -0.08, 0, 0.9, "pine", 1);
    tree(m, -0.06, 0.24, 0, 1, "round", 2);
  },
  square: well,
  cottage: (m) => cottage(m, 0),
  pond(m) {
    for (const [x, z, h] of [
      [-0.2, -0.12, 0.12],
      [-0.23, -0.06, 0.09],
      [0.21, 0.1, 0.11],
    ])
      m.cyl(x, -0.06, z, 0.006, 0.008, h, "#8a8b5c", 4, "solid", 0);
    m.cyl(0.05, -0.048, -0.02, 0.05, 0.05, 0.006, "#7f9a68", 9, "solid", 0);
  },
  bridge,
  orchard(m) {
    for (const [x, z] of [
      [-0.22, -0.22],
      [0.22, -0.22],
      [-0.22, 0.22],
      [0.22, 0.22],
    ])
      tree(m, x, z, HILL, 0.7, "round", (x > 0 ? 1 : 0) + (z > 0 ? 1 : 0));
  },
  stairs: (m) => stairsUp(m, 5, 0.18, -0.18, 0, HILL),
  chapel: (m) => chapel(m, HILL),
  tower: (m) => tower(m, HILL),
  passage: (m) => arch(m, 0.36, ROCK, 0.06, C.wallFace, Math.PI / 2),
  descent,
  alcove(m) {
    chest(m);
    torch(m, 0.12, -0.17, 0.4);
  },
  pillar,
  door(m) {
    arch(m, 0.36, ROCK - 0.04, 0.12, C.wallFace);
    torch(m, -0.3, 0.2, 0.42);
    torch(m, 0.3, 0.2, 0.42);
  },
  rocks,
  boat,
  palm: (m) => palm(m, -0.02, 0.02, 0.02, 1),
  wood(m) {
    tree(m, -0.2, -0.16, 0.07, 1, "pine", 0);
    tree(m, 0.18, -0.2, 0.07, 0.85, "round", 1);
    tree(m, 0.04, 0.2, 0.07, 1.05, "pine", 2);
  },
  hut: (m) => hut(m, 0.07),
  lighthouse: (m) => lighthouse(m, 0.07),
};

const COASTS: Record<string, Builder> = {
  beach: (m) => coast(m, "beach", "sea"),
  cape: (m) => coast(m, "cape", "sea"),
  cove: (m) => coast(m, "cove", "sea"),
  edge: (m) => coast(m, "beach", "sand"),
  spur: (m) => coast(m, "cape", "sand"),
  bay: (m) => coast(m, "cove", "sand"),
};

export type TileModel = Record<Layer, THREE.BufferGeometry | null>;

/** Every prototype's model for a theme, by prototype index. */
export function buildModels(theme: Theme): TileModel[] {
  const palette = PALETTES[theme.id];
  return theme.protos.map((p) => {
    const m = new Model();
    const coastal = COASTS[p.model];
    if (coastal) coastal(m);
    else terrain(m, p.grid, palette);
    if (theme.id === "town") battlements(m, p.grid);
    PROPS[p.model]?.(m);
    return m.merged();
  });
}

/** Whether a prototype's model looks the same turned any way (its cells may be turned at random for variety). */
export function spinnable(model: string): boolean {
  return ["grass", "grove", "hill", "orchard", "rock", "floor", "pillar", "pool", "sea", "rocks", "boat", "sand", "palm", "meadow", "wood"].includes(model);
}

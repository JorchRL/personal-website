// The five scenes: what is in each (bodies, pins, shapes), the settings it
// starts with, where the camera stands, and how long it runs before the
// first frame is shown. Units are metres, kilograms and seconds; y is up and
// the ground is y = 0.

import type { Shape, Vec3 } from "./colliders";
import { addBalloon, addJelly, addSheet } from "./meshes";
import { Sim, type Params } from "./solver";
import { World } from "./world";

export type SceneId = "banner" | "drape" | "flag" | "jelly" | "tear";

export type SceneInfo = {
  id: SceneId;
  name: string;
  /** One line under the scene's name: what to try. */
  hint: string;
  camera: { position: Vec3; target: Vec3; fov: number };
  /** Seconds simulated before the first frame (so a scene in wind opens mid-motion). */
  preroll: number;
};

export const SCENES: SceneInfo[] = [
  {
    id: "banner",
    name: "Curtain",
    hint: "A curtain gathered on rings along a rod, in a gusting breeze. Drag it; drag the empty air to turn the wind.",
    camera: { position: [-1.1, 1.45, 3.55], target: [0.08, 1.3, -0.2], fov: 36 },
    preroll: 2.5,
  },
  {
    id: "drape",
    name: "Drape",
    hint: "A sheet falls over a sphere, a box and a capsule. Self-collision keeps its folds apart.",
    camera: { position: [1.2, 1.4, 2.4], target: [0.04, 0.26, 0.04], fov: 34 },
    preroll: 0,
  },
  {
    id: "flag",
    name: "Flag",
    hint: "Wind lifts it by drag and lift on every triangle. Turn the wind, or pull it off the pole.",
    camera: { position: [0.9, 1.6, 3.9], target: [0.05, 1.55, 0], fov: 38 },
    preroll: 2,
  },
  {
    id: "jelly",
    name: "Soft bodies",
    hint: "A jelly of tetrahedra and an inflated ball down the steps. Squash them; throw at them.",
    camera: { position: [0.35, 1.3, 3.05], target: [-0.05, 0.42, 0], fov: 42 },
    preroll: 0,
  },
  {
    id: "tear",
    name: "Tear",
    hint: "Muslin on clips that tears past 20% strain. Pull hard to rip it, or cut it with the Cut tool.",
    camera: { position: [0.3, 1.35, 3.6], target: [0, 1.15, 0], fov: 38 },
    preroll: 1,
  },
];

/** The settings every scene starts from. */
export function baseParams(): Params {
  return {
    substeps: 15,
    stretch: 1e-7,
    shear: 1e-6,
    compress: 1e-3,
    bend: 3e4,
    soft: 0,
    volume: 0,
    pressure: 1,
    massScale: 1,
    damping: 0.15,
    edgeDamping: 0.3,
    gravity: 9.81,
    wind: { speed: 0, azimuth: 0, gust: 0, drag: 1, lift: 1 },
    friction: 0.4,
    thickness: 0.01,
    selfThickness: 0.03,
    selfCollision: false,
    tetherSlack: 1.02,
    tearing: false,
    tearStrain: 0.5,
  };
}

/** The colours a body can take (render/looks.ts gives each a material). */
export type Look = "linen" | "indigo" | "signal" | "muslin" | "jelly" | "rubber";

export type Built = { sim: Sim; info: SceneInfo };

/**
 * Builds scene `id` with sheets of `res` particles along their longer side.
 * The cloth's self-collision thickness is three quarters of its particle spacing.
 */
export function buildScene(id: SceneId, res: number, overrides?: Partial<Params>): Built {
  const info = SCENES.find((s) => s.id === id) ?? SCENES[0];
  const world = new World(4096);
  const params = baseParams();
  const shapes: Shape[] = [{ kind: "ground", y: 0 }];
  let spacing = 0.05;
  const grid = (w: number, h: number) => {
    const long = Math.max(w, h);
    const nx = Math.max(4, Math.round((res * w) / long));
    const ny = Math.max(4, Math.round((res * h) / long));
    spacing = Math.min(w / (nx - 1), h / (ny - 1));
    return { nx, ny };
  };

  if (info.id === "banner") {
    const [w, h] = [1.5, 1.75];
    const { nx, ny } = grid(w, h);
    const top = 2.15;
    // Hung from its top edge, its rest frame's v pointing down; rings every
    // few particles, slid together to gather it to 62% of its width.
    const s = addSheet(world, { nx, ny, width: w, height: h, origin: [-w / 2, top, 0], uAxis: [1, 0, 0], vAxis: [0, -1, 0], density: 0.24, look: "indigo", flip: true });
    const every = Math.max(2, Math.round(nx / 10));
    const gather = 0.62;
    // Gathered from the start: every column slid in, each bay between two
    // rings bowed alternately forward and back (the pleats).
    const bay = ((w / (nx - 1)) * every) / 2;
    const depth = Math.sqrt(1 - gather * gather) * bay * 0.9;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const p = s.at(i, j);
        world.x[p * 3] *= gather;
        const sign = Math.floor(i / every) % 2 ? 1 : -1;
        world.x[p * 3 + 2] += sign * depth * Math.sin((Math.PI * (i % every)) / every);
        for (let k = 0; k < 3; k++) world.p[p * 3 + k] = world.x[p * 3 + k];
      }
    }
    for (let i = 0; i < nx; i++) if (i % every === 0 || i === nx - 1) pinAt(world, s.at(i, 0));
    const half = (w * gather) / 2 + 0.12;
    shapes.push({ kind: "capsule", a: [-half, top + 0.03, 0], b: [half, top + 0.03, 0], r: 0.02 });
    params.wind = { speed: 1.7, azimuth: (-40 * Math.PI) / 180, gust: 0.85, drag: 1, lift: 1 };
    params.bend = 8e4;
  } else if (info.id === "drape") {
    const [w, h] = [1.3, 1.3];
    const { nx, ny } = grid(w, h);
    // Level, a little turned, 1.1 m up.
    const a = 0.35;
    addSheet(world, {
      nx, ny, width: w, height: h,
      origin: rotY([-w / 2, 1.1, -h / 2], a, [0.04, 0, 0.06]),
      uAxis: [Math.cos(a), 0, -Math.sin(a)],
      vAxis: [Math.sin(a), 0, Math.cos(a)],
      density: 0.2,
      look: "linen",
      flip: true,
    });
    shapes.push({ kind: "sphere", c: [-0.27, 0.26, 0.0], r: 0.26 });
    shapes.push({ kind: "box", c: [0.33, 0.21, -0.1], h: [0.17, 0.21, 0.17], round: 0.022, yaw: 0.5 });
    shapes.push({ kind: "capsule", a: [-0.12, 0.07, 0.52], b: [0.48, 0.07, 0.38], r: 0.07 });
    params.selfCollision = true;
    params.bend = 8e4;
    params.friction = 0.5;
  } else if (info.id === "flag") {
    const [w, h] = [1.5, 1.0];
    const { nx, ny } = grid(w, h);
    const pole = -0.85;
    const s = addSheet(world, { nx, ny, width: w, height: h, origin: [pole + 0.035, 2.45, 0], uAxis: [1, 0, 0], vAxis: [0, -1, 0], density: 0.16, look: "signal", flip: true });
    for (let j = 0; j < ny; j++) pinAt(world, s.at(0, j));
    shapes.push({ kind: "capsule", a: [pole, 0, 0], b: [pole, 2.62, 0], r: 0.025 });
    params.wind = { speed: 6.5, azimuth: (-12 * Math.PI) / 180, gust: 0.6, drag: 1, lift: 1 };
    params.bend = 2e5;
  } else if (info.id === "jelly") {
    // Four steps down to the left (away from the control panel on the right).
    for (let k = 0; k < 4; k++) {
      const top = 0.62 - 0.155 * k;
      shapes.push({ kind: "box", c: [0.75 - 0.5 * k, top / 2, 0], h: [0.25, top / 2, 0.75], round: 0.012, yaw: 0 });
    }
    // A low stop at the foot, so what comes down stays in view.
    shapes.push({ kind: "box", c: [-1.12, 0.17, 0], h: [0.06, 0.17, 0.75], round: 0.012, yaw: 0 });
    const cells = Math.max(3, Math.min(7, Math.round(res / 9)));
    const size = 0.42 / cells;
    const jelly = addJelly(world, [0.5, 1.0, -0.48], [cells, cells, cells], size, 1000, "jelly");
    turnBody(world, jelly, [0.71, 1.21, -0.27], 0.5, -0.3);
    setVelocity(world, jelly, [-0.2, 0, 0]);
    const levels = res >= 40 ? 3 : 2;
    const ball = addBalloon(world, [0.28, 1.2, 0.32], 0.2, levels, 0.4, "rubber");
    setVelocity(world, ball, [0, 0, 0]);
    params.substeps = 20;
    params.soft = 1e-5;
    params.volume = 0;
    params.pressure = 1.05;
    params.bend = 3;
    params.damping = 0.6;
    params.friction = 0.9;
  } else {
    const [w, h] = [1.55, 1.55];
    const { nx, ny } = grid(w, h);
    const s = addSheet(world, { nx, ny, width: w, height: h, origin: [-w / 2, 2.0, 0], uAxis: [1, 0, 0], vAxis: [0, -1, 0], density: 0.12, look: "muslin", flip: true });
    // Clips every few particles along the top.
    const every = Math.max(2, Math.round(nx / 8));
    for (let i = 0; i < nx; i++) if (i % every === 0 || i === nx - 1) pinAt(world, s.at(i, 0));
    shapes.push({ kind: "capsule", a: [-w / 2 - 0.1, 2.03, 0], b: [w / 2 + 0.1, 2.03, 0], r: 0.02 });
    params.wind = { speed: 1.2, azimuth: (-80 * Math.PI) / 180, gust: 0.5, drag: 1, lift: 1 };
    params.tearing = true;
    // Compliant enough that its strain is the cloth's, not the solver's error
    // (at this mass and spacing α/Δt² is comparable to the inverse masses):
    // its own weight stretches it about 10%, a hard pull past 20%. No tethers,
    // which would hold the strain down.
    params.stretch = 1e-3;
    params.shear = 3e-3;
    params.tearStrain = 0.2;
    params.tetherSlack = 0;
    params.bend = 6e4;
  }

  params.selfThickness = 0.75 * spacing;
  Object.assign(params, overrides);
  // The soft bodies' stiff volumes want more substeps than cloth does.
  if (info.id === "jelly") params.substeps = Math.max(params.substeps, 16);
  return { sim: new Sim(world, shapes, params), info };
}

function pinAt(world: World, i: number) {
  world.pinned[i] = 1;
  for (let k = 0; k < 3; k++) world.pin[i * 3 + k] = world.x[i * 3 + k];
}

/** p turned by angle a about the vertical through `about`. */
function rotY(p: Vec3, a: number, about: Vec3): Vec3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [about[0] + c * p[0] + s * p[2], about[1] + p[1], about[2] - s * p[0] + c * p[2]];
}

/** Turns a body's particles about its centre by `ax` about x, then `az` about z. */
function turnBody(world: World, b: number, centre: Vec3, ax: number, az: number) {
  const body = world.bodies[b];
  const [ca, sa, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(az), Math.sin(az)];
  for (let i = body.pStart; i < body.pEnd; i++) {
    let x = world.x[i * 3] - centre[0], y = world.x[i * 3 + 1] - centre[1], z = world.x[i * 3 + 2] - centre[2];
    [y, z] = [ca * y - sa * z, sa * y + ca * z];
    [x, y] = [cz * x - sz * y, sz * x + cz * y];
    world.x[i * 3] = world.p[i * 3] = centre[0] + x;
    world.x[i * 3 + 1] = world.p[i * 3 + 1] = centre[1] + y;
    world.x[i * 3 + 2] = world.p[i * 3 + 2] = centre[2] + z;
  }
}

function setVelocity(world: World, b: number, v: Vec3) {
  const body = world.bodies[b];
  for (let i = body.pStart; i < body.pEnd; i++) for (let k = 0; k < 3; k++) world.v[i * 3 + k] = v[k];
}

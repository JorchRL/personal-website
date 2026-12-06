// The scenes in the list: a still life by a window (the default, and the
// still), a room lit by one lamp, a glass study for caustics, a night scene
// lit by its own lamps, and the white furnace, a test rather than a picture.
// Units are roughly metres. All composed for this toy.

import { material, type Material, type Scene, type SceneObject, type Shape } from "./scene";
import { hexToLinear, type Vec3 } from "./vec";

const c = hexToLinear;
const DEG = Math.PI / 180;

const obj = (
  id: string,
  name: string,
  shape: Shape,
  position: Vec3,
  m: Material,
  opts: { rotation?: Vec3; movable?: boolean } = {},
): SceneObject => ({
  id,
  name,
  shape,
  position,
  rotation: opts.rotation ?? [0, 0, 0],
  material: m,
  movable: opts.movable ?? true,
});

const fixed = { movable: false };

// Metals' reflectance at normal incidence, linear RGB (approximate measured values).
const GOLD: Vec3 = [1.0, 0.71, 0.29];
const COPPER: Vec3 = [0.95, 0.64, 0.54];
const SILVER: Vec3 = [0.97, 0.96, 0.91];
const ALUMINIUM: Vec3 = [0.91, 0.92, 0.92];

function stillLife(): Scene {
  const windowLight = material({ kind: "emissive", emission: c("#e6eeff"), power: 9 });
  const frame = material({ kind: "diffuse", color: c("#e9e4da") });
  // The window is a panel of light set into the back wall; the bars in front of it cast its shadow pattern forward.
  const WX = -0.7;
  const WY = 0.84;
  const WZ = -0.945;
  return {
    id: "still-life",
    name: "Still life by a window",
    blurb: "Glaze, glass, gold and copper on a walnut table, backlit by a window with glazing bars.",
    exposure: 0.75,
    environment: { kind: "studio", strength: 0.75, rotation: 0.5 },
    camera: { target: [0.02, 0.44, -0.12], yaw: 9 * DEG, pitch: 7.5 * DEG, distance: 2.65, fov: 35, aperture: 0.01, focus: 2.6 },
    objects: [
      obj("table", "Table top", { kind: "box", size: [3.6, 0.07, 1.75] }, [0, -0.035, -0.07], material({ kind: "plastic", color: c("#5a3a25"), roughness: 0.34, ior: 1.5 }), fixed),
      obj("wall", "Back wall", { kind: "quad", size: [8, 4] }, [0, 1, -0.95], material({ kind: "diffuse", color: c("#d6cdbf") }), { rotation: [0, 90 * DEG, 0], movable: false }),
      obj("floor", "Floor", { kind: "quad", size: [8, 6] }, [0, -0.8, 0], material({ kind: "diffuse", color: c("#2e2a26") }), fixed),
      obj("window", "Window", { kind: "quad", size: [0.86, 0.78] }, [WX, WY, WZ], windowLight, { rotation: [0, 90 * DEG, 0] }),
      obj("bar-v", "Glazing bar", { kind: "box", size: [0.03, 0.8, 0.03] }, [WX, WY, WZ + 0.03], frame, fixed),
      obj("bar-h", "Glazing bar", { kind: "box", size: [0.88, 0.03, 0.03] }, [WX, WY + 0.04, WZ + 0.03], frame, fixed),
      obj("sill", "Sill", { kind: "box", size: [1.02, 0.04, 0.09] }, [WX, WY - 0.41, WZ + 0.04], frame, fixed),
      obj("vase", "Glazed vase", { kind: "mesh", mesh: "vase", scale: 0.95 }, [-0.5, 0, -0.42], material({ kind: "plastic", color: c("#1c5a61"), roughness: 0.14, ior: 1.5 })),
      obj("glass", "Glass sphere", { kind: "sphere", radius: 0.15 }, [0.18, 0.15, 0.1], material({ kind: "glass", roughness: 0, ior: 1.5, absorb: c("#eaf5ee"), dispersion: 0.4 })),
      obj("gold", "Gold sphere", { kind: "sphere", radius: 0.095 }, [0.62, 0.095, -0.3], material({ kind: "metal", color: GOLD, roughness: 0.2 })),
      obj("block", "Copper block", { kind: "box", size: [0.19, 0.19, 0.19] }, [0.25, 0.095, -0.5], material({ kind: "metal", color: COPPER, roughness: 0.4 }), { rotation: [30 * DEG, 0, 0] }),
      obj("book", "Book", { kind: "box", size: [0.42, 0.07, 0.3] }, [0.86, 0.035, 0.18], material({ kind: "diffuse", color: c("#b0502a") }), { rotation: [-16 * DEG, 0, 0] }),
      obj("bowl", "Bowl", { kind: "mesh", mesh: "bowl", scale: 0.42 }, [-0.95, 0, 0.12], material({ kind: "plastic", color: c("#e8e1d3"), roughness: 0.28, ior: 1.5 })),
    ],
  };
}

function room(): Scene {
  const W = 2.2;
  const H = 2.6;
  const D = 2.4;
  return {
    id: "room",
    name: "A room with one lamp",
    blurb: "An open-fronted room: plaster, two coloured walls, one warm panel in the ceiling.",
    exposure: 0.4,
    environment: { kind: "overcast", strength: 0, rotation: 0 },
    camera: { target: [0, 1.05, -0.2], yaw: 0, pitch: 2 * DEG, distance: 4.6, fov: 36, aperture: 0, focus: 4.6 },
    objects: [
      obj("floor", "Floor", { kind: "quad", size: [W * 2, D * 2] }, [0, 0, 0], material({ kind: "diffuse", color: c("#b9aa94") }), fixed),
      obj("ceiling", "Ceiling", { kind: "quad", size: [W * 2, D * 2] }, [0, H, 0], material({ kind: "diffuse", color: c("#e6e2da") }), { rotation: [0, 0, 180 * DEG], movable: false }),
      obj("back", "Back wall", { kind: "quad", size: [W * 2, H] }, [0, H / 2, -D], material({ kind: "diffuse", color: c("#e3ddd0") }), { rotation: [0, 90 * DEG, 0], movable: false }),
      obj("left", "Left wall", { kind: "quad", size: [H, D * 2] }, [-W, H / 2, 0], material({ kind: "diffuse", color: c("#b65b36") }), { rotation: [0, 0, -90 * DEG], movable: false }),
      obj("right", "Right wall", { kind: "quad", size: [H, D * 2] }, [W, H / 2, 0], material({ kind: "diffuse", color: c("#4f7a6a") }), { rotation: [0, 0, 90 * DEG], movable: false }),
      obj("lamp", "Ceiling panel", { kind: "quad", size: [0.9, 0.9] }, [0, H - 0.002, -0.4], material({ kind: "emissive", emission: c("#ffe2bf"), power: 15 }), { rotation: [0, 0, 180 * DEG] }),
      obj("tall", "Tall block", { kind: "box", size: [0.62, 1.3, 0.62] }, [-0.7, 0.65, -0.9], material({ kind: "diffuse", color: c("#e9e6df") }), { rotation: [-18 * DEG, 0, 0] }),
      obj("low", "Low block", { kind: "box", size: [0.6, 0.6, 0.6] }, [0.75, 0.3, -0.2], material({ kind: "plastic", color: c("#e3dccd"), roughness: 0.5 }), { rotation: [20 * DEG, 0, 0] }),
      obj("mirror", "Mirror ball", { kind: "sphere", radius: 0.32 }, [0.72, 0.92, -0.2], material({ kind: "metal", color: SILVER, roughness: 0 })),
      obj("gem", "Glass gem", { kind: "mesh", mesh: "gem", scale: 0.3 }, [-0.05, 0.34 * 0.3, 0.55], material({ kind: "glass", roughness: 0, ior: 1.6, absorb: c("#d8ecf7"), dispersion: 0.6 }), { rotation: [0, 0, 180 * DEG] }),
    ],
  };
}

function caustics(): Scene {
  return {
    id: "caustics",
    name: "Glass and caustics",
    blurb: "A glass knot, a sphere and a gem on white paper under one small lamp: the light they focus, and its colours.",
    exposure: 0.2,
    environment: { kind: "studio", strength: 0.08, rotation: 0 },
    camera: { target: [0.08, 0.2, 0.05], yaw: -14 * DEG, pitch: 34 * DEG, distance: 2.75, fov: 34, aperture: 0.012, focus: 2.7 },
    objects: [
      obj("paper", "Paper", { kind: "quad", size: [9, 9] }, [0, 0, 0], material({ kind: "diffuse", color: c("#ebe8e1") }), fixed),
      obj("backdrop", "Backdrop", { kind: "quad", size: [9, 4] }, [0, 2, -1.6], material({ kind: "diffuse", color: c("#d9d5cc") }), { rotation: [0, 90 * DEG, 0], movable: false }),
      obj("lamp", "Lamp", { kind: "sphere", radius: 0.32 }, [1.35, 1.65, -1.25], material({ kind: "emissive", emission: c("#fff1dc"), power: 30 })),
      obj("knot", "Glass knot", { kind: "mesh", mesh: "knot", scale: 0.17 }, [-0.4, 0.24, -0.15], material({ kind: "glass", roughness: 0, ior: 1.5, absorb: c("#9fcfe3"), dispersion: 0.3 }), { rotation: [20 * DEG, 0, 0] }),
      obj("lens", "Glass sphere", { kind: "sphere", radius: 0.24 }, [0.55, 0.24, 0.25], material({ kind: "glass", roughness: 0, ior: 1.52, absorb: c("#f6f1e4"), dispersion: 1 })),
      obj("gem", "Gem", { kind: "mesh", mesh: "gem", scale: 0.24 }, [0.0, 0.34 * 0.24, 0.6], material({ kind: "glass", roughness: 0, ior: 1.75, absorb: c("#f5c2cf"), dispersion: 1 }), { rotation: [0, 0, 180 * DEG] }),
      obj("frosted", "Frosted block", { kind: "box", size: [0.26, 0.42, 0.26] }, [0.78, 0.21, -0.45], material({ kind: "glass", roughness: 0.3, ior: 1.5, absorb: c("#eef3ff") }), { rotation: [35 * DEG, 0, 0] }),
    ],
  };
}

function night(): Scene {
  const lantern = (id: string, p: Vec3, hex: string, power: number, r = 0.11) =>
    obj(id, "Lantern", { kind: "sphere", radius: r }, p, material({ kind: "emissive", emission: c(hex), power }));
  return {
    id: "night",
    name: "Night, lit by its lamps",
    blurb: "A wet stone floor, a chrome knot and a glass sphere, three lanterns and two signs under a moon.",
    exposure: 0.6,
    environment: { kind: "night", strength: 1.6, rotation: 0 },
    camera: { target: [0.05, 0.45, -0.3], yaw: 18 * DEG, pitch: 7 * DEG, distance: 3.6, fov: 38, aperture: 0.02, focus: 3.4 },
    objects: [
      obj("floor", "Wet floor", { kind: "quad", size: [16, 16] }, [0, 0, 0], material({ kind: "plastic", color: c("#16181c"), roughness: 0.16, ior: 1.33 }), fixed),
      obj("wall", "Wall", { kind: "box", size: [14, 2.6, 0.3] }, [0, 1.3, -1.9], material({ kind: "diffuse", color: c("#3a3533") }), fixed),
      obj("sign", "Blue sign", { kind: "quad", size: [1.3, 0.26] }, [0.75, 1.62, -1.74], material({ kind: "emissive", emission: c("#46d0de"), power: 2.6 }), { rotation: [0, 90 * DEG, 0] }),
      obj("sign-2", "Red sign", { kind: "quad", size: [0.16, 0.9] }, [-1.45, 1.2, -1.74], material({ kind: "emissive", emission: c("#ff4a3a"), power: 2.2 }), { rotation: [0, 90 * DEG, 0] }),
      lantern("lantern-1", [-1.0, 0.62, -0.6], "#ff9a4a", 9),
      lantern("lantern-2", [0.2, 1.25, -0.9], "#ff8040", 8, 0.09),
      lantern("lantern-3", [1.3, 0.55, 0.3], "#ffc27a", 7),
      obj("knot", "Chrome knot", { kind: "mesh", mesh: "knot", scale: 0.16 }, [-0.3, 0.34, -0.45], material({ kind: "metal", color: ALUMINIUM, roughness: 0.12 }), { rotation: [0, 70 * DEG, 0] }),
      obj("orb", "Glass sphere", { kind: "sphere", radius: 0.24 }, [0.6, 0.24, 0.0], material({ kind: "glass", roughness: 0, ior: 1.5, absorb: c("#ffffff") })),
      obj("plinth", "Plinth", { kind: "box", size: [0.5, 0.16, 0.5] }, [-0.3, 0.08, -0.45], material({ kind: "diffuse", color: c("#5e5b57") }), { rotation: [12 * DEG, 0, 0] }),
    ],
  };
}

function furnace(): Scene {
  return {
    id: "furnace",
    name: "White furnace (a test)",
    blurb: "A white sphere against a white block under a uniform white sky: anything lossless vanishes into it.",
    exposure: -1,
    environment: { kind: "white", strength: 1, rotation: 0 },
    camera: { target: [0, 0, 0], yaw: 0, pitch: 0, distance: 2.4, fov: 40, aperture: 0, focus: 2.4 },
    objects: [
      obj("sphere", "Test sphere", { kind: "sphere", radius: 0.6 }, [0, 0, 0], material({ kind: "diffuse", color: [1, 1, 1] })),
      // Close to the sphere (not touching), so light bounces between them: the test covers more than one bounce.
      obj("block", "Test block", { kind: "box", size: [0.7, 0.7, 0.7] }, [0.95, -0.55, -0.55], material({ kind: "diffuse", color: [1, 1, 1] }), { rotation: [35 * DEG, 0, 0] }),
    ],
  };
}

export const SCENES: Scene[] = [stillLife(), room(), caustics(), night(), furnace()];

/** A fresh copy of a scene, to edit without touching the list. */
export function loadScene(id: string): Scene {
  const scene = SCENES.find((s) => s.id === id) ?? SCENES[0];
  return structuredClone(scene);
}

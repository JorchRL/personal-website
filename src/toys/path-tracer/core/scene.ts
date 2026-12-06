// The scene model: what a scene is before it reaches the GPU. Objects with a
// shape, a placement and a material of their own; an environment; a camera.
// Everything the visitor edits (a material's roughness, where a lamp stands)
// is a field here; flatten.ts turns it into world-space primitives.

import type { Vec3 } from "./vec";

export type MaterialKind = "diffuse" | "metal" | "plastic" | "glass" | "emissive";

export type Material = {
  kind: MaterialKind;
  /** Linear RGB. Diffuse albedo; a metal's reflectance at normal incidence; plastic's base; glass's tint is `absorb`. */
  color: Vec3;
  /** Perceptual roughness in [0, 1]; the microfacet α is its square. */
  roughness: number;
  /** Index of refraction of a dielectric (plastic's coat, glass). */
  ior: number;
  /** Glass only: the colour that survives one unit of travel inside (Beer–Lambert); [1,1,1] is clear. */
  absorb: Vec3;
  /** Glass only: Abbe-style dispersion strength; 0 is none. Used when spectral dispersion is on. */
  dispersion: number;
  /** Emitted radiance's colour (linear RGB) and its strength; only `emissive` emits. */
  emission: Vec3;
  power: number;
};

export type Shape =
  | { kind: "sphere"; radius: number }
  /** A box: its full size along local x, y, z. */
  | { kind: "box"; size: Vec3 }
  /** A rectangle in local xz-plane, facing local +y: width (x) and depth (z). Emits from its front only. */
  | { kind: "quad"; size: [number, number] }
  /** A triangle mesh from meshes.ts, by name, scaled uniformly. */
  | { kind: "mesh"; mesh: string; scale: number };

export type SceneObject = {
  id: string;
  name: string;
  shape: Shape;
  position: Vec3;
  /** Radians: yaw about y, pitch about the yawed x, roll about z (vec.ts basisFromEuler). */
  rotation: Vec3;
  material: Material;
  /** Can the visitor drag it? Walls and floors cannot. */
  movable: boolean;
};

export type Environment = {
  /** A named procedural sky from env.ts. */
  kind: "studio" | "dusk" | "night" | "overcast" | "white";
  /** Multiplies the whole map. */
  strength: number;
  /** Turns the map about y, radians. */
  rotation: number;
};

export type CameraSetup = {
  target: Vec3;
  /** Radians about y, measured from +z. */
  yaw: number;
  /** Radians above the horizon. */
  pitch: number;
  distance: number;
  /** Vertical field of view, degrees. */
  fov: number;
  /** Lens radius in scene units; 0 is a pinhole. */
  aperture: number;
  /** Distance to the plane in focus. */
  focus: number;
};

export type Scene = {
  id: string;
  name: string;
  /** One line under its name in the scene list. */
  blurb: string;
  objects: SceneObject[];
  environment: Environment;
  camera: CameraSetup;
  /** Exposure in stops the scene looks right at. */
  exposure: number;
};

export const MATERIAL_KINDS: { kind: MaterialKind; label: string }[] = [
  { kind: "diffuse", label: "Lambert" },
  { kind: "plastic", label: "Coated" },
  { kind: "metal", label: "GGX metal" },
  { kind: "glass", label: "Glass" },
  { kind: "emissive", label: "Emissive" },
];

/** A material with defaults for every field, so scenes name only what matters. */
export function material(m: Partial<Material> & { kind: MaterialKind }): Material {
  return {
    color: [0.8, 0.8, 0.8],
    roughness: 0.5,
    ior: 1.5,
    absorb: [1, 1, 1],
    dispersion: 0,
    emission: [1, 1, 1],
    power: 0,
    ...m,
  };
}

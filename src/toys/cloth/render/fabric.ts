// What the bodies are made of, for the renderer. The cloth is three.js's
// physically based material with its sheen lobe on (Charlie sheen: the soft
// rim light that fibres standing off a surface catch), drawn on both sides
// with the back a little darker, and four textures generated here, one tile
// of a plain weave each: a normal map (threads going over and under), a
// shading map (the gaps between threads darker), and an anisotropy map (the
// highlight stretched along whichever thread is on top). Soft bodies are glossy.

import * as THREE from "three";
import type { Look } from "../sim/scenes";

/** Threads across one tile of the weave texture. */
const THREADS = 8;
const SIZE = 128;
/** The weave's pitch, m per thread: coarser than real linen, so it reads at this distance. */
export const THREAD_PITCH = 0.0026;

type Weave = { normal: THREE.DataTexture; shade: THREE.DataTexture; aniso: THREE.DataTexture };

/** A deterministic hash in [0, 1). */
function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** One tile of plain weave: heights, then normals, shading and thread direction from them. */
function makeWeave(): Weave {
  const h = new Float32Array(SIZE * SIZE);
  const top = new Uint8Array(SIZE * SIZE); // 1 where the warp (running along v) is on top
  const tone = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = (x + 0.5) / SIZE;
      const v = (y + 0.5) / SIZE;
      const i = Math.floor(u * THREADS);
      const j = Math.floor(v * THREADS);
      const fu = u * THREADS - i;
      const fv = v * THREADS - j;
      // Each thread's round cross-section, and how it rises and dips over the crossing threads.
      const warpSection = Math.sqrt(Math.max(0, 1 - ((fu - 0.5) / 0.46) ** 2));
      const weftSection = Math.sqrt(Math.max(0, 1 - ((fv - 0.5) / 0.46) ** 2));
      const warpRise = 0.5 + 0.5 * Math.sin(Math.PI * (v * THREADS + i));
      const weftRise = 0.5 - 0.5 * Math.sin(Math.PI * (u * THREADS + j));
      // Fibres: fine ridges along each thread, a little twist.
      const warpFibre = 0.04 * Math.sin(2 * Math.PI * (fu * 5 + fv * 1.5));
      const weftFibre = 0.04 * Math.sin(2 * Math.PI * (fv * 5 + fu * 1.5));
      const hw = warpSection * (0.35 + 0.65 * warpRise) + warpFibre * warpSection;
      const hf = weftSection * (0.35 + 0.65 * weftRise) + weftFibre * weftSection;
      const k = y * SIZE + x;
      h[k] = Math.max(hw, hf);
      top[k] = hw >= hf ? 1 : 0;
      // Each thread a slightly different shade (slubs and dye), the gaps dark.
      const shade = top[k] ? 0.97 + 0.03 * hash(i + 17) : 0.97 + 0.03 * hash(j + 53);
      tone[k] = shade * (0.78 + 0.22 * Math.min(1, h[k] * 1.25));
    }
  }
  const at = (x: number, y: number) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const shade = new Uint8Array(SIZE * SIZE * 4);
  const aniso = new Uint8Array(SIZE * SIZE * 4);
  const bump = 1.6;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const k = y * SIZE + x;
      const dx = (at(x + 1, y) - at(x - 1, y)) * bump;
      const dy = (at(x, y + 1) - at(x, y - 1)) * bump;
      const l = Math.hypot(dx, dy, 1);
      normal.set([((-dx / l) * 0.5 + 0.5) * 255, ((-dy / l) * 0.5 + 0.5) * 255, ((1 / l) * 0.5 + 0.5) * 255, 255], k * 4);
      const t = Math.round(tone[k] * 255);
      shade.set([t, t, t, 255], k * 4);
      // Direction (rg, from −1..1) and strength (b): along v for the warp, along u for the weft.
      const along = top[k] ? [0.5, 1] : [1, 0.5];
      aniso.set([along[0] * 255, along[1] * 255, 0.55 * 255 * Math.min(1, h[k] * 1.4), 255], k * 4);
    }
  }
  const texture = (data: Uint8Array, colour: boolean) => {
    const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.repeat.set(1 / (THREADS * THREAD_PITCH), 1 / (THREADS * THREAD_PITCH));
    tex.needsUpdate = true;
    return tex;
  };
  return { normal: texture(normal, false), shade: texture(shade, true), aniso: texture(aniso, false) };
}

type ClothLook = { colour: string; sheen: string; back: number; roughness: number };

const CLOTH: Partial<Record<Look, ClothLook>> = {
  linen: { colour: "#cfc6b3", sheen: "#fff6e6", back: 0.84, roughness: 0.86 },
  indigo: { colour: "#2b3a55", sheen: "#9fb3d6", back: 0.8, roughness: 0.82 },
  signal: { colour: "#ff4a17", sheen: "#ffc2a8", back: 0.78, roughness: 0.8 },
  muslin: { colour: "#f3f0e8", sheen: "#ffffff", back: 0.9, roughness: 0.9 },
};

export type Materials = {
  /** The material for each look. */
  get(look: Look): THREE.Material;
  /** The flat material the strain view draws the cloth with. */
  plain: THREE.Material;
  setAnisotropy(max: number): void;
  dispose(): void;
};

export function createMaterials(): Materials {
  const weave = makeWeave();
  const made = new Map<Look, THREE.Material>();
  const plain = new THREE.MeshLambertMaterial({
    color: "#f4f6f7",
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  const cloth = (look: ClothLook) => {
    const m = new THREE.MeshPhysicalMaterial({
      color: look.colour,
      map: weave.shade,
      normalMap: weave.normal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: look.roughness,
      metalness: 0,
      sheen: 1,
      sheenRoughness: 0.42,
      sheenColor: new THREE.Color(look.sheen),
      anisotropy: 0.5,
      anisotropyMap: weave.aniso,
      specularIntensity: 0.35,
      side: THREE.DoubleSide,
    });
    // The back of the cloth a shade darker: light reaching it has passed the front.
    m.onBeforeCompile = (shader) => {
      shader.uniforms.backTint = { value: look.back };
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float backTint;")
        .replace("#include <map_fragment>", "#include <map_fragment>\n\tif (!gl_FrontFacing) diffuseColor.rgb *= backTint;");
    };
    m.customProgramCacheKey = () => `cloth-back-${look.back}`;
    return m;
  };

  const soft = (look: Look) =>
    look === "jelly"
      ? new THREE.MeshPhysicalMaterial({
          color: "#ff4f1a",
          roughness: 0.32,
          clearcoat: 1,
          clearcoatRoughness: 0.12,
          sheen: 0.6,
          sheenColor: new THREE.Color("#ffb08a"),
          sheenRoughness: 0.3,
          emissive: new THREE.Color("#6b1300"),
          emissiveIntensity: 0.35,
        })
      : new THREE.MeshPhysicalMaterial({
          color: "#26344a",
          roughness: 0.38,
          clearcoat: 0.8,
          clearcoatRoughness: 0.2,
        });

  return {
    get(look) {
      let m = made.get(look);
      if (!m) {
        const c = CLOTH[look];
        m = c ? cloth(c) : soft(look);
        made.set(look, m);
      }
      return m;
    },
    plain,
    setAnisotropy(max) {
      for (const t of [weave.normal, weave.shade, weave.aniso]) t.anisotropy = max;
    },
    dispose() {
      made.forEach((m) => m.dispose());
      plain.dispose();
      weave.normal.dispose();
      weave.shade.dispose();
      weave.aniso.dispose();
    },
  };
}

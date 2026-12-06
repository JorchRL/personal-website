// The terrain mesh: one small grid patch, drawn once per selected LOD node
// with instancing (two draws: whole nodes, and the quarter nodes a parent
// draws where a child is out of range). The vertex shader places the patch,
// reads the heightfield, morphs toward the next coarser grid (core/lod.ts),
// and adds the fine detail noise near the camera. The fragment shader picks
// the ground's material from slope, height and biome, lights it with the
// baked sun shadow and occlusion, and adds the air in front of it.

import * as THREE from "three";
import { Lod, type Patch } from "../core/lod";
import { HEIGHT_GLSL, NOISE_GLSL, SKY_GLSL, TONE_GLSL } from "./glsl";

const MAX_PATCHES = 4096;

const VERTEX = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;          // (i, 0, j): the vertex's place on the patch grid
in vec4 aPatch;            // corner x, corner z, vertex spacing, LOD level
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform float uMorphStart[LEVELS];
uniform float uMorphEnd[LEVELS];
uniform float uDetail;
uniform float uUsePre;
uniform highp sampler2D uHeightPre;
uniform float uClipY;      // the reflection pass draws only what is above the water
${HEIGHT_GLSL}
${NOISE_GLSL}
out vec3 vWorld;
out vec2 vGrid;
out float vLevel;
out float vMorph;
out float vClip;

float ground(vec2 p) {
  return uUsePre > 0.5 ? heightAt(uHeightPre, p) : heightAt(uHeight, p);
}

void main() {
  vec2 p = aPatch.xy + position.xz * aPatch.z;
  int level = int(aPatch.w + 0.5);
  // Morph: by the end of this level's range, odd vertices sit on their even
  // neighbours, which is the next level's grid (core/lod.ts, Lod.vertex).
  float d0 = distance(vec3(p.x, ground(p), p.y), cameraPosition);
  float k = clamp((d0 - uMorphStart[level]) / (uMorphEnd[level] - uMorphStart[level]), 0.0, 1.0);
  p -= mod(position.xz, 2.0) * aPatch.z * k;
  float h = ground(p);
  if (uDetail > 0.5) {
    // Fade the detail out with distance (a function of position only, so
    // neighbouring patches agree), and off the map's edge.
    float d = distance(vec3(p.x, h, p.y), cameraPosition);
    float inside = step(0.0, p.x) * step(0.0, p.y) * step(p.x, EXTENT) * step(p.y, EXTENT);
    h += detailAt(p) * (1.0 - smoothstep(300.0, 650.0, d)) * inside;
  }
  vWorld = vec3(p.x, h, p.y);
  vGrid = position.xz;
  vLevel = aPatch.w;
  vMorph = k;
  vClip = h - uClipY;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform vec3 cameraPosition;
uniform sampler2D uNormalAO;     // baked: normal xyz, ambient occlusion
uniform sampler2D uNormalAOPre;
uniform sampler2D uShadow;       // baked: sun visibility
uniform sampler2D uShadowPre;
uniform sampler2D uBiome;        // rgb biome colour (sRGB), a snow cover
uniform sampler2D uSurface;      // r river, g lake, b grass density
uniform sampler2D uMap;          // the map drape
uniform float uStage;            // 0–6: how far the pipeline has run
uniform float uUsePre;
uniform float uShadowOn;
uniform float uAOOn;
uniform float uDrape;
uniform float uWire;
uniform float uContours;
uniform float uDetail;
uniform float uTime;
${HEIGHT_GLSL}
${NOISE_GLSL}
${SKY_GLSL}
${TONE_GLSL}
in vec3 vWorld;
in vec2 vGrid;
in float vLevel;
in float vMorph;
in float vClip;
out vec4 fragColor;

const vec3 CLAY = vec3(0.30, 0.27, 0.23);
const vec3 SAND = vec3(0.50, 0.43, 0.31);
const vec3 SEABED = vec3(0.24, 0.22, 0.17);
const vec3 SNOW = vec3(0.86, 0.89, 0.93);

vec3 levelColor(float l) {
  // Display colours: the levels alternate ink and the site's orange, paler as they go out.
  vec3 a = vec3(0.043, 0.047, 0.055);
  vec3 b = vec3(1.0, 0.247, 0.059);
  return mix(mod(l, 2.0) < 0.5 ? a : b, vec3(0.93, 0.945, 0.95), clamp((l - 1.0) / 10.0, 0.0, 0.55));
}

void main() {
  if (vClip < 0.0) discard;
  vec2 uv = vWorld.xz / EXTENT;
  vec4 nao = uUsePre > 0.5 ? texture(uNormalAOPre, uv) : texture(uNormalAO, uv);
  vec3 n = normalize(nao.xyz);
  float dist = distance(vWorld, cameraPosition);
  // The detail noise's own slope, by finite differences, where it is shown.
  float near = uDetail * (1.0 - smoothstep(300.0, 650.0, dist));
  if (near > 0.0) {
    float e = 0.6;
    float h0 = detailAt(vWorld.xz);
    float hx = detailAt(vWorld.xz + vec2(e, 0.0));
    float hz = detailAt(vWorld.xz + vec2(0.0, e));
    vec3 dn = vec3(-(hx - h0) / e, 0.0, -(hz - h0) / e) * near;
    n = normalize(n + dn * n.y);
  }
  float sun = uShadowOn > 0.5 ? (uUsePre > 0.5 ? texture(uShadowPre, uv).r : texture(uShadow, uv).r) : 1.0;
  float ao = uAOOn > 0.5 ? nao.w : 1.0;
  // Rock faces get a bump of 3D noise, so a cliff reads as broken rock, not a smooth sheet.
  float steep = 1.0 - smoothstep(0.6, 0.85, n.y);
  if (steep > 0.0 && dist < 3000.0) {
    vec3 q = vWorld * vec3(0.05, 0.11, 0.05);
    float b0 = vnoise3(q);
    vec3 g = vec3(vnoise3(q + vec3(0.25, 0.0, 0.0)), vnoise3(q + vec3(0.0, 0.25, 0.0)), vnoise3(q + vec3(0.0, 0.0, 0.25))) - b0;
    n = normalize(n - g * 0.8 * steep * (1.0 - smoothstep(1500.0, 3000.0, dist)));
  }
  float h = vWorld.y;
  float slopeRock = 1.0 - smoothstep(0.5, 0.74, n.y + 0.05 * (vnoise3(vWorld * 0.02) - 0.5));

  // ---- the ground's colour ----
  float mottle = vnoise3(vWorld * 0.035) * 0.6 + vnoise3(vWorld * 0.21) * 0.4;
  vec3 albedo;
  if (uStage < 5.0) {
    albedo = CLAY * (0.85 + 0.3 * mottle);
  } else {
    vec4 bio = texture(uBiome, uv);
    albedo = fromSRGB(bio.rgb) * (0.8 + 0.4 * mottle);
    float snow = bio.a * smoothstep(0.55, 0.78, n.y);
    albedo = mix(albedo, SNOW, snow);
  }
  // Rock: banded with height (strata), broken up by noise.
  float strata = vnoise3(vec3(vWorld.x * 0.004, vWorld.y * 0.09, vWorld.z * 0.004));
  vec3 rock = mix(vec3(0.11, 0.105, 0.1), vec3(0.24, 0.22, 0.2), strata * 0.35 + mottle * 0.65);
  albedo = mix(albedo, rock, slopeRock);
  if (uStage >= 1.0) {
    // Sand along the shore, the sea floor below it.
    float shore = 1.0 - smoothstep(1.5, 5.0 + 3.0 * mottle, h);
    albedo = mix(albedo, SAND * (0.85 + 0.3 * mottle), shore * (1.0 - slopeRock));
    albedo = mix(albedo, SEABED * (0.8 + 0.4 * mottle), 1.0 - smoothstep(-6.0, 0.0, h));
  }
  float wet = 0.0;
  vec4 surf = texture(uSurface, uv);
  if (uStage >= 2.0) {
    // Erosion shows in the ground: cut channels bare toward rock, laid-down
    // sediment paler and finer.
    float net = surf.a * 2.0 - 1.0;
    float cut = smoothstep(0.3, 0.85, -net) * (1.0 - smoothstep(-2.0, 2.0, -h));
    albedo = mix(albedo, rock * 0.9, cut * 0.6);
    albedo = mix(albedo, albedo * vec3(1.12, 1.08, 0.92), smoothstep(0.1, 0.6, net));
  }
  if (uStage >= 4.0) {
    float river = smoothstep(0.42, 0.62, surf.r);
    wet = max(river, smoothstep(0.2, 0.42, surf.r) * 0.5);
    albedo = mix(albedo, albedo * 0.55, wet);
    albedo = mix(albedo, vec3(0.012, 0.03, 0.04), river);
  }
  if (uDrape > 0.5) {
    albedo = fromSRGB(texture(uMap, uv).rgb) * 0.75;
    slopeRock = 0.0;
  }

  // ---- light ----
  vec3 L = uSunDir;
  vec3 sunCol = sunLight();
  float diff = max(dot(n, L), 0.0);
  vec3 skyUp = skyColor(vec3(0.0, 1.0, 0.0));
  vec3 skyHz = skyColor(normalize(vec3(L.x, 0.1, L.z)));
  // Lambert: radiance = albedo / π × irradiance. The sky's irradiance on a
  // surface is about π × its radiance, so the sky term needs no π.
  vec3 ambient = mix(skyHz, skyUp, n.y * 0.5 + 0.5) * ao;
  vec3 bounce = albedo * sunCol * 0.02 * clamp(-n.y * 0.5 + 0.5, 0.0, 1.0) * ao;
  vec3 col = albedo * (sunCol * diff * sun / 3.14159 + ambient) + bounce;
  if (wet > 0.0) {
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 r = reflect(-v, vec3(0.0, 1.0, 0.0));
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(v, vec3(0.0, 1.0, 0.0)), 0.0), 5.0);
    float spec = pow(max(dot(r, L), 0.0), 120.0) * sun;
    col = mix(col, skyColor(r) * 0.6 + sunCol * spec * 2.0, fres * wet * 0.7);
  }

  // ---- what the map table prints on it ----
  if (uContours > 0.5) {
    float fw = fwidth(h);
    float minor = abs(fract(h / 20.0 + 0.5) - 0.5) * 20.0 / max(fw, 1e-3);
    float major = abs(fract(h / 100.0 + 0.5) - 0.5) * 100.0 / max(fw, 1e-3);
    float line = max((1.0 - smoothstep(0.4, 1.2, minor)) * 0.45, 1.0 - smoothstep(0.7, 1.6, major));
    line *= step(0.0, h) * (1.0 - smoothstep(4000.0, 9000.0, dist));
    col = mix(col, vec3(0.01, 0.012, 0.015), line * 0.8);
  }
  vec3 d = normalize(vWorld - cameraPosition);
  col = aerial(col, d, dist, cameraPosition.y, vWorld.y);
  vec3 outColor = display(col);
  if (uWire > 0.5 && uRawOut < 0.5) {
    // The patch grid, printed over the image: ink and orange by LOD level.
    vec2 g = abs(fract(vGrid + 0.5) - 0.5) / max(fwidth(vGrid), vec2(1e-4));
    float diag = abs(fract(vGrid.x - vGrid.y + 0.5) - 0.5) / max(fwidth(vGrid.x - vGrid.y), 1e-4);
    float line = 1.0 - smoothstep(0.4, 1.3, min(min(g.x, g.y), diag));
    outColor = mix(outColor, levelColor(vLevel), line * 0.9);
  }
  fragColor = vec4(outColor, 1.0);
}
`;

export type TerrainTextures = {
  height: THREE.Texture;
  heightPre: THREE.Texture;
  normalAO: THREE.Texture;
  normalAOPre: THREE.Texture;
  shadow: THREE.Texture;
  shadowPre: THREE.Texture;
  biome: THREE.Texture;
  surface: THREE.Texture;
  map: THREE.Texture;
};

/** Uniforms every scene material shares (one object, so a change reaches them all). */
export type SharedUniforms = {
  uSunDir: { value: THREE.Vector3 };
  uHaze: { value: number };
  uAerial: { value: number };
  uExposure: { value: number };
  uHeightScale: { value: number };
  uTime: { value: number };
  uClipY: { value: number };
  uRawOut: { value: number };
};

function patchGeometry(quads: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const positions: number[] = [];
  for (let j = 0; j <= quads; j++) for (let i = 0; i <= quads; i++) positions.push(i, 0, j);
  const index: number[] = [];
  const row = quads + 1;
  for (let j = 0; j < quads; j++) {
    for (let i = 0; i < quads; i++) {
      const a = j * row + i;
      // Alternate the diagonal so the grid has no directional grain.
      if ((i + j) % 2 === 0) index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      else index.push(a, a + row, a + row + 1, a, a + row + 1, a + 1);
    }
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  const patches = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PATCHES * 4), 4);
  patches.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("aPatch", patches);
  g.instanceCount = 0;
  return g;
}

export class TerrainMesh {
  readonly group = new THREE.Group();
  readonly material: THREE.RawShaderMaterial;
  private full: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private half: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  patches: Patch[] = [];
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(
    readonly lod: Lod,
    shared: SharedUniforms,
    tex: TerrainTextures,
  ) {
    const levels = lod.cfg.levels;
    this.uniforms = {
      ...shared,
      uMorphStart: { value: lod.morphStarts },
      uMorphEnd: { value: lod.morphEnds.map((v) => (Number.isFinite(v) ? v : 1e9)) },
      uHeight: { value: tex.height },
      uHeightPre: { value: tex.heightPre },
      uNormalAO: { value: tex.normalAO },
      uNormalAOPre: { value: tex.normalAOPre },
      uShadow: { value: tex.shadow },
      uShadowPre: { value: tex.shadowPre },
      uBiome: { value: tex.biome },
      uSurface: { value: tex.surface },
      uMap: { value: tex.map },
      uStage: { value: 6 },
      uUsePre: { value: 0 },
      uShadowOn: { value: 1 },
      uAOOn: { value: 1 },
      uDrape: { value: 0 },
      uWire: { value: 0 },
      uContours: { value: 0 },
      uDetail: { value: 1 },
    };
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERTEX.replaceAll("LEVELS", String(levels)),
      fragmentShader: FRAGMENT,
      uniforms: this.uniforms,
    });
    this.full = new THREE.Mesh(patchGeometry(lod.cfg.grid), this.material);
    this.half = new THREE.Mesh(patchGeometry(lod.cfg.grid / 2), this.material);
    for (const m of [this.full, this.half]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
  }

  /** Selects this frame's patches and writes them into the two instance buffers. */
  update(camera: THREE.PerspectiveCamera, bounds: (x: number, z: number, s: number) => [number, number], frustum: THREE.Frustum) {
    const box = new THREE.Box3();
    const p = camera.position;
    this.patches = this.lod.select(p.x, p.y, p.z, bounds, (x, z, size, min, max) => {
      box.min.set(x, min, z);
      box.max.set(x + size, max, z + size);
      return frustum.intersectsBox(box);
    });
    const fullAttr = this.full.geometry.getAttribute("aPatch") as THREE.InstancedBufferAttribute;
    const halfAttr = this.half.geometry.getAttribute("aPatch") as THREE.InstancedBufferAttribute;
    const fa = fullAttr.array as Float32Array;
    const ha = halfAttr.array as Float32Array;
    let nf = 0;
    let nh = 0;
    for (const patch of this.patches) {
      const isFull = Math.abs(patch.size - this.lod.nodeSize(patch.level)) < 1e-3;
      const arr = isFull ? fa : ha;
      const k = isFull ? nf++ : nh++;
      if (k >= MAX_PATCHES) continue;
      arr[4 * k] = patch.x;
      arr[4 * k + 1] = patch.z;
      arr[4 * k + 2] = this.lod.spacing(patch.level);
      arr[4 * k + 3] = patch.level;
    }
    this.full.geometry.instanceCount = Math.min(nf, MAX_PATCHES);
    this.half.geometry.instanceCount = Math.min(nh, MAX_PATCHES);
    fullAttr.clearUpdateRanges();
    fullAttr.addUpdateRange(0, Math.max(1, nf) * 4);
    fullAttr.needsUpdate = true;
    halfAttr.clearUpdateRanges();
    halfAttr.addUpdateRange(0, Math.max(1, nh) * 4);
    halfAttr.needsUpdate = true;
  }

  /** Triangles drawn this frame. */
  get triangles(): number {
    const g = this.lod.cfg.grid;
    return this.full.geometry.instanceCount * g * g * 2 + this.half.geometry.instanceCount * (g / 2) * (g / 2) * 2;
  }

  dispose() {
    this.full.geometry.dispose();
    this.half.geometry.dispose();
    this.material.dispose();
  }
}

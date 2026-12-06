// Drawing what stage 7 scattered, with instancing: one draw per kind.
//
// Trees, bushes and rocks: their instances are sorted into 16 × 16 tiles
// once; each time the camera has moved or turned enough, the tiles inside
// the view and within the draw distance are copied into the instance buffer
// (whole tiles, so it is a few array copies) and only those are drawn. Each
// instance is (x, z, scale, rotation); the vertex shader reads the ground's
// height there, so they stand on the ground even while it changes.
//
// Grass: one Poisson patch of tufts that tiles, repeated over the tiles
// around the camera. The tile comes from the instance number; each tuft reads
// the grass-density map and is dropped (collapsed to nothing) where a hash of
// it is above the density, and shrinks away toward the edge of the area.

import * as THREE from "three";
import { CELL } from "../core/field";
import { GRASS_TILE, KINDS, type Kind, type ScatterResult } from "../core/scatter";
import { HEIGHT_GLSL, NOISE_GLSL, SKY_GLSL, TONE_GLSL } from "./glsl";
import { broadleaf, bush, conifer, grassTuft, rock } from "./models";
import type { SharedUniforms } from "./terrain";

const TILES = 16;

const COMMON_VERTEX = /* glsl */ `
uniform sampler2D uShadow;
uniform sampler2D uNormalAO;
uniform float uDetail;
uniform float uGrow;        // 0–1: instances grow in when the stage first shows
uniform float uDistance;    // the draw distance, metres
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out float vSun;
out float vAO;
out float vClip;
uniform float uClipY;

vec3 place(vec3 local, vec3 n, vec4 inst, vec3 tint, float sway) {
  float c = cos(inst.w);
  float s = sin(inst.w);
  vec2 xz = inst.xy;
  float ground = heightAt(uHeight, xz);
  float camDist = distance(vec3(xz.x, ground, xz.y), cameraPosition);
  if (uDetail > 0.5) ground += detailAt(xz) * (1.0 - smoothstep(300.0, 650.0, camDist));
  // Shrink away near the draw distance, and grow in when the stage appears.
  float scale = inst.z * uGrow * (1.0 - smoothstep(uDistance * 0.8, uDistance, camDist));
  vec3 p = local * scale;
  p.x += sway * p.y * p.y * 0.002 * sin(uTime * 1.3 + xz.x * 0.05 + xz.y * 0.07);
  vec3 w = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z) + vec3(xz.x, ground - 0.3 * scale, xz.y);
  vNormal = vec3(c * n.x - s * n.z, n.y, s * n.x + c * n.z);
  vec2 uv = xz / EXTENT;
  vSun = texture(uShadow, uv).r;
  vAO = texture(uNormalAO, uv).a;
  vColor = tint;
  vWorld = w;
  vClip = w.y - uClipY;
  return w;
}
`;

const TREE_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;
in vec3 normal;
in vec3 color;
in vec4 aInst;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform float uTime;
uniform float uSway;
${HEIGHT_GLSL}
${NOISE_GLSL}
${COMMON_VERTEX}
void main() {
  float h = fract(sin(aInst.x * 0.137 + aInst.y * 0.731) * 4375.85);
  vec3 tint = color * (0.75 + 0.5 * h) * vec3(1.0 + 0.15 * (h - 0.5), 1.0, 1.0 - 0.2 * (h - 0.5));
  vec3 w = place(position, normal, aInst, tint, uSway);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const GRASS_VERTEX = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;
in vec3 normal;
in vec3 color;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform float uTime;
uniform sampler2D uBlades;    // the patch's tufts: x, z, scale, rotation
uniform int uBladeCount;
uniform int uTilesSide;
uniform vec2 uTileOrigin;     // the first tile's corner, metres
uniform sampler2D uSurface;   // b: grass density
${HEIGHT_GLSL}
${NOISE_GLSL}
${COMMON_VERTEX}
void main() {
  int tile = gl_InstanceID / uBladeCount;
  int blade = gl_InstanceID - tile * uBladeCount;
  vec4 inst = texelFetch(uBlades, ivec2(blade % 64, blade / 64), 0);
  vec2 corner = uTileOrigin + vec2(float(tile % uTilesSide), float(tile / uTilesSide)) * ${GRASS_TILE.toFixed(1)};
  inst.xy += corner;
  float density = texture(uSurface, inst.xy / EXTENT).b;
  float keep = step(fract(sin(float(blade) * 12.9898 + float(tile) * 78.233) * 43758.5453), density);
  inst.z *= keep;
  vec3 w = place(position, normal, inst, color * (0.8 + 0.4 * density), 120.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform vec3 cameraPosition;
uniform float uShadowOn;
uniform float uAOOn;
uniform float uTime;
${SKY_GLSL}
${TONE_GLSL}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in float vSun;
in float vAO;
in float vClip;
out vec4 fragColor;
void main() {
  if (vClip < 0.0) discard;
  vec3 n = normalize(vNormal);
  vec3 sunCol = sunLight();
  // Wrapped diffuse: leaves let some light through.
  float diff = clamp((dot(n, uSunDir) + 0.35) / 1.35, 0.0, 1.0);
  float sun = uShadowOn > 0.5 ? vSun : 1.0;
  float ao = uAOOn > 0.5 ? vAO : 1.0;
  vec3 ambient = mix(skyColor(normalize(vec3(uSunDir.x, 0.1, uSunDir.z))), skyColor(vec3(0.0, 1.0, 0.0)), n.y * 0.5 + 0.5) * ao;
  vec3 col = vColor * (sunCol * diff * sun / 3.14159 + ambient);
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  col = aerial(col, -toEye / dist, dist, cameraPosition.y, vWorld.y);
  fragColor = vec4(display(col), 1.0);
}
`;

type KindMesh = {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  attr: THREE.InstancedBufferAttribute;
  /** Instances sorted by tile, and where each tile's run starts (TILES² + 1 offsets). */
  sorted: Float32Array;
  offsets: Int32Array;
  /** Each tile's height range, for the frustum test. */
  heights: Float32Array;
};

const SWAY: Record<Kind, number> = { conifer: 1, broadleaf: 1.4, bush: 3, rock: 0 };
const TALL: Record<Kind, number> = { conifer: 20, broadleaf: 15, bush: 3, rock: 3 };

export class Scatter {
  readonly group = new THREE.Group();
  private kinds = new Map<Kind, KindMesh>();
  private grass: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial> | null = null;
  private bladeTexture: THREE.DataTexture | null = null;
  private bladeCount = 0;
  private geometries: Record<Kind, THREE.BufferGeometry>;
  private grassGeometry: THREE.BufferGeometry;
  private materials: THREE.RawShaderMaterial[] = [];
  readonly uniforms: Record<string, THREE.IUniform>;
  private lastKey = "";
  /** Instances drawn last frame, per kind. */
  drawn: Record<Kind | "grass", number> = { conifer: 0, broadleaf: 0, bush: 0, rock: 0, grass: 0 };
  grassTiles = 5;

  constructor(
    shared: SharedUniforms,
    tex: { height: THREE.Texture; shadow: THREE.Texture; normalAO: THREE.Texture; surface: THREE.Texture },
  ) {
    this.uniforms = {
      ...shared,
      uHeight: tex.height ? { value: tex.height } : { value: null },
      uShadow: { value: tex.shadow },
      uNormalAO: { value: tex.normalAO },
      uSurface: { value: tex.surface },
      uDetail: { value: 1 },
      uGrow: { value: 1 },
      uDistance: { value: 3000 },
      uShadowOn: { value: 1 },
      uAOOn: { value: 1 },
      uSway: { value: 1 },
    };
    this.geometries = { conifer: conifer(), broadleaf: broadleaf(), bush: bush(), rock: rock() };
    this.grassGeometry = grassTuft();
  }

  private material(vertex: string, extra: Record<string, THREE.IUniform> = {}) {
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: vertex,
      fragmentShader: FRAGMENT,
      uniforms: { ...this.uniforms, ...extra },
      side: THREE.DoubleSide,
    });
    this.materials.push(m);
    return m;
  }

  /** Takes a new scatter result (or none) and the heightfield, for the tiles' height ranges. */
  set(result: ScatterResult | null, height: Float32Array, n: number) {
    this.clear();
    if (!result) return;
    const world = n * CELL;
    const tileSize = world / TILES;
    for (const kind of KINDS) {
      const data = result[kind];
      const count = data.length / 4;
      const tileOf = (k: number) =>
        Math.min(TILES - 1, Math.floor(data[4 * k + 1] / tileSize)) * TILES + Math.min(TILES - 1, Math.floor(data[4 * k] / tileSize));
      const counts = new Int32Array(TILES * TILES + 1);
      for (let k = 0; k < count; k++) counts[tileOf(k) + 1]++;
      for (let t = 0; t < TILES * TILES; t++) counts[t + 1] += counts[t];
      const offsets = Int32Array.from(counts);
      const cursor = Int32Array.from(counts);
      const sorted = new Float32Array(data.length);
      for (let k = 0; k < count; k++) {
        const t = tileOf(k);
        sorted.set(data.subarray(4 * k, 4 * k + 4), 4 * cursor[t]++);
      }
      const heights = new Float32Array(TILES * TILES * 2);
      for (let t = 0; t < TILES * TILES; t++) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let k = offsets[t]; k < offsets[t + 1]; k++) {
          const cx = Math.min(n - 1, Math.round(sorted[4 * k] / CELL));
          const cz = Math.min(n - 1, Math.round(sorted[4 * k + 1] / CELL));
          const h = height[cz * n + cx];
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
        heights[2 * t] = lo - 5;
        heights[2 * t + 1] = hi + TALL[kind] * 1.6;
      }
      const g = new THREE.InstancedBufferGeometry();
      const src = this.geometries[kind];
      for (const name of ["position", "normal", "color"]) g.setAttribute(name, src.getAttribute(name));
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(4, data.length)), 4);
      attr.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("aInst", attr);
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, this.material(TREE_VERTEX, { uSway: { value: SWAY[kind] } }));
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.kinds.set(kind, { mesh, attr, sorted, offsets, heights });
    }
    // The grass patch, as a float texture 64 wide.
    this.bladeCount = result.grass.length / 4;
    const rows = Math.ceil(this.bladeCount / 64);
    const data = new Float32Array(64 * rows * 4);
    data.set(result.grass);
    this.bladeTexture = new THREE.DataTexture(data, 64, rows, THREE.RGBAFormat, THREE.FloatType);
    this.bladeTexture.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry();
    for (const name of ["position", "normal", "color"]) g.setAttribute(name, this.grassGeometry.getAttribute(name));
    g.instanceCount = 0;
    this.grass = new THREE.Mesh(
      g,
      this.material(GRASS_VERTEX, {
        uBlades: { value: this.bladeTexture },
        uBladeCount: { value: this.bladeCount },
        uTilesSide: { value: this.grassTiles },
        uTileOrigin: { value: new THREE.Vector2() },
        uDistance: { value: GRASS_TILE * 2.2 },
      }),
    );
    this.grass.frustumCulled = false;
    this.group.add(this.grass);
    this.lastKey = "";
  }

  /** Picks the visible tiles and fills the instance buffers. */
  update(camera: THREE.PerspectiveCamera, frustum: THREE.Frustum, distance: number, worldSize: number) {
    this.uniforms.uDistance.value = distance;
    const p = camera.position;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const key = `${Math.round(p.x / 25)},${Math.round(p.y / 25)},${Math.round(p.z / 25)},${dir.x.toFixed(2)},${dir.y.toFixed(2)},${dir.z.toFixed(2)},${distance}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      const tileSize = worldSize / TILES;
      const box = new THREE.Box3();
      for (const [kind, k] of this.kinds) {
        const out = k.attr.array as Float32Array;
        let n = 0;
        for (let t = 0; t < TILES * TILES; t++) {
          const start = k.offsets[t];
          const end = k.offsets[t + 1];
          if (end === start) continue;
          const tx = (t % TILES) * tileSize;
          const tz = Math.floor(t / TILES) * tileSize;
          box.min.set(tx - 10, k.heights[2 * t], tz - 10);
          box.max.set(tx + tileSize + 10, k.heights[2 * t + 1], tz + tileSize + 10);
          if (box.distanceToPoint(p) > distance || !frustum.intersectsBox(box)) continue;
          out.set(k.sorted.subarray(4 * start, 4 * end), 4 * n);
          n += end - start;
        }
        k.mesh.geometry.instanceCount = n;
        k.attr.clearUpdateRanges();
        k.attr.addUpdateRange(0, Math.max(1, n) * 4);
        k.attr.needsUpdate = true;
        this.drawn[kind] = n;
      }
    }
    if (this.grass) {
      const side = this.grassTiles;
      const u = this.grass.material.uniforms;
      u.uTilesSide.value = side;
      u.uDistance.value = GRASS_TILE * (side / 2);
      const ox = (Math.floor(p.x / GRASS_TILE) - (side - 1) / 2) * GRASS_TILE;
      const oz = (Math.floor(p.z / GRASS_TILE) - (side - 1) / 2) * GRASS_TILE;
      (u.uTileOrigin.value as THREE.Vector2).set(ox, oz);
      // Grass only near the ground: from high up it would be sub-pixel.
      const ground = this.groundBelow?.(p.x, p.z) ?? 0;
      const near = p.y - ground < GRASS_TILE * 1.5;
      this.grass.geometry.instanceCount = near ? this.bladeCount * side * side : 0;
      this.drawn.grass = this.grass.geometry.instanceCount;
    }
  }

  /** The ground's height under a point (set by the engine), for the grass's cut-off. */
  groundBelow: ((x: number, z: number) => number) | null = null;

  get triangles(): number {
    let t = 0;
    for (const [kind, k] of this.kinds) if (k.mesh.visible) t += this.drawn[kind] * (this.geometries[kind].getAttribute("position").count / 3);
    if (this.grass?.visible) t += this.drawn.grass * (this.grassGeometry.getAttribute("position").count / 3);
    return t;
  }

  get instances(): number {
    return this.drawn.conifer + this.drawn.broadleaf + this.drawn.bush + this.drawn.rock + this.drawn.grass;
  }

  private clear() {
    for (const k of this.kinds.values()) {
      this.group.remove(k.mesh);
      k.mesh.geometry.dispose();
    }
    this.kinds.clear();
    if (this.grass) {
      this.group.remove(this.grass);
      this.grass.geometry.dispose();
      this.grass = null;
    }
    this.bladeTexture?.dispose();
    this.bladeTexture = null;
    for (const m of this.materials) m.dispose();
    this.materials = [];
    this.drawn = { conifer: 0, broadleaf: 0, bush: 0, rock: 0, grass: 0 };
  }

  dispose() {
    this.clear();
    for (const g of Object.values(this.geometries)) g.dispose();
    this.grassGeometry.dispose();
  }
}

// The 3D world: a tabletop model on the page's paper. Every prototype's
// model is one instanced mesh per material, so a whole grid draws in a few
// dozen calls; a placed tile drops in and settles, a removed one sinks away.
// Undecided cells are empty slots in the plinth, shaded by how many tiles
// they may still become, and lit orange as the propagation wave passes.
// It renders only when something changed: a camera move, an animation.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Rules, Theme } from "../core/rules";
import { hash2 } from "../core/rng";
import { LAYERS, type Layer } from "./kit";
import { buildModels, spinnable } from "./models";

export type Quality = "high" | "medium" | "low";

/** The largest grid side; instance buffers are sized for it once. */
export const MAX_SIDE = 32;
const MAX_CELLS = MAX_SIDE * MAX_SIDE;
const PAPER = "#eef1f2";
const ACCENT = new THREE.Color("#ff3f0f");
const PLATE_FULL = new THREE.Color("#e2e6e7");
const PLATE_LOW = new THREE.Color("#6d737b");

/** A pool of instances keyed by an integer (a cell, or a cell's outgoing ghost). */
class Pool {
  readonly mesh: THREE.InstancedMesh;
  private slotOf = new Int32Array(MAX_CELLS * 2).fill(-1);
  private keyOf = new Int32Array(MAX_CELLS * 2);

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, shadows: boolean) {
    this.mesh = new THREE.InstancedMesh(geometry, material, MAX_CELLS * 2);
    this.mesh.count = 0;
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  }

  set(key: number, matrix: THREE.Matrix4, color?: THREE.Color) {
    let slot = this.slotOf[key];
    if (slot < 0) {
      slot = this.mesh.count++;
      this.slotOf[key] = slot;
      this.keyOf[slot] = key;
    }
    this.mesh.setMatrixAt(slot, matrix);
    if (color) this.mesh.setColorAt(slot, color);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (color && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  remove(key: number) {
    const slot = this.slotOf[key];
    if (slot < 0) return;
    const last = --this.mesh.count;
    if (slot !== last) {
      const m = new THREE.Matrix4();
      const c = new THREE.Color();
      this.mesh.getMatrixAt(last, m);
      this.mesh.getColorAt(last, c);
      this.mesh.setMatrixAt(slot, m);
      this.mesh.setColorAt(slot, c);
      const moved = this.keyOf[last];
      this.keyOf[slot] = moved;
      this.slotOf[moved] = slot;
    }
    this.slotOf[key] = -1;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.mesh.count = 0;
    this.slotOf.fill(-1);
  }

  /** The key of an instance hit by a raycast. */
  keyAt(instance: number) {
    return this.keyOf[instance];
  }
}

type Anim = { kind: "in" | "out"; start: number; variant: number };

const easeOutBack = (t: number) => {
  const c = 1.5;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
  readonly controls: OrbitControls;
  private sun: THREE.DirectionalLight;
  private plinth = new THREE.Group();
  private catcher: THREE.Mesh;
  private materials: Record<Layer, THREE.Material>;
  private plateMaterial: THREE.MeshStandardMaterial;
  private plates: THREE.InstancedMesh;
  private envTexture: THREE.Texture;
  private marker: THREE.Mesh;
  private markerCell = -1;
  /** pools[proto][layer]. */
  private pools: (Pool | null)[][] = [];
  private rules: Rules | null = null;
  private size = 16;
  private shown = new Int32Array(MAX_CELLS).fill(-1);
  private anims = new Map<number, Anim>();
  private duration = 420;
  private dirty = true;
  /** The visitor has moved the camera: a resize keeps their view. */
  private userMoved = false;
  private quality: Quality;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  /** Turns placement animation off (reduced motion, or the visitor's toggle). */
  animate = true;
  /** Undecided cells shaded by entropy; off, they are plain slots. */
  entropyShading = true;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality !== "low",
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    });
    if (!this.renderer.getContext()) throw new Error("WebGL is not available");
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = quality !== "low";
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(PAPER);
    this.scene.background = new THREE.Color(PAPER);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.32;

    const hemi = new THREE.HemisphereLight("#f2f5f7", "#b3a68f", 0.8);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight("#ffeed6", 2.9);
    this.sun.castShadow = quality !== "low";
    this.sun.shadow.mapSize.set(quality === "high" ? 2048 : 1024, quality === "high" ? 2048 : 1024);
    this.sun.shadow.radius = 3.5;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target);

    this.materials = {
      solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, flatShading: true }),
      water: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.05 }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    };
    this.plateMaterial = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    this.plates = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.03, 0.9), this.plateMaterial, MAX_CELLS);
    this.plates.count = 0;
    this.plates.receiveShadow = true;
    this.plates.frustumCulled = false;
    this.plates.setColorAt(0, PLATE_FULL);
    this.scene.add(this.plates, this.plinth);

    // The contradiction pin: an inverted cone, unlit orange.
    const pin = new THREE.ConeGeometry(0.16, 0.42, 4);
    pin.rotateX(Math.PI);
    pin.translate(0, 0.21, 0);
    this.marker = new THREE.Mesh(pin, new THREE.MeshBasicMaterial({ color: ACCENT, toneMapped: false }));
    this.marker.visible = false;
    this.scene.add(this.marker);

    // The plinth's soft shadow on the paper.
    this.catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.13 }));
    this.catcher.rotation.x = -Math.PI / 2;
    this.catcher.position.y = -0.62;
    this.catcher.receiveShadow = true;
    this.scene.add(this.catcher);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = 1.32;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener("change", () => (this.dirty = true));
    this.controls.addEventListener("start", () => (this.userMoved = true));
  }

  // ---------------------------------------------------------------- setup

  /** Builds the theme's tile models (in pieces small enough not to stall a frame is the caller's job: this is one call). */
  setTheme(theme: Theme, rules: Rules) {
    for (const layers of this.pools) {
      for (const pool of layers) {
        if (!pool) continue;
        this.scene.remove(pool.mesh);
        pool.mesh.geometry.dispose();
        pool.mesh.dispose();
      }
    }
    const models = buildModels(theme);
    this.pools = models.map((model) =>
      LAYERS.map((layer) => {
        const g = model[layer];
        if (!g) return null;
        const pool = new Pool(g, this.materials[layer], layer === "solid" && this.quality !== "low");
        this.scene.add(pool.mesh);
        return pool;
      }),
    );
    this.rules = rules;
    this.shown.fill(-1);
    this.anims.clear();
    this.dirty = true;
  }

  /** New weights give new rules with the same tiles: keep the models. */
  setRules(rules: Rules) {
    this.rules = rules;
  }

  setSize(n: number) {
    this.size = n;
    for (const layers of this.pools) for (const pool of layers) pool?.clear();
    this.shown.fill(-1);
    this.anims.clear();
    // The plinth: a slab under the tiles, a hairline round its top edge.
    for (const child of [...this.plinth.children]) {
      this.plinth.remove(child);
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    const w = n + 0.24;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.3, w),
      new THREE.MeshStandardMaterial({ color: "#d9dcd8", roughness: 0.95 }),
    );
    slab.position.y = -0.45;
    slab.castShadow = this.quality !== "low";
    slab.receiveShadow = true;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(slab.geometry),
      new THREE.LineBasicMaterial({ color: "#0b0c0e", transparent: true, opacity: 0.55 }),
    );
    edges.position.copy(slab.position);
    this.plinth.add(slab, edges);
    this.catcher.scale.set(n * 3, n * 3, 1);
    // Light and shadow camera fit the grid.
    const r = n * 0.75 + 1;
    this.sun.position.set(-0.75 * r * 1.4, 0.95 * r * 1.4, 0.55 * r * 1.4);
    this.sun.target.position.set(0, 0, 0);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.near = 0.5;
    cam.far = r * 4.5;
    cam.updateProjectionMatrix();
    this.plates.count = n * n;
    for (let c = 0; c < n * n; c++) this.plateAt(c, true, PLATE_FULL);
    this.frame(true);
    this.dirty = true;
  }

  /** Points the camera at the whole grid from the default angle. */
  frame(reset = false) {
    const az = 0.62;
    const pol = 0.98;
    const keep = this.camera.position.clone();
    const d = this.fitDistance(az, pol);
    this.controls.minDistance = d * 0.25;
    this.controls.maxDistance = d * 1.8;
    if (reset || !this.userMoved) {
      this.userMoved = false;
      this.controls.target.set(0, -0.15, 0);
      this.camera.position.set(Math.sin(pol) * Math.sin(az) * d, Math.cos(pol) * d - 0.15, Math.sin(pol) * Math.cos(az) * d);
      // Centre the model's projected box: the near corner reaches lower than the far one.
      this.camera.lookAt(this.controls.target);
      this.camera.updateMatrixWorld();
      const [cx, cy] = this.projectedCentre();
      const half = d * Math.tan((this.camera.fov * Math.PI) / 360);
      const shift = new THREE.Vector3()
        .setFromMatrixColumn(this.camera.matrixWorld, 1)
        .multiplyScalar(cy * half)
        .add(new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).multiplyScalar(cx * half * this.camera.aspect));
      this.controls.target.add(shift);
      this.camera.position.add(shift);
    } else {
      // Keep the visitor's angle; the distance limits follow the new shape.
      this.camera.position.copy(keep);
    }
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this.dirty = true;
  }

  private corners(): THREE.Vector3[] {
    const h = this.size / 2 + 0.15;
    const out: THREE.Vector3[] = [];
    for (const x of [-h, h]) for (const z of [-h, h]) for (const y of [-0.6, 0.7]) out.push(new THREE.Vector3(x, y, z));
    return out;
  }

  /** The centre of the plinth's projected box, in normalised device coordinates. */
  private projectedCentre(): [number, number] {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const c of this.corners()) {
      c.project(this.camera);
      x0 = Math.min(x0, c.x);
      x1 = Math.max(x1, c.x);
      y0 = Math.min(y0, c.y);
      y1 = Math.max(y1, c.y);
    }
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  }

  /** The camera distance at which the plinth's corners just fit the view, seen from (azimuth, polar). Moves the camera. */
  private fitDistance(az: number, pol: number): number {
    const corners = this.corners();
    const dir = new THREE.Vector3(Math.sin(pol) * Math.sin(az), Math.cos(pol), Math.sin(pol) * Math.cos(az));
    const target = new THREE.Vector3(0, -0.15, 0);
    const p = new THREE.Vector3();
    let lo = 1;
    let hi = this.size * 12 + 20;
    for (let i = 0; i < 28; i++) {
      const d = (lo + hi) / 2;
      this.camera.position.copy(target).addScaledVector(dir, d);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld();
      // The box is centred afterwards, so only its extent has to fit.
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const c of corners) {
        p.copy(c).project(this.camera);
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
      const fits = x1 - x0 <= 1.9 && y1 - y0 <= 1.8;
      if (fits) hi = d;
      else lo = d;
    }
    return hi;
  }

  resize(width: number, height: number, pixelRatio: number) {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  /** Compiles every material before the first frame, so nothing stalls later. */
  async compile() {
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  // ---------------------------------------------------------------- cells

  private cellPos(c: number, out: THREE.Vector3) {
    const n = this.size;
    return out.set((c % n) - n / 2 + 0.5, 0, Math.floor(c / n) - n / 2 + 0.5);
  }

  private plateAt(c: number, visible: boolean, color: THREE.Color) {
    this.cellPos(c, this.v);
    this.v.y = -0.285;
    this.s.setScalar(visible ? 1 : 0);
    this.q.identity();
    this.plates.setMatrixAt(c, this.m4.compose(this.v, this.q, this.s));
    this.plates.setColorAt(c, color);
    this.plates.instanceMatrix.needsUpdate = true;
    if (this.plates.instanceColor) this.plates.instanceColor.needsUpdate = true;
  }

  /**
   * Updates an undecided cell's slot: `options` of `total` tiles left (0 is a
   * contradiction), `heat` (0..1) how recently the wave passed it.
   */
  setSlot(c: number, options: number, total: number, heat: number, marked = false) {
    if (options === 1) {
      this.plateAt(c, false, PLATE_FULL);
      return;
    }
    const f = options === 0 ? 0 : total > 1 ? Math.log(options) / Math.log(total) : 1;
    this.c.copy(this.entropyShading ? PLATE_LOW : PLATE_FULL);
    if (this.entropyShading) this.c.lerp(PLATE_FULL, Math.pow(f, 0.8));
    // A cell the visitor constrained (painted, forbidden, a path's end) is tinted.
    if (marked) this.c.lerp(ACCENT, 0.32);
    if (options === 0) this.c.copy(ACCENT);
    else if (heat > 0) this.c.lerp(ACCENT, Math.min(1, heat) * 0.85);
    this.plateAt(c, true, this.c);
    this.dirty = true;
  }

  private tileMatrix(c: number, variant: number, t: number, kind: "in" | "out" | "still") {
    const rules = this.rules!;
    const v = rules.variants[variant];
    const model = rules.theme.protos[v.proto].model;
    let turns = v.transform.rot;
    if (spinnable(model)) turns += Math.floor(hash2(c, variant, 7) * 4);
    this.q.setFromAxisAngle(this.up, (-turns * Math.PI) / 2);
    this.cellPos(c, this.v);
    let sy = 1;
    let sxz = 1;
    if (kind === "in") {
      const e = easeOutCubic(t);
      this.v.y += (1 - e) * 0.9;
      sy = 0.35 + 0.65 * easeOutBack(t);
      sxz = 0.9 + 0.1 * e;
    } else if (kind === "out") {
      const e = t * t;
      this.v.y -= e * 0.35;
      sy = sxz = Math.max(0.001, 1 - e);
    }
    this.s.set(sxz, sy, sxz);
    return this.m4.compose(this.v, this.q, this.s);
  }

  private tint(c: number, variant: number) {
    const k = 0.93 + 0.1 * hash2(c, variant, 3);
    return this.c.setRGB(k, k * (0.995 + 0.01 * hash2(c, 1, 5)), k);
  }

  private place(key: number, c: number, variant: number, t: number, kind: "in" | "out" | "still") {
    const proto = this.rules!.variants[variant].proto;
    const m = this.tileMatrix(c, variant, t, kind);
    const color = this.tint(c, variant);
    for (const pool of this.pools[proto]) pool?.set(key, m, color);
  }

  private drop(key: number, variant: number) {
    const proto = this.rules!.variants[variant].proto;
    for (const pool of this.pools[proto]) pool?.remove(key);
  }

  /** Shows a decided tile in a cell (or none: -1), animated or at once. */
  showCell(c: number, variant: number, now: number, animated: boolean) {
    const was = this.shown[c];
    if (was === variant) return;
    const animate = animated && this.animate;
    if (was >= 0) {
      this.drop(c, was);
      const ghost = c + MAX_CELLS;
      const old = this.anims.get(ghost);
      if (old) this.drop(ghost, old.variant);
      this.anims.delete(ghost);
      if (animate) {
        this.anims.set(ghost, { kind: "out", start: now, variant: was });
        this.place(ghost, c, was, 0, "out");
      }
    }
    this.shown[c] = variant;
    this.anims.delete(c);
    if (variant >= 0) {
      if (animate) {
        this.anims.set(c, { kind: "in", start: now, variant });
        this.place(c, c, variant, 0, "in");
      } else this.place(c, c, variant, 1, "still");
    }
    this.dirty = true;
  }

  /** Marks the cell of a contradiction with an orange pin above it (or hides the pin: -1). */
  setMarker(c: number) {
    if (c === this.markerCell) return;
    this.markerCell = c;
    this.marker.visible = c >= 0;
    if (c >= 0) {
      this.cellPos(c, this.marker.position);
      this.marker.position.y = 0.75;
    }
    this.dirty = true;
  }

  /** Placement animations last this long (shorter when the solver plays fast). */
  setDuration(ms: number) {
    this.duration = ms;
  }

  /** Advances animations; returns true while any remain. */
  tick(now: number): boolean {
    for (const [key, a] of this.anims) {
      const c = key % MAX_CELLS;
      const t = Math.min(1, (now - a.start) / (a.kind === "in" ? this.duration : this.duration * 0.6));
      if (t >= 1) {
        this.anims.delete(key);
        if (a.kind === "out") this.drop(key, a.variant);
        else this.place(key, c, a.variant, 1, "still");
      } else this.place(key, c, a.variant, t, a.kind);
      this.dirty = true;
    }
    return this.anims.size > 0;
  }

  /** The cell under a point in the canvas (CSS pixels from its top left), or -1. */
  pick(x: number, y: number, width: number, height: number): number {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), this.camera);
    const targets: THREE.Object3D[] = [this.plates];
    for (const layers of this.pools) if (layers[0]) targets.push(layers[0].mesh);
    const hit = ray.intersectObjects(targets, false)[0];
    const n = this.size;
    const point = new THREE.Vector3();
    if (hit) {
      // Step a hair into the surface, so a hit on a tile's side lands in that tile.
      point.copy(hit.point).addScaledVector(ray.ray.direction, 0.02);
    } else if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), point)) return -1;
    const cx = Math.floor(point.x + n / 2);
    const cz = Math.floor(point.z + n / 2);
    return cx >= 0 && cz >= 0 && cx < n && cz < n ? cz * n + cx : -1;
  }

  /** Renders if anything changed (or when forced). Returns true if it drew. */
  render(force = false): boolean {
    const moved = this.controls.update();
    if (!force && !this.dirty && !moved) return false;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    return true;
  }

  markDirty() {
    this.dirty = true;
  }

  get needsFrame() {
    return this.dirty || this.anims.size > 0;
  }

  /** Keyboard orbit: turn by a fraction of a turn, tilt, or zoom. */
  orbit(dAzimuth: number, dPolar: number, zoom: number) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += dAzimuth;
    sph.phi = Math.min(this.controls.maxPolarAngle, Math.max(this.controls.minPolarAngle, sph.phi + dPolar));
    sph.radius = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, sph.radius * zoom));
    this.camera.position.copy(this.controls.target).add(offset.setFromSpherical(sph));
    this.camera.lookAt(this.controls.target);
    this.dirty = true;
  }

  dispose() {
    this.controls.dispose();
    for (const layers of this.pools) {
      for (const pool of layers) {
        if (!pool) continue;
        pool.mesh.geometry.dispose();
        pool.mesh.dispose();
      }
    }
    this.pools = [];
    for (const child of this.plinth.children) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.plates.geometry.dispose();
    this.plates.dispose();
    this.plateMaterial.dispose();
    this.marker.geometry.dispose();
    (this.marker.material as THREE.Material).dispose();
    this.catcher.geometry.dispose();
    (this.catcher.material as THREE.Material).dispose();
    for (const m of Object.values(this.materials)) m.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

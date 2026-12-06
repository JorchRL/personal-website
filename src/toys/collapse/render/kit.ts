// A small kit for modelling tiles from simple geometry: boxes, cylinders,
// cones, faceted blobs, prisms and extruded outlines, each painted one colour
// as vertex colours, with a little ambient occlusion faked by darkening each
// part toward its base. A tile's parts merge into one geometry per material
// layer, so the whole tile draws as one instance.
//
// Tile space: x east, z south, y up; the tile spans -0.5..0.5 on x and z.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Layer = "solid" | "water" | "glow";
export const LAYERS: Layer[] = ["solid", "water", "glow"];

const tmp = new THREE.Color();

export class Model {
  parts: Record<Layer, THREE.BufferGeometry[]> = { solid: [], water: [], glow: [] };

  /** Adds a geometry painted one colour. `ao` darkens it toward its lowest point. */
  add(geometry: THREE.BufferGeometry, color: string, layer: Layer = "solid", ao = 0.28) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    g.computeBoundingBox();
    const minY = g.boundingBox!.min.y;
    const height = g.boundingBox!.max.y - minY;
    const colors = new Float32Array(pos.count * 3);
    tmp.set(color);
    for (let i = 0; i < pos.count; i++) {
      let f = 1;
      if (ao > 0 && height > 0.04) {
        const t = Math.min(1, (pos.getY(i) - minY) / Math.min(0.14, height));
        f = 1 - ao * (1 - t * t * (3 - 2 * t));
      }
      colors[i * 3] = tmp.r * f;
      colors[i * 3 + 1] = tmp.g * f;
      colors[i * 3 + 2] = tmp.b * f;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts[layer].push(g);
    return this;
  }

  /** An axis-aligned box between two corners. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string, layer: Layer = "solid", ao?: number) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(g, color, layer, ao);
  }

  /** A cylinder (or frustum) standing on y0. */
  cyl(x: number, y0: number, z: number, rTop: number, rBottom: number, h: number, color: string, segments = 8, layer: Layer = "solid", ao?: number) {
    const g = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
    g.translate(x, y0 + h / 2, z);
    return this.add(g, color, layer, ao);
  }

  /** A cone standing on y0. */
  cone(x: number, y0: number, z: number, r: number, h: number, color: string, segments = 8, rotY = 0) {
    const g = new THREE.ConeGeometry(r, h, segments);
    g.rotateY(rotY);
    g.translate(x, y0 + h / 2, z);
    return this.add(g, color, "solid", 0.12);
  }

  /** A faceted ball, squashed or stretched vertically. */
  blob(x: number, y: number, z: number, r: number, color: string, stretch = 1, rotY = 0) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, stretch, 1);
    g.rotateY(rotY);
    g.translate(x, y, z);
    return this.add(g, color, "solid", 0.18);
  }

  /**
   * An outline in the ground plane (shape x east, shape y north) extruded
   * upward from y0 to y1.
   */
  slab(shape: THREE.Shape, y0: number, y1: number, color: string, layer: Layer = "solid", ao?: number) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, y0, 0);
    return this.add(g, color, layer, ao);
  }

  /**
   * An outline in a vertical plane (shape x along the tile's x, shape y up),
   * extruded through z0..z1; rotY turns it about the tile's centre afterwards.
   */
  profile(shape: THREE.Shape, z0: number, z1: number, color: string, rotY = 0, ao?: number) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 10 });
    g.translate(0, 0, z0);
    g.rotateY(rotY);
    return this.add(g, color, "solid", ao);
  }

  /** A gable roof: a triangular prism along z, eaves at y0, ridge at y0 + h. */
  gable(cx: number, cz: number, w: number, d: number, y0: number, h: number, color: string, rotY = 0) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(0, h);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    g.translate(0, y0, -d / 2);
    g.rotateY(rotY);
    g.translate(cx, 0, cz);
    return this.add(g, color, "solid", 0.1);
  }

  /** One merged geometry per layer (null where the layer is empty). */
  merged(): Record<Layer, THREE.BufferGeometry | null> {
    const out = {} as Record<Layer, THREE.BufferGeometry | null>;
    for (const layer of LAYERS) {
      const list = this.parts[layer];
      out[layer] = list.length ? mergeGeometries(list, false) : null;
      list.forEach((g) => g.dispose());
    }
    return out;
  }
}

/** A rectangle outline for slab(), in tile coordinates (z south), turned into shape coordinates (y north). */
export function rect(x0: number, z0: number, x1: number, z1: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(x0, -z0);
  s.lineTo(x1, -z0);
  s.lineTo(x1, -z1);
  s.lineTo(x0, -z1);
  s.closePath();
  return s;
}

/** A quarter disc of radius r around a tile corner (cx, cz in tile coordinates), toward the tile's inside. */
export function quarter(cx: number, cz: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const sx = -Math.sign(cx);
  const sz = -Math.sign(cz);
  s.moveTo(cx, -cz);
  s.lineTo(cx + sx * r, -cz);
  const a0 = Math.atan2(0, sx);
  const a1 = Math.atan2(-sz, 0);
  // The short way round between the two radii.
  let d = a1 - a0;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  s.absarc(cx, -cz, r, a0, a0 + d, d < 0);
  s.closePath();
  return s;
}

/** The whole tile less a quarter disc of radius r at a corner (cx, cz in tile coordinates). */
export function notched(cx: number, cz: number, r: number): THREE.Shape {
  // The square's corners anticlockwise in shape coordinates (y north).
  const corners: [number, number][] = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  const k = corners.findIndex(([x, y]) => x === cx && y === -cz);
  const s = new THREE.Shape();
  for (let i = 0; i < 3; i++) {
    const [x, y] = corners[(k + 1 + i) % 4];
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  // Last, the notched corner: stop short of it, arc round it, close.
  const [x, y] = corners[k];
  const [px, py] = corners[(k + 3) % 4];
  const [nx, ny] = corners[(k + 1) % 4];
  const a0 = Math.atan2(py - y, px - x);
  const a1 = Math.atan2(ny - y, nx - x);
  let d = a1 - a0;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  s.lineTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
  s.absarc(x, y, r, a0, a0 + d, d < 0);
  s.closePath();
  return s;
}

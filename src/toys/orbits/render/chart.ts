// The map view, drawn as a printed chart: cold white paper, bodies as discs
// with an ink outline and their night side hatched, the bodies' orbits as
// hairlines, the craft's path in ink, the planned path after a node in the
// accent, the n-body prediction dotted, spheres of influence dashed. Lines
// are three.js's screen-space wide lines (Line2), so a hairline stays a
// hairline at any zoom. Labels are HTML, in overlay.ts.
//
// Like the flight view, everything is placed relative to the camera, in km;
// each line's points are relative to its body, so their floats stay small.

import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import type { System } from "../sim/system";
import type { V3 } from "../sim/vec";

export const PAPER = 0xeef1f2;
export const INK = 0x0b0c0e;
export const INK_2 = 0x464b52;
export const INK_3 = 0x8a9098;
export const ACCENT = 0xff3f0f;

const DISC_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vObj;
void main() {
  vObj = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const DISC_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vObj;
uniform vec3 uSun;
uniform vec3 uCam;
uniform vec3 uFill;
uniform vec3 uInk;
uniform float uPx;
uniform float uStar;
void main() {
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vObj);
  vec3 V = normalize(uCam - N);
  float nv = dot(N, V);
  float w = fwidth(nv);
  float outline = 1.0 - smoothstep(w * 1.2, w * 2.4, nv);
  float night = uStar > 0.5 ? 0.0 : smoothstep(0.02, -0.02, dot(N, uSun));
  float period = 5.0 * uPx;
  float s = mod(gl_FragCoord.x - gl_FragCoord.y, period);
  float hatch = 1.0 - smoothstep(0.6 * uPx, 1.4 * uPx, s);
  float terminator = 1.0 - smoothstep(0.0, fwidth(dot(N, uSun)) * 1.5, abs(dot(N, uSun)));
  float inkAmt = max(outline, max(hatch * night * 0.55, terminator * 0.5 * (1.0 - uStar)));
  vec3 c = mix(uFill, uInk, inkAmt);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

type LineSpec = { color: number; width: number; dashed?: boolean; dash?: number; gap?: number; opacity?: number };

/** A wide line whose points can be replaced. */
export class ChartLine {
  readonly line: Line2;
  readonly material: LineMaterial;
  private geometry: LineGeometry;
  private count = 0;
  constructor(spec: LineSpec) {
    this.material = new LineMaterial({
      color: spec.color,
      linewidth: spec.width,
      dashed: !!spec.dashed,
      dashSize: spec.dash ?? 6,
      gapSize: spec.gap ?? 5,
      transparent: (spec.opacity ?? 1) < 1,
      opacity: spec.opacity ?? 1,
      worldUnits: false,
    });
    this.material.toneMapped = false;
    this.geometry = new LineGeometry();
    this.line = new Line2(this.geometry, this.material);
    this.line.frustumCulled = false;
    this.line.visible = false;
  }
  /** Points in km, relative to the line's own origin (set with line.position). */
  set(points: V3[], closed = false) {
    if (points.length < 2) {
      this.line.visible = false;
      return;
    }
    const n = points.length + (closed ? 1 : 0);
    const arr = new Float32Array(n * 3);
    points.forEach((p, i) => arr.set([p[0] / 1000, p[1] / 1000, p[2] / 1000], i * 3));
    if (closed) arr.set([points[0][0] / 1000, points[0][1] / 1000, points[0][2] / 1000], points.length * 3);
    if (n !== this.count) {
      this.geometry.dispose();
      this.geometry = new LineGeometry();
      this.line.geometry = this.geometry;
      this.count = n;
    }
    this.geometry.setPositions(arr);
    if (this.material.dashed) this.line.computeLineDistances();
    this.line.visible = true;
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export type ChartBody = {
  index: number;
  group: THREE.Group;
  disc: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  rings: ChartLine[];
  soi: ChartLine | null;
  orbit: ChartLine | null;
};

/** A circle of radius r in the xy plane, as points. */
export function circle(r: number, n = 180): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([r * Math.cos(a), r * Math.sin(a), 0]);
  }
  return out;
}

export function makeChartBodies(sys: System): ChartBody[] {
  return sys.bodies.map((b, index) => {
    const group = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      vertexShader: DISC_VERT,
      fragmentShader: DISC_FRAG,
      uniforms: {
        uSun: { value: new THREE.Vector3(1, 0, 0) },
        uCam: { value: new THREE.Vector3(0, 0, 10) },
        uFill: { value: new THREE.Color(b.look.kind === "star" ? 0xfff1d6 : 0xdfe4e7) },
        uInk: { value: new THREE.Color(INK) },
        uPx: { value: 1 },
        uStar: { value: b.look.kind === "star" ? 1 : 0 },
      },
      toneMapped: false,
    });
    const disc = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), mat);
    disc.scale.setScalar(b.radius / 1000);
    group.add(disc);
    const rings: ChartLine[] = [];
    if (b.look.rings) {
      for (const r of b.look.rings) {
        const l = new ChartLine({ color: INK_2, width: 1 });
        l.set(circle(r, 160), true);
        group.add(l.line);
        rings.push(l);
      }
    }
    let soi: ChartLine | null = null;
    if (b.parent !== null && Number.isFinite(b.soi)) {
      soi = new ChartLine({ color: INK_3, width: 1, dashed: true, dash: 3, gap: 5 });
      soi.set(circle(b.soi, 200), true);
      group.add(soi.line);
    }
    const orbit = b.parent !== null ? new ChartLine({ color: INK_3, width: 1 }) : null;
    return { index, group, disc, rings, soi, orbit };
  });
}

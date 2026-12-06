// The two views and what they draw each frame.
//
//   Flight   the bodies (bodies.ts), the star field (stars.ts) and the craft
//            (craft.ts), lit by the star; a camera that orbits the craft in
//            its local horizon frame (up is away from the body, forward is
//            along the orbit), so the horizon stays level; and HTML markers
//            for prograde, normal, radial, target, the node's burn and the
//            nose.
//   Map      the printed chart (chart.ts): discs, orbits, the craft's path
//            and plan, labels and the node's handles; a camera that orbits
//            the focused body with +z up.
//
// Both views share one renderer, one camera object and one canvas; each has
// its own scene. Every position goes through frame.ts (camera at origin).

import * as THREE from "three";
import { NOSE, rotate } from "../sim/attitude";
import type { Flight } from "../sim/flight";
import type { NbodyPath } from "../sim/nbody";
import { arcPoints } from "../sim/conic";
import { nodeBasis, type Marker, type Plan, type Segment, type Trajectory } from "../sim/predict";
import { bodyElements, bodyStateGlobal, type System } from "../sim/system";
import { targetStateIn } from "../sim/targets";
import { add, cross, norm, normalize, scale, sub, type V3 } from "../sim/vec";
import { makeBodyView, type BodyView } from "./bodies";
import { ACCENT, ChartLine, INK, INK_2, INK_3, PAPER, circle, makeChartBodies, type ChartBody } from "./chart";
import { makeCraft, type CraftView } from "./craft";
import { ROOT_ROTATION, relKm, toQuat, toThree } from "./frame";
import { Overlay } from "./overlay";
import { makeStarField } from "./stars";
import { dist as fmtDist, dur } from "../ui/format";
import { QUALITY, type Quality, type Techniques } from "../ui/settings";

export type { Quality, Techniques };

export type CameraState = { yaw: number; pitch: number; dist: number };
export type MapCamera = CameraState & { focus: number };

/** The flight camera's resting place: behind and a little above, 32 m out. */
export const CHASE: CameraState = { yaw: 0.35, pitch: 0.22, dist: 0.032 };

export type FrameInput = {
  flight: Flight;
  plan: Plan;
  nbody: NbodyPath | null;
  view: "flight" | "map";
  techniques: Techniques;
  /** Real seconds since start, for flicker and cloud drift. */
  clock: number;
  selectedNode: number | null;
  /** 0 → the opening shot, 1 → the chase camera. */
  intro: number;
};

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export class Views {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly overlay: Overlay;
  readonly flightCam: CameraState = { ...CHASE };
  readonly mapCam: MapCamera = { yaw: -1.2, pitch: 0.75, dist: 30_000, focus: 1 };
  private sys: System;
  private flightScene = new THREE.Scene();
  private mapScene = new THREE.Scene();
  private flightRoot = new THREE.Group();
  private mapRoot = new THREE.Group();
  private bodies: BodyView[] = [];
  private chart: ChartBody[] = [];
  private bodyOrbits: { line: ChartLine; body: number }[] = [];
  private stars: ReturnType<typeof makeStarField>;
  private craft: CraftView;
  private sun = new THREE.DirectionalLight(0xfff3e2, 3.2);
  private fill = new THREE.HemisphereLight(0x1a2a33, 0x05070a, 0.5);
  private pathLines: ChartLine[] = [];
  private markerKey = new Map<string, string>();
  private disposables: { dispose: () => void }[] = [];
  /** The positions drawn last frame, for picking in the map. */
  private picks: { t: number; p: THREE.Vector3 }[] = [];
  /** The node's screen position and its handles' screen directions. */
  nodeScreen: { id: number; x: number; y: number; axes: { axis: 0 | 1 | 2; sign: 1 | -1; dx: number; dy: number }[] } | null = null;
  width = 1;
  height = 1;

  constructor(canvas: HTMLCanvasElement, overlayRoot: HTMLElement, sys: System, quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      logarithmicDepthBuffer: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(50, 1, 1e-4, 2e9);
    this.camera.position.set(0, 0, 0);
    this.overlay = new Overlay(overlayRoot);
    this.sys = sys;

    this.flightRoot.rotation.x = ROOT_ROTATION;
    this.mapRoot.rotation.x = ROOT_ROTATION;
    this.flightScene.add(this.flightRoot);
    this.mapScene.add(this.mapRoot);
    this.flightScene.background = new THREE.Color(0x000000);
    this.mapScene.background = new THREE.Color(PAPER);

    const q = QUALITY[quality];
    this.stars = makeStarField(q.stars, 5e8);
    this.flightScene.add(this.stars.group);
    this.craft = makeCraft();
    this.flightRoot.add(this.craft.group, this.sun, this.sun.target, this.fill);
    this.buildBodies(q.segments);
  }

  private buildBodies(segments: number) {
    for (const b of this.bodies) {
      this.flightRoot.remove(b.group);
      b.materials.forEach((m) => m.dispose());
      b.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    for (const c of this.chart) {
      this.mapRoot.remove(c.group);
      c.disc.geometry.dispose();
      c.disc.material.dispose();
      c.rings.forEach((r) => r.dispose());
      c.soi?.dispose();
      c.orbit?.dispose();
    }
    for (const o of this.bodyOrbits) {
      this.mapRoot.remove(o.line.line);
      o.line.dispose();
    }
    this.bodies = this.sys.bodies.map((b, i) => makeBodyView(b, i, segments));
    this.bodies.forEach((b) => this.flightRoot.add(b.group));
    this.chart = makeChartBodies(this.sys);
    this.chart.forEach((c) => this.mapRoot.add(c.group));
    this.bodyOrbits = [];
    this.sys.bodies.forEach((b, i) => {
      if (b.parent === null) return;
      const el = bodyElements(this.sys, i, 0);
      const line = new ChartLine({ color: INK_3, width: 1 });
      line.set(arcPoints(el, Infinity, 360).points, true);
      this.mapRoot.add(line.line);
      this.bodyOrbits.push({ line, body: i });
    });
  }

  /** The sandbox changed the bodies: rebuild what depends on them. */
  setSystem(sys: System, quality: Quality) {
    this.sys = sys;
    this.buildBodies(QUALITY[quality].segments);
  }

  setQuality(quality: Quality) {
    const q = QUALITY[quality];
    this.flightScene.remove(this.stars.group);
    this.stars.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.stars.materials.forEach((m) => m.dispose());
    this.stars = makeStarField(q.stars, 5e8);
    this.flightScene.add(this.stars.group);
    this.buildBodies(q.segments);
  }

  resize(width: number, height: number, ratio: number) {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    const res = new THREE.Vector2(width * ratio, height * ratio);
    for (const l of this.allLines()) l.material.resolution.copy(res);
    for (const b of this.chart) b.disc.material.uniforms.uPx.value = ratio;
    (this.stars.materials[0] as THREE.ShaderMaterial).uniforms.uScale.value = ratio;
  }

  private allLines(): ChartLine[] {
    return [
      ...this.pathLines,
      ...this.bodyOrbits.map((o) => o.line),
      ...this.chart.flatMap((c) => [...c.rings, ...(c.soi ? [c.soi] : [])]),
    ];
  }

  /** Compiles every shader before the first frame, without blocking where the browser can compile in parallel. */
  async compile() {
    await this.renderer.compileAsync(this.flightScene, this.camera);
    await this.renderer.compileAsync(this.mapScene, this.camera);
  }

  // ---- positions ----

  /** A body's absolute (star-frame) position at time t, in metres. */
  bodyAbs(index: number, t: number): V3 {
    return bodyStateGlobal(this.sys, index, t).r;
  }

  craftAbs(f: Flight): V3 {
    return add(this.bodyAbs(f.s.body, f.t), f.s.r);
  }

  /** The flight camera's place, relative to the craft (m, physics frame), and its up. */
  private flightCamera(f: Flight, intro: number): { offset: V3; up: V3; look: V3 } {
    const r = f.s.r;
    const U = normalize(r);
    let F = sub(f.s.v, scale(U, U[0] * f.s.v[0] + U[1] * f.s.v[1] + U[2] * f.s.v[2]));
    F = norm(F) > 1e-6 ? normalize(F) : normalize(cross([0, 0, 1], U));
    const S = cross(U, F);
    const { yaw, pitch, dist } = this.flightCam;
    const dir = (y: number, p: number): V3 =>
      normalize(
        add(
          add(scale(F, -Math.cos(p) * Math.cos(y)), scale(S, -Math.cos(p) * Math.sin(y))),
          scale(U, Math.sin(p)),
        ),
      );
    const chase = scale(dir(yaw, pitch), dist * 1000);
    if (intro >= 1) return { offset: chase, up: U, look: [0, 0, 0] };
    // The opening shot: far out on the night side, looking past Ondra's limb toward Pell.
    const s = ease(intro);
    const wide = this.openingOffset(f);
    const dA = norm(wide.offset);
    const dB = norm(chase);
    const d = Math.exp(Math.log(dA) + (Math.log(dB) - Math.log(dA)) * s);
    const a = normalize(wide.offset);
    const b = normalize(chase);
    const mix = normalize(add(scale(a, 1 - s), scale(b, s)));
    return {
      offset: scale(mix, d),
      up: normalize(add(scale(wide.up, 1 - s), scale(U, s))),
      look: scale(wide.look, 1 - ease(Math.min(1, intro * 1.3))),
    };
  }

  /**
   * The opening shot, relative to the craft: the camera 2,600 km out on the
   * night side, looking past Ondra's limb toward Pell, which hangs as a
   * crescent beyond it.
   */
  openingOffset(f: Flight): { offset: V3; up: V3; look: V3 } {
    const t = f.t;
    const ondra = this.bodyAbs(1, t);
    const pell = this.bodyAbs(2, t);
    const craft = this.craftAbs(f);
    const toPell = normalize(sub(pell, ondra));
    const side = normalize(cross([0, 0, 1], toPell));
    // Camera: behind Ondra as seen from Pell, raised and to the side, so Ondra sits low left and Pell high right.
    const cam = add(ondra, add(add(scale(toPell, -2_300e3), scale(side, -1_250e3)), [0, 0, 820e3]));
    const look = add(ondra, add(scale(toPell, 2_600e3), add(scale(side, 300e3), [0, 0, 330e3])));
    return { offset: sub(cam, craft), up: [0, 0, 1], look: sub(look, craft) };
  }

  // ---- the frame ----

  render(input: FrameInput) {
    if (input.view === "flight") this.renderFlight(input);
    else this.renderMap(input);
  }

  private renderFlight(input: FrameInput) {
    const { flight: f, techniques: tech } = input;
    const t = f.t;
    const fo = tech.floatingOrigin;
    const craft = this.craftAbs(f);
    const cam = this.flightCamera(f, input.intro);
    const camAbs = add(craft, cam.offset);
    const lookAbs = add(craft, cam.look);

    // Camera at the origin, looking at the target point.
    const look = relKm(lookAbs, camAbs, true);
    this.camera.position.set(0, 0, 0);
    this.camera.up.copy(toThree(cam.up));
    this.camera.lookAt(toThree(look));
    const nearDist = Math.max(1e-5, norm(cam.offset) / 1000 / 50);
    this.camera.near = Math.min(nearDist, 1e-3);
    this.camera.updateProjectionMatrix();

    // Bodies.
    const sunWorld = new THREE.Vector3();
    for (const bv of this.bodies) {
      const b = this.sys.bodies[bv.index];
      const abs = this.bodyAbs(bv.index, t);
      const p = relKm(abs, camAbs, fo);
      bv.group.position.set(p[0], p[1], p[2]);
      const spin = ((t / b.day) * Math.PI * 2) % (Math.PI * 2);
      bv.group.quaternion.setFromEuler(new THREE.Euler(b.tilt, 0, spin, "XYZ"));
      bv.group.updateMatrixWorld();
      const inv = new THREE.Quaternion().copy(bv.group.quaternion).invert();
      const toStar = normalize(sub([0, 0, 0], abs));
      const sunObj = new THREE.Vector3(toStar[0], toStar[1], toStar[2]).applyQuaternion(inv);
      const camObj = new THREE.Vector3(-p[0], -p[1], -p[2]).applyQuaternion(inv).divideScalar(b.radius / 1000);
      for (const m of bv.materials) {
        if (m.uniforms.uSun) m.uniforms.uSun.value.copy(sunObj);
        if (m.uniforms.uCam) m.uniforms.uCam.value.copy(camObj);
        if (m.uniforms.uTime) m.uniforms.uTime.value = t;
      }
      if (bv.atmosphere) {
        bv.atmosphere.visible = tech.atmosphere;
        const top = bv.atmosphere.material.uniforms.uTop.value as number;
        bv.atmosphere.material.side = camObj.length() < top ? THREE.BackSide : THREE.FrontSide;
      }
      if (bv.ring) bv.ring.visible = tech.rings;
      if (bv.index === f.s.body) sunWorld.set(toStar[0], toStar[1], toStar[2]);
    }
    if (sunWorld.lengthSq() === 0) {
      const toStar = normalize(sub([0, 0, 0], craft));
      sunWorld.set(toStar[0], toStar[1], toStar[2]);
    }

    // The craft.
    const cp = relKm(craft, camAbs, fo);
    this.craft.group.position.set(cp[0], cp[1], cp[2]);
    toQuat(f.att.q, this.craft.group.quaternion);
    this.craft.setThrottle(tech.plume ? f.throttle : 0, input.clock);
    this.craft.group.visible = !f.crashed;
    // Sunlight, unless the craft is in its body's shadow (a cylinder behind it).
    const shadow = this.inShadow(f);
    this.sun.intensity = shadow ? 0 : 3.2;
    this.sun.position.set(cp[0] + sunWorld.x, cp[1] + sunWorld.y, cp[2] + sunWorld.z);
    this.sun.target.position.set(cp[0], cp[1], cp[2]);
    const up = normalize(f.s.r);
    this.fill.position.set(up[0], up[1], up[2]);
    this.fill.intensity = 0.35 + (shadow ? 0.1 : 0.6) * Math.max(0, Math.min(1, 1 - f.altitude / (this.sys.bodies[f.s.body].radius * 2)));

    this.stars.group.visible = tech.stars;
    this.stars.setGain(shadow ? 1.3 : 0.75);
    this.renderer.render(this.flightScene, this.camera);
    this.flightOverlay(input, camAbs, craft);
  }

  private inShadow(f: Flight): boolean {
    const toStar = normalize(sub([0, 0, 0], this.craftAbs(f)));
    const r = f.s.r;
    const along = r[0] * toStar[0] + r[1] * toStar[1] + r[2] * toStar[2];
    if (along > 0) return false;
    const perp = norm(sub(r, scale(toStar, along)));
    return perp < f.body.radius;
  }

  /** Screen position of a point given relative to the camera (km, physics frame); null if behind. */
  private project(p: V3): { x: number; y: number } | null {
    const v = toThree(p).applyMatrix4(this.camera.matrixWorldInverse);
    if (v.z > -1e-9) return null;
    v.applyMatrix4(this.camera.projectionMatrix);
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height };
  }

  private flightOverlay(input: FrameInput, camAbs: V3, craftAbs: V3) {
    const f = input.flight;
    const o = this.overlay;
    o.begin();
    if (input.intro < 0.98) {
      const c = this.project(relKm(craftAbs, camAbs, true));
      if (c) o.place("craft", { x: c.x, y: c.y, glyph: "dot", text: `Wren · ${fmtDist(f.altitude)}`, className: "on-dark" });
      for (const i of [1, 2]) {
        const b = this.sys.bodies[i];
        const p = this.project(relKm(this.bodyAbs(i, f.t), camAbs, true));
        if (p) o.place(`body${i}`, { x: p.x, y: p.y, text: b.name, className: "on-dark body-name" });
      }
      o.end();
      return;
    }
    const at = relKm(craftAbs, camAbs, true);
    const far = (d: V3) => add(at, scale(d, 1e6));
    const { r, v } = f.s;
    const marks: [string, V3 | null][] = [
      ["pro", normalize(v)],
      ["retro", normalize(scale(v, -1))],
      ["normal", normalize(cross(r, v))],
      ["anti", normalize(cross(v, r))],
      ["rout", normalize(cross(v, cross(r, v)))],
      ["rin", normalize(cross(cross(r, v), v))],
    ];
    if (f.target) {
      const ts = targetStateIn(f.sys, f.target, f.s.body, f.t);
      marks.push(["target", normalize(sub(ts.r, r))]);
    }
    const node = f.nodes[0];
    if (node) {
      const b = f.autopilot ? f.autopilot.left : (f.nodeBurn(node.id)?.vec ?? null);
      if (b && norm(b) > 1e-6) marks.push(["node", normalize(b)]);
    }
    for (const [g, d] of marks) {
      if (!d) continue;
      const p = this.project(far(d));
      if (p && p.x > -20 && p.y > -20 && p.x < this.width + 20 && p.y < this.height + 20)
        o.place(`m-${g}`, { x: p.x, y: p.y, glyph: g, className: "on-dark" });
    }
    const nose = this.project(far(rotate(f.att.q, NOSE)));
    if (nose) o.place("nose", { x: nose.x, y: nose.y, glyph: "nose", className: "on-dark" });
    o.end();
  }

  // ---- the map ----

  private mapCameraAbs(f: Flight): { camAbs: V3; focusAbs: V3 } {
    const t = f.t;
    const focusAbs = this.mapCam.focus < 0 ? this.craftAbs(f) : this.bodyAbs(this.mapCam.focus, t);
    const { yaw, pitch, dist } = this.mapCam;
    const off: V3 = [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)];
    return { camAbs: add(focusAbs, scale(off, dist * 1000)), focusAbs };
  }

  private renderMap(input: FrameInput) {
    const f = input.flight;
    const t = f.t;
    const { camAbs, focusAbs } = this.mapCameraAbs(f);
    this.camera.position.set(0, 0, 0);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(toThree(relKm(focusAbs, camAbs, true)));
    this.camera.near = Math.max(1e-3, this.mapCam.dist / 1e5);
    this.camera.updateProjectionMatrix();

    const toStarFrom = (abs: V3) => normalize(sub([0, 0, 0], abs));
    for (const c of this.chart) {
      const b = this.sys.bodies[c.index];
      const abs = this.bodyAbs(c.index, t);
      const p = relKm(abs, camAbs, true);
      c.group.position.set(p[0], p[1], p[2]);
      const s = toStarFrom(abs);
      const u = c.disc.material.uniforms;
      u.uSun.value.set(s[0], s[1], s[2]);
      u.uCam.value.set(-p[0], -p[1], -p[2]).divideScalar(b.radius / 1000);
      // A body too small to see still gets a dot: its label marks it.
    }
    for (const o of this.bodyOrbits) {
      const parent = this.sys.bodies[o.body].parent!;
      const p = relKm(this.bodyAbs(parent, t), camAbs, true);
      o.line.line.position.set(p[0], p[1], p[2]);
      // An orbit hundreds of times larger than the view reads as a stray straight line: leave it out.
      o.line.line.visible = this.sys.bodies[o.body].orbit!.a / 1000 < this.mapCam.dist * 60;
    }

    // The craft's path: segments of the base trajectory, then each node's leg.
    let used = 0;
    const line = (spec: { color: number; width: number; dashed?: boolean; dash?: number; gap?: number }) => {
      let l = this.pathLines[used];
      if (!l) {
        l = new ChartLine(spec);
        const res = new THREE.Vector2();
        this.renderer.getDrawingBufferSize(res);
        l.material.resolution.copy(res);
        this.pathLines.push(l);
        this.mapRoot.add(l.line);
      }
      l.material.color.setHex(spec.color);
      l.material.linewidth = spec.width;
      l.material.dashed = !!spec.dashed;
      l.material.dashSize = spec.dash ?? 6;
      l.material.gapSize = spec.gap ?? 5;
      l.material.needsUpdate = true;
      used++;
      return l;
    };
    const anchor = (seg: { body: number; anchorT: number | null }): V3 =>
      relKm(this.bodyAbs(seg.body, seg.anchorT ?? t), camAbs, true);
    this.picks = [];
    const drawTrajectory = (traj: Trajectory, kind: "base" | "leg") => {
      traj.segments.forEach((seg, i) => {
        const l =
          kind === "base"
            ? line({ color: i === 0 ? INK : INK_2, width: i === 0 ? 2 : 1.5, dashed: i > 0, dash: 7, gap: 4 })
            : line({ color: ACCENT, width: 2, dashed: true, dash: 9, gap: 4 });
        l.set(seg.points);
        const a = anchor(seg);
        l.line.position.set(a[0], a[1], a[2]);
        if (kind === "base")
          seg.points.forEach((p, k) => this.picks.push({ t: seg.times[k], p: new THREE.Vector3(a[0] + p[0] / 1000, a[1] + p[1] / 1000, a[2] + p[2] / 1000) }));
      });
    };
    drawTrajectory(input.plan.base, "base");
    input.plan.legs.forEach((leg) => leg && drawTrajectory(leg, "leg"));
    if (input.nbody) {
      for (const pl of input.nbody.lines) {
        const l = line({ color: INK_3, width: 1.5, dashed: true, dash: 2, gap: 3 });
        l.set(pl.points);
        const a = anchor(pl);
        l.line.position.set(a[0], a[1], a[2]);
      }
    }
    for (let k = used; k < this.pathLines.length; k++) this.pathLines[k].line.visible = false;

    this.renderer.render(this.mapScene, this.camera);
    this.mapOverlay(input, camAbs);
  }

  private mapOverlay(input: FrameInput, camAbs: V3) {
    const f = input.flight;
    const t = f.t;
    const o = this.overlay;
    o.begin();
    const at = (abs: V3) => this.project(relKm(abs, camAbs, true));
    // Bodies: name beside the disc's edge, or a dot when it is too small to see.
    this.sys.bodies.forEach((b, i) => {
      const abs = this.bodyAbs(i, t);
      const p = at(abs);
      if (!p) return;
      const d = norm(sub(abs, camAbs)) / 1000;
      const px = ((b.radius / 1000 / d) * this.height) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
      o.place(`b${i}`, { x: p.x + Math.max(px * 0.72, 5), y: p.y - Math.max(px * 0.72, 5), text: b.name, className: "body-name", rank: 4 });
      if (px < 3) o.place(`bd${i}`, { x: p.x, y: p.y, glyph: "dot" });
    });
    // The craft.
    const cp = at(this.craftAbs(f));
    if (cp) o.place("craft", { x: cp.x, y: cp.y, glyph: "craft", text: "Wren", rank: 1 });
    // Target vessel.
    if (f.target?.kind === "vessel") {
      const ts = targetStateIn(f.sys, f.target, f.s.body, t);
      const p = at(add(this.bodyAbs(f.s.body, t), ts.r));
      if (p) o.place("tgt", { x: p.x, y: p.y, glyph: "target", text: f.target.vessel.name, rank: 2 });
    }
    // Markers of the base path and the legs.
    const place = (traj: Trajectory, prefix: string) => {
      for (const [k, m] of traj.markers.entries()) {
        const seg = traj.segments[m.seg];
        const abs = add(this.bodyAbs(seg.body, seg.anchorT ?? t), m.r);
        const p = at(abs);
        if (!p) continue;
        o.place(`${prefix}${k}`, { x: p.x, y: p.y, glyph: markerGlyph(m), text: markerText(m, t, this.sys, seg), rank: markerRank(m) });
      }
      // Closest approach: the target's place at that moment, too.
      if (traj.closest && f.target) {
        const seg = traj.segments[traj.closest.seg];
        const p = at(add(this.bodyAbs(seg.body, seg.anchorT ?? t), traj.closest.target));
        if (p) o.place(`${prefix}ct`, { x: p.x, y: p.y, glyph: "ghost" });
      }
    };
    // A moon met on the way is drawn where it will be then: mark that place.
    const ghosts = (traj: Trajectory, prefix: string) =>
      traj.segments.forEach((seg, k) => {
        if (seg.anchorT === null) return;
        const p = at(this.bodyAbs(seg.body, seg.anchorT));
        if (p) o.place(`${prefix}g${k}`, { x: p.x, y: p.y, glyph: "ghost", text: `${this.sys.bodies[seg.body].name} then`, rank: 3 });
      });
    ghosts(input.plan.base, "m");
    input.plan.legs.forEach((leg, i) => leg && ghosts(leg, `l${i}-`));
    place(input.plan.base, "m");
    input.plan.legs.forEach((leg, i) => leg && place(leg, `l${i}-`));
    // Nodes and their handles.
    this.nodeScreen = null;
    const sorted = [...f.nodes].sort((a, b) => a.t - b.t);
    sorted.forEach((n, i) => {
      const s = input.plan.atNode[i];
      if (!s) return;
      const abs = add(this.bodyAbs(s.body, t), s.r);
      const p = at(abs);
      if (!p) return;
      const sel = input.selectedNode === n.id;
      const dv = norm(n.dv);
      o.place(`n${n.id}`, {
        x: p.x,
        y: p.y,
        glyph: "node",
        text: `Node · ${dv.toFixed(1)} m/s · ${dur(n.t - t)}`,
        className: sel ? "sel" : "",
        rank: 0,
      });
      if (!sel) return;
      const { P, N, R } = nodeBasis(s.r, s.v);
      const axes: NonNullable<Views["nodeScreen"]>["axes"] = [];
      ([
        [P, 0],
        [N, 1],
        [R, 2],
      ] as const).forEach(([dir, axis]) => {
        for (const sign of [1, -1] as const) {
          const tip = this.project(relKm(add(abs, scale(dir, sign * this.mapCam.dist * 60)), camAbs, true));
          if (!tip) continue;
          let dx = tip.x - p.x;
          let dy = tip.y - p.y;
          const len = Math.hypot(dx, dy);
          if (len < 1e-3) continue;
          dx /= len;
          dy /= len;
          axes.push({ axis, sign, dx, dy });
          const names = ["pro", "normal", "rout"];
          const anti = ["retro", "anti", "rin"];
          const marks = ["⊙", "▲", "◇"];
          const antiMarks = ["⊗", "▼", "◈"];
          o.place(`h${axis}${sign}`, {
            x: p.x + dx * 52,
            y: p.y + dy * 52,
            text: sign > 0 ? marks[axis] : antiMarks[axis],
            className: `handle hk-${sign > 0 ? names[axis] : anti[axis]}`,
            rank: -1,
          });
        }
      });
      this.nodeScreen = { id: n.id, x: p.x, y: p.y, axes };
    });
    o.end();
  }

  /** The time on the drawn path nearest a screen point, within `radius` px. */
  pick(x: number, y: number, radius = 14): number | null {
    let best: number | null = null;
    let bd = radius;
    for (const k of this.picks) {
      const p = this.projectThree(k.p);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) {
        bd = d;
        best = k.t;
      }
    }
    return best;
  }

  private projectThree(local: THREE.Vector3): { x: number; y: number } | null {
    // `local` is in the root's (physics) axes; turn it as the root does.
    const v = new THREE.Vector3(local.x, local.z, -local.y).applyMatrix4(this.camera.matrixWorldInverse);
    if (v.z > -1e-9) return null;
    v.applyMatrix4(this.camera.projectionMatrix);
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height };
  }

  dispose() {
    this.overlay.clear();
    this.craft.dispose();
    for (const b of this.bodies) {
      b.materials.forEach((m) => m.dispose());
      b.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    for (const c of this.chart) {
      c.disc.geometry.dispose();
      c.disc.material.dispose();
      c.rings.forEach((r) => r.dispose());
      c.soi?.dispose();
    }
    this.bodyOrbits.forEach((o) => o.line.dispose());
    this.pathLines.forEach((l) => l.dispose());
    this.stars.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.stars.materials.forEach((m) => m.dispose());
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Which labels give way when they overlap: lower ranks keep their text. */
function markerRank(m: Marker): number {
  switch (m.kind) {
    case "closest":
    case "impact":
      return 2;
    case "enter":
    case "exit":
      return 3;
    case "Ap":
    case "Pe":
      return 3;
    default:
      return 6;
  }
}

function markerGlyph(m: Marker): string {
  switch (m.kind) {
    case "Ap":
    case "Pe":
      return "tick";
    case "AN":
    case "DN":
      return "nodeline";
    case "closest":
      return "closest";
    case "impact":
      return "impact";
    default:
      return "soi";
  }
}

function markerText(m: Marker, now: number, sys: System, seg: Segment): string {
  const inT = dur(m.t - now);
  switch (m.kind) {
    case "Ap":
      return `Ap ${fmtDist(m.value)} · ${inT}`;
    case "Pe":
      return `Pe ${fmtDist(m.value)} · ${inT}`;
    case "AN":
      return `AN ${((m.value * 180) / Math.PI).toFixed(1)}°`;
    case "DN":
      return `DN`;
    case "closest":
      return `Closest ${fmtDist(m.value)} · ${inT}`;
    case "impact":
      return `Impact · ${inT}`;
    case "enter":
      return `Enter ${sys.bodies[seg.next ?? seg.body].name} · ${inT}`;
    case "exit":
      return `Leave ${sys.bodies[seg.body].name} · ${inT}`;
  }
}

export { circle };

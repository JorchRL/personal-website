// The explorer's controller: it owns the clock, the place, the camera and
// the mode, turns input into camera moves, decides what each frame draws,
// places the labels, and reports a snapshot for the panels a few times a
// second. It knows nothing of React; Live.tsx mounts it and calls its methods.
//
// Modes:
//   sky       — on the ground at the Sun's position (the parallax of a planet's
//               orbit is nothing at these distances), looking by azimuth and
//               altitude; the air refracts, dims and lights the sky.
//   leaving   — 2.5 s: the air and the ground fade, the camera starts to move.
//   flight    — free flight in parsecs, the stars at their 3D positions.
//   travel    — the autopilot to a star (or back to the Sun), then a turn to look back.
//   landing   — 2 s: the air and the ground return, the view turns upright.

import { FrameMeter, Governor, gpuName } from "../../kit/meter";
import { frameLoop, gpuPacer, ownedBy, prefersReducedMotion } from "../../kit/webgl";
import { constellationAt } from "../sky/boundaries";
import { countBrighterThan, starLabel, type Catalogue } from "../sky/catalogue";
import { altAz, horizonVec, j2000ToHorizon, J2000_TO_ECLIPTIC, J2000_TO_GALACTIC } from "../sky/frames";
import { LY_PER_PC, apparentMagnitude, distanceRangePc } from "../sky/photometry";
import { refractionDegrees, twilightLimit } from "../sky/atmosphere";
import { solarSystem, zenithFrom, type Body } from "../sky/solar-system";
import { J2000, mulVec, precessionMatrix, transpose, type Mat3, type Vec3 } from "../sky/spherical";
import { julianDate } from "../sky/time";
import { bestDarkHour, buildTour, figureCentre, type TourStop } from "../sky/tour";
import { quizRound } from "../sky/quiz";
import {
  focalPx,
  forward,
  lookAlong,
  project,
  skyRotation,
  slerpRotation,
  turn,
  unproject,
  type Camera,
} from "./camera";
import { polyline, starPosition } from "./geometry";
import { createLabelLayer, type Label } from "./labels";
import { DEFAULT_PLACE, openingTime, openingView, type Observer } from "./places";
import { createRenderer, type LineLayer } from "./renderer";

export type Toggles = {
  atmosphere: boolean;
  refraction: boolean;
  twinkle: boolean;
  milkyWay: boolean;
  tonemap: boolean;
  glow: boolean;
  figures: boolean;
  boundaries: boolean;
  names: boolean;
  equatorial: boolean;
  ecliptic: boolean;
  horizonGrid: boolean;
  planets: boolean;
  adaptive: boolean;
};

export const DEFAULT_TOGGLES: Toggles = {
  atmosphere: true,
  refraction: true,
  twinkle: true,
  milkyWay: true,
  tonemap: true,
  glow: true,
  figures: true,
  boundaries: false,
  names: true,
  equatorial: false,
  ecliptic: false,
  horizonGrid: false,
  planets: true,
  adaptive: true,
};

export type Quality = "auto" | "low" | "medium" | "high";
export type Mode = "sky" | "leaving" | "flight" | "travel" | "landing";
export type Selection = { kind: "star"; index: number } | { kind: "constellation"; index: number } | { kind: "body"; id: Body["id"] } | null;

export type QuizState = {
  answer: number;
  asked: number;
  right: number;
  result: null | { correct: boolean; picked: number };
  available: number;
};

export type Snapshot = {
  ready: boolean;
  mode: Mode;
  ms: number;
  playing: boolean;
  rate: number;
  place: Observer;
  limit: number;
  effectiveLimit: number;
  visible: number;
  inSky: number;
  drawn: number;
  frameMs: number | null;
  gpuMs: number | null;
  scale: number;
  gpu: string;
  floatTarget: boolean;
  toggles: Toggles;
  quality: Quality;
  qualityResolved: Exclude<Quality, "auto">;
  view: { az: number; alt: number; fov: number };
  selection: Selection;
  selectionAltAz: { alt: number; az: number } | null;
  selectionDistancePc: number | null;
  hover: number;
  distancePc: number;
  speed: number;
  sunAlt: number;
  scaleBar: { px: number; label: string };
  tour: { stops: TourStop[]; index: number } | null;
  quiz: QuizState | null;
  notice: string | null;
  reduced: boolean;
  openedMoved: boolean;
};

type Callbacks = {
  onSnapshot: (s: Snapshot) => void;
  onReady: () => void;
  onLost: () => void;
};

export type StartOptions = {
  ms?: number;
  place?: Observer;
  view?: { az: number; alt: number; fov: number };
  limit?: number;
};

const QUALITY = {
  low: { ratio: 1, octaves: 3 },
  medium: { ratio: 1.5, octaves: 4 },
  high: { ratio: 2, octaves: 5 },
} as const;

/** Sim-seconds per real second for the rate buttons. */
export const RATES = [1, 60, 600, 3600, 21600];

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const wrap360 = (x: number) => ((x % 360) + 360) % 360;
const wrap180 = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
const DEG = Math.PI / 180;
const CARDINALS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const PAPER: Vec3 = [0.86, 0.89, 0.91];
const ACCENT: Vec3 = [1.0, 0.247, 0.059];

function detectQuality(gl: WebGL2RenderingContext): Exclude<Quality, "auto"> {
  const name = gpuName(gl);
  if (/software|swiftshader|llvmpipe/i.test(name)) return "low";
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  if (coarse || window.innerWidth < 700) return "medium";
  return "high";
}

export function createSky(
  canvas: HTMLCanvasElement,
  labelsEl: HTMLElement,
  cat: Catalogue,
  callbacks: Callbacks,
  options: StartOptions = {},
) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  if (!gl) throw new Error("WebGL2 is not available");
  const owned = ownedBy(gl);
  let quality: Quality = "auto";
  let resolved = detectQuality(gl);
  let renderer: ReturnType<typeof createRenderer>;
  try {
    renderer = createRenderer(gl, owned, cat, QUALITY[resolved].octaves);
  } catch (error) {
    owned.release();
    throw error;
  }
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  const governor = new Governor(1, 0.5, 1, 10);
  const labels = createLabelLayer(labelsEl);
  const gpu = gpuName(gl);
  let reduced = prefersReducedMotion();

  // ---- state ----
  const place: Observer = options.place ?? DEFAULT_PLACE;
  const opening = options.ms !== undefined ? { ms: options.ms, moved: false } : openingTime(Date.now(), place);
  const s = {
    mode: "sky" as Mode,
    ms: opening.ms,
    playing: false,
    rate: 60,
    place,
    limit: options.limit ?? 6.5,
    toggles: { ...DEFAULT_TOGGLES },
    view: { az: 180, alt: 30, fov: 80 },
    viewTarget: null as null | { az: number; alt: number; fov: number },
    cam: { pos: [0, 0, 0], rot: [1, 0, 0, 0, 1, 0, 0, 0, 1], fov: 80 } as Camera,
    ground: 1,
    selection: null as Selection,
    hover: -1,
    speed: 30, // light-years per second
    move: { forward: 0, right: 0, up: 0, roll: 0, yaw: 0, pitch: 0 },
    path: [] as Vec3[],
    transition: null as null | {
      kind: "leaving" | "travel" | "landing";
      t: number;
      duration: number;
      fromPos: Vec3;
      toPos: Vec3;
      fromRot: Mat3;
      midRot: Mat3;
      toRot: Mat3;
      fromFov: number;
      toFov: number;
    },
    tour: null as null | { stops: TourStop[]; index: number },
    quiz: null as null | QuizState,
    quizSeed: Math.floor(opening.ms / 86400000),
    savedToggles: null as null | Pick<Toggles, "figures" | "names">,
    notice: opening.moved ? "It is daytime there now, so the sky opens at tonight’s first dark hour." : (null as string | null),
  };
  // Opening view: toward the best-placed showpiece, wide, the horizon low in the frame.
  let W = 1;
  let H = 1;
  let cssW = 1;
  let cssH = 1;
  const verticalHalf = (fov: number) => {
    const t = Math.tan((fov * DEG) / 2);
    return Math.atan((t * cssH) / Math.min(cssW, cssH)) / DEG;
  };
  const sizeNow = () => {
    const box = canvas.getBoundingClientRect();
    cssW = Math.max(1, box.width);
    cssH = Math.max(1, box.height);
  };
  sizeNow();
  if (options.view) s.view = { ...options.view };
  else {
    const fov = cssW < cssH ? 75 : 80;
    const v = openingView(cat, s.ms, place, verticalHalf(fov));
    s.view = { az: v.az, alt: v.alt, fov };
  }

  // Per-constellation alphas, eased toward their targets each frame.
  const figureAlpha = new Float32Array(90);
  const boundaryAlpha = new Float32Array(90);
  const labelAlpha = new Float32Array(90);
  const centres = cat.constellations.map((_, k) => figureCentre(cat, k));
  // The 3D centre of each figure: where its label sits in flight.
  const centres3d: Vec3[] = cat.constellations.map((c) => {
    const ids = [...new Set(c.lines)];
    const sum: Vec3 = [0, 0, 0];
    for (const i of ids) {
      const p = starPosition(cat, i);
      for (let a = 0; a < 3; a++) sum[a] += p[a] / ids.length;
    }
    return sum;
  });

  // ---- sizing ----
  const resize = () => {
    sizeNow();
    const dpr = window.devicePixelRatio || 1;
    const ratio = Math.min(dpr, QUALITY[resolved].ratio) * (s.toggles.adaptive ? governor.scale : 1);
    const w = Math.max(1, Math.round(cssW * ratio));
    const h = Math.max(1, Math.round(cssH * ratio));
    if (w !== W || h !== H) {
      W = canvas.width = w;
      H = canvas.height = h;
    }
    dirty = true;
  };

  // ---- derived per frame ----
  let horizon: Mat3 = j2000ToHorizon(s.ms, s.place);
  let bodies: Body[] = [];
  let sunH: Vec3 = [0, 0, -1];
  let moonH: Vec3 = [0, 0, -1];
  let sunAlt = -90;
  let effectiveLimit = s.limit;
  let lastAstroMs = NaN;
  let lastAstroPlace: Observer | null = null;
  const updateAstronomy = () => {
    if (s.ms === lastAstroMs && s.place === lastAstroPlace) return;
    lastAstroMs = s.ms;
    lastAstroPlace = s.place;
    horizon = j2000ToHorizon(s.ms, s.place);
    bodies = solarSystem(s.ms, zenithFrom(horizon));
    sunH = mulVec(horizon, bodies[0].dir);
    moonH = mulVec(horizon, bodies[1].dir);
    sunAlt = altAz(sunH).alt;
  };
  const limitNow = () => {
    if (s.ground <= 0) return s.limit;
    const moon = bodies[1];
    const moonUp = clamp((altAz(moonH).alt + 2) / 12, 0, 1);
    const sky = s.toggles.atmosphere ? twilightLimit(sunAlt, s.limit) - 1.2 * moon.phase * moonUp : s.limit;
    return s.limit + (sky - s.limit) * s.ground;
  };

  const syncSkyCamera = () => {
    s.cam.pos = [0, 0, 0];
    s.cam.rot = skyRotation(s.view.alt, s.view.az, horizon);
    s.cam.fov = s.view.fov;
  };

  // ---- counting what is visible (a few times a second) ----
  let visible = 0;
  let inSky = 0;
  let drawn = 0;
  const count = () => {
    if (s.ground >= 0.5) {
      const k = countBrighterThan(cat, effectiveLimit + 0.01);
      inSky = countBrighterThan(cat, s.limit);
      let n = 0;
      for (let i = 0; i < k; i++) {
        const h = mulVec(horizon, [cat.dir[i * 3], cat.dir[i * 3 + 1], cat.dir[i * 3 + 2]]);
        const alt = Math.asin(clamp(h[2], -1, 1)) / DEG;
        const app = alt + (s.toggles.refraction ? refractionDegrees(alt) : 0);
        if (app < 0) continue;
        const ext = s.toggles.atmosphere ? 0.2 * (1 / (Math.sin(Math.max(app, 0) * DEG) + 0.50572 * Math.pow(app + 6.07995, -1.6364)) - 1) : 0;
        if (cat.mag[i] + ext <= effectiveLimit) n++;
      }
      visible = n;
      drawn = k;
    } else {
      let n = 0;
      const p = s.cam.pos;
      for (let i = 0; i < cat.count; i++) {
        const q = starPosition(cat, i);
        const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        if (apparentMagnitude(cat.absMag[i], d) <= effectiveLimit) n++;
      }
      visible = n;
      inSky = n;
      drawn = cat.count + 1;
    }
  };

  // ---- the frame ----
  let dirty = true;
  let ready = false;
  let frameNo = 0;
  let last = 0;
  let clock = 0;
  let lastCount = 0;
  let lastSnap = 0;
  let lastPathPush: Vec3 = [0, 0, 0];

  let noticeShown: string | null = null;
  let noticeAt = 0;
  const step = (dt: number) => {
    // A notice stays ten seconds.
    if (s.notice !== noticeShown) {
      noticeShown = s.notice;
      noticeAt = clock;
    } else if (s.notice && clock - noticeAt > 10) {
      s.notice = null;
      noticeShown = null;
      publish(performance.now(), true);
    }
    if (s.playing && s.mode !== "travel") {
      s.ms += dt * 1000 * s.rate;
      dirty = true;
    }
    updateAstronomy();

    // Sky view easing toward a target.
    if (s.viewTarget) {
      const t = s.viewTarget;
      const k = reduced ? 1 : 1 - Math.exp(-dt * 4.5);
      s.view.az = wrap360(s.view.az + wrap180(t.az - s.view.az) * k);
      s.view.alt += (t.alt - s.view.alt) * k;
      s.view.fov += (t.fov - s.view.fov) * k;
      if (Math.abs(wrap180(t.az - s.view.az)) < 0.01 && Math.abs(t.alt - s.view.alt) < 0.01 && Math.abs(t.fov - s.view.fov) < 0.01)
        s.viewTarget = null;
      dirty = true;
    }

    // Transitions.
    const tr = s.transition;
    if (tr) {
      tr.t = reduced ? 1 : Math.min(1, tr.t + dt / tr.duration);
      const e = ease(tr.t);
      if (tr.kind === "leaving") {
        s.ground = 1 - e;
        const speedPc = (s.speed / LY_PER_PC) * tr.t * tr.t;
        const f = forward(s.cam.rot);
        for (let a = 0; a < 3; a++) s.cam.pos[a] += f[a] * speedPc * dt;
        s.cam.fov = tr.fromFov + (tr.toFov - tr.fromFov) * e;
      } else {
        for (let a = 0; a < 3; a++) s.cam.pos[a] = tr.fromPos[a] + (tr.toPos[a] - tr.fromPos[a]) * e;
        // Turn toward the destination in the first quarter, then toward the final view in the last third.
        const a1 = clamp(tr.t / 0.25, 0, 1);
        const a2 = clamp((tr.t - 0.66) / 0.34, 0, 1);
        s.cam.rot = a2 > 0 ? slerpRotation(tr.midRot, tr.toRot, ease(a2)) : slerpRotation(tr.fromRot, tr.midRot, ease(a1));
        s.cam.fov = tr.fromFov + (tr.toFov - tr.fromFov) * e;
        if (tr.kind === "landing") s.ground = ease(clamp((tr.t - 0.55) / 0.45, 0, 1));
      }
      dirty = true;
      if (tr.t >= 1) {
        s.transition = null;
        if (tr.kind === "leaving") s.mode = "flight";
        else if (tr.kind === "travel") s.mode = "flight";
        else {
          // Landed: the camera's forward becomes the sky view's azimuth and altitude.
          const h = altAz(mulVec(horizon, forward(s.cam.rot)));
          s.view = { az: h.az, alt: clamp(h.alt, -10, 89.5), fov: s.cam.fov };
          s.ground = 1;
          s.mode = "sky";
          s.path = [];
          renderer.setDynamic("path", new Float32Array(0));
        }
        publish(performance.now(), true);
      }
    }

    // Free flight by keys or the hold buttons.
    if (s.mode === "flight" && !tr) {
      const m = s.move;
      if (m.yaw || m.pitch || m.roll) s.cam.rot = turn(s.cam.rot, m.yaw * dt * 0.9, m.pitch * dt * 0.9, m.roll * dt * 1.2);
      if (m.forward || m.right || m.up) {
        const speedPc = s.speed / LY_PER_PC;
        const r = s.cam.rot;
        for (let a = 0; a < 3; a++)
          s.cam.pos[a] += (-r[6 + a] * m.forward + r[a] * m.right + r[3 + a] * m.up) * speedPc * dt;
      }
      if (m.yaw || m.pitch || m.roll || m.forward || m.right || m.up) dirty = true;
    }
    if (s.mode === "sky" && !tr) syncSkyCamera();
    if (s.mode === "leaving" || s.mode === "flight" || s.mode === "travel") recordPath();

    // Highlights.
    const sel = s.selection?.kind === "constellation" ? s.selection.index : s.selection?.kind === "star" ? cat.con[s.selection.index] : -1;
    const quizHide = s.quiz && !s.quiz.result;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 9);
    let moving = false;
    for (let c = 0; c < cat.constellations.length; c++) {
      const focus = c === s.hover || c === sel;
      const revealed = s.quiz?.result && c === s.quiz.answer;
      // In flight every figure crowds around the Sun's direction, so the others step back.
      const fT = quizHide ? 0 : revealed ? 1 : focus ? 0.85 : s.toggles.figures ? 0.1 + 0.12 * s.ground : 0;
      const bT = quizHide ? 0 : revealed ? 0.7 : focus && s.ground > 0.5 ? 0.55 : s.toggles.boundaries ? 0.3 : 0;
      const lT = quizHide ? 0 : revealed || focus ? 1 : s.toggles.names && s.ground > 0.5 ? 0.7 : 0;
      figureAlpha[c] += (fT - figureAlpha[c]) * k;
      boundaryAlpha[c] += (bT - boundaryAlpha[c]) * k;
      labelAlpha[c] += (lT - labelAlpha[c]) * k;
      if (Math.abs(fT - figureAlpha[c]) + Math.abs(bT - boundaryAlpha[c]) + Math.abs(lT - labelAlpha[c]) > 0.004) moving = true;
    }
    if (moving) dirty = true;
  };

  const recordPath = () => {
    const p = s.cam.pos;
    const r = Math.hypot(...p);
    const moved = Math.hypot(p[0] - lastPathPush[0], p[1] - lastPathPush[1], p[2] - lastPathPush[2]);
    if (r < 1e-6 || moved < Math.max(0.02, r * 0.01)) return;
    s.path.push([p[0], p[1], p[2]]);
    if (s.path.length > 2000) s.path.splice(1, 1);
    lastPathPush = [p[0], p[1], p[2]];
    const list: number[] = [];
    polyline(list, [[0, 0, 0], ...s.path], -1, 1);
    renderer.setDynamic("path", new Float32Array(list));
  };

  const updateUncertainty = () => {
    const sel = s.selection;
    if (sel?.kind !== "star") {
      renderer.setDynamic("uncertainty", new Float32Array(0));
      return;
    }
    const i = sel.index;
    const [near, far] = distanceRangePc(cat.plx[i], cat.plxErr[i]);
    if (!Number.isFinite(near)) {
      renderer.setDynamic("uncertainty", new Float32Array(0));
      return;
    }
    const d: Vec3 = [cat.dir[i * 3], cat.dir[i * 3 + 1], cat.dir[i * 3 + 2]];
    const farPc = Math.min(Number.isFinite(far) ? far : 5000, 5000);
    const list: number[] = [];
    polyline(list, [d.map((x) => x * near) as Vec3, d.map((x) => x * farPc) as Vec3], -1, 1);
    renderer.setDynamic("uncertainty", new Float32Array(list));
  };

  const lineLayers = (): LineLayer[] => {
    const t = s.toggles;
    const g = s.ground;
    const jd = julianDate(s.ms);
    const layers: LineLayer[] = [];
    if (t.equatorial)
      layers.push({ set: "equatorial", colour: [0.55, 0.66, 0.8], alpha: 0.2, width: 0.75, frame: precessionMatrix(jd, J2000), refract: true, below: 0.15 });
    if (t.ecliptic)
      layers.push({ set: "ecliptic", colour: [0.85, 0.72, 0.48], alpha: 0.2, width: 0.75, dash: 6, frame: transpose(J2000_TO_ECLIPTIC), refract: true, below: 0.15 });
    if (t.horizonGrid && g > 0.01)
      layers.push({ set: "horizonGrid", colour: [0.62, 0.8, 0.68], alpha: 0.22 * g, width: 0.75, frame: transpose(horizon), below: 1 });
    layers.push({ set: "boundaries", colour: PAPER, alpha: 1, width: 0.8, dash: 5, groups: boundaryAlpha, refract: true, below: 0.05 });
    layers.push({ set: "figures", colour: PAPER, alpha: 1, width: 1.05, trim: 5, groups: figureAlpha, refract: true, below: 0.05 });
    if (g > 0.01) layers.push({ set: "horizon", colour: PAPER, alpha: 0.55 * g, width: 1, frame: transpose(horizon), below: 1 });
    if (g < 0.99) {
      layers.push({ set: "path", colour: ACCENT, alpha: 0.75 * (1 - g), width: 1.2, dash: 0 });
      layers.push({ set: "uncertainty", colour: ACCENT, alpha: 0.55 * (1 - g), width: 1, dash: 3 });
    } else if (s.selection?.kind === "star") {
      layers.push({ set: "uncertainty", colour: ACCENT, alpha: 0, width: 1 });
    }
    return layers;
  };

  const draw = (now: number) => {
    effectiveLimit = limitNow();
    const t = s.toggles;
    const darkness = clamp((effectiveLimit - 4.4) / 1.9, 0, 1);
    const light = clamp((6.3 - s.limit) / 3.3, 0, 1);
    const f = focalPx(s.cam.fov, W, H);
    const px = W / cssW;
    const planets = t.planets && s.ground > 0 ? bodies.slice(2).map((b) => ({ dir: b.dir, mag: b.mag, bv: b.bv })) : [];
    renderer.draw({
      width: W,
      height: H,
      focal: f,
      px,
      view: s.cam.rot,
      horizon,
      galactic: J2000_TO_GALACTIC,
      cam: s.cam.pos,
      ground: s.ground,
      atmos: t.atmosphere,
      refract: t.refraction,
      twinkle: t.twinkle && !reduced,
      halo: t.glow,
      tonemap: t.tonemap,
      milky: t.milkyWay ? 0.16 * (s.ground > 0 ? darkness * s.ground + (1 - s.ground) : 1) : 0,
      light: t.atmosphere ? light : 0,
      limit: effectiveLimit,
      starCount: s.ground >= 0.999 ? countBrighterThan(cat, effectiveLimit + 0.01) : cat.count + 1,
      time: clock,
      sunH,
      moonH,
      moonPhase: bodies[1]?.phase ?? 0,
      sun: t.planets ? { dir: bodies[0].dir, radius: bodies[0].radius } : null,
      moon: t.planets ? { dir: bodies[1].dir, radius: bodies[1].radius } : null,
      planets,
      lines: lineLayers(),
      frameNo: frameNo++,
    });
    placeLabels(f);
    void now;
  };

  // ---- labels ----
  const toCss = (p: [number, number] | null): [number, number] | null => (p ? [(p[0] * cssW) / W, (p[1] * cssH) / H] : null);
  const refracted = (dir: Vec3): Vec3 => {
    if (s.ground <= 0 || !s.toggles.refraction) return dir;
    const h = mulVec(horizon, dir);
    const alt = Math.asin(clamp(h[2], -1, 1)) / DEG;
    const lift = (alt + refractionDegrees(alt) * s.ground) * DEG;
    const n = Math.hypot(h[0], h[1]) || 1;
    return mulVec(transpose(horizon), [(h[0] / n) * Math.cos(lift), (h[1] / n) * Math.cos(lift), Math.sin(lift)]);
  };
  const aboveGround = (dir: Vec3) => s.ground < 0.5 || mulVec(horizon, dir)[2] > -0.003;

  const placeLabels = (f: number) => {
    void f;
    const out: Label[] = [];
    const cam = s.cam;
    const inFlight = s.ground < 0.5;
    const taken: [number, number][] = [];
    // Constellations.
    for (let c = 0; c < cat.constellations.length; c++) {
      const a = labelAlpha[c];
      if (a < 0.02) continue;
      let p: [number, number] | null;
      if (inFlight) p = project(cam, centres3d[c], W, H);
      else {
        const dir = centres[c].centre;
        if (!aboveGround(dir)) continue;
        p = project(cam, refracted(dir), W, H, true);
      }
      const q = toCss(p);
      if (!q || q[0] < -60 || q[1] < -20 || q[0] > cssW + 60 || q[1] > cssH + 20) continue;
      // A label that would sit on another gives way (the one in focus never does).
      const focus = c === s.hover || (s.selection?.kind === "constellation" && s.selection.index === c);
      if (!focus && taken.some((o) => Math.abs(o[0] - q[0]) < 90 && Math.abs(o[1] - q[1]) < 16)) continue;
      taken.push(q);
      out.push({ key: `c${c}`, text: cat.constellations[c].latin, x: q[0], y: q[1], kind: "constellation", opacity: a });
    }
    // Bright stars by name, and the named stars of the constellation in focus.
    // Names would give a quiz away until it is answered.
    if ((s.toggles.names || s.selection) && !(s.quiz && !s.quiz.result)) {
      const focus = s.selection?.kind === "constellation" ? s.selection.index : s.selection?.kind === "star" ? cat.con[s.selection.index] : s.hover;
      const lim = Math.min(effectiveLimit, inFlight ? 6.5 : 7);
      const placed: [number, number][] = [];
      let n = 0;
      for (let i = 0; i < cat.count && n < 36; i++) {
        if (!cat.proper.has(i)) continue;
        const inFocus = cat.con[i] === focus && cat.mag[i] < 3.6;
        let m = cat.mag[i];
        let p: [number, number] | null;
        if (inFlight) {
          const q = starPosition(cat, i);
          m = apparentMagnitude(cat.absMag[i], Math.hypot(q[0] - cam.pos[0], q[1] - cam.pos[1], q[2] - cam.pos[2]));
          if (!(m < (s.toggles.names ? 1.6 : -9) || inFocus) || m > lim) continue;
          p = project(cam, q, W, H);
        } else {
          if (!((s.toggles.names && m < 1.6) || inFocus) || m > lim) continue;
          const dir: Vec3 = [cat.dir[i * 3], cat.dir[i * 3 + 1], cat.dir[i * 3 + 2]];
          if (!aboveGround(dir)) continue;
          p = project(cam, refracted(dir), W, H, true);
        }
        const q = toCss(p);
        if (!q || q[0] < -40 || q[1] < -20 || q[0] > cssW + 40 || q[1] > cssH + 20) continue;
        // Brightest first: a fainter star's name gives way to a brighter one's within 14 px.
        if (placed.some((o) => Math.abs(o[0] - q[0]) < 60 && Math.abs(o[1] - q[1]) < 14)) continue;
        placed.push(q);
        out.push({ key: `s${i}`, text: starLabel(cat, i), x: q[0], y: q[1], kind: "star", opacity: 0.85 });
        n++;
      }
    }
    // The Sun, Moon and planets, on the ground.
    if (!inFlight && s.toggles.planets && s.toggles.names) {
      for (const b of bodies) {
        if (b.id !== "sun" && b.id !== "moon" && b.mag > effectiveLimit) continue;
        if (!aboveGround(b.dir)) continue;
        const q = toCss(project(cam, refracted(b.dir), W, H, true));
        if (q) out.push({ key: `b${b.id}`, text: b.name, x: q[0], y: q[1], kind: "planet", opacity: s.ground });
      }
    }
    // Cardinal points along the horizon.
    if (s.ground > 0.05) {
      CARDINALS.forEach((name, k) => {
        const dir = mulVec(transpose(horizon), horizonVec(0, k * 45));
        const q = toCss(project(cam, dir, W, H, true));
        if (q) out.push({ key: `k${name}`, text: name, x: q[0], y: q[1], kind: "cardinal", opacity: s.ground * (name.length === 1 ? 1 : 0.6) });
      });
    }
    // In flight: the Sun, or an arrow toward it at the edge.
    if (s.ground < 0.95) {
      const q = toCss(project(cam, [0, 0, 0], W, H));
      const dLy = Math.hypot(...cam.pos) * LY_PER_PC;
      const text = `Sun · ${dLy < 10 ? dLy.toFixed(2) : Math.round(dLy).toLocaleString("en-US")} ly`;
      if (q && q[0] > 8 && q[1] > 8 && q[0] < cssW - 8 && q[1] < cssH - 8)
        out.push({ key: "sun", text, x: q[0], y: q[1], kind: "sun", opacity: 1 - s.ground });
      else {
        // Direction to the Sun in camera space, to the screen's edge.
        const v = mulVec(cam.rot, [-cam.pos[0], -cam.pos[1], -cam.pos[2]]);
        const ang = Math.atan2(-v[1], v[0]);
        // Kept inside the stage with room for the label's width.
        const rx = cssW / 2 - 80;
        const ry = cssH / 2 - 24;
        const t = Math.min(Math.abs(rx / Math.cos(ang)), Math.abs(ry / Math.sin(ang)));
        out.push({ key: "sunArrow", text: text, x: cssW / 2 + Math.cos(ang) * t, y: cssH / 2 + Math.sin(ang) * t, kind: "arrow", opacity: 1 - s.ground, angle: 0 });
      }
    }
    // The selection's marker.
    const target = selectionPoint();
    if (target) {
      const q = toCss(target);
      if (q) out.push({ key: "sel", text: "", x: q[0], y: q[1], kind: "selected", opacity: 1 });
    }
    labels.update(out);
  };

  /** The selection's screen position (device pixels), if on screen. */
  const selectionPoint = (): [number, number] | null => {
    const sel = s.selection;
    if (!sel) return null;
    if (sel.kind === "star") {
      if (s.ground < 0.5) return project(s.cam, starPosition(cat, sel.index), W, H);
      const dir: Vec3 = [cat.dir[sel.index * 3], cat.dir[sel.index * 3 + 1], cat.dir[sel.index * 3 + 2]];
      return aboveGround(dir) ? project(s.cam, refracted(dir), W, H, true) : null;
    }
    if (sel.kind === "body") {
      const b = bodies.find((x) => x.id === sel.id);
      return b && s.ground > 0.5 && aboveGround(b.dir) ? project(s.cam, refracted(b.dir), W, H, true) : null;
    }
    return null;
  };

  // ---- publishing ----
  const scaleBar = (): { px: number; label: string } => {
    const f = focalPx(s.cam.fov, cssW, cssH);
    if (s.ground >= 0.5) {
      // On the ground, the bar is an angle at the centre of the view.
      const steps = [0.5, 1, 2, 5, 10, 15, 20, 30, 45];
      const deg = steps.find((d) => Math.tan(d * DEG) * f >= 60) ?? 45;
      return { px: Math.tan(deg * DEG) * f, label: `${deg}°` };
    }
    // In flight, a length at the depth of what is selected, or of the Sun.
    const ref: Vec3 = s.selection?.kind === "star" ? starPosition(cat, s.selection.index) : [0, 0, 0];
    const depth = Math.max(1e-6, Math.hypot(ref[0] - s.cam.pos[0], ref[1] - s.cam.pos[1], ref[2] - s.cam.pos[2]));
    const pxPerLy = f / (depth * LY_PER_PC);
    const nice = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    const ly = nice.find((v) => v * pxPerLy >= 60) ?? 5000;
    const what = s.selection?.kind === "star" ? starLabel(cat, s.selection.index) : "the Sun";
    return { px: ly * pxPerLy, label: `${ly.toLocaleString("en-US")} ly at ${what}’s distance` };
  };

  const snapshot = (): Snapshot => {
    const sel = s.selection;
    let selectionAltAz: Snapshot["selectionAltAz"] = null;
    let selectionDistancePc: number | null = null;
    if (sel?.kind === "star") {
      const dir: Vec3 = [cat.dir[sel.index * 3], cat.dir[sel.index * 3 + 1], cat.dir[sel.index * 3 + 2]];
      selectionAltAz = altAz(mulVec(horizon, dir));
      const p = starPosition(cat, sel.index);
      selectionDistancePc = Math.hypot(p[0] - s.cam.pos[0], p[1] - s.cam.pos[1], p[2] - s.cam.pos[2]);
    } else if (sel?.kind === "body") {
      const b = bodies.find((x) => x.id === sel.id);
      if (b) selectionAltAz = altAz(mulVec(horizon, b.dir));
    } else if (sel?.kind === "constellation") selectionAltAz = altAz(mulVec(horizon, centres[sel.index].centre));
    const view = s.ground >= 0.5 ? s.view : { ...altAz(mulVec(horizon, forward(s.cam.rot))), fov: s.cam.fov };
    return {
      ready,
      mode: s.mode,
      ms: s.ms,
      playing: s.playing,
      rate: s.rate,
      place: s.place,
      limit: s.limit,
      effectiveLimit,
      visible,
      inSky,
      drawn,
      frameMs: meter.frameMs,
      gpuMs: meter.gpuMs,
      scale: W / cssW,
      gpu,
      floatTarget: renderer.floatTarget,
      toggles: { ...s.toggles },
      quality,
      qualityResolved: resolved,
      view: { az: view.az, alt: view.alt, fov: view.fov },
      selection: sel,
      selectionAltAz,
      selectionDistancePc,
      hover: s.hover,
      distancePc: Math.hypot(...s.cam.pos),
      speed: s.speed,
      sunAlt,
      scaleBar: scaleBar(),
      tour: s.tour,
      quiz: s.quiz ? { ...s.quiz } : null,
      notice: s.notice,
      reduced,
      openedMoved: opening.moved,
    };
  };

  const publish = (now: number, force = false) => {
    if (!force && now - lastSnap < 200) return;
    lastSnap = now;
    canvas.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
    canvas.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
    canvas.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
    canvas.dataset.scale = (W / cssW).toFixed(3);
    canvas.dataset.stars = String(drawn);
    callbacks.onSnapshot(snapshot());
  };

  const animating = () =>
    !reduced &&
    (s.playing ||
      s.transition !== null ||
      s.viewTarget !== null ||
      s.mode === "flight" ||
      (s.toggles.twinkle && s.ground > 0.5 && s.toggles.atmosphere) ||
      Object.values(s.move).some((v) => v !== 0));

  const loop = frameLoop(canvas, (now) => {
    if (gl.isContextLost()) return false;
    if (pacer.behind()) return true;
    const gap = !last || now - last > 250;
    if (gap) meter.pause();
    const dt = gap ? 1 / 60 : (now - last) / 1000;
    last = now;
    clock += dt;
    step(dt);
    const anim = animating();
    if (anim || dirty) {
      meter.begin(now);
      draw(now);
      meter.end();
      pacer.fence();
      dirty = false;
      if (!ready) {
        ready = true;
        count();
        callbacks.onReady();
        publish(now, true);
      }
    }
    if (now - lastCount > 300) {
      lastCount = now;
      count();
    }
    if (anim && s.toggles.adaptive && governor.update(meter)) resize();
    publish(now);
    return anim || dirty;
  });

  const wake = () => {
    dirty = true;
    loop.wake();
  };
  const changed = () => {
    wake();
    publish(performance.now(), true);
  };

  // ---- input ----
  let drag: null | { id: number; x: number; y: number; moved: number; startX: number; startY: number } = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: null | { d: number; fov: number } = null;

  const local = (e: PointerEvent | WheelEvent | MouseEvent) => {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top] as [number, number];
  };

  const lookBy = (dxPx: number, dyPx: number) => {
    const f = focalPx(s.cam.fov, cssW, cssH);
    if (s.ground >= 0.5 && s.mode === "sky") {
      s.viewTarget = null;
      s.view.az = wrap360(s.view.az - (dxPx / f / DEG) * 1);
      s.view.alt = clamp(s.view.alt + dyPx / f / DEG, -20, 89.9);
    } else if (s.mode === "flight") {
      s.cam.rot = turn(s.cam.rot, -dxPx / f, -dyPx / f, 0);
    }
    wake();
  };

  const zoomBy = (factor: number) => {
    if (s.mode === "sky") {
      const target = s.viewTarget ?? s.view;
      s.viewTarget = { ...target, az: target.az, fov: clamp(target.fov * factor, 2, 120) };
      if (reduced) s.view.fov = s.viewTarget.fov;
    } else if (s.mode === "flight") s.cam.fov = clamp(s.cam.fov * factor, 10, 120);
    changed();
  };

  const onPointerDown = (e: PointerEvent) => {
    canvas.focus({ preventScroll: true });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: s.mode === "sky" ? s.view.fov : s.cam.fov };
      drag = null;
      return;
    }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, startX: e.clientX, startY: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const fov = clamp((pinch.fov * pinch.d) / Math.max(d, 1), 2, 120);
      if (s.mode === "sky") {
        s.viewTarget = null;
        s.view.fov = fov;
      } else if (s.mode === "flight") s.cam.fov = clamp(fov, 10, 120);
      wake();
      return;
    }
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY));
      if (drag.moved > 4) lookBy(dx, dy);
      return;
    }
    if (e.pointerType === "mouse") hoverAt(...local(e));
  };
  const onPointerUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag && drag.id === e.pointerId) {
      if (drag.moved <= 4) clickAt(...local(e));
      drag = null;
    }
  };
  const onWheel = (e: WheelEvent) => {
    // The wheel scrolls the page until the sky has been clicked (focused); a pinch on a trackpad zooms at once.
    if (document.activeElement !== canvas && !e.ctrlKey) return;
    e.preventDefault();
    zoomBy(Math.exp(e.deltaY * 0.0015));
  };

  let lastHover = 0;
  const hoverAt = (x: number, y: number) => {
    const now = performance.now();
    if (now - lastHover < 40) return;
    lastHover = now;
    let k = -1;
    if (s.ground >= 0.5 && !s.quiz) {
      const dir = unrefract(unproject(s.cam, (x * W) / cssW, (y * H) / cssH, W, H));
      k = constellationAt(cat, dir);
    }
    if (k !== s.hover) {
      s.hover = k;
      changed();
    }
  };
  const unrefract = (dir: Vec3): Vec3 => {
    if (!s.toggles.refraction || s.ground < 0.5) return dir;
    const h = mulVec(horizon, dir);
    const app = Math.asin(clamp(h[2], -1, 1)) / DEG;
    const alt = (app - refractionDegrees(app - refractionDegrees(app))) * DEG;
    const n = Math.hypot(h[0], h[1]) || 1;
    return mulVec(transpose(horizon), [(h[0] / n) * Math.cos(alt), (h[1] / n) * Math.cos(alt), Math.sin(alt)]);
  };

  /** The star or body nearest a screen point (CSS pixels), within 16 px. */
  const pick = (x: number, y: number): Selection => {
    const px = (x * W) / cssW;
    const py = (y * H) / cssH;
    const radius = 16 * (W / cssW);
    let best: Selection = null;
    let bestScore = Infinity;
    const consider = (p: [number, number] | null, mag: number, sel: Selection) => {
      if (!p) return;
      const d = Math.hypot(p[0] - px, p[1] - py);
      if (d > radius) return;
      const score = d + mag * 1.5 * (W / cssW);
      if (score < bestScore) {
        bestScore = score;
        best = sel;
      }
    };
    if (s.ground >= 0.5) {
      const k = countBrighterThan(cat, effectiveLimit);
      const centre = unproject(s.cam, px, py, W, H);
      const cosMax = Math.cos((radius / focalPx(s.cam.fov, W, H)) * 1.5 + 0.01);
      for (let i = 0; i < k; i++) {
        const dot = cat.dir[i * 3] * centre[0] + cat.dir[i * 3 + 1] * centre[1] + cat.dir[i * 3 + 2] * centre[2];
        if (dot < cosMax) continue;
        const dir: Vec3 = [cat.dir[i * 3], cat.dir[i * 3 + 1], cat.dir[i * 3 + 2]];
        if (!aboveGround(dir)) continue;
        consider(project(s.cam, refracted(dir), W, H, true), cat.mag[i], { kind: "star", index: i });
      }
      if (s.toggles.planets)
        for (const b of bodies) {
          if (!aboveGround(b.dir)) continue;
          consider(project(s.cam, refracted(b.dir), W, H, true), Math.max(b.mag, -3), { kind: "body", id: b.id });
        }
    } else {
      for (let i = 0; i < cat.count; i++) {
        const q = starPosition(cat, i);
        const m = apparentMagnitude(cat.absMag[i], Math.hypot(q[0] - s.cam.pos[0], q[1] - s.cam.pos[1], q[2] - s.cam.pos[2]));
        if (m > effectiveLimit) continue;
        consider(project(s.cam, q, W, H), m, { kind: "star", index: i });
      }
    }
    return best;
  };

  const clickAt = (x: number, y: number) => {
    if (s.quiz && !s.quiz.result) {
      const dir = unrefract(unproject(s.cam, (x * W) / cssW, (y * H) / cssH, W, H));
      const picked = constellationAt(cat, dir);
      const correct = picked === s.quiz.answer;
      s.quiz = { ...s.quiz, result: { correct, picked }, right: s.quiz.right + (correct ? 1 : 0) };
      if (!correct) lookAtConstellation(s.quiz.answer, false);
      changed();
      return;
    }
    const hit = pick(x, y);
    if (hit) select(hit, false);
    else if (s.ground >= 0.5) {
      const dir = unrefract(unproject(s.cam, (x * W) / cssW, (y * H) / cssH, W, H));
      const k = constellationAt(cat, dir);
      select(k >= 0 ? { kind: "constellation", index: k } : null, false);
    } else select(null, false);
  };

  const held = new Set<string>();
  const KEYS: Record<string, [keyof typeof s.move, number]> = {
    w: ["forward", 1],
    s: ["forward", -1],
    a: ["right", -1],
    d: ["right", 1],
    r: ["up", 1],
    f: ["up", -1],
    q: ["roll", 1],
    e: ["roll", -1],
  };
  const applyKeys = () => {
    for (const key of Object.keys(s.move) as (keyof typeof s.move)[]) s.move[key] = 0;
    for (const k of held) {
      const m = KEYS[k];
      if (m) s.move[m[0]] += m[1];
      if (s.mode === "flight") {
        if (k === "arrowleft") s.move.yaw += 1;
        if (k === "arrowright") s.move.yaw -= 1;
        if (k === "arrowup") s.move.pitch += 1;
        if (k === "arrowdown") s.move.pitch -= 1;
      }
    }
    wake();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (s.mode === "sky") {
      const stepDeg = Math.max(0.5, s.view.fov / 12);
      const panKeys: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] };
      if (panKeys[k]) {
        e.preventDefault();
        const t = s.viewTarget ?? { ...s.view };
        s.viewTarget = { az: wrap360(t.az + panKeys[k][0] * stepDeg), alt: clamp(t.alt + panKeys[k][1] * stepDeg, -20, 89.9), fov: t.fov };
        if (reduced) s.view = { ...s.viewTarget };
        changed();
        return;
      }
    }
    if (k === "+" || k === "=") {
      e.preventDefault();
      zoomBy(1 / 1.25);
      return;
    }
    if (k === "-" || k === "_") {
      e.preventDefault();
      zoomBy(1.25);
      return;
    }
    if (k === " ") {
      e.preventDefault();
      api.setPlaying(!s.playing);
      return;
    }
    if (k === "escape" && s.selection) {
      select(null, false);
      return;
    }
    if (s.mode === "flight" && (KEYS[k] || k.startsWith("arrow"))) {
      e.preventDefault();
      held.add(k);
      applyKeys();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (held.delete(k)) applyKeys();
  };
  const onBlur = () => {
    held.clear();
    applyKeys();
  };

  const onLost = (event: Event) => {
    event.preventDefault();
    loop.dispose();
    callbacks.onLost();
  };
  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const onMotion = () => {
    reduced = reduceQuery.matches;
    if (reduced) s.playing = false;
    changed();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", () => {
    if (s.hover !== -1 && !drag) {
      s.hover = -1;
      changed();
    }
  });
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("blur", onBlur);
  canvas.addEventListener("webglcontextlost", onLost);
  reduceQuery.addEventListener("change", onMotion);
  const observer = new ResizeObserver(() => resize());
  observer.observe(canvas);
  updateAstronomy();
  resize();
  syncSkyCamera();

  // ---- commands ----
  const viewToward = (dir: Vec3, fov: number) => {
    const h = altAz(mulVec(horizon, dir));
    const half = verticalHalf(fov);
    // Keep the horizon in the frame for low targets.
    const alt = h.alt < half * 0.7 ? Math.max(h.alt, half * 0.55) : h.alt;
    s.viewTarget = { az: h.az, alt: clamp(alt, -10, 89.9), fov };
    if (reduced) s.view = { ...s.viewTarget };
  };

  const lookAtConstellation = (k: number, zoom = true) => {
    const { centre, radius } = centres[k];
    if (s.mode === "sky") viewToward(centre, zoom ? clamp(radius * 2.6, 25, 100) : s.view.fov);
    else if (s.mode === "flight") turnToward(centres3d[k]);
  };

  const turnToward = (point: Vec3) => {
    const dir: Vec3 = [point[0] - s.cam.pos[0], point[1] - s.cam.pos[1], point[2] - s.cam.pos[2]];
    const to = lookAlong(dir, [s.cam.rot[3], s.cam.rot[4], s.cam.rot[5]]);
    s.transition = {
      kind: "travel",
      t: 0,
      duration: 1.2,
      fromPos: [...s.cam.pos] as Vec3,
      toPos: [...s.cam.pos] as Vec3,
      fromRot: s.cam.rot,
      midRot: to,
      toRot: to,
      fromFov: s.cam.fov,
      toFov: s.cam.fov,
    };
    s.mode = "travel";
    changed();
  };

  const select = (sel: Selection, fly: boolean) => {
    s.selection = sel;
    s.notice = null;
    updateUncertainty();
    if (sel && fly) {
      if (sel.kind === "constellation") lookAtConstellation(sel.index);
      else if (sel.kind === "star") {
        const dir: Vec3 = [cat.dir[sel.index * 3], cat.dir[sel.index * 3 + 1], cat.dir[sel.index * 3 + 2]];
        if (s.mode === "sky") {
          const alt = altAz(mulVec(horizon, dir)).alt;
          if (alt < -1) s.notice = `${starLabel(cat, sel.index)} is below the horizon now.`;
          else viewToward(dir, Math.min(s.view.fov, 50));
        } else if (s.mode === "flight") turnToward(starPosition(cat, sel.index));
      } else if (sel.kind === "body" && s.mode === "sky") {
        const b = bodies.find((x) => x.id === sel.id);
        if (b) {
          if (altAz(mulVec(horizon, b.dir)).alt < -1) s.notice = `The ${b.name === "Sun" || b.name === "Moon" ? b.name : b.name} is below the horizon now.`;
          else viewToward(b.dir, Math.min(s.view.fov, 40));
        }
      }
    }
    changed();
  };

  const api = {
    catalogue: cat,
    setPlaying(on: boolean) {
      s.playing = on && !reduced;
      last = 0;
      changed();
    },
    setRate(rate: number) {
      s.rate = rate;
      changed();
    },
    setTime(ms: number) {
      if (!Number.isFinite(ms)) return;
      s.ms = ms;
      s.notice = null;
      changed();
    },
    now() {
      s.ms = Date.now();
      s.notice = null;
      changed();
    },
    setPlace(p: Observer) {
      s.place = p;
      s.notice = null;
      changed();
    },
    setLimit(limit: number) {
      s.limit = clamp(limit, 2, 7);
      changed();
    },
    toggle(key: keyof Toggles) {
      s.toggles[key] = !s.toggles[key];
      if (key === "adaptive") {
        governor.scale = 1;
        resize();
      }
      changed();
    },
    setQuality(q: Quality) {
      quality = q;
      resolved = q === "auto" ? detectQuality(gl) : q;
      governor.scale = 1;
      resize();
      changed();
    },
    select(sel: Selection, fly = true) {
      select(sel, fly);
    },
    /** Moves the clock to the next dark hour when the selection stands at least 15° up. */
    waitForSelection() {
      const sel = s.selection;
      const dir: Vec3 | null =
        sel?.kind === "star"
          ? [cat.dir[sel.index * 3], cat.dir[sel.index * 3 + 1], cat.dir[sel.index * 3 + 2]]
          : sel?.kind === "constellation"
            ? centres[sel.index].centre
            : null;
      if (!dir) return;
      const t = bestDarkHour(dir, s.place, s.ms, 15);
      if (t === null) {
        s.notice = "It never climbs 15° above this horizon on a dark night.";
        changed();
        return;
      }
      s.ms = t;
      updateAstronomy();
      select(sel, true);
    },
    zoom(factor: number) {
      zoomBy(factor);
    },
    look(dx: number, dy: number) {
      lookBy(dx, dy);
    },
    setMove(axis: keyof typeof s.move, value: number) {
      s.move[axis] = value;
      wake();
    },
    setSpeed(lyPerSecond: number) {
      s.speed = clamp(lyPerSecond, 0.01, 2000);
      changed();
    },
    leaveEarth() {
      if (s.mode !== "sky") return;
      s.tour = null;
      api.endQuiz();
      syncSkyCamera();
      s.playing = false;
      s.mode = "leaving";
      s.path = [];
      lastPathPush = [0, 0, 0];
      s.transition = {
        kind: "leaving",
        t: 0,
        duration: 2.6,
        fromPos: [0, 0, 0],
        toPos: [0, 0, 0],
        fromRot: s.cam.rot,
        midRot: s.cam.rot,
        toRot: s.cam.rot,
        fromFov: s.cam.fov,
        toFov: clamp(s.cam.fov, 50, 80),
      };
      s.hover = -1;
      changed();
    },
    travelTo(i: number) {
      if (s.mode !== "flight") return;
      const star = starPosition(cat, i);
      const r = Math.hypot(...star);
      const u: Vec3 = [star[0] / r, star[1] / r, star[2] / r];
      // Stop 0.03 pc (about 6,000 au) short of the star, on the Sun's side, so that looking back the star is behind.
      const stop: Vec3 = [star[0] - u[0] * 0.03, star[1] - u[1] * 0.03, star[2] - u[2] * 0.03];
      const from: Vec3 = [...s.cam.pos] as Vec3;
      const dist = Math.hypot(stop[0] - from[0], stop[1] - from[1], stop[2] - from[2]);
      const up: Vec3 = [s.cam.rot[3], s.cam.rot[4], s.cam.rot[5]];
      s.transition = {
        kind: "travel",
        t: 0,
        duration: reduced ? 0.01 : clamp(2.5 + 1.6 * Math.log10(1 + dist * LY_PER_PC), 2.5, 8),
        fromPos: from,
        toPos: stop,
        fromRot: s.cam.rot,
        midRot: lookAlong([star[0] - from[0], star[1] - from[1], star[2] - from[2]], up),
        toRot: lookAlong([-stop[0], -stop[1], -stop[2]], up),
        fromFov: s.cam.fov,
        toFov: 70,
      };
      s.mode = "travel";
      s.selection = { kind: "star", index: i };
      updateUncertainty();
      changed();
    },
    returnHome() {
      if (s.mode !== "flight") return;
      updateAstronomy();
      const from: Vec3 = [...s.cam.pos] as Vec3;
      const dist = Math.hypot(...from);
      // Arrive facing the way the sky view will face: the current direction, made upright.
      const f = forward(s.cam.rot);
      const h = altAz(mulVec(horizon, f));
      const upright = skyRotation(clamp(h.alt, 5, 60), h.az, horizon);
      s.transition = {
        kind: "landing",
        t: 0,
        duration: reduced ? 0.01 : clamp(2.8 + 1.6 * Math.log10(1 + dist * LY_PER_PC), 2.8, 8),
        fromPos: from,
        toPos: [0, 0, 0],
        fromRot: s.cam.rot,
        midRot: dist > 1e-6 ? lookAlong([-from[0], -from[1], -from[2]], [s.cam.rot[3], s.cam.rot[4], s.cam.rot[5]]) : s.cam.rot,
        toRot: upright,
        fromFov: s.cam.fov,
        toFov: clamp(s.view.fov, 50, 90),
      };
      s.mode = "landing";
      changed();
    },
    startTour() {
      if (s.mode !== "sky") return;
      api.endQuiz();
      const stops = buildTour(cat, s.place, s.ms);
      if (!stops.length) {
        s.notice = "No stop of the tour stands high enough from here.";
        changed();
        return;
      }
      s.tour = { stops, index: 0 };
      api.tourGo(0);
    },
    tourGo(index: number) {
      if (!s.tour) return;
      const i = clamp(index, 0, s.tour.stops.length - 1);
      s.tour = { ...s.tour, index: i };
      const stop = s.tour.stops[i];
      s.ms = stop.time;
      s.playing = false;
      updateAstronomy();
      s.selection = { kind: "constellation", index: stop.index };
      updateUncertainty();
      viewToward(stop.target, stop.fov);
      changed();
    },
    endTour() {
      s.tour = null;
      changed();
    },
    startQuiz() {
      if (s.mode !== "sky") return;
      s.tour = null;
      s.selection = null;
      s.savedToggles = s.savedToggles ?? { figures: s.toggles.figures, names: s.toggles.names };
      s.quiz = { answer: -1, asked: 0, right: 0, result: null, available: 0 };
      api.quizNext();
    },
    quizNext() {
      if (!s.quiz) return;
      const avoid = s.quiz.answer >= 0 ? [s.quiz.answer] : [];
      const round = quizRound(cat, s.place, s.ms, s.quizSeed++, avoid);
      if (round.answer < 0) {
        s.notice = "No constellation with a bright star stands 25° up now: try another time.";
        s.quiz = null;
        changed();
        return;
      }
      s.quiz = { ...s.quiz, answer: round.answer, asked: s.quiz.asked + 1, result: null, available: round.candidates };
      s.hover = -1;
      changed();
    },
    endQuiz() {
      if (!s.quiz) return;
      s.quiz = null;
      s.savedToggles = null;
      changed();
    },
    dispose() {
      loop.dispose();
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("blur", onBlur);
      canvas.removeEventListener("webglcontextlost", onLost);
      reduceQuery.removeEventListener("change", onMotion);
      labels.dispose();
      pacer.dispose();
      meter.dispose();
      owned.release();
    },
  };
  return api;
}

export type Sky = ReturnType<typeof createSky>;

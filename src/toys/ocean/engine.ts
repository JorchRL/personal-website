// The running toy: it owns the GL context, the simulation, the boat's body,
// the camera and the renderer, and runs the frame. Physics steps at a fixed
// 120 Hz from an accumulator, apart from the frame rate; the sea itself has
// no state to step (each frame evaluates it at time t), except the foam.
//
// Startup never blocks the page: the programs compile in the background
// while the still shows, and the first frame is drawn only when they are
// ready. With reduced motion, time stands still and every change draws one
// frame.

import { frameLoop, getGL2, gpuPacer, ownedBy, prefersReducedMotion } from "../kit/webgl";
import { gpuName } from "../kit/meter";
import { sunLight } from "./atmosphere";
import { BEAM, LENGTH, hullPoints } from "./boat";
import { NO_CONTROLS, STEP, attitude, createBody, pointsInWorld, rotate, step, type Controls, type Sample } from "./buoyancy";
import {
  fromPose,
  invert,
  lookAt,
  multiply,
  orbitEye,
  perspective,
  rayThrough,
  rideEye,
  type Mat4,
  type Orbit,
} from "./camera";
import { bands, nyquist, type FftSize } from "./cascades";
import { gerstnerSample, gerstnerWaves, type SurfaceSample, type Wave } from "./gerstner";
import { Instruments } from "./instruments";
import { attachInput } from "./input";
import { SEA_STATES } from "./presets";
import { LEVELS, ScaleGovernor, detectQuality, type Quality } from "./quality";
import { PROBE_POINTS, Renderer, loadPrograms, type FrameInputs, type Programs } from "./renderer";
import { FftOcean, type SimPrograms } from "./simulation";
import { bandMoment, foamThreshold, jonswap, jonswapPeak, whitecapCoverage, type SeaParams } from "./spectrum";
import { INITIAL, NO_READINGS, SUN_RANGE, sunDirection, type Readings, type Settings } from "./state";

type V3 = [number, number, number];

export type OceanCallbacks = {
  onReady: () => void;
  onSettings: (s: Settings) => void;
  onReadings: (r: Readings) => void;
  onLost: (error: unknown) => void;
};

/** The sea's clock at the first frame, seconds: where the still is taken. */
const T0 = 41;
const MASS = 2400;
const FOV = (48 * Math.PI) / 180;
const NEAR = 0.3;
const FAR = 50_000;
/** GPU milliseconds a frame may take. */
const BUDGET_MS = 9;
/** Hull points, then the camera's spot, then the boat's centre. */
const CAMERA_PROBE = 15;
const CENTRE_PROBE = 16;

/** Significant wave height of a sea, m: 4 √(∫ S dω), for the subsurface term's scale. */
function significantHeight(p: SeaParams) {
  const wp = p.kind === "jonswap" ? jonswapPeak(p.wind, p.fetch) : (0.855 * 9.81) / p.wind;
  let v = 0;
  for (let w = 0.3 * wp; w < 8 * wp; w += wp * 0.01) v += jonswap(w, p.wind, p.kind === "jonswap" ? p.fetch : 1e7) * wp * 0.01;
  return 4 * Math.sqrt(v);
}

export function createOcean(canvas: HTMLCanvasElement, stage: HTMLElement, cb: OceanCallbacks) {
  const gl = getGL2(canvas);
  const owned = ownedBy(gl);
  const floats = !!gl.getExtension("EXT_color_buffer_float");
  const hdr8 = !floats;
  const phone = window.matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
  const gpu = gpuName(gl);
  // ANGLE's Metal back end answers timer queries with the time from encoding to
  // completion, not the GPU's work: on an M4 it reported 7.1 ms for an FFT update
  // that takes 1.9 ms by the wall clock. There, the GPU times are not shown and
  // the governor goes by the frame interval.
  const timerTrusted = (() => {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const raw = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    return !/Metal/i.test(raw);
  })();
  let fftTimed: number | null = null;
  const detected: Quality = detectQuality(gpu, phone);

  const settings: Settings = structuredClone(INITIAL);
  if (!floats) settings.waves = "gerstner";
  let reduced = prefersReducedMotion();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  let programs: Programs | null = null;
  let renderer: Renderer | null = null;
  let sim: FftOcean | null = null;
  let waves: Wave[] = [];
  let sea: SeaParams = seaParams();
  let hs = significantHeight(sea);
  let foam = { bias: [0.6, 0.6, 0.6], total: 0.5 };
  let disposed = false;
  let ready = false;
  let dirty = true;
  let time = T0;
  let level = LEVELS[detected];
  const governor = new ScaleGovernor(level.scale, 0.3, 1, BUDGET_MS);
  const instruments = new Instruments(gl);
  const pacer = gpuPacer(gl);

  // The boat, and the camera that looks at it.
  const startHeading = ((INITIAL.sunAz + 82) * Math.PI) / 180;
  const body = createBody(hullPoints(), MASS, [LENGTH, 1, BEAM], [0, 0, 0], -startHeading);
  const controls: Controls = { ...NO_CONTROLS };
  const orbit: Orbit = { yaw: ((INITIAL.sunAz + 4) * Math.PI) / 180, pitch: 0.12, distance: 26 };
  const rideLook = { yaw: 0, pitch: 0 };
  let rideHeading = startHeading;
  const target: V3 = [0, 0, 0];
  let camWater = 0;
  let accumulator = 0;
  const keys = { throttle: 0, rudder: 0 };

  // What the probe asks for and what came back.
  const queries = new Float32Array(PROBE_POINTS * 4);
  const hullWorld = new Float32Array(body.points.length * 3);
  const samples: Sample[] = body.points.map(() => ({ height: 0, nx: 0, ny: 1, nz: 0, vy: 0 }));
  const lastHeights = new Float32Array(body.points.length);
  let lastProbeTime = 0;
  const cpuSample: SurfaceSample = { height: 0, nx: 0, ny: 1, nz: 0 };

  function seaParams(): SeaParams {
    return {
      kind: settings.kind,
      wind: settings.wind,
      windDir: (settings.windDir * Math.PI) / 180,
      fetch: settings.fetch * 1000,
      swell: settings.swell,
      chop: settings.chop,
    };
  }

  function fftSize(): FftSize {
    return settings.fft === "auto" ? level.fft : settings.fft;
  }

  function quality(): Quality {
    return settings.quality === "auto" ? detected : settings.quality;
  }

  /** (Re)builds what depends on the quality level and the FFT size. */
  function applyQuality() {
    if (!renderer || !programs) return;
    level = LEVELS[quality()];
    governor.reset(level.scale, 1);
    renderer.setGrid(level.grid[0], level.grid[1]);
    const n = fftSize();
    if (settings.waves === "fft" && floats) {
      if (!sim || sim.n !== n) {
        sim?.dispose();
        sim = new FftOcean(gl, owned, programs as unknown as SimPrograms, n, bands());
        fftTimed = null;
        foam = foamThresholds();
        fftDue = performance.now() + 2500;
        sim.setSea(sea);
        preroll();
      }
    }
    resize();
  }

  /** Runs the foam forward a few seconds, so the first frame already has its streaks. */
  function preroll() {
    if (!sim) return;
    for (let i = 0; i < 24; i++) sim.update(time - 4 + i / 6, 1 / 6, chop(), settings.cascades, foam.bias);
  }

  let W = 0;
  let H = 0;
  function resize() {
    if (!renderer) return;
    const box = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(box.width * ratio));
    canvas.height = Math.max(1, Math.round(box.height * ratio));
    let s = governor.scale;
    const px = canvas.width * canvas.height * s * s;
    if (px > level.maxPixels) s *= Math.sqrt(level.maxPixels / px);
    W = Math.max(1, Math.round(canvas.width * s));
    H = Math.max(1, Math.round(canvas.height * s));
    renderer.setSize(W, H);
    dirty = true;
  }

  // ---- camera ----
  let viewProj: Mat4 = new Float32Array(16);
  let invViewProj: Mat4 = new Float32Array(16);
  let eye: V3 = [0, 0, 0];
  let forward: V3 = [1, 0, 0];

  function updateCamera(dt: number) {
    const att = attitude(body);
    const p = body.position;
    // The orbit follows the boat closely across the sea, and its rise and fall gently.
    const k = reduced ? 1 : 1 - Math.exp(-dt * 6);
    const ky = reduced ? 1 : 1 - Math.exp(-dt * 0.8);
    target[0] += (p[0] - target[0]) * k;
    target[2] += (p[2] - target[2]) * k;
    target[1] += (p[1] + 1.2 - target[1]) * ky;
    // The rider's heading follows the boat's, without its quick yaw.
    let turn = att.heading - rideHeading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    rideHeading += turn * (reduced ? 1 : 1 - Math.exp(-dt * 1.5));
    const view =
      settings.camera === "orbit" ? orbitEye(target, orbit) : rideEye([p[0], target[1] - 1.2, p[2]], rideHeading, rideLook);
    eye = view.eye;
    // Never under the water (the probe reads the surface under the eye).
    eye[1] = Math.max(eye[1], camWater + 1.4);
    const aspect = canvas.width / Math.max(canvas.height, 1);
    const v = lookAt(eye, view.at);
    const proj = perspective(FOV, aspect, NEAR, FAR);
    // A lens shift: on a wide stage the control sheet covers the right edge, so the
    // picture's centre moves left by a fixed part of its height (a still cropped at
    // its sides then still lines up); none on a tall one, where the sheet is a drawer.
    proj[8] = -(-0.42 * Math.max(0, Math.min(1, (aspect - 1) / 0.5))) / aspect;
    viewProj = multiply(proj, v);
    invViewProj = invert(viewProj);
    forward = [-v[2], -v[6], -v[10]];
  }

  // ---- the sea under the hull ----
  function sampleSea() {
    pointsInWorld(body, hullWorld);
    if (settings.waves === "gerstner" || !sim) {
      body.points.forEach((_, i) => {
        gerstnerSample(waves, chop(), time, hullWorld[3 * i], hullWorld[3 * i + 2], cpuSample);
        const s = samples[i];
        s.vy = reduced ? 0 : (cpuSample.height - s.height) / STEP;
        s.height = cpuSample.height;
        s.nx = cpuSample.nx;
        s.ny = cpuSample.ny;
        s.nz = cpuSample.nz;
      });
      gerstnerSample(waves, chop(), time, eye[0], eye[2], cpuSample);
      camWater = cpuSample.height;
      return;
    }
    if (!renderer?.probeFresh) return;
    const r = renderer.probeResult;
    const span = Math.max(time - lastProbeTime, 1e-3);
    body.points.forEach((_, i) => {
      const s = samples[i];
      s.height = r[4 * i];
      s.nx = r[4 * i + 1];
      s.ny = r[4 * i + 2];
      s.nz = r[4 * i + 3];
      s.vy = Math.max(-6, Math.min(6, (s.height - lastHeights[i]) / span));
      lastHeights[i] = s.height;
    });
    lastProbeTime = time;
    camWater = r[4 * CAMERA_PROBE];
  }

  /**
   * The Jacobian below which foam forms, per cascade and for the whole
   * surface: set so that the share of sea breaking follows Monahan's
   * whitecap coverage for this wind (foamThreshold in spectrum.ts), from
   * each band's mean-square slope as far as its grid resolves it.
   */
  function foamThresholds() {
    const share = whitecapCoverage(settings.wind);
    const n = fftSize();
    const mss =
      settings.waves === "fft"
        ? bands().map((b) => bandMoment(sea, Math.max(b.kLow, (2 * Math.PI) / b.L), Math.min(b.kHigh, nyquist(n, b.L)), 2, 64, 36))
        : [waves.reduce((a, w) => a + (w.amp * w.amp * w.k * w.k) / 2, 0)];
    const lambda = chop();
    const total = mss.reduce((a, b) => a + b, 0);
    return {
      bias: mss.map((m) => (lambda > 0 ? foamThreshold(lambda, m, share) : -1)),
      total: lambda > 0 ? foamThreshold(lambda, total, share) : -1,
    };
  }

  function chop() {
    return settings.choppy ? settings.chop : 0;
  }

  function probeQueries() {
    pointsInWorld(body, hullWorld);
    for (let i = 0; i < body.points.length; i++) {
      queries[4 * i] = hullWorld[3 * i];
      queries[4 * i + 1] = hullWorld[3 * i + 2];
    }
    queries[4 * CAMERA_PROBE] = eye[0];
    queries[4 * CAMERA_PROBE + 1] = eye[2];
    queries[4 * CENTRE_PROBE] = body.position[0];
    queries[4 * CENTRE_PROBE + 1] = body.position[2];
  }

  /** Puts the boat on the surface at rest (startup, reset, reduced motion's drag). */
  function settleBoat() {
    if (!renderer) return;
    let heights: number[];
    if (settings.waves === "gerstner" || !sim) {
      sampleSea();
      heights = samples.map((s) => s.height);
    } else {
      // One blocking read, at startup only: the boat must sit on the first frame's sea.
      probeQueries();
      const data = renderer.probeNow(queries, frameInputs());
      heights = body.points.map((_, i) => data[4 * i]);
      body.points.forEach((_, i) => {
        samples[i].height = data[4 * i];
        lastHeights[i] = data[4 * i];
      });
      camWater = data[4 * CAMERA_PROBE];
      lastProbeTime = time;
    }
    // Fit a plane z = a + b·x + c·z through the column bottoms' water heights (body frame).
    const pts = body.points;
    const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
    let sxx = 0;
    let sxh = 0;
    let szz = 0;
    let szh = 0;
    pts.forEach((p, i) => {
      sxx += p.x * p.x;
      sxh += p.x * (heights[i] - mean);
      szz += p.z * p.z;
      szh += p.z * (heights[i] - mean);
    });
    const pitch = Math.atan(sxh / sxx);
    const roll = Math.atan(szh / szz);
    const heading = attitude(body).heading;
    // q = yaw(−heading about y) · pitch (about z) · roll (about x)
    const qy = [0, Math.sin(-heading / 2), 0, Math.cos(-heading / 2)];
    const qz = [0, 0, Math.sin(pitch / 2), Math.cos(pitch / 2)];
    const qx = [Math.sin(-roll / 2), 0, 0, Math.cos(-roll / 2)];
    const mul = (a: number[], b: number[]) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
    body.orientation = mul(mul(qy, qz), qx) as [number, number, number, number];
    const area = pts.reduce((a, p) => a + p.area, 0);
    const avgBottom = pts.reduce((a, p) => a + p.bottom * p.area, 0) / area;
    body.position[1] = mean - avgBottom - MASS / (1025 * area);
    body.velocity = [0, 0, 0];
    body.spin = [0, 0, 0];
    target[0] = body.position[0];
    target[1] = body.position[1] + 1.2;
    target[2] = body.position[2];
  }

  // ---- the frame ----
  function frameInputs(): FrameInputs {
    const sun = sunDirection(settings.sunElev, settings.sunAz);
    const light = sunLight((settings.sunElev * Math.PI) / 180) as V3;
    const sinE = Math.max(Math.sin((settings.sunElev * Math.PI) / 180), 0);
    const lum = 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2];
    // Exposure follows the light: the sun's on a level surface, plus a floor for the sky.
    const exposure = 0.72 / (0.3 + lum * (0.03 + sinE * 0.09));
    const lamp = Math.max(0, Math.min(1, (6 - settings.sunElev) / 7)) * 5;
    const rects = inspectRects();
    return {
      viewProj,
      invViewProj,
      eye,
      forward,
      near: NEAR,
      far: FAR,
      fovY: FOV,
      sun,
      sunLight: light,
      night: Math.max(0, Math.min(1, (-settings.sunElev + 1) / 5)),
      exposure,
      toneMap: settings.toneMap,
      time,
      sim: settings.waves === "fft" ? sim : null,
      waves,
      chop: chop(),
      cascadesOn: settings.cascades,
      toggles: {
        foam: settings.foam,
        sss: settings.sss,
        refraction: settings.refraction,
        wake: settings.wake && !hdr8,
        wire: settings.wire,
      },
      waveScale: hs,
      foamBias: foam.bias,
      foamTotal: foam.total,
      fogDensity: 1 / 9000,
      boatModel: fromPose(body.position, body.orientation),
      lamp,
      inspect: settings.inspect !== "off" && rects.length ? { mode: settings.inspect, rects } : null,
    };
  }

  /** The inspection thumbnails' boxes, in canvas pixels, from the page's own boxes for them. */
  function inspectRects() {
    if (settings.inspect === "off") return [];
    const cells = stage.querySelectorAll<HTMLElement>("[data-ocean-inspect]");
    const box = canvas.getBoundingClientRect();
    const sx = canvas.width / Math.max(box.width, 1);
    const sy = canvas.height / Math.max(box.height, 1);
    return [...cells].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        x: Math.round((r.left - box.left) * sx),
        y: Math.round((r.top - box.top) * sy),
        w: Math.round(r.width * sx),
        h: Math.round(r.height * sy),
      };
    });
  }

  function render(dt: number) {
    if (!renderer) return;
    updateCamera(dt);
    const f = frameInputs();
    instruments.section("fft");
    if (f.sim) f.sim.update(time, reduced ? 0 : dt, f.chop, settings.cascades, foam.bias);
    instruments.section("render");
    renderer.updateSky(f.sun);
    if (!hdr8 && settings.wake) {
      const fwd = rotate(body.orientation, [1, 0, 0]);
      const l = Math.hypot(fwd[0], fwd[2]) || 1;
      const speed = Math.hypot(body.velocity[0], body.velocity[2]);
      renderer.updateWake({
        boat: [body.position[0], body.position[2]],
        forward: [fwd[0] / l, fwd[2] / l],
        speed,
        slam: Math.max(0, -(body.velocity[1] - (samples[7]?.vy ?? 0))),
        dt: reduced ? 0 : dt,
      });
    }
    probeQueries();
    renderer.runProbe(queries, f);
    renderer.draw(f, canvas.width, canvas.height);
  }

  /**
   * Times the FFT by the wall clock: eight updates of every cascade at the
   * current time (dt = 0, so the foam is left as it is), then a one-pixel
   * read that waits for the GPU to finish them. It holds the main thread for
   * that long (about 16 ms at 256², on an M4), so it runs once a few seconds
   * after the sea starts, after a change of FFT size, and when asked.
   */
  let fftDue = 0;
  function timeFft() {
    fftDue = 0;
    if (!sim || settings.waves !== "fft") return;
    // Reading back a texel the FFT wrote waits until the GPU has done all of it.
    const finish = () => sim!.finish();
    finish();
    const runs = 8;
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) sim.update(time, 0, chop(), settings.cascades, foam.bias);
    finish();
    fftTimed = (performance.now() - t0) / runs;
    publish();
  }

  let last = 0;
  let lastPublish = 0;
  let settledAt = performance.now() + 4000;
  const loop = frameLoop(canvas, (now) => {
    if (!ready || gl.isContextLost()) return false;
    const animate = !reduced;
    if (!animate && !dirty) return false;
    if (pacer.behind()) return true;
    const gap = !last || now - last > 250;
    if (gap) instruments.pause();
    const dt = gap ? 1 / 60 : Math.min((now - last) / 1000, 0.1);
    last = now;
    instruments.beginFrame(now);
    if (animate) {
      time += dt;
      sampleSea();
      controls.throttle = keys.throttle;
      controls.rudder = keys.rudder;
      accumulator += dt;
      let steps = 0;
      while (accumulator >= STEP && steps < 14) {
        if (settings.waves === "gerstner" || !sim) sampleSea();
        step(body, samples, controls);
        accumulator -= STEP;
        steps++;
      }
      if (steps === 14) accumulator = 0;
    }
    render(dt);
    instruments.endFrame();
    pacer.fence();
    dirty = false;
    // The governor waits out the first seconds and each change of setting: shaders
    // finish compiling on first use, and those frames say nothing about the steady cost.
    if (animate && now > settledAt && governor.update(timerTrusted ? instruments.gpuMs : null, instruments.frameMedian)) resize();
    if (animate && fftDue && now - fftDue > 0) timeFft();
    if (now - lastPublish > 250) {
      lastPublish = now;
      publish();
    }
    return animate;
  });

  function publish() {
    canvas.dataset.frameMs = instruments.frameMs?.toFixed(2) ?? "";
    canvas.dataset.cpuMs = instruments.cpuMs?.toFixed(3) ?? "";
    canvas.dataset.gpuMs = (timerTrusted ? instruments.gpuMs?.toFixed(3) : "") ?? "";
    canvas.dataset.fftMs = fftTimed?.toFixed(3) ?? "";
    canvas.dataset.scale = governor.scale.toFixed(3);
    const att = attitude(body);
    cb.onReadings({
      frameMs: instruments.frameMs,
      cpuMs: instruments.cpuMs,
      gpuMs: timerTrusted ? instruments.gpuMs : null,
      gpuNote: !instruments.hasGpuTimer ? "no timer" : timerTrusted ? null : "n/a (Metal)",
      fftMs: settings.waves === "fft" ? fftTimed : null,
      fftSize: settings.waves === "fft" && sim ? sim.n : null,
      cascades: settings.cascades.filter(Boolean).length,
      width: W,
      height: H,
      scale: W / Math.max(canvas.width, 1),
      quality: quality(),
      gpu,
      heave: body.position[1] - (samples[7]?.height ?? 0),
      roll: att.roll,
      pitch: att.pitch,
      speed: Math.hypot(body.velocity[0], body.velocity[2]),
      fallback: floats ? null : "This GPU cannot render to float textures: the FFT is off; Gerstner waves stand in.",
      reduced,
    });
  }

  // ---- changes from the panel, the keyboard and the pointer ----
  function changed(publishSettings = true) {
    dirty = true;
    settledAt = Math.max(settledAt, performance.now() + 1500);
    loop.wake();
    if (publishSettings) cb.onSettings(structuredClone(settings));
  }

  function set(patch: Partial<Settings>) {
    const before = structuredClone(settings);
    Object.assign(settings, patch);
    if (patch.seaState && patch.seaState !== "custom") {
      const s = SEA_STATES.find((x) => x.id === patch.seaState);
      if (s) Object.assign(settings, { wind: s.wind, fetch: s.fetch / 1000, swell: s.swell, chop: s.chop });
    } else if (
      patch.wind !== undefined ||
      patch.fetch !== undefined ||
      patch.swell !== undefined ||
      patch.chop !== undefined
    ) {
      settings.seaState = "custom";
    }
    settings.sunElev = Math.max(SUN_RANGE.min, Math.min(SUN_RANGE.max, settings.sunElev));
    if (!floats) settings.waves = "gerstner";
    sea = seaParams();
    hs = significantHeight(sea);
    waves = gerstnerWaves(sea);
    foam = foamThresholds();
    sim?.setSea(sea);
    if (
      before.quality !== settings.quality ||
      before.fft !== settings.fft ||
      (before.waves !== settings.waves && settings.waves === "fft")
    ) {
      applyQuality();
    }
    if (before.waves !== settings.waves && settings.waves === "gerstner") instruments.forget("fft");
    changed();
  }

  const input = attachInput(canvas, stage, {
    get settings() {
      return settings;
    },
    get reduced() {
      return reduced;
    },
    invViewProj: () => invViewProj,
    eye: () => eye,
    boat: () => body,
    orbit,
    rideLook,
    set,
    redraw: () => changed(false),
    tow(point) {
      controls.tow = point;
      if (point && reduced) {
        body.position[0] = point[0];
        body.position[2] = point[1];
        settleBoat();
      }
      changed(false);
    },
    keys(throttle, rudder) {
      keys.throttle = throttle;
      keys.rudder = rudder;
      loop.wake();
    },
    sunDrag(u, v) {
      const ray = rayThrough(invViewProj, u, v);
      const elev = (Math.asin(Math.max(-1, Math.min(1, ray.dir[1]))) * 180) / Math.PI;
      const az = (Math.atan2(ray.dir[2], ray.dir[0]) * 180) / Math.PI;
      set({ sunElev: Math.round(elev * 10) / 10, sunAz: Math.round(((az + 360) % 360) * 10) / 10 });
    },
    resetBoat() {
      body.position[0] = target[0] = 0;
      body.position[2] = target[2] = 0;
      settleBoat();
      changed(false);
    },
  });

  const onMotion = () => {
    reduced = reduce.matches;
    changed(false);
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    loop.dispose();
    cb.onLost(new Error("WebGL context lost"));
  };
  reduce.addEventListener("change", onMotion);
  canvas.addEventListener("webglcontextlost", onLost);
  const observer = new ResizeObserver(() => {
    resize();
    dirty = true;
    loop.wake();
  });
  observer.observe(canvas);

  // ---- startup: compile in the background, then the first frame ----
  void (async () => {
    try {
      programs = await loadPrograms(gl, hdr8, () => disposed);
      if (disposed) return;
      renderer = new Renderer(gl, owned, programs, hdr8);
      waves = gerstnerWaves(sea);
      foam = foamThresholds();
      applyQuality();
      updateCamera(0);
      settleBoat();
      updateCamera(0);
      ready = true;
      dirty = true;
      loop.wake();
      // The first frame is drawn by the loop; say so once it has been.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (disposed) return;
          cb.onReady();
          publish();
          cb.onSettings(structuredClone(settings));
        }),
      );
    } catch (error) {
      if (!disposed) cb.onLost(error);
    }
  })();

  return {
    set,
    resetBoat: () => input.resetBoat(),
    timeFft: () => {
      timeFft();
    },
    dispose() {
      disposed = true;
      loop.dispose();
      input.dispose();
      observer.disconnect();
      reduce.removeEventListener("change", onMotion);
      canvas.removeEventListener("webglcontextlost", onLost);
      renderer?.dispose();
      pacer.dispose();
      instruments.dispose();
      owned.release();
    },
  };
}

export type Ocean = ReturnType<typeof createOcean>;
export { NO_READINGS };

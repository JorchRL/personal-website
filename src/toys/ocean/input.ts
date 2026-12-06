// The pointer and the keyboard. A drag that starts on the sun moves the sun;
// one that starts on the boat tows it (a spring toward the point under the
// pointer, on the water's mean level); any other drag turns the camera
// (orbit) or the rider's head (ride). Two fingers pinch to zoom; so does a
// trackpad pinch (a wheel event with ctrlKey). A plain wheel scrolls the
// page, as it should.
//
// Keys act while the canvas has focus: arrows orbit, + and − zoom, W and S
// run the engine, A and D steer, [ and ] lower and raise the sun, C swaps
// the camera, G swaps FFT and Gerstner, X shows the grid, B brings the boat
// back.

import type { Body } from "./buoyancy";
import { ORBIT_LIMITS, rayThrough, type Mat4, type Orbit } from "./camera";
import { SUN_RANGE, sunDirection, type Settings } from "./state";

type V3 = [number, number, number];

export type InputHost = {
  readonly settings: Settings;
  readonly reduced: boolean;
  invViewProj: () => Mat4;
  eye: () => V3;
  boat: () => Body;
  orbit: Orbit;
  rideLook: { yaw: number; pitch: number };
  set: (patch: Partial<Settings>) => void;
  redraw: () => void;
  tow: (point: [number, number] | null) => void;
  keys: (throttle: number, rudder: number) => void;
  sunDrag: (u: number, v: number) => void;
  resetBoat: () => void;
};

type Mode = "orbit" | "boat" | "sun" | "pinch";

export function attachInput(canvas: HTMLCanvasElement, stage: HTMLElement, host: InputHost) {
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: Mode | null = null;
  let pinchStart = 0;
  let pinchDistance = 0;

  const uv = (e: PointerEvent | MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const;
  };

  /** What a press at (u, v) lands on. */
  const hit = (u: number, v: number): Mode => {
    const ray = rayThrough(host.invViewProj(), u, v);
    const s = host.settings;
    const sun = sunDirection(s.sunElev, s.sunAz);
    const cos = ray.dir[0] * sun[0] + ray.dir[1] * sun[1] + ray.dir[2] * sun[2];
    if (cos > Math.cos((7 * Math.PI) / 180)) return "sun";
    // The boat, as a sphere around its middle.
    const b = host.boat().position;
    const o = ray.origin;
    const oc = [o[0] - b[0], o[1] - (b[1] + 0.8), o[2] - b[2]];
    const bq = oc[0] * ray.dir[0] + oc[1] * ray.dir[1] + oc[2] * ray.dir[2];
    const c = oc[0] * oc[0] + oc[1] * oc[1] + oc[2] * oc[2] - 3.6 * 3.6;
    if (bq * bq - c > 0 && -bq > 0) return "boat";
    return "orbit";
  };

  /** Where the ray through (u, v) meets the level of the boat. */
  const onWater = (u: number, v: number): [number, number] | null => {
    const ray = rayThrough(host.invViewProj(), u, v);
    const y = host.boat().position[1];
    if (ray.dir[1] > -1e-3) return null;
    const t = (ray.origin[1] - y) / -ray.dir[1];
    if (t > 400) return null;
    return [ray.origin[0] + ray.dir[0] * t, ray.origin[2] + ray.dir[2] * t];
  };

  const turn = (dx: number, dy: number) => {
    if (host.settings.camera === "orbit") {
      const o = host.orbit;
      o.yaw += dx;
      o.pitch = Math.max(ORBIT_LIMITS.pitchMin, Math.min(ORBIT_LIMITS.pitchMax, o.pitch + dy));
    } else {
      const l = host.rideLook;
      l.yaw = Math.max(-2.6, Math.min(2.6, l.yaw + dx));
      l.pitch = Math.max(-0.4, Math.min(0.5, l.pitch - dy));
    }
    host.redraw();
  };

  const zoom = (factor: number) => {
    const o = host.orbit;
    o.distance = Math.max(ORBIT_LIMITS.distMin, Math.min(ORBIT_LIMITS.distMax, o.distance * factor));
    host.redraw();
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      if (mode === "boat") host.tow(null);
      mode = "pinch";
      const [a, b] = [...pointers.values()];
      pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
      pinchStart = host.orbit.distance;
      return;
    }
    const [u, v] = uv(e);
    mode = hit(u, v);
    stage.dataset.drag = mode;
    if (mode === "boat") host.tow(onWater(u, v));
    if (mode === "sun") host.sunDrag(u, v);
  };

  const onMove = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      // Hover: show what a press would grab.
      if (e.pointerType === "mouse") {
        const [u, v] = uv(e);
        stage.dataset.hover = hit(u, v);
      }
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [u, v] = uv(e);
    if (mode === "pinch" && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      host.orbit.distance = Math.max(
        ORBIT_LIMITS.distMin,
        Math.min(ORBIT_LIMITS.distMax, (pinchStart * pinchDistance) / Math.max(d, 1)),
      );
      host.redraw();
    } else if (mode === "orbit") {
      const r = canvas.getBoundingClientRect();
      turn((dx / r.width) * 3.2, (dy / r.height) * 1.6);
    } else if (mode === "boat") {
      host.tow(onWater(u, v));
    } else if (mode === "sun") {
      host.sunDrag(u, v);
    }
  };

  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (mode === "boat") host.tow(null);
    if (pointers.size === 0) {
      mode = null;
      delete stage.dataset.drag;
    }
  };

  const onWheel = (e: WheelEvent) => {
    // A trackpad pinch arrives as a wheel with ctrlKey; a plain wheel scrolls the page.
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.01));
  };

  const held = { w: false, s: false, a: false, d: false };
  const pushKeys = () => host.keys((held.w ? 1 : 0) - (held.s ? 0.6 : 0), (held.d ? 1 : 0) - (held.a ? 1 : 0));

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const s = host.settings;
    const k = e.key.toLowerCase();
    const step = e.shiftKey ? 0.2 : 0.06;
    let handled = true;
    if (k === "arrowleft") turn(-step, 0);
    else if (k === "arrowright") turn(step, 0);
    else if (k === "arrowup") turn(0, step * 0.5);
    else if (k === "arrowdown") turn(0, -step * 0.5);
    else if (k === "+" || k === "=") zoom(0.88);
    else if (k === "-" || k === "_") zoom(1 / 0.88);
    else if (k === "[") host.set({ sunElev: Math.max(SUN_RANGE.min, s.sunElev - 1) });
    else if (k === "]") host.set({ sunElev: Math.min(SUN_RANGE.max, s.sunElev + 1) });
    else if (k === "c" && !e.repeat) host.set({ camera: s.camera === "orbit" ? "ride" : "orbit" });
    else if (k === "g" && !e.repeat) host.set({ waves: s.waves === "fft" ? "gerstner" : "fft" });
    else if (k === "x" && !e.repeat) host.set({ wire: !s.wire });
    else if (k === "b" && !e.repeat) host.resetBoat();
    else if (k in held) {
      held[k as keyof typeof held] = true;
      pushKeys();
    } else handled = false;
    if (handled) e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k in held) {
      held[k as keyof typeof held] = false;
      pushKeys();
    }
  };
  const onBlur = () => {
    held.w = held.s = held.a = held.d = false;
    pushKeys();
  };

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKey);
  canvas.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("blur", onBlur);

  return {
    resetBoat: () => host.resetBoat(),
    dispose() {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKey);
      canvas.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("blur", onBlur);
    },
  };
}

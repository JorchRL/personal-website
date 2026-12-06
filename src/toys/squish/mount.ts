// Squish on the site: the bench's main.ts, moved into a function. It finds its readout
// and controls inside `root` (the live part's own element, not the whole document), adds
// a canvas, builds the pile, runs the loop, wires the pointer, and hands back a stop()
// that frees everything. Errors are thrown to the caller, which gives up and lets the
// site show the still again.

import { FixedStep } from "./fixed-step";
import { fitCanvas, frameLoop } from "../kit/webgl";
import { FrameMeter, ms } from "../kit/meter";
import { Camera, LINE_REACH, PILE_REACH } from "./camera";
import { LETTERS } from "./letters";
import { MATERIALS } from "./materials";
import { add, dot, scale, sub, type Vec3 } from "./mat4";
import { Pile } from "./pile";
import { Renderer } from "./render";
import type { World } from "./sim";

/**
 * Starts Squish in `root`, which holds the stage, the readout and the controls. `lost`
 * is called if the GPU drops the context later. Returns stop().
 */
export function mountSquish(root: HTMLElement, lost: (message: string) => void): () => void {
  const readout = root.querySelector<HTMLElement>("[data-readout]")!;
  // a fresh canvas each mount: a context lost on purpose by stop() never comes back,
  // and React mounts twice in development to catch a mount that is not undone
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "Five soft letters, J R L G S, in a pile. Drag a letter to move it.");
  // a drag on the stage moves a letter or the camera, never the page: set here, not in
  // a stylesheet, so it holds wherever the plate is shown
  canvas.style.touchAction = "none";
  // hidden until the first full frame, so the still under it stays in view
  canvas.style.visibility = "hidden";
  root.querySelector("[data-stage]")!.append(canvas);

  // the same seed always gives the same pile; "Drop again" moves on to the next
  let seed = 1;
  const pile = new Pile();
  const world = pile.world;
  const camera = new Camera();
  const renderer = new Renderer(canvas, pile);
  renderer.paper = paperColour();

  // the simulation runs at 60 steps a second whatever the screen's rate, three at most a frame
  const clock = new FixedStep(world.p.dt, 3);
  const meter = new FrameMeter(renderer.gl);
  /** One simulated frame: the particles, then the skin's squash easing after them. */
  const advance = () => {
    world.step();
    renderer.tubes.relax();
  };
  /** A new pile, or the line-up, with the camera told how wide the scene now is. */
  const lay = (lineUp: boolean) => {
    pile.drop(seed, lineUp);
    camera.reach = lineUp ? LINE_REACH : PILE_REACH;
  };
  // the page opens on the line-up, already at rest: the frame the still shows. The
  // letters are laid flat and stepped here, unseen, until they sleep
  lay(true);
  for (let i = 0; i < 600 && !world.resting; i++) advance();

  let simMs = 0;
  /** Frames drawn since the pile came to rest. */
  let idle = 0;
  const loop = frameLoop(canvas, (now) => {
    if (renderer.gl.isContextLost()) return false;
    const steps = clock.due(now);
    const before = performance.now();
    for (let i = 0; i < steps; i++) advance();
    if (steps) simMs += ((performance.now() - before) / steps - simMs) * 0.05;
    idle = world.resting ? idle + 1 : 0;

    fitCanvas(canvas);
    camera.fit(canvas.width / canvas.height);
    meter.begin(now);
    renderer.draw(camera);
    meter.end();
    canvas.style.visibility = "";
    readout.textContent =
      `${world.contacts} contacts · sim ${ms(simMs, 2)} · mesh ${ms(renderer.meshMs, 2)} · GPU ${ms(meter.gpuMs, 2)}` +
      ` · ${Math.round(renderer.triangles / 1000)}k triangles` +
      (world.resting ? " · asleep" : ` · frame ${ms(meter.frameMs)}`);
    // at rest, one more second lets the skin ease into its last squash. Then the loop
    // stops asking for frames, and the page does nothing at all until wake()
    return idle < 60;
  });
  const wake = () => {
    if (idle >= 60) meter.pause();
    idle = 0;
    loop.wake();
  };

  // one signal takes every listener off again in stop()
  const listeners = new AbortController();
  wirePointer(canvas, world, camera, wake, listeners.signal);
  // a resized stage needs a new picture, even at rest
  const resize = new ResizeObserver(wake);
  resize.observe(canvas);

  // the buttons are React's and outlive this mount: the signal takes these listeners off
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-action]")) {
    const { action, letter } = button.dataset;
    const li = Number(letter);
    const label = () => (button.textContent = `${LETTERS[li].name} · ${MATERIALS[renderer.look[li]].name}`);
    if (action === "look") label();
    button.disabled = false;
    button.addEventListener(
      "click",
      () => {
        if (action === "drop") {
          seed++;
          lay(false);
        }
        if (action === "line") lay(true);
        if (action === "look") {
          renderer.look[li] = (renderer.look[li] + 1) % MATERIALS.length;
          label();
        }
        wake();
      },
      { signal: listeners.signal },
    );
  }

  // everything the toy holds, given back: the loop, the queries, the listeners, and the
  // context itself, which frees every buffer, texture and program with it
  let stopped = false;
  const stop = () => {
    stopped = true;
    loop.dispose();
    meter.dispose();
    resize.disconnect();
    listeners.abort();
    renderer.gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
  };
  canvas.addEventListener("webglcontextlost", (event) => {
    if (stopped) return;
    event.preventDefault();
    loop.dispose();
    lost("The GPU dropped this page's WebGL context.");
  });
  return stop;
}

/** The pointer: on a letter it grabs and drags; anywhere else it turns the camera. */
function wirePointer(canvas: HTMLCanvasElement, world: World, camera: Camera, wake: () => void, signal: AbortSignal) {
  let mode: "none" | "grab" | "orbit" = "none";
  /** A point of the plane the grab is dragged in: where the particle was when taken. */
  let anchor: Vec3 = [0, 0, 0];
  let last = [0, 0];

  /** The ray through the pointer. The page counts y down, and the camera's picture up. */
  const rayAt = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((event.clientY - box.top) / box.height) * 2;
    return camera.ray(x, y, box.width / box.height);
  };
  /** The particle under the pointer, or −1. A finger gets fatter particles than a mouse. */
  const pickAt = (event: PointerEvent) => {
    const { origin, direction } = rayAt(event);
    return world.pick(origin, direction, world.p.radius * (event.pointerType === "touch" ? 1.5 : 1.15));
  };

  canvas.addEventListener("pointerdown", (event) => {
    if (mode !== "none") return; // one pointer at a time
    // capture: the moves keep coming to the canvas even when the pointer leaves it
    canvas.setPointerCapture(event.pointerId);
    last = [event.clientX, event.clientY];
    const i = pickAt(event);
    if (i < 0) {
      mode = "orbit";
      return;
    }
    mode = "grab";
    anchor = [world.pos[i * 3], world.pos[i * 3 + 1], world.pos[i * 3 + 2]];
    world.grab(i, ...anchor);
    canvas.style.cursor = "grabbing";
    wake();
  }, { signal });
  canvas.addEventListener("pointermove", (event) => {
    if (mode === "grab") {
      // where the pointer's ray crosses the plane through the anchor that faces the
      // camera. A point of the ray is origin + t × direction; on the plane, the part of
      // (point − anchor) along the camera's forward vector is 0. Solve that for t
      const { origin, direction } = rayAt(event);
      const forward = camera.forward();
      const t = dot(sub(anchor, origin), forward) / dot(direction, forward);
      const [x, y, z] = add(origin, scale(direction, t));
      world.moveGrab(x, y, z);
      wake();
    } else if (mode === "orbit") {
      camera.orbit(event.clientX - last[0], event.clientY - last[1]);
      last = [event.clientX, event.clientY];
      wake();
    } else if (event.pointerType === "mouse") {
      canvas.style.cursor = pickAt(event) >= 0 ? "grab" : "default";
    }
  }, { signal });
  const up = () => {
    if (mode === "grab") world.release();
    mode = "none";
    canvas.style.cursor = "default";
    wake();
  };
  canvas.addEventListener("pointerup", up, { signal });
  canvas.addEventListener("pointercancel", up, { signal });
}

/** The page's paper, from its stylesheet, as three numbers from 0 to 1. */
function paperColour(): [number, number, number] {
  const hex = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

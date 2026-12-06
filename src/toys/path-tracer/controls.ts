// Pointer, touch and keyboard on the canvas, turned into engine calls.
//
//   drag            orbit; on the selected object, move it over the ground
//   shift-drag, right-drag, two fingers   pan (two fingers also pinch to zoom)
//   wheel           zoom, once the image has focus (or a trackpad pinch); else the page scrolls
//   click           select what is under the pointer (empty space deselects)
//   double-click    focus the lens there
//   keys            arrows orbit, shift+arrows pan, + − zoom, [ ] select,
//                   W A S D move the selection, Q E lower and raise it,
//                   F focus on it, Esc deselect, R reset the camera

import type { Engine } from "./engine";

type Mode = "none" | "orbit" | "pan" | "drag";

export function attachControls(canvas: HTMLCanvasElement, engine: Engine): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: Mode = "none";
  let start = { x: 0, y: 0 };
  let last = { x: 0, y: 0 };
  let moved = false;
  let pinch = 0;
  const height = () => canvas.getBoundingClientRect().height || 1;

  const onDown = (e: PointerEvent) => {
    canvas.focus({ preventScroll: true });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      // A second finger: pinch and pan; whatever the first one began ends.
      if (mode === "drag") engine.endDrag();
      mode = "pan";
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      last = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      moved = true;
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    start = last = { x: e.clientX, y: e.clientY };
    moved = false;
    if (e.button === 2 || e.shiftKey) mode = "pan";
    else {
      const hit = engine.pick(e.clientX, e.clientY);
      mode = hit && hit.object === engine.selected && engine.canMove(hit.object) && engine.beginDrag(e.clientX, e.clientY) ? "drag" : "orbit";
    }
  };

  const onMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (pinch > 0 && d > 0) engine.dolly(pinch / d);
      engine.pan((mid.x - last.x) / height(), (mid.y - last.y) / height());
      pinch = d;
      last = mid;
      return;
    }
    if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return;
    moved = true;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
    if (mode === "orbit") engine.orbit(-dx * 0.006, dy * 0.006);
    else if (mode === "pan") engine.pan(dx / height(), dy / height());
    else if (mode === "drag") engine.dragTo(e.clientX, e.clientY);
  };

  const onUp = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size > 0) {
      // One finger of two lifted: carry on from the other without a jump.
      const [p] = [...pointers.values()];
      last = p;
      pinch = 0;
      return;
    }
    if (mode === "drag") engine.endDrag();
    if (!moved && e.type === "pointerup" && mode !== "pan") {
      const hit = engine.pick(e.clientX, e.clientY);
      engine.select(hit ? hit.object : -1);
    }
    mode = "none";
  };

  const onDouble = (e: MouseEvent) => engine.focusAt(e.clientX, e.clientY);

  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && document.activeElement !== canvas) return;
    e.preventDefault();
    const k = e.deltaMode === 1 ? 0.05 : 0.0015;
    engine.dolly(Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * k * (e.ctrlKey ? 4 : 1)))));
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const step = 0.06;
    let handled = true;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (k in arrows) {
      const [x, y] = arrows[k];
      if (e.shiftKey) engine.pan(x * 0.05, y * 0.05);
      else engine.orbit(-x * step, -y * step);
    }
    else if (k === "+" || k === "=") engine.dolly(0.9);
    else if (k === "-" || k === "_") engine.dolly(1 / 0.9);
    else if (k === "[") engine.selectNext(-1);
    else if (k === "]") engine.selectNext(1);
    else if (k === "w" || k === "W") engine.nudge(0, 0.05, 0);
    else if (k === "s" || k === "S") engine.nudge(0, -0.05, 0);
    else if (k === "a" || k === "A") engine.nudge(-0.05, 0, 0);
    else if (k === "d" || k === "D") engine.nudge(0.05, 0, 0);
    else if (k === "q" || k === "Q") engine.nudge(0, 0, -0.03);
    else if (k === "e" || k === "E") engine.nudge(0, 0, 0.03);
    else if (k === "f" || k === "F") engine.focusOnSelected();
    else if (k === "r" || k === "R") engine.resetCamera();
    else if (k === "Escape" && engine.selected >= 0) engine.select(-1);
    else handled = false;
    if (handled) e.preventDefault();
  };

  const noMenu = (e: Event) => e.preventDefault();

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("dblclick", onDouble);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKey);
  canvas.addEventListener("contextmenu", noMenu);
  return () => {
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onUp);
    canvas.removeEventListener("dblclick", onDouble);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("keydown", onKey);
    canvas.removeEventListener("contextmenu", noMenu);
  };
}

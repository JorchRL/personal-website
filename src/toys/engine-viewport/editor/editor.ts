// The editor: one object that owns the document, the selection, the command
// history and the settings, and announces every change. The panels read its
// state (useSyncExternalStore) and call its methods; the viewport reads it
// each frame. Every change to the scene goes through `execute`, so every
// change can be undone. The camera lives here too, but outside the state
// object: it moves every frame, and only the canvases need it.

import { apply, History, type Command } from "../core/commands";
import { animated } from "../core/animate";
import { lookFrom, focus as focusCamera, viewOf, type EditorCamera } from "../core/camera";
import { EXAMPLES, defaultScene } from "../core/examples";
import { kindOf, type ParamValue } from "../core/kinds";
import { add, affineInverse, affinePoint, mat3Vec, round, type Vec3 } from "../core/math";
import { worldSpaceBounds } from "../core/pack";
import {
  canHaveChildren,
  cameraOf,
  countNodes,
  find,
  flatten,
  makeNode,
  nextId,
  parentWorld,
  reId,
  uniqueName,
  worldTransform,
  MAX_NODES,
  type Environment,
  type Scene,
  type SceneNode,
} from "../core/scene";
import { parseScene, serialize, validateScene } from "../core/validate";
import { decodeHash, encodeHash } from "../core/share";
import type { GizmoMode, Space } from "../core/gizmo";
import { VIEW_MODES, type ViewMode } from "../render/glsl";
import { actionFor } from "./actions";
import {
  DEFAULT_LAYOUT,
  DEFAULT_SETTINGS,
  initialState,
  type LogLine,
  type PanelLayout,
  type Readings,
  type Settings,
  type Toggles,
  type UiState,
  type CompileState,
  TOGGLE_NAMES,
} from "./state";

const SCENE_KEY = "ev-scene-v1";
const LAYOUT_KEY = "ev-layout-v1";


function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class Editor {
  state: UiState;
  camera: EditorCamera;
  /** Bumped when the camera moves; the viewport compares it each frame. */
  cameraVersion = 0;
  private cameraGoal: EditorCamera | null = null;
  private history = new History();
  private listeners = new Set<() => void>();
  private started = typeof performance !== "undefined" ? performance.now() : 0;
  private clipboard: SceneNode | null = null;
  private jsonTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** The workspace's root element, for moving focus after keyboard edits. */
  root: HTMLElement | null = null;
  /** With prefers-reduced-motion, camera moves jump instead of easing. */
  reducedMotion = false;
  /** Called by the viewport when a frame is wanted (an edit while the loop sleeps). */
  wake: () => void = () => {};

  constructor(scene: Scene = defaultScene()) {
    this.state = { ...initialState(scene), live: true };
    this.camera = this.cameraFromScene(scene);
  }

  // ---------- the keyboard ----------

  /** Whether the visitor's last click was in the workspace: then keys pressed with nothing focused are ours. */
  private active = false;

  setActive(active: boolean) {
    this.active = active;
  }

  get isActive() {
    return this.active;
  }

  /**
   * A key press in the workspace (or anywhere, while the workspace was the last thing
   * clicked and nothing has focus). Returns true when it was a shortcut.
   */
  handleKey(e: KeyboardEvent): boolean {
    const target = e.target as HTMLElement | null;
    if (e.key === "Escape" && (this.state.menu || this.state.overlay)) {
      if (this.state.menu) this.setMenu(null);
      if (this.state.overlay) this.setOverlay(null);
      return true;
    }
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return false;
    // Space and Enter press a focused button; leave them to it.
    if ((e.key === " " || e.key === "Enter") && target?.closest?.("button, [role=switch], [role=tab], [role=menuitem], [role=treeitem]")) return false;
    const a = actionFor(e);
    if (!a) return false;
    if (!a.enabled || a.enabled(this.state)) a.run(this);
    return true;
  }

  // ---------- the store ----------

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };

  get = () => this.state;

  private set(patch: Partial<UiState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((f) => f());
    this.wake();
  }

  log(text: string, level: LogLine["level"] = "info", detail?: string) {
    const t = (performance.now() - this.started) / 1000;
    const m = Math.floor(t / 60);
    const at = `${String(m).padStart(2, "0")}:${(t - m * 60).toFixed(2).padStart(5, "0")}`;
    const log = [...this.state.log, { at, level, text, detail }];
    if (log.length > 200) log.splice(0, log.length - 200);
    this.set({ log });
  }

  clearLog() {
    this.set({ log: [] });
  }

  // ---------- start-up ----------

  /** Loads the scene from the link's hash, else the autosave, else the default; restores the layout. */
  async restore() {
    const s = storage();
    try {
      const layout = s?.getItem(LAYOUT_KEY);
      if (layout) this.set({ layout: { ...DEFAULT_LAYOUT, ...JSON.parse(layout) } });
    } catch {
      /* a damaged layout is ignored */
    }
    let source = "";
    let text: string | null = null;
    try {
      text = await decodeHash(location.hash);
      if (text) source = "the link";
    } catch {
      this.log("The link's scene could not be read; it may be cut short.", "warn");
    }
    if (!text) {
      text = s?.getItem(SCENE_KEY) ?? null;
      if (text) source = "the autosave";
    }
    if (text) {
      const r = parseScene(text);
      if (r.ok) {
        this.loadScene(r.scene, `Loaded “${r.scene.name}” from ${source}.`, false);
      } else this.log(`The scene in ${source} has problems; the default scene is open instead.`, "warn", r.problems.map((p) => `${p.path}: ${p.message}`).join("\n"));
    }
    this.set({ saved: s ? "saved" : "off" });
  }

  private cameraFromScene(scene: Scene): EditorCamera {
    const cam = cameraOf(scene);
    if (!cam) return { target: [0, 0.6, 0], yaw: 0.7, pitch: 0.35, distance: 6, fov: 45 };
    const w = worldTransform(scene, cam.id);
    // A camera looks down its local −Z.
    const dir = mat3Vec(w.m, [0, 0, -1]);
    const len = Math.hypot(...dir) || 1;
    // The orbit target: along the view, as far as the middle of the scene's bounded nodes.
    const centres = [...worldSpaceBounds(scene).values()].filter((b) => b.r < 1e8).map((b) => b.c);
    const mid = centres.length ? centres.reduce((a, c) => add(a, c), [0, 0, 0] as Vec3).map((x) => x / centres.length) : [0, 0.5, 0];
    const d = Math.max(1, ((mid[0] - w.t[0]) * dir[0] + (mid[1] - w.t[1]) * dir[1] + (mid[2] - w.t[2]) * dir[2]) / len);
    const target: Vec3 = add(w.t, [(dir[0] / len) * d, (dir[1] / len) * d, (dir[2] / len) * d]);
    return lookFrom(w.t, target, Number(cam.params.fov ?? 45));
  }

  // ---------- the camera ----------

  setCamera(c: EditorCamera) {
    this.camera = c;
    this.cameraGoal = null;
    this.cameraVersion++;
    this.wake();
  }

  /** Eases toward a camera over the next frames (focus, frame all). */
  moveCameraTo(c: EditorCamera) {
    if (this.reducedMotion) return this.setCamera(c);
    this.cameraGoal = c;
    this.wake();
  }

  /** Advances the eased camera move; true while it is still moving. */
  stepCamera(dt: number): boolean {
    const goal = this.cameraGoal;
    if (!goal) return false;
    const k = 1 - Math.exp(-dt / 70);
    const c = this.camera;
    const l = (a: number, b: number) => a + (b - a) * k;
    let dy = goal.yaw - c.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.camera = {
      target: [l(c.target[0], goal.target[0]), l(c.target[1], goal.target[1]), l(c.target[2], goal.target[2])],
      yaw: c.yaw + dy * k,
      pitch: l(c.pitch, goal.pitch),
      distance: l(c.distance, goal.distance),
      fov: l(c.fov, goal.fov),
    };
    this.cameraVersion++;
    const close =
      Math.abs(c.distance - goal.distance) < 0.002 * goal.distance &&
      Math.hypot(c.target[0] - goal.target[0], c.target[1] - goal.target[1], c.target[2] - goal.target[2]) < 0.002 &&
      Math.abs(dy) < 0.001;
    if (close) {
      this.camera = goal;
      this.cameraGoal = null;
    }
    return true;
  }

  /** The scene as drawn now: the document with the timeline's expressions applied. */
  drawnScene(): Scene {
    const { scene, time, playing } = this.state;
    return playing || time > 0 ? animated(scene, time) : scene;
  }

  focusSelection() {
    const id = this.state.selection;
    const scene = this.drawnScene();
    if (!id) return this.frameAll();
    const b = worldSpaceBounds(scene).get(id);
    if (b && b.r < 1e8) this.moveCameraTo(focusCamera(this.camera, b.c, b.r));
    else {
      const w = worldTransform(scene, id);
      this.moveCameraTo(focusCamera(this.camera, w.t, 1));
    }
  }

  frameAll() {
    const bounds = [...worldSpaceBounds(this.drawnScene()).values()].filter((b) => b.r < 1e8);
    if (!bounds.length) return;
    const lo: Vec3 = [Infinity, Infinity, Infinity];
    const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const b of bounds)
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], b.c[i] - b.r);
        hi[i] = Math.max(hi[i], b.c[i] + b.r);
      }
    const c: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    this.moveCameraTo(focusCamera(this.camera, c, r * 0.8));
  }

  /** Moves the view to the scene's camera node. */
  lookThroughCamera() {
    const cam = cameraOf(this.state.scene);
    if (!cam) return this.log("The scene has no camera.", "warn");
    this.moveCameraTo(this.cameraFromScene(this.state.scene));
    this.log(`View moved to ${cam.name}.`);
  }

  /** Puts the scene's camera where the view is. */
  cameraToView() {
    const cam = cameraOf(this.state.scene);
    if (!cam) return this.log("The scene has no camera.", "warn");
    const v = viewOf(this.camera);
    const p = affineInverse(parentWorld(this.state.scene, cam.id));
    const eye = affinePoint(p, v.eye);
    const dx = v.target[0] - v.eye[0];
    const dy = v.target[1] - v.eye[1];
    const dz = v.target[2] - v.eye[2];
    const yaw = (Math.atan2(-dx, -dz) * 180) / Math.PI;
    const pitch = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
    this.execute(
      {
        type: "batch",
        commands: [
          { type: "set", id: cam.id, path: "transform.position", value: eye.map((x) => round(x, 3)) },
          { type: "set", id: cam.id, path: "transform.rotation", value: [round(pitch, 2), round(yaw, 2), 0] },
          { type: "set", id: cam.id, path: "params.fov", value: round(this.camera.fov, 1) },
        ],
      },
      `Set ${cam.name} from the view`,
    );
  }

  // ---------- commands ----------

  /** Runs a command on the document and records it; returns false when it was refused. */
  execute(cmd: Command, label: string, opts: { mergeKey?: string; select?: string | null; quiet?: boolean } = {}): boolean {
    try {
      const selBefore = this.state.selection;
      const selAfter = opts.select === undefined ? selBefore : opts.select;
      const scene = this.history.execute(this.state.scene, cmd, label, { mergeKey: opts.mergeKey, selBefore, selAfter });
      this.commit(scene, selAfter);
      if (!opts.quiet && !opts.mergeKey) this.log(label + ".");
      return true;
    } catch (e) {
      this.log(`${label}: ${(e as Error).message}.`, "warn");
      return false;
    }
  }

  /** Ends a drag or scrub: the next edit is a new history entry. */
  endGesture() {
    const top = this.history.undoStack[this.history.undoStack.length - 1];
    if (top?.open) this.log(`${top.label}.`);
    this.history.close();
  }

  /** Escape during a drag or scrub: back to where it started, with no history entry. */
  cancelGesture() {
    const scene = this.history.abort(this.state.scene);
    if (scene) {
      this.commit(scene, this.state.selection);
      this.log("Cancelled.");
    }
  }

  /**
   * Starts dragging a number field sideways to change it (a scrub): every
   * pixel moves it by `step` (Shift: ten times, Alt: a tenth). One history
   * entry for the whole drag.
   */
  beginScrub(e: PointerEvent | { clientX: number; pointerId: number; target: EventTarget | null }, start: number, step: number, min: number, max: number, write: (v: number, mergeKey: string) => void) {
    const el = e.target as HTMLElement | null;
    const x0 = e.clientX;
    const key = `scrub${Math.random().toString(36).slice(2, 7)}`;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 3) return;
      moved = true;
      const k = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1;
      const v = Math.min(max, Math.max(min, start + dx * step * k));
      write(v, key);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.body.classList.remove("ev-scrubbing");
      if (moved) this.endGesture();
      else if (el instanceof HTMLElement) el.closest(".ev-num")?.querySelector("input")?.focus();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    document.body.classList.add("ev-scrubbing");
  }

  private commit(scene: Scene, selection: string | null) {
    const sel = selection && find(scene, selection) ? selection : null;
    const editing = this.state.json.editing;
    this.set({
      scene,
      selection: sel,
      history: this.historyView(),
      json: editing ? this.state.json : { text: serialize(scene), problems: [], editing: false },
      saved: this.state.saved === "off" ? "off" : "unsaved",
    });
    this.scheduleSave();
  }

  private historyView() {
    const labels = [...this.history.undoStack.map((e) => e.label), ...[...this.history.redoStack].reverse().map((e) => e.label)];
    return { labels, index: this.history.undoStack.length };
  }

  undo() {
    const r = this.history.undo(this.state.scene);
    if (!r) return this.log("Nothing to undo.");
    this.commit(r.scene, r.entry.selBefore);
    this.log(`Undid: ${r.entry.label}.`);
  }

  redo() {
    const r = this.history.redo(this.state.scene);
    if (!r) return this.log("Nothing to redo.");
    this.commit(r.scene, r.entry.selAfter);
    this.log(`Redid: ${r.entry.label}.`);
  }

  /** Undoes or redoes until `index` entries are applied (the history panel's rows). */
  jumpHistory(index: number) {
    while (this.history.undoStack.length > index && this.history.canUndo) {
      const r = this.history.undo(this.state.scene)!;
      this.commit(r.scene, r.entry.selBefore);
    }
    while (this.history.undoStack.length < index && this.history.canRedo) {
      const r = this.history.redo(this.state.scene)!;
      this.commit(r.scene, r.entry.selAfter);
    }
    this.log(`History: ${index} of ${this.state.history.labels.length} edits applied.`);
  }

  // ---------- selection and the outliner ----------

  select(id: string | null, opts: { focusRow?: boolean } = {}) {
    if (id === this.state.selection) return;
    this.set({ selection: id, renaming: null });
    if (opts.focusRow) this.focusRow(id);
  }

  focusRow(id: string | null) {
    requestAnimationFrame(() => {
      const el = this.root?.querySelector<HTMLElement>(id ? `[data-node="${id}"]` : `[data-node="scene"]`);
      el?.focus();
    });
  }

  toggleCollapsed(id: string) {
    const c = new Set(this.state.collapsed);
    if (c.has(id)) c.delete(id);
    else c.add(id);
    this.set({ collapsed: [...c] });
  }

  /** The outliner's visible rows, in order (the keyboard walks these). */
  visibleRows(): { node: SceneNode; depth: number; parent: SceneNode | null; index: number }[] {
    const hidden = new Set<string>();
    const rows = flatten(this.state.scene).filter((r) => {
      if (r.parent && hidden.has(r.parent.id)) {
        hidden.add(r.node.id);
        return false;
      }
      if (this.state.collapsed.includes(r.node.id)) hidden.add(r.node.id);
      return true;
    });
    // A collapsed node's descendants were added to `hidden` as they were met.
    return rows;
  }

  selectStep(delta: number) {
    const rows = this.visibleRows();
    const i = rows.findIndex((r) => r.node.id === this.state.selection);
    if (i < 0 && delta < 0) return this.select(null, { focusRow: true });
    const j = i + delta;
    if (j < 0) return this.select(null, { focusRow: true });
    const row = rows[Math.min(j, rows.length - 1)];
    if (row) this.select(row.node.id, { focusRow: true });
  }

  startRename(id: string | null = this.state.selection) {
    if (!id) return;
    this.set({ renaming: id });
  }

  finishRename(id: string, name: string | null, refocus = true) {
    if (this.state.renaming) this.set({ renaming: null });
    if (refocus) this.focusRow(id);
    const loc = find(this.state.scene, id);
    const clean = name?.trim().slice(0, 48);
    if (!loc || !clean || clean === loc.node.name) return;
    this.execute({ type: "set", id, path: "name", value: clean }, `Renamed ${loc.node.name} to ${clean}`);
  }

  // ---------- structural edits ----------

  /** Where a new node goes: into the selection if it is a container, else after it. */
  private insertionPoint(): { parent: string | null; index: number } {
    const sel = this.state.selection ? find(this.state.scene, this.state.selection) : null;
    if (!sel) return { parent: null, index: this.state.scene.nodes.length };
    if (canHaveChildren(sel.node)) return { parent: sel.node.id, index: sel.node.children?.length ?? 0 };
    return { parent: sel.parent?.id ?? null, index: sel.index + 1 };
  }

  private full(extra = 1): boolean {
    if (countNodes(this.state.scene) + extra <= MAX_NODES) return false;
    this.log(`A scene holds at most ${MAX_NODES} nodes.`, "warn");
    return true;
  }

  add(kind: string) {
    if (this.full()) return;
    const k = kindOf(kind);
    const scene = this.state.scene;
    const node = makeNode(kind, nextId(scene), uniqueName(scene, k.label));
    const { parent, index } = this.insertionPoint();
    // New shapes appear at the view's target, sitting on the ground if the target is below it.
    const target: Vec3 = [...this.camera.target];
    if (k.category === "shape" || k.category === "container") target[1] = Math.max(target[1], 0.5);
    if (k.category === "light") target[1] = Math.max(target[1] + 1.5, 2);
    const inv = affineInverse(parent ? worldTransform(scene, parent) : { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] });
    node.transform.position = affinePoint(inv, target).map((x) => round(x, 3)) as Vec3;
    if (kind === "plane") node.transform.position = [0, 0, 0];
    if (kind === "directionalLight") node.transform.rotation = [50, -30, 0];
    this.execute({ type: "insert", parent, index, node }, `Added ${node.name}`, { select: node.id });
  }

  remove(id: string | null = this.state.selection) {
    if (!id) return;
    const loc = find(this.state.scene, id);
    if (!loc) return;
    // Select the neighbour that takes its place, as editors do.
    const siblings = loc.parent ? loc.parent.children! : this.state.scene.nodes;
    const next = siblings[loc.index + 1] ?? siblings[loc.index - 1] ?? loc.parent ?? null;
    this.execute({ type: "remove", id }, `Deleted ${loc.node.name}`, { select: next?.id ?? null });
    this.focusRow(next?.id ?? null);
  }

  duplicate(id: string | null = this.state.selection) {
    if (!id) return;
    const loc = find(this.state.scene, id);
    if (!loc) return;
    let size = 0;
    flatten({ ...this.state.scene, nodes: [loc.node] }).forEach(() => size++);
    if (this.full(size)) return;
    const start = Number(nextId(this.state.scene).slice(1));
    const { node } = reId(loc.node, start);
    node.name = uniqueName(this.state.scene, loc.node.name);
    this.execute({ type: "insert", parent: loc.parent?.id ?? null, index: loc.index + 1, node }, `Duplicated ${loc.node.name}`, {
      select: node.id,
    });
  }

  toggleHidden(id: string | null = this.state.selection) {
    if (!id) return;
    const loc = find(this.state.scene, id);
    if (!loc) return;
    this.execute(
      { type: "set", id, path: "hidden", value: loc.node.hidden ? undefined : true },
      `${loc.node.hidden ? "Showed" : "Hid"} ${loc.node.name}`,
    );
  }

  /** Moves a node to a parent (null: top level) at an index in that parent's list after removal. */
  move(id: string, parent: string | null, index: number) {
    const loc = find(this.state.scene, id);
    if (!loc) return;
    const target = parent ? find(this.state.scene, parent)?.node.name : "the scene";
    this.execute({ type: "move", id, parent, index }, `Moved ${loc.node.name} into ${target}`);
  }

  /** The node being dragged in the outliner (dragover cannot read the drag's data). */
  private dragging: string | null = null;

  startDrag(id: string) {
    this.dragging = id;
  }

  get dragged() {
    return this.dragging;
  }

  /** Ends a drag, returning what was dragged. */
  takeDrag(): string | null {
    const id = this.dragging;
    this.dragging = null;
    return id;
  }

  /** The workspace's root element (null on unmount), for moving focus after keyboard edits. */
  attach(root: HTMLElement | null) {
    this.root = root;
  }

  /** Where a drop on a row would put the dragged node, or null when it cannot go there. */
  dropTarget(id: string, target: string, zone: "before" | "after" | "inside"): { parent: string | null; index: number } | null {
    const scene = this.state.scene;
    const loc = find(scene, id);
    if (!loc) return null;
    if (target === "scene") return { parent: null, index: scene.nodes.length - (loc.parent ? 0 : 1) };
    const t = find(scene, target);
    if (!t || target === id) return null;
    const path = new Set(flatten({ ...scene, nodes: [loc.node] }).map((r) => r.node.id));
    if (path.has(target)) return null;
    let parent: string | null;
    let index: number;
    if (zone === "inside") {
      if (!canHaveChildren(t.node)) return null;
      parent = t.node.id;
      index = t.node.children?.length ?? 0;
    } else {
      parent = t.parent?.id ?? null;
      index = t.index + (zone === "after" ? 1 : 0);
    }
    // The index counts the list without the dragged node in it.
    if ((loc.parent?.id ?? null) === parent && loc.index < index) index--;
    return { parent, index };
  }

  drop(id: string, target: string, zone: "before" | "after" | "inside") {
    const d = this.dropTarget(id, target, zone);
    if (!d) return;
    const loc = find(this.state.scene, id)!;
    if ((loc.parent?.id ?? null) === d.parent && loc.index === d.index) return;
    this.move(id, d.parent, d.index);
  }

  /** Up or down among its siblings (Alt+↑/↓). */
  reorder(delta: number, id: string | null = this.state.selection) {
    if (!id) return;
    const loc = find(this.state.scene, id);
    if (!loc) return;
    const n = (loc.parent ? loc.parent.children! : this.state.scene.nodes).length;
    const index = loc.index + delta;
    if (index < 0 || index >= n) return;
    this.execute({ type: "move", id, parent: loc.parent?.id ?? null, index }, `Moved ${loc.node.name} ${delta < 0 ? "up" : "down"}`);
    this.focusRow(id);
  }

  /** Into the container just above it (Alt+→), or out to its parent's level (Alt+←). */
  indent(dir: 1 | -1, id: string | null = this.state.selection) {
    if (!id) return;
    const loc = find(this.state.scene, id);
    if (!loc) return;
    if (dir > 0) {
      const siblings = loc.parent ? loc.parent.children! : this.state.scene.nodes;
      const above = siblings[loc.index - 1];
      if (!above || !canHaveChildren(above)) return this.log("Indent needs a group or modifier just above.", "warn");
      this.move(id, above.id, above.children?.length ?? 0);
    } else {
      if (!loc.parent) return;
      const p = find(this.state.scene, loc.parent.id)!;
      this.move(id, p.parent?.id ?? null, p.index + 1);
    }
    this.focusRow(id);
  }

  /** Wraps the selection in a new container of a kind, in its place (Ctrl+G for a group). */
  wrap(kind = "group", id: string | null = this.state.selection) {
    if (!id || this.full()) return;
    const loc = find(this.state.scene, id);
    if (!loc || kindOf(loc.node.kind).category === "light" || loc.node.kind === "camera") return;
    const scene = this.state.scene;
    const wrapper = makeNode(kind, nextId(scene), uniqueName(scene, kindOf(kind).label));
    wrapper.op = loc.node.op ? { ...loc.node.op } : wrapper.op;
    this.execute(
      {
        type: "batch",
        commands: [
          { type: "insert", parent: loc.parent?.id ?? null, index: loc.index, node: wrapper },
          { type: "move", id, parent: wrapper.id, index: 0 },
          { type: "set", id, path: "op", value: { type: "union", k: loc.node.op?.k ?? 0 } },
        ],
      },
      `Put ${loc.node.name} in a ${kindOf(kind).label.toLowerCase()}`,
      { select: wrapper.id },
    );
  }

  // ---------- values ----------

  /** Sets one value of a node (a details field); a gesture passes a merge key. */
  setValue(id: string, path: string, value: unknown, mergeKey?: string) {
    const loc = find(this.state.scene, id);
    if (!loc) return;
    const v = Array.isArray(value) ? value.map((x) => (typeof x === "number" ? round(x) : x)) : typeof value === "number" ? round(value) : value;
    const label = `Changed ${loc.node.name}’s ${path.split(".").pop()}`;
    this.execute({ type: "set", id, path, value: v }, label, { mergeKey: mergeKey ? `${mergeKey}:${id}:${path}` : undefined });
  }

  setParam(id: string, key: string, value: ParamValue, mergeKey?: string) {
    this.setValue(id, `params.${key}`, value, mergeKey);
  }

  setEnvironment(key: keyof Environment, value: unknown, mergeKey?: string) {
    this.execute({ type: "environment", key, value: typeof value === "number" ? round(value) : value }, `Changed the ${key}`, {
      mergeKey: mergeKey ? `${mergeKey}:env:${key}` : undefined,
    });
  }

  setAnimation(id: string, path: string, expr: string | null, oldPath?: string) {
    const loc = find(this.state.scene, id);
    if (!loc) return;
    const anim = { ...(loc.node.animate ?? {}) };
    if (oldPath && oldPath !== path) delete anim[oldPath];
    if (expr === null) delete anim[path];
    else anim[path] = expr;
    const value = Object.keys(anim).length ? anim : undefined;
    // Check it the way a loaded file is checked.
    const probe = validateScene(JSON.parse(serialize(apply(this.state.scene, { type: "set", id, path: "animate", value }).scene)));
    if (!probe.ok) return this.log(probe.problems[0].message, "warn");
    this.execute({ type: "set", id, path: "animate", value }, expr === null ? `Removed an animation from ${loc.node.name}` : `Animated ${loc.node.name}’s ${path}`);
  }

  // ---------- clipboard ----------

  copy(): string | null {
    const id = this.state.selection;
    const loc = id ? find(this.state.scene, id) : null;
    if (!loc) return null;
    this.clipboard = structuredClone(loc.node);
    this.log(`Copied ${loc.node.name}.`);
    return JSON.stringify(loc.node, null, 2);
  }

  cut(): string | null {
    const text = this.copy();
    if (text) this.remove();
    return text;
  }

  /** Pastes a node (from the clipboard's text when it holds one, else the last copy) after the selection. */
  paste(text?: string) {
    let node: SceneNode | null = this.clipboard;
    if (text) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object" && "nodes" in parsed) {
          const r = validateScene(parsed);
          if (r.ok) return this.replaceScene(r.scene, `Pasted the scene “${r.scene.name}”`);
          return this.log("The pasted scene has problems.", "warn", r.problems.map((p) => `${p.path}: ${p.message}`).join("\n"));
        }
        const r = validateScene({ version: 1, name: "Paste", nodes: [parsed] });
        if (r.ok) node = r.scene.nodes[0];
        else return this.log("The pasted node has problems.", "warn", r.problems.map((p) => `${p.path}: ${p.message}`).join("\n"));
      } catch {
        if (!node) return this.log("The clipboard holds no node.", "warn");
      }
    }
    if (!node) return this.log("Nothing to paste.");
    let size = 0;
    flatten({ ...this.state.scene, nodes: [node] }).forEach(() => size++);
    if (this.full(size)) return;
    const copy = reId(node, Number(nextId(this.state.scene).slice(1))).node;
    copy.name = uniqueName(this.state.scene, node.name);
    const { parent, index } = this.insertionPoint();
    this.execute({ type: "insert", parent, index, node: copy }, `Pasted ${copy.name}`, { select: copy.id });
  }

  // ---------- the whole scene ----------

  private replaceScene(scene: Scene, label: string) {
    this.execute({ type: "replace", scene }, label, { select: null });
  }

  /** Opens a scene: as an undoable edit, or (start-up) as the history's beginning. */
  loadScene(scene: Scene, message: string, undoable = true) {
    if (undoable) this.replaceScene(scene, message);
    else {
      this.history.clear();
      this.commit(scene, null);
      this.set({ history: this.historyView() });
      this.log(message);
    }
    this.moveCameraTo(this.cameraFromScene(scene));
  }

  loadExample(id: string) {
    const ex = EXAMPLES.find((e) => e.id === id);
    if (!ex) return;
    this.loadScene(ex.make(), `Opened the example “${ex.make().name}”`);
    this.set({ time: 0 });
  }

  /** Back to the default scene and settings; clears the autosave. */
  reset() {
    storage()?.removeItem(SCENE_KEY);
    storage()?.removeItem(LAYOUT_KEY);
    this.set({ settings: DEFAULT_SETTINGS, layout: DEFAULT_LAYOUT, time: 0, playing: false });
    this.loadScene(defaultScene(), "Reset to the default scene; the autosave is cleared");
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }

  /** The scene file panel: text typed there is checked as it changes and applied when valid. */
  editJson(text: string) {
    this.set({ json: { ...this.state.json, text, editing: true } });
    if (this.jsonTimer) clearTimeout(this.jsonTimer);
    this.jsonTimer = setTimeout(() => this.applyJson(), 250);
  }

  private applyJson() {
    this.jsonTimer = null;
    const r = parseScene(this.state.json.text);
    if (!r.ok) {
      this.set({ json: { ...this.state.json, problems: r.problems } });
      return;
    }
    this.set({ json: { ...this.state.json, problems: [] } });
    if (serialize(r.scene) !== serialize(this.state.scene))
      this.execute({ type: "replace", scene: r.scene }, "Edited the scene file", { mergeKey: "json", select: this.state.selection });
  }

  /** Leaving the scene file panel: a valid file is shown formatted; a broken one stays, with its problems. */
  endJsonEdit() {
    if (this.jsonTimer) {
      clearTimeout(this.jsonTimer);
      this.applyJson();
    }
    this.endGesture();
    if (this.state.json.problems.length) return;
    this.set({ json: { text: serialize(this.state.scene), problems: [], editing: false } });
  }

  async copyText(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.log(`Copied ${what} to the clipboard.`);
    } catch {
      this.log(`The browser refused the clipboard; select and copy ${what} by hand.`, "warn");
    }
  }

  async shareLink() {
    const hash = await encodeHash(serialize(this.state.scene));
    if (!hash) return this.log("This scene is too large for a link; copy the scene file instead.", "warn");
    history.replaceState(null, "", `#${hash}`);
    await this.copyText(location.href, "a link to this scene");
  }

  private scheduleSave() {
    const s = storage();
    if (!s) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        s.setItem(SCENE_KEY, serialize(this.state.scene));
        this.set({ saved: "saved" });
      } catch {
        this.set({ saved: "off" });
      }
    }, 600);
  }

  // ---------- settings, view, layout ----------

  setMode(mode: ViewMode) {
    this.set({ settings: { ...this.state.settings, mode } });
    this.log(`View: ${VIEW_MODES.find((m) => m.mode === mode)?.name}.`);
  }

  toggle(key: keyof Toggles) {
    const toggles = { ...this.state.settings.toggles, [key]: !this.state.settings.toggles[key] };
    this.set({ settings: { ...this.state.settings, toggles } });
    this.log(`${TOGGLE_NAMES[key]} ${toggles[key] ? "on" : "off"}.`);
  }

  setSetting<K extends keyof Settings>(key: K, value: Settings[K], quiet = false) {
    const settings = { ...this.state.settings, [key]: value };
    if (key === "scale" && settings.toggles.adaptive && !quiet) {
      settings.toggles = { ...settings.toggles, adaptive: false };
      this.log("Adaptive resolution off: render scale set by hand.");
    }
    this.set({ settings });
  }

  setQuality(q: "low" | "medium" | "high") {
    const t = this.state.settings.toggles;
    const presets = {
      low: { steps: 96, budget: 14, toggles: { ...t, reflections: false, ao: false, bloom: false } },
      medium: { steps: 112, budget: 12, toggles: { ...t, reflections: false, ao: true, bloom: true } },
      high: { steps: 128, budget: 11, toggles: { ...t, reflections: true, ao: true, bloom: true } },
    };
    this.set({ settings: { ...this.state.settings, ...presets[q] } });
    this.log(`Quality: ${q}.`);
  }

  setGizmo(gizmo: GizmoMode) {
    this.set({ gizmo });
  }

  toggleSpace() {
    const space: Space = this.state.space === "world" ? "local" : "world";
    this.set({ space });
    this.log(`Gizmo space: ${space}.`);
  }

  toggleSnapping() {
    this.set({ snapping: !this.state.snapping });
  }

  setLayout(patch: Partial<PanelLayout>, persist = true) {
    const layout = { ...this.state.layout, ...patch };
    this.set({ layout });
    if (persist)
      try {
        storage()?.setItem(LAYOUT_KEY, JSON.stringify(layout));
      } catch {
        /* the layout is a convenience */
      }
  }

  /** Drags a dock's edge: the right dock's width, the bottom dock's height, or the outliner's share. */
  beginResize(which: "right" | "bottom" | "split", e: { clientX: number; clientY: number; pointerId: number }, frame: DOMRect) {
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (which === "right") this.setLayout({ right: Math.round(Math.min(Math.max(frame.right - ev.clientX, 240), frame.width * 0.6)) }, false);
      else if (which === "bottom") this.setLayout({ bottom: Math.round(Math.min(Math.max(frame.bottom - ev.clientY, 120), frame.height * 0.6)) }, false);
      else this.setLayout({ split: Math.min(Math.max((ev.clientY - frame.top) / frame.height, 0.15), 0.85) }, false);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      this.setLayout({}, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  setOverlay(overlay: UiState["overlay"], query = "") {
    const opener = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    if (overlay && !this.state.overlay) this.returnFocus = opener;
    this.set({ overlay, menu: null, palette: { query, index: 0 } });
    if (!overlay) {
      const back = this.returnFocus;
      this.returnFocus = null;
      requestAnimationFrame(() => back?.focus());
    }
  }

  private returnFocus: HTMLElement | null = null;

  setPalette(query: string, index: number) {
    this.set({ palette: { query, index } });
  }

  setMenu(menu: string | null) {
    this.set({ menu });
  }

  // ---------- the timeline ----------

  togglePlay() {
    this.set({ playing: !this.state.playing });
    this.log(this.state.playing ? "Playing the timeline." : `Paused at ${this.state.time.toFixed(2)} s.`);
  }

  setTime(time: number) {
    this.set({ time: Math.max(0, Math.min(this.state.duration, time)) });
  }

  /** Called by the viewport each frame while playing. */
  advance(dt: number) {
    let t = this.state.time + dt;
    if (t > this.state.duration) t -= this.state.duration;
    this.state = { ...this.state, time: t };
  }

  /** Publishes the time to the panels (the viewport calls it a few times a second). */
  publishTime() {
    this.set({ time: this.state.time });
  }

  /** Unmount: no autosave or scene-file check fires afterwards. */
  dispose() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (this.jsonTimer) clearTimeout(this.jsonTimer);
    this.saveTimer = this.jsonTimer = null;
  }

  // ---------- what the viewport reports ----------

  setCompile(patch: Partial<CompileState>) {
    this.set({ compile: { ...this.state.compile, ...patch } });
  }

  setReadings(readings: Readings) {
    this.state = { ...this.state, readings };
    this.listeners.forEach((f) => f());
  }
}

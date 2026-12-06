// The workbench's engine, outside React: it owns the solver, its recording,
// the player that replays it, the 3D world and the plan, and one frame loop.
//
// The solver runs ahead in slices of a few milliseconds a frame and writes
// its history; a playhead walks that history at the chosen speed (a fixed
// number of solver steps per second, whatever the frame rate), so solving,
// playback and rendering are three separate clocks. Scrubbing just moves the
// playhead. Loaded with a dynamic import from Live.tsx, so three.js loads
// only here, and only once the workbench is on screen.

import { count, first } from "./core/bitset";
import { explainCell, type Change } from "./core/explain";
import { Player, type Recording, type Step } from "./core/history";
import { buildRules, type Rules } from "./core/rules";
import { encode, toConstraints, type Settings } from "./core/settings";
import { Solver } from "./core/solver";
import { themeById } from "./core/themes";
import { drawPlan } from "./render/plan";
import { World, type Quality } from "./render/world";
import { FrameMeter, Governor, gpuName } from "../kit/meter";
import { frameLoop, gpuPacer } from "../kit/webgl";

export type Brush = "inspect" | "paint" | "forbid" | "pathA" | "pathB" | "erase";

export type Toggles = {
  /** Shade undecided cells by entropy. */
  entropy: boolean;
  /** Write each undecided cell's count on the plan. */
  numbers: boolean;
  /** Light the propagation wave. */
  wave: boolean;
  /** Placement animation. */
  animation: boolean;
  /** Soft shadows. */
  shadows: boolean;
};

export type Readings = {
  ready: boolean;
  frameMs: number | null;
  gpuMs: number | null;
  /** Steps applied, and recorded so far. */
  step: number;
  steps: number;
  solving: boolean;
  status: "running" | "done" | "failed";
  failure: string;
  collapsed: number;
  cells: number;
  propagations: number;
  backtracks: number;
  restarts: number;
  contradictions: number;
  solveMs: number;
  /** What the step under the playhead did. */
  label: string;
  playing: boolean;
  intro: boolean;
  renderScale: number;
  device: string;
  tiles: number;
};

export type Inspector = {
  cell: number;
  x: number;
  y: number;
  options: number[];
  changes: Change[];
  hidden: number;
};

type Callbacks = {
  onReady: () => void;
  onReadings: (r: Readings) => void;
  onInspect: (i: Inspector | null) => void;
  onSettings: (s: Settings) => void;
  onLost: () => void;
  /** A sentence for screen readers about the cell under the plan's keyboard cursor. */
  onAnnounce: (text: string) => void;
};

type Init = {
  settings: Settings;
  toggles: Toggles;
  quality: Quality;
  speed: number;
  reduced: boolean;
  /** Start at the finished world (what the still shows), then rewind and regrow once. */
  intro: boolean;
};

export function describeStep(step: Step | undefined, rules: Rules, n: number): string {
  if (!step) return "Before the constraints";
  const at = (c: number) => `(${c % n}, ${Math.floor(c / n)})`;
  const name = (t: number) => rules.theme.protos[rules.variants[t].proto].name;
  const bad = step.contradiction >= 0 ? ` · contradiction at ${at(step.contradiction)}` : "";
  switch (step.kind) {
    case "init":
      return `Constraints applied, arcs made consistent${bad}`;
    case "collapse":
      return `Collapse ${at(step.cell)} → ${name(step.tile)}${bad}`;
    case "backtrack":
      return step.note === "restart"
        ? "Backtracking restarts from the constraints"
        : `Backtrack: undo to ${at(step.cell)}, ban ${name(step.tile)}${bad}`;
    case "recollapse":
      return `Re-collapse around ${at(step.cell)}, ${step.note}${bad}`;
    case "done":
      return "Solved: every cell has one tile";
    case "failed":
      return step.note ?? "Failed";
  }
}

export function createEngine(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  plan: HTMLCanvasElement,
  init: Init,
  cb: Callbacks,
) {
  const world = new World(canvas, init.quality);
  const gl = world.renderer.getContext() as WebGL2RenderingContext;
  const meter = new FrameMeter(gl);
  const pacer = gpuPacer(gl);
  const device = gpuName(gl);
  const governor = new Governor(1, 0.5, 1, 9);
  const planCtx = plan.getContext("2d")!;

  let settings = init.settings;
  let toggles = init.toggles;
  let quality = init.quality;
  let speed = init.speed;
  let reduced = init.reduced;
  let rules: Rules = buildRules(themeById(settings.theme), settings.weights ?? undefined);
  let solver!: Solver;
  let rec!: Recording;
  let player!: Player;
  let n = settings.size;
  let heat = new Float32Array(n * n);
  /** Cells the visitor constrained: their empty slots are tinted. */
  let marks = new Uint8Array(n * n);
  let ph = 0;
  let playing = false;
  let intro: "none" | "hold" | "rewind" = "none";
  let introAt = 0;
  let selected = -1;
  let cursor = 0;
  let planFocused = false;
  let planDirty = true;
  let inspectDirty = false;
  let lastInspect = 0;
  let lastReadings = 0;
  let ready = false;
  let brush: Brush = "inspect";
  let brushProto = 0;
  let disposed = false;
  let warmed = false;
  let drawn = 0;
  let lastPlan = 0;
  /** One end of a path chosen before the other. */
  let pendingEnd: { end: number; cell: number } | null = null;

  world.animate = toggles.animation && !reduced;
  world.entropyShading = toggles.entropy;
  world.setTheme(rules.theme, rules);
  world.setSize(n);

  // ---------------------------------------------------------------- solving

  function restart(mode: "grow" | "paint" | "end") {
    solver = new Solver(rules, { width: n, height: n, seed: settings.seed, onContradiction: settings.mode }, toConstraints(settings));
    rec = solver.rec;
    player = new Player(rec, rules.all, n * n);
    heat = new Float32Array(n * n);
    marks = new Uint8Array(n * n);
    for (const [c] of [...settings.paint, ...settings.forbid]) marks[c] = 1;
    for (const c of settings.path ?? []) marks[c] = 1;
    for (let c = 0; c < n * n; c++) {
      world.showCell(c, -1, 0, false);
      world.setMarker(-1);
      world.setSlot(c, count(rules.all, 0, rules.words), rules.n, 0, marks[c] === 1);
    }
    if (reduced) mode = mode === "grow" ? "end" : mode;
    ph = mode === "end" ? Infinity : mode === "paint" ? 1 : 0;
    playing = mode === "grow";
    planDirty = inspectDirty = true;
    loop.wake();
  }

  function apply(next: Settings, mode: "grow" | "paint" | "end") {
    const themeChanged = next.theme !== settings.theme;
    const sizeChanged = next.size !== n;
    const weightsChanged = JSON.stringify(next.weights) !== JSON.stringify(settings.weights);
    settings = next;
    if (themeChanged || weightsChanged) rules = buildRules(themeById(settings.theme), settings.weights ?? undefined);
    if (themeChanged) world.setTheme(rules.theme, rules);
    else if (weightsChanged) world.setRules(rules);
    if (sizeChanged || themeChanged) {
      n = settings.size;
      world.setSize(n);
      selected = -1;
      pendingEnd = null;
      cursor = Math.min(cursor, n * n - 1);
    }
    try {
      history.replaceState(history.state, "", `#${encode(settings)}`);
    } catch {
      // A sandboxed frame may refuse; the hash is a convenience.
    }
    restart(mode);
  }

  // ---------------------------------------------------------------- playback

  function posOf(p: number): number {
    const steps = rec.steps;
    if (p >= steps.length) return rec.length;
    const k = Math.floor(p);
    const s = steps[k];
    return s.d0 + Math.floor((p - k) * (s.d1 - s.d0));
  }

  const touched = new Set<number>();
  function sync(now: number, animate: boolean, forward: boolean) {
    const pos = posOf(ph);
    if (pos === player.position) return;
    const jump = Math.abs(pos - player.position);
    touched.clear();
    player.seek(pos, (c) => touched.add(c));
    const anim = animate && jump < n * n * 6;
    for (const c of touched) {
      const k = count(player.domains, c * rules.words, rules.words);
      world.showCell(c, k === 1 ? first(player.domains, c * rules.words, rules.words) : -1, now, anim);
      if (toggles.wave && anim && forward) heat[c] = 1;
      if (k !== 1) world.setSlot(c, k, rules.n, toggles.wave ? heat[c] : 0, marks[c] === 1);
    }
    world.setMarker(contradictionAt());
    planDirty = true;
    inspectDirty = true;
  }

  /** Says what is under the plan's keyboard cursor. */
  function announce(c: number) {
    const k = count(player.domains, c * rules.words, rules.words);
    const what =
      k === 1
        ? rules.theme.protos[rules.variants[first(player.domains, c * rules.words, rules.words)].proto].name
        : k === 0
          ? "no tile left: a contradiction"
          : `${k} tiles left`;
    const marked = settings.paint.some(([x]) => x === c) ? ", painted" : settings.forbid.some(([x]) => x === c) ? ", has a forbidden tile" : "";
    cb.onAnnounce(`Cell ${c % n}, ${Math.floor(c / n)}: ${what}${marked}.`);
  }

  /** The cell of a contradiction in the step just applied, or -1. */
  function contradictionAt(): number {
    const s = rec.steps[player.stepAt()];
    if (!s || player.position < s.d1) return -1;
    if (s.contradiction >= 0) return s.contradiction;
    return s.kind === "failed" ? s.cell : -1;
  }

  function stepsAvailable() {
    return rec.steps.length;
  }

  // ---------------------------------------------------------------- the frame

  let last = 0;
  const loop = frameLoop(canvas, (now) => {
    if (disposed || gl.isContextLost()) return false;
    const gap = !last || now - last > 250;
    if (gap) meter.pause();
    const dt = gap ? 1 / 60 : (now - last) / 1000;
    last = now;
    if (pacer.behind()) return true;
    // Until the materials are compiled, and (when it opens on the finished world) until that world is solved,
    // the still stays up: nothing is drawn.
    if (!warmed || (!ready && ph === Infinity && solver.status === "running")) {
      solver.run(8);
      return true;
    }

    // 1. The solver runs ahead of the playhead, a few milliseconds a frame.
    if (solver.status === "running") {
      const wantsEnd = ph === Infinity || speed === Infinity || ph > stepsAvailable() - 2;
      solver.run(wantsEnd ? 8 : 3);
    }

    // 2. The playhead.
    if (intro === "hold" && now - introAt > 900) {
      intro = "rewind";
      playing = true;
    }
    let forward = true;
    if (playing) {
      if (intro === "rewind") {
        ph = Math.min(ph, stepsAvailable());
        ph -= dt * Math.max(60, stepsAvailable() / 1.1);
        forward = false;
        if (ph <= 0) {
          ph = 0;
          intro = "none";
        }
      } else if (speed === Infinity) ph = Infinity;
      else ph += dt * speed;
    }
    if (ph !== Infinity && ph > stepsAvailable()) {
      ph = stepsAvailable();
      if (solver.status !== "running" && playing && intro === "none") playing = false;
    }
    world.setDuration(Math.max(160, Math.min(460, (1000 / Math.max(1, speed)) * 8)));
    sync(now, playing || intro !== "none", forward);

    // 3. The wave cools.
    let hot = false;
    const cool = Math.exp(-dt / 0.35);
    for (let c = 0; c < n * n; c++) {
      if (heat[c] <= 0) continue;
      heat[c] = heat[c] < 0.02 ? 0 : heat[c] * cool;
      const k = count(player.domains, c * rules.words, rules.words);
      if (k !== 1) world.setSlot(c, k, rules.n, toggles.wave ? heat[c] : 0, marks[c] === 1);
      hot = true;
      planDirty = true;
    }

    // 4. Draw.
    const animating = world.tick(now);
    // Only frames that draw are measured (it renders on demand).
    const measured = world.needsFrame;
    if (measured) meter.begin(now);
    else meter.pause();
    const drew = world.render();
    if (measured) meter.end();
    if (drew) {
      drawn++;
      pacer.fence();
      if (!ready) {
        ready = true;
        cb.onReady();
        if (init.intro && !reduced) {
          intro = "hold";
          introAt = now;
        }
      }
    }
    // The plan redraws at most 30 times a second while playing: at 32 × 32 it is a thousand cells of canvas work.
    if (planDirty && (!playing || now - lastPlan > 32)) {
      lastPlan = now;
      planDirty = false;
      paintPlan();
    }
    // The render scale follows the GPU's time once it is measured (or, without a GPU timer,
    // the frame interval after the first second of drawing, which includes compiling and solving).
    const judged = meter.hasGpuTimer ? meter.gpuMs !== null : drawn > 60;
    if (drew && judged && governor.update(meter)) resize();
    if (inspectDirty && now - lastInspect > 150) inspect(now);
    if (now - lastReadings > 120) publish(now);
    canvas.dataset.frameMs = meter.frameMs?.toFixed(2) ?? "";
    canvas.dataset.cpuMs = meter.cpuMs?.toFixed(3) ?? "";
    canvas.dataset.gpuMs = meter.gpuMs?.toFixed(3) ?? "";
    canvas.dataset.scale = governor.scale.toFixed(3);
    const busy = playing || intro !== "none" || solver.status === "running" || animating || hot || drew || planDirty;
    if (!busy) publish(now);
    return busy;
  });

  function paintPlan() {
    const box = plan.getBoundingClientRect();
    const size = Math.floor(Math.min(box.width, box.height));
    if (size <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (plan.width !== Math.round(size * dpr)) {
      plan.width = Math.round(size * dpr);
      plan.height = Math.round(size * dpr);
    }
    drawPlan(planCtx, size, dpr, {
      size: n,
      rules,
      domains: player.domains,
      heat: toggles.wave ? heat : new Float32Array(n * n),
      selected,
      cursor,
      showCursor: planFocused,
      entropy: toggles.entropy,
      numbers: toggles.numbers,
      paint: settings.paint,
      forbid: settings.forbid,
      path: settings.path,
      contradiction: contradictionAt(),
      pending: pendingEnd,
    });
  }

  function inspect(now: number) {
    lastInspect = now;
    inspectDirty = false;
    if (selected < 0) {
      cb.onInspect(null);
      return;
    }
    const w = rules.words;
    const options: number[] = [];
    for (let t = 0; t < rules.n; t++) if (player.domains[selected * w + (t >>> 5)] & (1 << (t & 31))) options.push(t);
    const all = explainCell(rec, rules, n, selected, player.position, (i) => player.stepAt(i));
    const keep = 80;
    cb.onInspect({
      cell: selected,
      x: selected % n,
      y: Math.floor(selected / n),
      options,
      changes: all.slice(-keep),
      hidden: Math.max(0, all.length - keep),
    });
  }

  function publish(now: number) {
    lastReadings = now;
    const k = Math.min(Math.floor(ph), stepsAvailable());
    const at = rec.steps[Math.max(0, Math.min(k, rec.steps.length) - 1)];
    cb.onReadings({
      ready,
      frameMs: meter.frameMs,
      gpuMs: meter.gpuMs,
      step: k,
      steps: stepsAvailable(),
      solving: solver.status === "running",
      status: solver.status,
      failure: solver.failure,
      collapsed: at?.collapsed ?? 0,
      cells: n * n,
      propagations: at?.propagations ?? 0,
      backtracks: at?.backtracks ?? 0,
      restarts: solver.restarts,
      contradictions: at?.contradictions ?? 0,
      solveMs: solver.solveMs,
      label: k === 0 ? "Before the constraints" : describeStep(at, rules, n),
      playing: playing && intro === "none",
      intro: intro !== "none",
      renderScale: governor.scale,
      device,
      tiles: rules.n,
    });
  }

  // ---------------------------------------------------------------- sizing

  const maxRatio = () => {
    const cap = quality === "high" ? 2 : quality === "medium" ? 1.5 : 1;
    return Math.min(window.devicePixelRatio || 1, cap);
  };
  function resize() {
    const box = stage.getBoundingClientRect();
    world.resize(Math.max(1, Math.round(box.width)), Math.max(1, Math.round(box.height)), maxRatio() * governor.scale);
    world.frame(false);
    planDirty = true;
    loop.wake();
  }
  const observer = new ResizeObserver(() => resize());
  observer.observe(stage);
  observer.observe(plan);

  // ---------------------------------------------------------------- input

  function edit(c: number) {
    if (c < 0) return;
    if (brush === "inspect") {
      selected = c;
      cursor = c;
      inspectDirty = planDirty = true;
      lastInspect = 0;
      loop.wake();
      return;
    }
    const without = (list: [number, number][]) => list.filter(([cell]) => cell !== c);
    let next: Settings = settings;
    if (brush === "paint") {
      if (settings.paint.some(([cell, p]) => cell === c && p === brushProto)) return;
      next = { ...settings, paint: [...without(settings.paint), [c, brushProto]], forbid: settings.forbid.filter(([cell, p]) => !(cell === c && p === brushProto)) };
    } else if (brush === "forbid") {
      if (settings.forbid.some(([cell, p]) => cell === c && p === brushProto)) return;
      next = { ...settings, forbid: [...settings.forbid, [c, brushProto]], paint: settings.paint.filter(([cell, p]) => !(cell === c && p === brushProto)) };
    } else if (brush === "erase") {
      const path = settings.path && settings.path.includes(c) ? null : settings.path;
      if (!settings.paint.some(([x]) => x === c) && !settings.forbid.some(([x]) => x === c) && path === settings.path) return;
      next = { ...settings, paint: without(settings.paint), forbid: without(settings.forbid), path };
    } else {
      // A path needs both ends: the first end chosen waits (drawn on the plan) until the other is.
      const end = brush === "pathA" ? 0 : 1;
      let other = settings.path?.[1 - end] ?? -1;
      if (other < 0 && pendingEnd && pendingEnd.end !== end) other = pendingEnd.cell;
      if (other < 0 || other === c) {
        pendingEnd = { end, cell: c };
        planDirty = true;
        loop.wake();
        return;
      }
      pendingEnd = null;
      next = { ...settings, path: end === 0 ? [c, other] : [other, c] };
    }
    selected = c;
    cursor = c;
    apply(next, "paint");
    cb.onSettings(settings);
  }

  let down: { x: number; y: number; t: number; id: number } | null = null;
  let painting = false;
  const planCell = (e: PointerEvent) => {
    const box = plan.getBoundingClientRect();
    const size = Math.min(box.width, box.height);
    const x = Math.floor(((e.clientX - box.left) / size) * n);
    const y = Math.floor(((e.clientY - box.top) / size) * n);
    return x >= 0 && y >= 0 && x < n && y < n ? y * n + x : -1;
  };
  const onPlanDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    cancelIntro();
    painting = true;
    plan.setPointerCapture(e.pointerId);
    edit(planCell(e));
  };
  const onPlanMove = (e: PointerEvent) => {
    if (painting && brush !== "inspect" && brush !== "pathA" && brush !== "pathB") edit(planCell(e));
  };
  const onPlanUp = () => {
    painting = false;
  };
  const onPlanKey = (e: KeyboardEvent) => {
    const keys: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = keys[e.key];
    if (move) {
      e.preventDefault();
      const x = Math.max(0, Math.min(n - 1, (cursor % n) + move[0]));
      const y = Math.max(0, Math.min(n - 1, Math.floor(cursor / n) + move[1]));
      cursor = y * n + x;
      announce(cursor);
      planDirty = true;
      loop.wake();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      cancelIntro();
      edit(cursor);
    } else if (e.key === "Escape") {
      selected = -1;
      inspectDirty = planDirty = true;
      loop.wake();
    }
  };
  const onPlanFocus = () => {
    planFocused = true;
    planDirty = true;
    loop.wake();
  };
  const onPlanBlur = () => {
    planFocused = false;
    planDirty = true;
    loop.wake();
  };

  const onStageDown = (e: PointerEvent) => {
    cancelIntro();
    down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
  };
  const onStageUp = (e: PointerEvent) => {
    if (!down || down.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 500;
    down = null;
    if (moved > 5 || !quick) return;
    const box = canvas.getBoundingClientRect();
    edit(world.pick(e.clientX - box.left, e.clientY - box.top, box.width, box.height));
  };
  const onStageKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.3 : 0.12;
    const act: Record<string, () => void> = {
      ArrowLeft: () => world.orbit(-step, 0, 1),
      ArrowRight: () => world.orbit(step, 0, 1),
      ArrowUp: () => world.orbit(0, -step * 0.6, 1),
      ArrowDown: () => world.orbit(0, step * 0.6, 1),
      "+": () => world.orbit(0, 0, 0.9),
      "=": () => world.orbit(0, 0, 0.9),
      "-": () => world.orbit(0, 0, 1.1),
      "0": () => world.frame(true),
    };
    const f = act[e.key];
    if (!f) return;
    e.preventDefault();
    cancelIntro();
    f();
    loop.wake();
  };
  const onControls = () => loop.wake();
  const onLost = (e: Event) => {
    e.preventDefault();
    cb.onLost();
  };

  plan.addEventListener("pointerdown", onPlanDown);
  plan.addEventListener("pointermove", onPlanMove);
  plan.addEventListener("pointerup", onPlanUp);
  plan.addEventListener("pointercancel", onPlanUp);
  plan.addEventListener("keydown", onPlanKey);
  plan.addEventListener("focus", onPlanFocus);
  plan.addEventListener("blur", onPlanBlur);
  canvas.addEventListener("pointerdown", onStageDown);
  canvas.addEventListener("pointerup", onStageUp);
  canvas.addEventListener("keydown", onStageKey);
  canvas.addEventListener("webglcontextlost", onLost);
  world.controls.addEventListener("start", cancelIntro);
  world.controls.addEventListener("change", onControls);

  function cancelIntro() {
    if (intro === "none") return;
    intro = "none";
    playing = false;
    ph = stepsAvailable();
    if (solver.status !== "running") ph = Infinity;
    loop.wake();
  }

  world.compile().then(
    () => {
      warmed = true;
      loop.wake();
    },
    () => {
      warmed = true;
      loop.wake();
    },
  );
  resize();
  apply(settings, init.intro && !reduced ? "end" : reduced ? "end" : "grow");

  // ---------------------------------------------------------------- the API

  const snap = () => {
    if (ph === Infinity) ph = stepsAvailable();
    return Math.floor(ph);
  };
  return {
    setSettings(next: Settings, mode: "grow" | "paint" | "end" = "grow") {
      cancelIntro();
      apply(next, mode);
    },
    setToggles(t: Toggles) {
      toggles = t;
      world.animate = t.animation && !reduced;
      world.entropyShading = t.entropy;
      world.renderer.shadowMap.enabled = t.shadows && quality !== "low";
      for (let c = 0; c < n * n; c++) {
        const k = count(player.domains, c * rules.words, rules.words);
        if (k !== 1) world.setSlot(c, k, rules.n, t.wave ? heat[c] : 0, marks[c] === 1);
      }
      world.scene.traverse((o) => {
        const m = (o as { material?: { needsUpdate: boolean } }).material;
        if (m) m.needsUpdate = true;
      });
      world.markDirty();
      planDirty = true;
      loop.wake();
    },
    setQuality(q: Quality) {
      quality = q;
      world.renderer.shadowMap.enabled = toggles.shadows && q !== "low";
      world.scene.traverse((o) => {
        const m = (o as { material?: { needsUpdate: boolean } }).material;
        if (m) m.needsUpdate = true;
      });
      governor.scale = 1;
      resize();
    },
    setSpeed(s: number) {
      speed = s;
      loop.wake();
    },
    setBrush(b: Brush, proto: number) {
      brush = b;
      brushProto = proto;
    },
    setReduced(r: boolean) {
      reduced = r;
      world.animate = toggles.animation && !r;
    },
    play() {
      cancelIntro();
      if (snap() >= stepsAvailable() && solver.status !== "running") ph = 0;
      playing = true;
      loop.wake();
      publish(performance.now());
    },
    pause() {
      cancelIntro();
      playing = false;
      snap();
      loop.wake();
      publish(performance.now());
    },
    toggle() {
      if (playing && intro === "none") this.pause();
      else this.play();
    },
    stepBy(d: number) {
      cancelIntro();
      playing = false;
      ph = Math.max(0, Math.min(stepsAvailable(), snap() + d));
      if (d > 0 && ph >= stepsAvailable() && solver.status === "running") {
        solver.step();
        ph = Math.min(snap() + d, stepsAvailable());
      }
      loop.wake();
      publish(performance.now());
    },
    seek(step: number) {
      cancelIntro();
      playing = false;
      ph = Math.max(0, Math.min(stepsAvailable(), step));
      loop.wake();
      publish(performance.now());
    },
    toEnd() {
      cancelIntro();
      playing = false;
      ph = Infinity;
      loop.wake();
    },
    select(c: number) {
      selected = c;
      inspectDirty = planDirty = true;
      lastInspect = 0;
      loop.wake();
    },
    resetView() {
      world.frame(true);
      loop.wake();
    },
    dispose() {
      disposed = true;
      loop.dispose();
      observer.disconnect();
      plan.removeEventListener("pointerdown", onPlanDown);
      plan.removeEventListener("pointermove", onPlanMove);
      plan.removeEventListener("pointerup", onPlanUp);
      plan.removeEventListener("pointercancel", onPlanUp);
      plan.removeEventListener("keydown", onPlanKey);
      plan.removeEventListener("focus", onPlanFocus);
      plan.removeEventListener("blur", onPlanBlur);
      canvas.removeEventListener("pointerdown", onStageDown);
      canvas.removeEventListener("pointerup", onStageUp);
      canvas.removeEventListener("keydown", onStageKey);
      canvas.removeEventListener("webglcontextlost", onLost);
      pacer.dispose();
      meter.dispose();
      world.dispose();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;

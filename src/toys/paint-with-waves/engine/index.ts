// Copied from the toys project (src/toys/paint-with-waves/index.ts) by its tools/sync-site.mjs: change it there.
// Paint with waves: a ripple tank you paint on. The wave equation is stepped
// on the GPU (tank.ts) and printed in ink (print.wgsl).
// Sprint 2, step 3: the bench (bench.ts). A palette of tools, a shelf of
// presets, undo and redo as a history of designs (history.ts), Clear, and
// keys for each; on a narrow screen, a simple viewer of the presets.
// Step 2: sources are segments placed in the design, drawn as marks
// (marks.ts). Step 1: the design is data (document.ts), painted onto the
// medium (medium.ts) at any grid size.
// From sprint 1: three prints, a fixed clock of 240 steps a second with
// back-pressure (clock.ts), settling, a readout, edges that swallow or reflect.
import { cssColour, openPlate, shader } from "./shared/gpu";
import type { MountOptions, Toy, ToyManifest } from "./shared/toy";
import printCode from "./print.wgsl";
import { createBench, type Knob, type Print, PRINTS, type Tool } from "./bench";
import {
  type Design,
  type PlacedSource,
  emptyDesign,
  presetDesign,
  showcaseDesign,
  sourceNear,
  type Stroke,
} from "./document";
import { createHistory } from "./history";
import {
  type Level,
  LEVEL_GRID,
  LEVELS,
  levelStart,
  levelWith,
  withLevel,
} from "./levels";
import { createMeter, type Meter } from "./meter";
import { createCard } from "./card";
import { BAR_HEIGHT, createGame } from "./game";
import { createTabs } from "./tabs";
import { loadProgress, record, saveProgress } from "./progress";
import { DRIVE_AMPLITUDE, driveFor } from "./drive";
import {
  advance,
  breaks,
  inkOf,
  LEVEL_SETTLE_STEPS,
  START,
  type Verdict,
} from "./rules";
import { holds, swingShare, targetCells } from "./targets";
import { decodeDesign, decodeLink, encodeDesign, simplify } from "./link";
import { createMarks } from "./marks";
import { meeting, pathsAt } from "./probe";
import { Medium } from "./medium";
import { makeScene, type Scene, type SceneName } from "./scenes";
import { createClock, tick } from "./clock";
import { createTank, type Tank } from "./tank";
import { COURANT, MAX_SOURCES, type Source } from "./wave";

export const manifest: ToyManifest = {
  slug: "paint-with-waves",
  title: "Paint with waves",
  description:
    "A ripple tank you paint on: walls and glass bend, focus and split the waves, the wave equation stepped on the GPU and printed as a halftone. Built with Claude Code.",
};

/**
 * The toy's handle: what a page around it may do. The essay drives the toy
 * only through this, and learns of the visitor's edits through `onEdit`.
 */
export interface PaintToy extends Toy {
  /** Opens a preset, as its button does. */
  preset(name: SceneName): void;
  /** Opens a design (a copy is kept), the water at rest, then settles. */
  load(design: Design): void;
  /** Clear on the free bench, Restart in a level, as the button does. */
  restart(): void;
  /** Opens a level by its id, empty or playing its own solution. */
  level(id: string, solved: boolean): Promise<void>;
  /** Opens the design in a link's text; false if it can't be read. */
  loadLink(code: string): Promise<boolean>;
  /** Turns a knob, as its slider does when let go. */
  knob(name: Knob, value: number): void;
  print(print: Print): void;
  play(playing: boolean): void;
  /** A copy of the design now. */
  design(): Design;
  /** The design as a link's text (what follows "?d=" in a link). */
  link(): Promise<string>;
  /** Calls `handler` with a copy after each edit the visitor makes; returns a way to stop. */
  onEdit(handler: (design: Design) => void): () => void;
}

const FRAME_BYTES = 64; // Frame in print.wgsl
const STEPS_PER_SECOND = 240;
const MOST_STEPS_A_FRAME = 24; // the clock's cap: a stall is dropped, not caught up
const SETTLE_STEPS_A_FRAME = 64; // the fast-forward's pace (the tank's MAX_STEPS)
const FRAMES_IN_FLIGHT = 2; // frames the GPU may be behind before we wait
const STRIKES_GAIN = 8; // the print's gain with no sources: strikes are small

/** About one cell for two CSS pixels, within what one frame can step. */
function gridFor(
  cssWidth: number,
  cssHeight: number,
): { width: number; height: number } {
  const width = Math.max(150, Math.min(720, Math.round(cssWidth / 2)));
  return {
    width,
    height: Math.max(
      2,
      Math.round((width * cssHeight) / Math.max(1, cssWidth)),
    ),
  };
}

/** The toy's own options: a page around it may keep it to the simple viewer. */
export interface PaintOptions extends MountOptions {
  simple?: boolean;
  /** The address a shared design opens at; the toy's own page by default. */
  shareUrl?: (code: string) => string;
  /** Levels or the free bench, fixed; without it the toy has both, as tabs. */
  mode?: "levels" | "free";
  /** The essay on how the toy is built: a link beside the tabs. */
  essayUrl?: string;
}

export async function mount(
  host: HTMLElement,
  options: PaintOptions,
): Promise<PaintToy> {
  const plate = await openPlate(host, manifest.slug);
  const { device, context, format, canvas } = plate;

  const printModule = await shader(device, printCode, "print");
  const pipeline = await device.createRenderPipelineAsync({
    label: "print",
    layout: "auto",
    vertex: { module: printModule, entryPoint: "vertexMain" },
    fragment: {
      module: printModule,
      entryPoint: "fragmentMain",
      targets: [{ format }],
    },
  });
  const frameBuffer = device.createBuffer({
    label: "frame",
    size: FRAME_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const frame = new Float32Array(FRAME_BYTES / 4);
  frame.set([...cssColour(host, "--paper", "#eef1f2"), 1], 8);
  frame.set([...cssColour(host, "--ink", "#0b0c0e"), 1], 12);

  // The tank, made again when the host's size changes the grid. The print
  // reads whichever of its two buffers holds the heights now.
  let tank: Tank | null = null;
  let probeAt: [number, number] | null = null; // the probe, in plate coordinates
  // A design shared by link opens in place of the double slit; a solution
  // shared by link opens in its level.
  const shared = options.params.get("d");
  const read = shared ? await decodeLink(shared) : null;
  const linkedLevel = read?.level
    ? LEVELS.findIndex((l) => l.id === read.level)
    : -1;
  const linked = read && !read.level ? read.design : null;
  let making: Promise<void> | null = null;
  // A level, or null on the free bench. A level runs on its own grid, and the
  // plate is drawn 16 by 10 in the middle of the host (levels.ts).
  let progress = loadProgress();
  // The first level not solved yet, or the first.
  let levelIndex = Math.max(
    0,
    LEVELS.findIndex((l) => progress[l.id] === undefined),
  );
  if (linkedLevel >= 0) levelIndex = linkedLevel;
  // The toy's own page is a game: the level select, then a level with its own
  // bar. A page that fixes the mode (the essay) shows levels as illustrations.
  const gameMode = options.mode !== "free";
  let level: Level | null = linkedLevel >= 0 ? LEVELS[levelIndex]! : null;
  // What shows: the level select (over the showcase, an open tank), a level,
  // or the free bench.
  let screen: "select" | "level" | "free" = level
    ? "level"
    : (options.mode ?? options.params.get("mode")) === "free" || linked
      ? "free"
      : "select";
  // Someone's solution, opened from a link: shown and judged, but not the
  // visitor's own, so it doesn't count as their progress. Null once they edit.
  let viewing = null as {
    broken: string | null;
    whose: "shared" | "level";
  } | null;
  let rival: number | null = null; // the ink of the solution they set out to beat
  let meter: Meter | null = null;
  let verdict: Verdict = START;
  let generation = 0; // bumped at each edit in a level: a measure is of one design
  const wantedGrid = (): { width: number; height: number } =>
    level ? LEVEL_GRID : gridFor(canvas.clientWidth, canvas.clientHeight);
  const FREE_BOX = "display:block;width:100%;height:100%";
  const LEVEL_BOX = gameMode
    ? // under the game's bar
      `position:absolute;left:50%;top:calc(50% + ${BAR_HEIGHT / 2}px);transform:translate(-50%,-50%);display:block;aspect-ratio:16/10;width:min(100cqw,calc((100cqh - ${BAR_HEIGHT}px) * 1.6));height:auto`
    : "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:block;aspect-ratio:16/10;width:min(100cqw,160cqh);height:auto";
  function applyBox(): void {
    host.style.containerType = level ? "size" : "";
    canvas.style.cssText = level ? LEVEL_BOX : FREE_BOX;
    marks?.box(
      level ? LEVEL_BOX : "position:absolute;inset:0;width:100%;height:100%",
    );
  }
  /** What the tank runs: the design, with the level's parts if there is a level. */
  const painted = (): Design => (level ? withLevel(design!, level) : design!);
  let printGroups = new Map<GPUBuffer, GPUBindGroup>();
  function printGroup(heights: GPUBuffer, speed: GPUBuffer): GPUBindGroup {
    let group = printGroups.get(heights);
    if (!group) {
      group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: frameBuffer } },
          { binding: 1, resource: { buffer: heights } },
          { binding: 2, resource: { buffer: speed } },
          { binding: 3, resource: { buffer: tank!.energy } },
        ],
      });
      printGroups.set(heights, group);
    }
    return group;
  }
  async function sizeGrid(): Promise<void> {
    const { width, height } = wantedGrid();
    if (tank && width === tank.width && height === tank.height) return;
    const made = await createTank(device, width, height);
    const madeMeter = level
      ? await createMeter(device, made.energy, width, height)
      : null;
    tank?.dispose();
    meter?.dispose();
    meter = madeMeter;
    if (level)
      meter?.set(level.targets.map((t) => targetCells(t, width, height)));
    printGroups = new Map();
    probeAt = null;
    tank = made;
    medium = new Medium(width, height);
    if (!design && level && linkedLevel >= 0 && read) {
      // The link's strokes and sources only: the level sets everything else.
      design = {
        ...levelStart(level),
        strokes: read.design.strokes,
        sources: read.design.sources,
      };
      viewing = {
        broken: breaks(level.rules, design, width / height),
        whose: "shared",
      };
    }
    design ??=
      linked ??
      (level
        ? levelStart(level)
        : screen === "select"
          ? showcaseDesign()
          : presetDesign("open", width, height, made.spongeCells));
    scene = makeScene(design.preset, width, height, design.glass);
    repaint();
    settle();
  }

  // The design, and what it is painted as: the scene of its preset (its
  // drawing and its sources, made for this grid) and the medium canvas.
  let design: Design | null = null; // made with the first grid
  let scene: Scene | null = null;
  let medium: Medium | null = null;
  let mediumChanged = false; // upload the medium at the next frame
  function repaint(): void {
    if (!medium || !scene || !design) return;
    medium.paint(painted(), scene.paint);
    mediumChanged = true;
  }
  let settling = 0;
  function settle(): void {
    // The steps a wave takes to cross the plate and a little more.
    settling =
      !design || painted().sources.length === 0 || !tank
        ? 0
        : level || (screen === "select" && !options.reducedMotion)
          ? 0 // these run from rest: the waves setting out is the picture
          : Math.ceil((tank.width * 1.15) / COURANT);
  }
  // A level is built with the water still, then run from rest. Each edit,
  // Stop or Restart goes back to building; Run starts the water from rest, so
  // the verdict is of the design alone. Nothing is fast-forwarded on screen.
  let phase: "build" | "running" = "build";
  /** Back to building: the water flat and still, the verdict cleared. */
  function restartWater(): void {
    if (!level || !tank) return;
    tank.clear();
    generation += 1;
    verdict = START;
    phase = "build";
    settling = 0;
  }
  /** Runs the level's water from rest. */
  function run(): void {
    if (!level || !tank) return;
    restartWater();
    phase = "running";
    playing = true;
    bench?.showPlaying(true);
  }
  /** The ink the player's strokes use, in plate heights. */
  const playerInk = (): number =>
    inkOf(doc().strokes, tank ? tank.width / tank.height : 1.6);
  /** Leaves the level, or the level select, for `to`, on the free grid, then calls `then`. */
  function leaveLevel(to: "free" | "select", then: () => void): void {
    const wasLevel = level !== null;
    if (screen === "free") keepFree();
    phase = "build";
    screen = to;
    level = null;
    print = to === "free" ? freePrint : "halftone";
    bench?.showPrint(print);
    viewing = null;
    rival = null;
    tabs?.show(to === "free" ? "free" : "levels");
    bench?.showLevel(to === "free" ? null : [], gameMode);
    card.show(null);
    setTool("strike");
    if (!wasLevel) return then();
    applyBox();
    making = sizeGrid().finally(() => (making = null));
    void making.then(then);
  }
  // The free bench as it was left: its design and its print come back.
  let freeDesign: Design | null = null;
  function keepFree(): void {
    freeDesign = JSON.parse(JSON.stringify(doc())) as Design;
    freePrint = print;
  }
  /** The free bench: the design left there, or an empty tank. */
  function openFree(): void {
    if (screen === "free" || making) return;
    leaveLevel("free", () => {
      if (!tank) return;
      design =
        freeDesign ??
        presetDesign("open", tank.width, tank.height, tank.spongeCells);
      tank.clear();
      history = createHistory(doc());
      afterChange();
      settle();
      bench?.showHistory(false, false);
    });
  }
  function loadPreset(name: SceneName): void {
    if (!tank) return;
    // A preset is the free bench.
    if (screen !== "free") return leaveLevel("free", () => loadPreset(name));
    design = presetDesign(name, tank.width, tank.height, tank.spongeCells);
    tank.clear();
    afterChange();
    settle();
    commit();
  }
  /** The design was replaced: its scene, its medium and the bench follow. */
  function afterChange(): void {
    if (!tank || !design) return;
    scene = makeScene(design.preset, tank.width, tank.height, design.glass);
    repaint();
    select(-1);
    bench?.showKnobs(design);
  }
  let selected = -1; // the source being edited, or -1
  let marks: ReturnType<typeof createMarks> | null = null;
  let bench: ReturnType<typeof createBench> | null = null;
  await sizeGrid();
  const doc = (): Design => design!;
  let history = createHistory(doc());
  // Who wants to know when the visitor edits the design (the essay does).
  // Edits made through the controller are quiet: they are not the visitor's.
  const editors = new Set<(design: Design) => void>();
  let quiet = false;
  const told = (): void => {
    if (quiet) return;
    const copy = JSON.parse(JSON.stringify(doc())) as Design;
    for (const editor of editors) editor(copy);
  };
  function commit(): void {
    viewing = null; // an edit makes the design the visitor's
    history?.commit(doc());
    bench?.showHistory(history.canUndo, history.canRedo);
    restartWater();
    told();
  }
  function restore(to: Design | null): void {
    if (!to) return;
    design = to;
    afterChange();
    restartWater();
    bench?.showHistory(history.canUndo, history.canRedo);
    told();
  }
  const quietly = <T>(act: () => T): T => {
    quiet = true;
    try {
      return act();
    } finally {
      quiet = false;
    }
  };

  // The bench: it shows the state below and calls these when the visitor acts.
  if (getComputedStyle(host).position === "static")
    host.style.position = "relative";
  const rgb = (name: string, fallback: string): string =>
    `rgb(${cssColour(host, name, fallback)
      .map((v) => Math.round(v * 255))
      .join(",")})`;
  const ink = rgb("--ink", "#0b0c0e");
  const paper = rgb("--paper", "#eef1f2");
  marks = createMarks(
    host,
    { ink, paper, accent: rgb("--accent", "#b8300a") },
    options.reducedMotion,
  );
  applyBox();
  const card = createCard(
    host,
    { ink, paper, accent: rgb("--accent", "#b8300a") },
    {
      pick: (k) => void openLevel(k),
      run() {
        if (phase === "running") restartWater();
        else run();
      },
      beat: beatIt,
    },
    options.reducedMotion,
  );
  // The tabs, on the toy's own page: a page that fixes the mode has none.
  const tabs =
    options.mode === undefined
      ? createTabs(
          host,
          { ink, paper },
          (mode) => {
            if (mode === "levels" && screen === "free") toSelect();
            if (mode === "free") openFree();
          },
          options.essayUrl,
        )
      : null;
  tabs?.show(screen === "free" ? "free" : "levels");
  const game = gameMode
    ? createGame(
        host,
        { ink, paper, accent: rgb("--accent", "#b8300a") },
        {
          pick: (k) => void openLevel(k),
          back: toSelect,
          run() {
            if (phase === "running") restartWater();
            else run();
          },
          undo: () => restore(history.undo()),
          restart: clearDesign,
          share: shareLink,
          beat: beatIt,
        },
        options.reducedMotion,
      )
    : null;
  /** On a phone the plate is too small to paint: a level plays its own solution. */
  function showOwnSolution(): void {
    if (!level || !bench?.simple || viewing) return;
    design = levelWith(level, level.solution);
    afterChange();
    viewing = { broken: null, whose: "level" };
    run();
  }
  /** Puts a link to the design (in a level, the solution) in the address and on the clipboard. */
  function shareLink(): void {
    void encodeDesign(doc(), level?.id).then((code) => {
      const url =
        options.shareUrl?.(code) ??
        `${location.origin}${location.pathname}#/${manifest.slug}?d=${code}`;
      // replaceState changes the address without a hashchange, so the
      // shell does not mount the toy again.
      window.history.replaceState(null, "", url);
      navigator.clipboard.writeText(url).then(
        () => bench?.note(`Link copied: ${url.length} characters`),
        () => bench?.note("The link is in the address bar"),
      );
    });
  }
  /**
   * The level select, over the showcase: the tank open to the visitor's
   * clicks, with one source already sending waves.
   */
  function toSelect(): void {
    if (making) return;
    leaveLevel("select", () => {
      tank?.clear();
      design = showcaseDesign();
      history = createHistory(doc());
      afterChange();
      settle();
      playing = !options.reducedMotion;
      bench?.showPlaying(playing);
    });
  }
  // Esc leaves a level for the level select, when no field has the focus.
  const onEscape = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input,select,textarea")) return;
    if (event.key === "Escape" && gameMode && screen === "level") toSelect();
  };
  window.addEventListener("keydown", onEscape);
  /** Leaves a shared solution for the empty level, its ink the score to beat. */
  function beatIt(): void {
    if (!level) return;
    rival = playerInk();
    design = levelStart(level);
    history = createHistory(doc());
    afterChange();
    commit();
    bench?.showHistory(false, false);
  }
  /** Clear on the free bench; in a level, Restart: its start, building. */
  function clearDesign(): void {
    design = level ? levelStart(level) : emptyDesign(doc());
    afterChange();
    commit();
  }
  /** Opens level `k`: its grid if the bench was free, its start, a fresh history. */
  async function openLevel(k: number): Promise<void> {
    const next = LEVELS[k];
    if (!next || making) return;
    const wasFree = level === null;
    if (screen === "free") keepFree();
    screen = "level";
    if (wasFree) {
      print = "intensity";
      bench?.showPrint(print);
    }
    viewing = null;
    rival = null;
    level = next;
    tabs?.show("levels");
    levelIndex = k;
    design = levelStart(next);
    if (wasFree) {
      applyBox();
      making = sizeGrid().finally(() => (making = null));
      await making;
    }
    if (!tank) return;
    meter?.set(
      next.targets.map((t) => targetCells(t, tank!.width, tank!.height)),
    );
    history = createHistory(doc());
    afterChange();
    restartWater();
    bench?.showLevel(next.rules.tools, gameMode);
    setTool(next.rules.tools[0] ?? "strike");
    bench?.showHistory(false, false);
    showOwnSolution();
  }
  let tool: Tool = "strike";
  // A level is drawn in the Intensity print, whose pattern stands still: the
  // moving prints flash about 7 times a second wherever the waves run, over
  // the WCAG limit at any contrast that still shows them (pnpm flash, brief
  // 4-02). The free bench keeps the print it had.
  let print: Print = level ? "intensity" : "halftone";
  let freePrint: Print = "halftone";
  let playing = !options.reducedMotion;
  function setTool(next: Tool): void {
    if (level && !level.rules.tools.includes(next)) return;
    if (screen === "select" && next !== "strike") return;
    tool = next;
    if (tool !== "source") select(-1);
    bench?.showTool(tool);
  }
  function select(k: number): void {
    selected = k;
    bench?.showSource(doc().sources[k]?.delay ?? null);
  }
  function setKnob(name: Knob, value: number, done: boolean): void {
    const d = doc();
    d[name] = name === "wavelength" ? Math.round(value) : value;
    if (name === "glass") {
      if (tank) scene = makeScene(d.preset, tank.width, tank.height, d.glass);
      repaint();
    }
    bench?.showKnobs(d);
    if (done) commit();
  }
  function removeSelected(): void {
    if (selected < 0 || tool !== "source") return;
    doc().sources.splice(selected, 1);
    select(-1);
    commit();
  }
  bench = createBench(
    host,
    { ink, paper },
    {
      preset: loadPreset,
      tool: setTool,
      print(next) {
        print = next;
      },
      play() {
        // Space is the page's on the level select: there is nothing to run.
        if (screen === "select") return false;
        if (level) {
          if (phase === "running") restartWater();
          else run();
          return true;
        }
        playing = !playing;
        bench?.showPlaying(playing);
        return true;
      },
      knob: setKnob,
      undo: () => restore(history.undo()),
      redo: () => restore(history.redo()),
      clear: clearDesign,
      delay(turns, done) {
        const s = doc().sources[selected];
        if (!s) return;
        s.delay = turns;
        bench?.showSource(turns);
        if (done) commit();
      },
      remove: removeSelected,
      next() {
        if (level && levelIndex + 1 < LEVELS.length)
          void openLevel(levelIndex + 1);
      },
      share: shareLink,
    },
    options.simple ?? false,
  );
  if (shared && !read) bench.note("This link's design could not be read");
  else if (read?.level && linkedLevel < 0)
    bench.note("This link's level isn't in this version of the toy");
  else if (viewing?.broken)
    bench.note(`This solution breaks the level's rules: ${viewing.broken}`);
  bench.showLevel(
    level ? level.rules.tools : screen === "select" ? [] : null,
    gameMode,
  );
  if (level) tool = level.rules.tools[0] ?? "strike";
  bench.showTool(tool);
  bench.showPlaying(playing);
  bench.showKnobs(doc());
  bench.showHistory(false, false);
  showOwnSolution();
  if (viewing) run(); // a shared solution plays as it opens
  const note = (text: string): void => bench?.note(text);

  // The free bench opens empty: a line says what to do, until the first press.
  const hint =
    gameMode && !linked && linkedLevel < 0 ? document.createElement("p") : null;
  if (hint) {
    hint.textContent = bench.simple
      ? "Tap the water to strike it, or open an example."
      : "Click the water to strike it. Paint walls and glass, place a source, or open an example.";
    hint.style.cssText =
      "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);margin:0;padding:8px 14px;border-radius:4px;max-width:20rem;text-align:center;pointer-events:none;font:14px/1.4 system-ui,sans-serif";
    hint.style.background = paper;
    hint.style.color = ink;
    host.append(hint);
  }

  // The pointer, by tool. Strike: a click strikes the water, a drag strikes
  // it lightly at every move. A brush: a drag adds a stroke to the design.
  let dragging = false;
  let stroke: Stroke | null = null;
  const BRUSH_WIDTH = 0.025; // a share of the plate's height
  const plateAt = (event: PointerEvent): [number, number] => {
    const rect = canvas.getBoundingClientRect();
    return [
      (event.clientX - rect.left) / rect.width,
      (event.clientY - rect.top) / rect.height,
    ];
  };
  const strikeAt = (
    event: PointerEvent,
    radius: number,
    strength: number,
  ): void => {
    if (!tank) return;
    const [x, y] = plateAt(event);
    tank.strike(x * tank.width, y * tank.height, radius, strength);
  };
  // The Source tool: a press on a source selects it and a drag moves it; a
  // press elsewhere starts a new one, a pin if released where it started,
  // else a bar from there to where it was released.
  let placing: PlacedSource | null = null;
  let moving: { from: [number, number]; start: PlacedSource } | null = null;
  const PIN_REACH = 6; // CSS pixels: a shorter drag is a click
  const onSourceDown = (point: [number, number]): void => {
    const rect = canvas.getBoundingClientRect();
    const near = sourceNear(doc(), point, rect.width, rect.height, 10);
    if (near >= 0) {
      select(near);
      const s = doc().sources[near]!;
      moving = {
        from: point,
        start: { ...s, from: [...s.from], to: [...s.to] },
      };
      return;
    }
    const most = level ? level.rules.sources : MAX_SOURCES;
    if (doc().sources.length >= most) {
      note(most === 0 ? "No sources in this level" : `${most} sources at most`);
      return;
    }
    placing = { from: point, to: [...point], delay: 0 };
    doc().sources.push(placing);
    select(doc().sources.length - 1);
  };
  const onSourceMove = (point: [number, number]): void => {
    const rect = canvas.getBoundingClientRect();
    if (placing) {
      const far = Math.hypot(
        (point[0] - placing.from[0]) * rect.width,
        (point[1] - placing.from[1]) * rect.height,
      );
      placing.to = far < PIN_REACH ? [...placing.from] : point;
    } else if (moving) {
      const s = doc().sources[selected];
      if (!s) return;
      const dx = point[0] - moving.from[0];
      const dy = point[1] - moving.from[1];
      s.from = [moving.start.from[0] + dx, moving.start.from[1] + dy];
      s.to = [moving.start.to[0] + dx, moving.start.to[1] + dy];
    }
  };
  const onPointerDown = (event: PointerEvent): void => {
    dragging = true;
    canvas.setPointerCapture(event.pointerId);
    if (tool === "strike") {
      if (screen === "select")
        playing = true; // reduced motion waited for them
      else hint?.remove();
      return strikeAt(event, 2.6, 1.6);
    }
    hint?.remove();
    if (tool === "source") return onSourceDown(plateAt(event));
    if (level && playerInk() + level.rules.brush > level.rules.ink) {
      note("Out of ink: undo or restart");
      return;
    }
    const width = level ? level.rules.brush : BRUSH_WIDTH;
    stroke = { brush: tool, width, points: [plateAt(event)] };
    doc().strokes.push(stroke);
    medium?.extend(stroke, 0, doc().glass);
    mediumChanged = true;
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging) return;
    if (tool === "source") return onSourceMove(plateAt(event));
    if (!stroke) {
      if (tool === "strike") strikeAt(event, 2.2, 0.5);
      return;
    }
    const point = plateAt(event);
    const [lx, ly] = stroke.points[stroke.points.length - 1]!;
    if (Math.hypot(point[0] - lx, point[1] - ly) < 0.002) return; // too close to add
    if (level) {
      const aspect = tank ? tank.width / tank.height : 1.6;
      const more = Math.hypot((point[0] - lx) * aspect, point[1] - ly);
      if (playerInk() + more > level.rules.ink) return note("Out of ink");
    }
    stroke.points.push(point);
    medium?.extend(stroke, stroke.points.length - 1, doc().glass);
    mediumChanged = true;
  };
  const onPointerUp = (): void => {
    const edited = stroke !== null || placing !== null || moving !== null;
    if (stroke) stroke.points = simplify(stroke.points); // what a link keeps
    dragging = false;
    stroke = null;
    placing = null;
    moving = null;
    if (edited) commit(); // an edit that changed nothing is not recorded
  };
  // The probe: under a hovering pointer, the cell's height and strength, a
  // frame or two old, and how the two nearest sources' waves meet there.
  const probeTag = document.createElement("div");
  probeTag.style.cssText =
    "position:absolute;display:none;pointer-events:none;padding:4px 7px;border:1px solid currentColor;border-radius:4px;font:12px/1.4 ui-monospace,monospace;font-variant-numeric:tabular-nums;white-space:pre";
  probeTag.style.background = paper;
  probeTag.style.color = ink;
  host.append(probeTag);
  const onHover = (event: PointerEvent): void => {
    probeAt = event.pointerType === "mouse" ? plateAt(event) : null;
  };
  const onLeave = (): void => {
    probeAt = null;
  };
  function showProbe(sources: Source[]): void {
    const t = tank!;
    const p = t.probed;
    if (!probeAt || dragging || bench?.simple || !p) {
      probeTag.style.display = "none";
      return;
    }
    const lines = [
      `height ${p.height >= 0 ? "+" : "−"}${Math.abs(p.height).toFixed(2)}`,
      `swing  ${Math.sqrt(2 * Math.max(0, p.energy)).toFixed(2)}`,
    ];
    const paths = pathsAt(sources, p.x + 0.5, p.y + 0.5, doc().wavelength);
    if (paths) {
      const [a, b] = paths.sources;
      lines.push(
        `paths to ${a + 1} and ${b + 1} differ by ${paths.pathDifference.toFixed(2)} λ`,
        `their waves ${paths.apart.toFixed(2)} turn apart,`,
        meeting(paths.apart),
      );
    }
    probeTag.textContent = lines.join("\n");
    const rect = canvas.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const x = probeAt[0] * rect.width + rect.left - hostRect.left;
    const y = probeAt[1] * rect.height + rect.top - hostRect.top;
    probeTag.style.display = "block";
    const w = probeTag.offsetWidth;
    probeTag.style.left = `${x + 16 + w > hostRect.width ? x - 16 - w : x + 16}px`;
    probeTag.style.top = `${Math.min(hostRect.height - probeTag.offsetHeight - 4, y + 16)}px`;
  }
  canvas.addEventListener("pointermove", onHover);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);

  let frames = 0;
  let running = true;
  let request = 0;
  let last: number | null = null; // the last frame's time, null after a rest
  let inFlight = 0; // frames submitted that the GPU has not finished
  let frameMs = 0; // smoothed time between frames
  const clock = createClock(STEPS_PER_SECOND, MOST_STEPS_A_FRAME);
  let counted = 0; // steps run since the readout last updated
  let countedSince = performance.now();

  // A hidden tab gets no frames; on its return the pause is not owed.
  const onVisibility = (): void => {
    if (document.visibilityState === "visible") last = null;
  };
  document.addEventListener("visibilitychange", onVisibility);
  // Nor is it while the toy is scrolled out of view: no steps, no GPU work.
  let inView = true;
  const view = new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1]!.isIntersecting;
    last = null;
  });
  view.observe(host);

  function draw(now: number): void {
    if (!running) return;
    request = requestAnimationFrame(draw);
    if (!inView) return;
    const seconds = last === null ? 0 : (now - last) / 1000;
    last = now;
    if (seconds > 0) frameMs += (seconds * 1000 - frameMs) * 0.1;
    // The GPU is behind: wait for it rather than queue more.
    if (inFlight >= FRAMES_IN_FLIGHT) return;

    plate.fit();
    const t = tank!;
    const wanted = wantedGrid();
    if (!making && (wanted.width !== t.width || wanted.height !== t.height))
      making = sizeGrid().finally(() => (making = null));

    if (mediumChanged && medium) {
      t.setSpeed(medium.read());
      mediumChanged = false;
    }

    let steps = 0;
    if (settling > 0) {
      steps = Math.min(settling, SETTLE_STEPS_A_FRAME);
      settling -= steps;
    } else if (playing && (!level || phase === "running"))
      steps = tick(clock, seconds);
    counted += steps;
    frame.set(
      [
        canvas.width,
        canvas.height,
        t.width,
        t.height,
        devicePixelRatio,
        painted().sources.length > 0 ? (scene?.gain ?? 1) : STRIKES_GAIN,
        PRINTS.indexOf(print),
      ],
      0,
    );
    device.queue.writeBuffer(frameBuffer, 0, frame);

    const encoder = device.createCommandEncoder({ label: "frame" });
    t.absorb = painted().absorb;
    const drive = driveFor(painted(), t);
    t.drive = drive;
    const sources = drive.sources;
    t.encodeSteps(encoder, steps); // 0 steps still applies a pending strike
    if (probeAt) t.probe(encoder, probeAt[0] * t.width, probeAt[1] * t.height);
    // A level is measured once the run has settled: the same steps from rest
    // as its proof (levels.check.ts).
    if (phase === "running" && t.steps >= LEVEL_SETTLE_STEPS)
      meter?.encode(encoder, generation);
    // The fast-forward isn't drawn: it would be a strobe. The last picture
    // stays until the water has settled.
    if (settling === 0) {
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, printGroup(t.heights, t.speed));
      pass.draw(3);
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
    t.afterSubmit();
    meter?.afterSubmit();
    showProbe(sources);
    // A measure counts only if it is of this design, after it settled.
    const means =
      settling === 0 && meter?.means && meter.tag === generation
        ? meter.means
        : null;
    if (level || screen === "select") {
      const met =
        level && means && !viewing?.broken
          ? level.targets.every((t, k) =>
              holds(t, swingShare(means[k] ?? 0, DRIVE_AMPLITUDE)),
            )
          : null;
      if (level && playing) {
        const was = verdict.phase;
        verdict = advance(verdict, met, steps);
        if (was !== "solved" && verdict.phase === "solved") marks?.celebrate();
        if (was !== "solved" && verdict.phase === "solved" && !viewing) {
          progress = record(
            progress,
            level.id,
            Math.round(playerInk() * 1000) / 1000,
          );
          saveProgress(progress);
        }
      }
      const shown = {
        levels: LEVELS,
        index: levelIndex,
        progress,
        viewing,
        rival,
        compact: bench?.simple ?? false,
        minimal: options.mode !== undefined,
        ink: playerInk(),
        sources: doc().sources.length,
        verdict,
        phase,
        wait:
          phase === "running"
            ? // whole seconds, so the card redraws once a second
              Math.ceil(
                Math.max(0, LEVEL_SETTLE_STEPS - (tank?.steps ?? 0)) /
                  STEPS_PER_SECOND,
              )
            : 0,
      };
      if (game) {
        game.show({
          ...shown,
          screen: level ? "level" : "select",
          canUndo: history.canUndo,
        });
        tabs?.hide(screen === "level");
      } else card.show(shown);
    } else {
      game?.show(null);
      tabs?.hide(false);
    }
    if (hint)
      hint.style.display =
        screen === "free" &&
        doc().strokes.length + doc().sources.length === 0 &&
        doc().preset === "open"
          ? ""
          : "none";
    marks?.draw(
      painted(),
      tool === "source" ? selected : -1,
      level?.targets.map((target, k) => ({
        target,
        share: means ? swingShare(means[k] ?? 0, DRIVE_AMPLITUDE) : null,
      })),
      Math.sin((2 * Math.PI * (tank?.steps ?? 0)) / 480),
    );
    inFlight += 1;
    void device.queue.onSubmittedWorkDone().then(() => (inFlight -= 1));
    frames += 1;

    // The readout, four times a second.
    if (now - countedSince > 250) {
      const rate = (counted * 1000) / (now - countedSince);
      bench?.readout(
        settling > 0
          ? "settling…"
          : playing
            ? `${Math.round(rate)} steps/s · ${frameMs.toFixed(1)} ms a frame`
            : "paused",
      );
      counted = 0;
      countedSince = now;
    }
  }
  request = requestAnimationFrame(draw);

  plate.onLost((message) => {
    running = false;
    cancelAnimationFrame(request);
    const p = document.createElement("p");
    p.className = "message";
    p.textContent = message;
    host.append(p);
  });

  const toy: PaintToy = {
    get frames() {
      return frames;
    },
    preset: (name) => quietly(() => loadPreset(name)),
    load(next) {
      if (screen !== "free") return leaveLevel("free", () => toy.load(next));
      quietly(() => {
        design = JSON.parse(JSON.stringify(next)) as Design;
        tank?.clear();
        afterChange();
        settle();
        commit();
      });
    },
    restart: () => quietly(clearDesign),
    async level(id, solved) {
      const k = LEVELS.findIndex((l) => l.id === id);
      if (k < 0) return;
      await openLevel(k);
      if (!solved || !level) return;
      quietly(() => {
        design = levelWith(level!, level!.solution);
        afterChange();
        commit();
        viewing = { broken: null, whose: "level" };
        run();
      });
    },
    async loadLink(code) {
      const next = await decodeDesign(code);
      if (next) toy.load(next);
      return next !== null;
    },
    knob: (name, value) => quietly(() => setKnob(name, value, true)),
    print(next) {
      print = next;
      bench?.showPrint(next);
    },
    play(on) {
      playing = on;
      bench?.showPlaying(on);
    },
    design: () => JSON.parse(JSON.stringify(doc())) as Design,
    link: () => encodeDesign(doc()),
    onEdit(handler) {
      editors.add(handler);
      return () => editors.delete(handler);
    },
    dispose() {
      running = false;
      cancelAnimationFrame(request);
      canvas.removeEventListener("pointerdown", onPointerDown);
      probeTag.remove();
      hint?.remove();
      document.removeEventListener("visibilitychange", onVisibility);
      view.disconnect();
      tank?.dispose();
      bench?.dispose();
      marks?.dispose();
      meter?.dispose();
      card.dispose();
      tabs?.dispose();
      game?.dispose();
      window.removeEventListener("keydown", onEscape);
      frameBuffer.destroy();
      plate.dispose();
    },
  };
  return toy;
}

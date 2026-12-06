"use client";

// The live terrain: the renderer (render/engine.ts) on a canvas filling the
// stage, the generator in a worker (worker.ts), and the panel. It keeps a
// copy of the world the worker made, and decides what the renderer shows:
// the world as of the stage the visitor has selected. A change to a stage's
// settings re-runs the worker from that stage; "Build" re-runs everything
// and plays the stages back at a pace a person can follow.
//
// It shows the still until the default world is made and its first frame
// drawn, then swaps (the still is that frame). Each mount makes its own
// canvas, worker and GL context, and frees them all on unmount. It is set in
// the same stage as the face (Stage.tsx); its look (terrain.css) loads with
// it, on this page only.

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { fromHash, setPath, stageOf, toHash } from "./controls";
import { DEFAULT_SEED, type Params, STAGE_COUNT, type World, emptyWorld, heightAt } from "./core/pipeline";
import { Rng, randomSeedName } from "./core/rng";
import { QUALITY, type Quality } from "./render/config";
import type { Engine, Readings, Technique, Techniques, View } from "./render/engine";
import type { Mode } from "./render/camera";
import { Panel, type PanelState } from "./Panel";
import { Stage } from "./Stage";
import { STILL_ALT, Still } from "./Still";
import "./terrain.css";
import { MAPS, type MapId, type MapImage, renderMap } from "./views/maps";
import { DEFAULT_SUN, DEFAULT_VIEW, openingView } from "./views/viewpoints";
import type { Reply, Request } from "./worker";

/** The map each stage opens on. */
const STAGE_MAP: MapId[] = ["height", "height", "eroded", "deposited", "flow", "biome", "biome"];

const INITIAL_TECHNIQUES: Techniques = {
  detail: true,
  shadows: true,
  ao: true,
  aerial: true,
  reflections: true,
  wire: false,
  contours: false,
  drape: false,
  split: false,
  adaptive: true,
};

function pickQuality(): Quality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const cores = navigator.hardwareConcurrency || 4;
  if (coarse && small) return cores >= 8 ? "medium" : "low";
  return "high";
}

/** Hydraulic and thermal erosion's tallies added together. */
function sumErosion(a: { eroded: Float32Array; deposited: Float32Array }, b: { eroded: Float32Array; deposited: Float32Array }) {
  const eroded = new Float32Array(a.eroded.length);
  const deposited = new Float32Array(a.eroded.length);
  for (let i = 0; i < eroded.length; i++) {
    eroded[i] = a.eroded[i] + b.eroded[i];
    deposited[i] = a.deposited[i] + b.deposited[i];
  }
  return { eroded, deposited };
}

export default function TerrainLive({ no = "Fig. 1" }: { no?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const worldRef = useRef<World | null>(null);
  const runId = useRef(0);
  const queue = useRef<Reply[]>([]);
  const pumping = useRef<number>(0);
  /** The seed whose viewpoint the camera was last put at. */
  const viewSeed = useRef<string | null>(null);
  const shown = useRef<{ height?: unknown; erosion?: unknown; thermal?: unknown; water?: unknown; climate?: unknown; scatter?: unknown; stage?: number; scale?: number }>({});
  const [, setFailed] = useState(false);

  // Live.tsx only ever runs in the browser (it is loaded on demand), so the
  // address and the device can be read for the first state.
  const [initial] = useState(() => ({ ...fromHash(window.location.hash), quality: pickQuality() }));
  const [ready, setReady] = useState(false);
  const [seed, setSeed] = useState(initial.seed);
  const [params, setParams] = useState<Params>(initial.params);
  const [world, setWorld] = useState<World | null>(null);
  const [stage, setStage] = useState(6);
  const [times, setTimes] = useState<(number | null)[]>(Array(STAGE_COUNT).fill(null));
  const [running, setRunning] = useState<{ stage: number; fraction: number } | null>(null);
  const [watching, setWatching] = useState(false);
  const [mapId, setMapId] = useState<MapId>("biome");
  const [map, setMap] = useState<MapImage | null>(null);
  const [worldVersion, setWorldVersion] = useState(0);
  const [techniques, setTechniques] = useState<Techniques>(() => ({
    ...INITIAL_TECHNIQUES,
    reflections: QUALITY[initial.quality].reflections,
  }));
  const [sun, setSun] = useState<[number, number]>(DEFAULT_SUN);
  const [haze, setHaze] = useState(1);
  const [quality, setQualityState] = useState<Quality>(initial.quality);
  const [mode, setMode] = useState<Mode>("world");
  const [readings, setReadings] = useState<Readings | null>(null);
  const [split, setSplitState] = useState(0.5);
  const [copied, setCopied] = useState(false);

  // Refs the worker's callbacks read (they outlive renders), kept in step
  // with the state after each render.
  const stageRef = useRef(stage);
  const watchingRef = useRef(watching);
  const readyRef = useRef(ready);
  const mapIdRef = useRef(mapId);
  const pumpRef = useRef<() => void>(() => {});
  useEffect(() => {
    stageRef.current = stage;
    watchingRef.current = watching;
    readyRef.current = ready;
    mapIdRef.current = mapId;
  });

  const newWorld = (seedText: string) => {
    const w = emptyWorld(seedText);
    worldRef.current = w;
    setWorld(w);
    return w;
  };

  // ---- what the renderer shows ----
  const display = useCallback((k: number, animateScatter = false) => {
    const engine = engineRef.current;
    const world = worldRef.current;
    if (!engine || !world) return;
    const h = heightAt(world, k);
    if (!h) return;
    const s = shown.current;
    const scale = k === 0 ? 600 : 1;
    if (s.height !== h || s.scale !== scale) {
      engine.setHeight(h, scale);
      s.height = h;
      s.scale = scale;
    }
    engine.setPre(world.heights[1] && k >= 2 ? world.heights[1] : null);
    const erosion = k >= 2 ? world.erosion : null;
    if (s.erosion !== erosion || s.thermal !== world.thermal) {
      engine.setErosion(erosion && (k >= 3 && world.thermal ? sumErosion(erosion, world.thermal) : erosion));
      s.erosion = erosion;
      s.thermal = world.thermal;
    }
    const water = k >= 4 ? world.water : null;
    if (s.water !== water) {
      engine.setWater(water);
      s.water = water;
    }
    const climate = k >= 5 ? world.climate : null;
    if (s.climate !== climate) {
      engine.setClimate(climate);
      s.climate = climate;
    }
    const scatter = k >= 6 ? world.scatter : null;
    if (s.scatter !== scatter) {
      engine.setScatter(scatter, world.heights[3] ?? h, animateScatter);
      s.scatter = scatter;
    }
    if (s.stage !== k) {
      engine.setStage(k);
      s.stage = k;
    }
  }, []);

  const refreshMap = useCallback((k: number, id: MapId) => {
    const world = worldRef.current;
    if (!world) return;
    const available = MAPS.find((m) => m.id === id);
    const image = available && available.stage <= k ? renderMap(world, id, k) : null;
    setMap(image);
    if (image) engineRef.current?.setMap(image.data);
  }, []);

  // ---- worker replies ----
  const apply = useCallback(
    (reply: Reply) => {
      const world = worldRef.current;
      if (!world || reply.id !== runId.current) return;
      if (reply.type === "progress") {
        setRunning({ stage: reply.stage, fraction: reply.fraction });
        if (watchingRef.current && reply.stage !== stageRef.current) {
          stageRef.current = reply.stage;
          setStage(reply.stage);
        }
        const shownStage = Math.min(stageRef.current, 3);
        if (reply.height && reply.stage === shownStage && readyRef.current) {
          engineRef.current?.setHeight(reply.height, reply.stage === 0 ? 600 : 1);
          shown.current.height = reply.height;
          shown.current.scale = reply.stage === 0 ? 600 : 1;
        }
      } else if (reply.type === "stage") {
        const p = reply.payload;
        if (p.height) world.heights[reply.stage] = p.height;
        if (p.octaves) world.octaves = p.octaves;
        if (p.mask) world.mask = p.mask;
        if (p.erosion) world.erosion = p.erosion;
        if (p.thermal) world.thermal = p.thermal;
        if (p.water) world.water = p.water;
        if (p.climate) world.climate = p.climate;
        if (p.scatter) world.scatter = p.scatter;
        world.times[reply.stage] = reply.ms;
        setTimes([...world.times]);
        if (watchingRef.current) {
          stageRef.current = reply.stage;
          setStage(reply.stage);
          setMapId(STAGE_MAP[reply.stage]);
          mapIdRef.current = STAGE_MAP[reply.stage];
        }
        if (readyRef.current && reply.stage <= stageRef.current) {
          display(stageRef.current, reply.stage === 6);
          refreshMap(stageRef.current, mapIdRef.current);
        }
        setWorldVersion((v) => v + 1);
      } else if (reply.type === "done") {
        setRunning(null);
        // A new world opens on a viewpoint of its own.
        const engine = engineRef.current;
        if (engine && world.heights[3] && viewSeed.current !== world.seed) {
          viewSeed.current = world.seed;
          engine.setView(openingView(world.seed, world.heights[3], readyRef.current ? engine.mode : "world", DEFAULT_SEED));
        }
        if (watchingRef.current) {
          setWatching(false);
          engineRef.current?.setMode("world", true);
        }
        if (!readyRef.current) {
          display(6);
          refreshMap(6, mapIdRef.current);
          engineRef.current?.afterFrame(() => flushSync(() => setReady(true)));
        }
      } else if (reply.type === "error") {
        setFailed(() => {
          throw new Error(reply.message);
        });
      }
    },
    [display, refreshMap],
  );

  /** Plays queued replies back at a watchable pace (Build). */
  useEffect(() => {
    pumpRef.current = () => {
      pumping.current = 0;
      const next = queue.current.shift();
      if (!next) return;
      apply(next);
      let wait = 0;
      if (next.type === "progress") wait = next.octave !== undefined ? 420 : 70;
      else if (next.type === "stage") wait = next.stage === 0 ? 500 : 1100;
      pumping.current = window.setTimeout(() => pumpRef.current(), wait);
    };
  }, [apply]);

  const run = useCallback(
    (from: number, nextSeed: string, nextParams: Params, watch = false) => {
      const worker = workerRef.current;
      if (!worker) return;
      runId.current++;
      queue.current = [];
      window.clearTimeout(pumping.current);
      pumping.current = 0;
      // A new seed, or a run from the start, begins a new world; otherwise
      // the stages before `from` stay (the worker keeps them too).
      if (!worldRef.current || worldRef.current.seed !== nextSeed || from === 0) newWorld(nextSeed);
      const world = worldRef.current!;
      for (let k = from; k < STAGE_COUNT; k++) world.times[k] = null;
      setTimes([...world.times]);
      setRunning({ stage: from, fraction: 0 });
      setWatching(watch);
      watchingRef.current = watch;
      const request: Request = { type: "run", id: runId.current, seed: nextSeed, params: nextParams, from };
      worker.postMessage(request);
    },
    [],
  );

  // ---- mount: the engine, the worker, the first world ----
  useEffect(() => {
    const host = hostRef.current;
    const root = rootRef.current;
    if (!host || !root) return;
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    const q = initial.quality;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    const canvas = document.createElement("canvas");
    canvas.className = "tr-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${STILL_ALT} Live: drag to look, the arrow and WASD keys to move, M to switch views.`);
    host.prepend(canvas);
    let disposed = false;
    let worker: Worker;
    try {
      worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    } catch (error) {
      canvas.remove();
      fail(error);
      return;
    }
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<Reply>) => {
      if (disposed) return;
      if (watchingRef.current) {
        queue.current.push(event.data);
        if (!pumping.current) pumpRef.current();
      } else apply(event.data);
    };
    worker.onerror = (event) => fail(new Error(event.message || "The generator failed"));

    let engine: Engine | null = null;
    import("./render/engine")
      .then(({ createEngine }) => {
        if (disposed) return;
        try {
          engine = createEngine(
            canvas,
            host,
            {
              quality: q,
              reduced: reduced.matches,
              view: DEFAULT_VIEW(),
              sun: DEFAULT_SUN,
              antialias: q !== "low",
            },
            {
              onFirstFrame: () => {},
              onReadings: setReadings,
              onLost: () => fail(new Error("WebGL context lost")),
              onMode: setMode,
            },
          );
        } catch (error) {
          fail(error);
          return;
        }
        engineRef.current = engine;
        if (!QUALITY[q].reflections) engine.setTechnique("reflections", false);
        engine.setQuality(q);
        run(0, initial.seed, initial.params);
      })
      .catch(fail);

    const onMotion = () => engineRef.current?.setReduced(reduced.matches);
    reduced.addEventListener("change", onMotion);
    return () => {
      disposed = true;
      reduced.removeEventListener("change", onMotion);
      window.clearTimeout(pumping.current);
      worker.terminate();
      workerRef.current = null;
      engineRef.current = null;
      engine?.dispose();
      canvas.remove();
    };
  }, [apply, run, initial]);

  // The address follows the world.
  useEffect(() => {
    if (!ready) return;
    const hash = toHash(seed, params);
    if (window.location.hash !== hash) history.replaceState(null, "", hash);
  }, [ready, seed, params]);

  // ---- handlers the panel calls ----
  const debounce = useRef(0);
  const changeParam = (path: string, value: number | string) => {
    const next = setPath(params, path, value);
    setParams(next);
    window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => run(stageOf(path), seed, next), 220);
  };

  const selectStage = (k: number) => {
    setStage(k);
    stageRef.current = k;
    const id = MAPS.find((m) => m.id === mapId && m.stage <= k) ? mapId : STAGE_MAP[k];
    setMapId(id);
    display(k);
    refreshMap(k, id);
  };

  const selectMap = (id: MapId) => {
    setMapId(id);
    refreshMap(stage, id);
  };

  const newSeed = (value: string) => {
    if (!value.trim()) return;
    const s = value.trim().slice(0, 40);
    setSeed(s);
    run(0, s, params);
  };

  const build = () => {
    engineRef.current?.setMode("table", true);
    shown.current = {};
    newWorld(seed);
    setStage(0);
    stageRef.current = 0;
    setMapId("height");
    mapIdRef.current = "height";
    run(0, seed, params, true);
  };

  const toggle = (key: Technique) => {
    const on = !techniques[key];
    setTechniques({ ...techniques, [key]: on });
    engineRef.current?.setTechnique(key, on);
  };

  const state: PanelState = {
    ready,
    seed,
    params,
    stage,
    times,
    running,
    watching,
    mapId,
    map,
    world,
    worldVersion,
    techniques,
    sun,
    haze,
    quality,
    mode,
    readings,
    split,
    copied,
  };

  return (
    <Stage no={no} readout="Live figure · three.js" live>
    <div className="tr-live" ref={rootRef}>
      {!ready && <Still />}
      <div
        ref={hostRef}
        className="tr-host"
        data-ready={ready ? "" : undefined}
        tabIndex={0}
        aria-label="Terrain view. Drag to look around. Keys: W A S D move, Q and E down and up, arrows turn, Shift faster, M switches between the map table and the world, 1 to 7 select a stage."
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey) return;
          if (e.key === "m" || e.key === "M") engineRef.current?.setMode(mode === "table" ? "world" : "table", true);
          else if (/^[1-7]$/.test(e.key) && ready) selectStage(Number(e.key) - 1);
        }}
      />
      {techniques.split && ready && (
        <div className="tr-split toy-ui" style={{ left: `${split * 100}%` }} aria-hidden="true">
          <span className="l">Before erosion</span>
          <span className="r">After</span>
        </div>
      )}
      <Panel
        state={state}
        on={{
          seed: newSeed,
          newWorld: () => newSeed(randomSeedName(new Rng((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0))),
          copyLink: () => {
            void navigator.clipboard?.writeText(window.location.href).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            });
          },
          param: changeParam,
          stage: selectStage,
          rerun: (k) => run(k, seed, params, true),
          build,
          map: selectMap,
          toggle,
          sun: (az, el) => {
            setSun([az, el]);
            engineRef.current?.setSun(az, el);
          },
          haze: (v) => {
            setHaze(v);
            engineRef.current?.setHaze(v);
          },
          quality: (q) => {
            setQualityState(q);
            engineRef.current?.setQuality(q);
            if (!QUALITY[q].reflections && techniques.reflections) toggle("reflections");
          },
          mode: (m) => engineRef.current?.setMode(m, true),
          split: (v) => {
            setSplitState(v);
            engineRef.current?.setSplit(v);
          },
        }}
      />
    </div>
    </Stage>
  );
}

export type { View };

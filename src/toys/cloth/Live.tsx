"use client";

// The live toy: the stage's canvas (engine.ts), the control panel and the
// readouts. It shows the still until the first frame is drawn, then swaps.
// Each mount makes its own canvas and worker; unmounting stops the worker and
// frees every GL object. Without WebGL 2, or if the context is lost, it gives
// up and the still comes back. It is set in the same stage as the face
// (Stage.tsx); its look (cloth.css) loads with it, on this page only.

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createEngine, guessQuality, type Engine, type Readout, type Tool, type Views } from "./engine";
import type { Quality } from "./render/stage";
import { QUALITY } from "./render/stage";
import { baseParams, type SceneId } from "./sim/scenes";
import type { Params } from "./sim/solver";
import { Instruments } from "./ui/Instruments";
import { Panel } from "./ui/Panel";
import { Stage } from "./Stage";
import { STILL_ALT, Still } from "./Still";
import "./cloth.css";
import { prefersReducedMotion } from "../kit/webgl";

const KEYS = "Arrow keys move the reticle; Space or Enter uses the tool (Grab holds and lets go, Cut starts and ends a cut); G, P, X and T pick Grab, Pin, Cut and Throw; Page Up and Page Down push a held point away or near; Escape lets go.";

export default function ClothLive({ no = "Fig. 1" }: { no?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const reticleRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [ready, setReady] = useState(false);
  const [live, setLive] = useState(false);
  const [scene, setScene] = useState<SceneId>("banner");
  const [tool, setTool] = useState<Tool>("grab");
  const [params, setParams] = useState<Params>(baseParams());
  const [views, setViews] = useState<Views>({ strain: false, shapes: false, shadows: true });
  const [quality, setQuality] = useState<Quality>("medium");
  const [res, setRes] = useState(QUALITY.medium.res);
  const [yaw, setYaw] = useState(0);
  const [paused, setPaused] = useState(false);
  const [readout, setReadout] = useState<Readout | null>(null);
  const [open, setOpen] = useState(false);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const reticle = reticleRef.current;
    if (!host || !reticle) return;
    const canvas = document.createElement("canvas");
    canvas.className = "cl-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-roledescription", "cloth simulation");
    canvas.setAttribute("aria-label", `${STILL_ALT} Live. ${KEYS}`);
    host.prepend(canvas);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    const q = guessQuality();
    const reduced = prefersReducedMotion();
    setQuality(q);
    setRes(QUALITY[q].res);
    setPaused(reduced);
    let engine: Engine;
    try {
      engine = createEngine(canvas, host, reticle, {
        quality: q,
        reduced,
        scene: "banner",
        onReady: (info, p) => {
          setScene(info.id);
          setParams(p);
          setReady(true);
        },
        onFirstFrame: () =>
          flushSync(() => {
            setLive(true);
            if (window.matchMedia("(min-width: 1101px)").matches) setOpen(true);
          }),
        onReadout: setReadout,
        onParams: setParams,
        onTool: setTool,
        onError: fail,
      });
    } catch (error) {
      canvas.remove();
      fail(error);
      return;
    }
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.dispose();
      canvas.remove();
    };
  }, []);

  const e = () => engineRef.current;
  const on = {
    scene: (id: SceneId) => {
      setScene(id);
      setReady(false);
      e()?.setScene(id);
    },
    tool: (t: Tool) => {
      setTool(t);
      e()?.setTool(t);
    },
    params: (p: Partial<Params>) => e()?.setParams(p),
    views: (v: Views) => {
      setViews(v);
      e()?.setViews(v);
    },
    quality: (q: Quality) => {
      setQuality(q);
      setRes(QUALITY[q].res);
      setReady(false);
      e()?.setQuality(q);
    },
    res: (n: number) => {
      setRes(n);
      setReady(false);
      e()?.setRes(n);
    },
    yaw: (y: number) => {
      setYaw(y);
      e()?.setYaw(y);
    },
    pause: () => {
      setPaused(!paused);
      e()?.setPaused(!paused);
    },
    reset: () => {
      setReady(false);
      e()?.reset();
    },
  };

  const status = !live ? "Starting the solver" : !ready ? "Building the scene" : readout?.gpu ? `Live · ${readout.gpu}` : "Live";

  return (
    <Stage no={no} readout="Live figure · three.js" live>
    <div className="cl-live">
      {!live && <Still />}
      <div ref={hostRef} className="cl-canvas-host" data-ready={live ? "" : undefined} data-tool={tool}>
        <div ref={reticleRef} className="cl-reticle" hidden aria-hidden="true" />
      </div>
      <div className="cl-ui toy-ui">
        <button type="button" className="cl-panel-toggle" aria-expanded={open} aria-controls="cl-panel" onClick={() => setOpen(!open)}>
          Controls
        </button>
        <aside className="cl-panel" id="cl-panel" aria-label="Cloth controls" hidden={!open}>
          <Panel scene={scene} tool={tool} params={params} views={views} quality={quality} res={res} yaw={yaw} paused={paused} ready={ready && live} on={on} />
          <p className="cl-keys">
            <b>Keys</b> (with the scene focused): {KEYS}
          </p>
        </aside>
        <div className="cl-foot">
          <Instruments readout={readout} tearStrain={params.tearStrain} tearing={params.tearing} />
          <p className="cl-status" aria-live="polite">
            {status}
          </p>
        </div>
      </div>
    </div>
    </Stage>
  );
}

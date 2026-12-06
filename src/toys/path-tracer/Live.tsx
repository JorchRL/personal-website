"use client";

// The live path tracer: makes a canvas in the view, starts the engine and the
// input on it, and renders the Bench with live values and handlers. The still
// stays over the canvas until the image has 16 samples a pixel (or the
// visitor changes something), then the canvas shows. The shaders compile in
// the background meanwhile, so the page never waits on them.
//
// Without float render targets (or on a lost context) it throws, and the
// RunSlot puts the face back. Each mount makes its own canvas and, on
// unmount, frees every GL object and releases the context.

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Bench, type Handlers } from "./Bench";
import { attachControls } from "./controls";
import { createEngine, type Engine } from "./engine";
import { INITIAL_STATE, NO_READINGS, type EngineState, type Readings } from "./state";
import { STILL_ALT, Still } from "./Still";
import "./path-tracer.css";

type LiveProps = { no?: string; full?: boolean };

export default function PathTracerLive({ no }: LiveProps) {
  const viewRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<EngineState>(INITIAL_STATE);
  const [readings, setReadings] = useState<Readings>(NO_READINGS);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const view = viewRef.current;
    if (!host || !view) return;
    const canvas = document.createElement("canvas");
    canvas.className = "pt-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      `${STILL_ALT} Live path tracer: drag or use the arrow keys to orbit, click an object to select it, W A S D to move it.`,
    );
    host.append(canvas);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let engine: Engine;
    try {
      engine = createEngine(canvas, view, {
        onReady: () => flushSync(() => setReady(true)),
        onState: setState,
        onReadings: setReadings,
        onLost: () => fail(new Error("WebGL context lost")),
      });
    } catch (error) {
      canvas.remove();
      fail(error);
      return;
    }
    engineRef.current = engine;
    const detach = attachControls(canvas, engine);
    return () => {
      detach();
      engineRef.current = null;
      engine.dispose();
      canvas.remove();
    };
  }, []);

  const handlers = useMemo<Handlers>(
    () => ({
      scene: (id) => engineRef.current?.setScene(id),
      view: (v) => engineRef.current?.setView(v),
      toggle: (t) => engineRef.current?.toggle(t),
      compare: (c) => engineRef.current?.setCompare(c),
      set: (key, value) => engineRef.current?.set(key, value),
      tonemap: (t) => engineRef.current?.setTonemap(t),
      quality: (q) => engineRef.current?.setQuality(q),
      select: (i) => engineRef.current?.select(i),
      material: (patch) => engineRef.current?.setMaterial(patch),
      resetCamera: () => engineRef.current?.resetCamera(),
    }),
    [],
  );

  return (
    <Bench
      no={no ?? "Fig. 1"}
      state={state}
      readings={readings}
      // The engine publishes its state as soon as it exists: from then on the panel works.
      on={state !== INITIAL_STATE ? handlers : undefined}
      viewRef={viewRef}
      viewport={
        <>
          <div ref={hostRef} className="pt-host" data-ready={ready ? "" : undefined} />
          {!ready && <Still />}
        </>
      }
    />
  );
}

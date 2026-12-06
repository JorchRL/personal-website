"use client";

// The live orbits toy: the console (ui/Console.tsx) around a canvas that the
// engine (ui/engine.ts) draws into. The still stays in the stage until the
// engine has compiled its shaders and drawn its first frame (the opening shot,
// which is what the still is), then the canvas takes its place.
//
// three.js loads only here: this module is itself loaded only when the toy
// scrolls into view on its own page. Each mount makes a fresh canvas; on
// unmount the engine frees every GL resource and releases the context. It is
// set in the same frame as the face (Stage.tsx); its look (orbits.css) loads
// with it, on this page only.

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { Console, type Handlers } from "./ui/Console";
import { createEngine, guessQuality, type EngineApi } from "./ui/engine";
import { initialSnapshot, START_SCENARIO } from "./ui/initial";
import type { Snapshot } from "./ui/readouts";
import { Stage } from "./Stage";
import { Still } from "./Still";
import "./orbits.css";

export default function OrbitsLive({ no = "Fig. 1" }: { no?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const energyRef = useRef<HTMLCanvasElement>(null);
  const labRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<EngineApi | null>(null);
  const first = useMemo(() => initialSnapshot(), []);
  const [snap, setSnap] = useState<Snapshot>(first);
  const [ready, setReady] = useState(false);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    const host = hostRef.current;
    const overlay = overlayRef.current;
    const energy = energyRef.current;
    const lab = labRef.current;
    if (!stage || !host || !overlay || !energy || !lab) return;
    const canvas = document.createElement("canvas");
    canvas.className = "ob-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "A spacecraft in orbit about Ondra, a teal and rust planet with a thin ring, its moon Pell beyond. The numbers beside it are the flight's.",
    );
    host.append(canvas);
    let cancelled = false;
    let engine: EngineApi | null = null;
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    createEngine(
      { stage, canvas, overlay, energy, lab },
      {
        onReady: () => flushSync(() => setReady(true)),
        onSnapshot: (s) => setSnap(s),
        onLost: () => fail(new Error("WebGL context lost")),
      },
      { scenario: START_SCENARIO, quality: guessQuality() },
    ).then(
      (api) => {
        if (cancelled) {
          api?.dispose();
          return;
        }
        engine = api;
        engineRef.current = api;
      },
      (error) => {
        if (!cancelled) fail(error);
      },
    );
    return () => {
      cancelled = true;
      engineRef.current = null;
      engine?.dispose();
      canvas.remove();
    };
  }, []);

  const handlers = useMemo<Handlers>(() => {
    const e = () => engineRef.current;
    return {
      setScenario: (id) => e()?.setScenario(id),
      restart: () => e()?.restart(),
      setWarp: (i) => e()?.setWarp(i),
      togglePause: () => e()?.togglePause(),
      setThrottle: (x) => e()?.setThrottle(x),
      setHold: (h) => e()?.setHold(h),
      setView: (v) => e()?.setView(v),
      addNode: () => e()?.addNode(),
      removeNode: (id) => e()?.removeNode(id),
      selectNode: (id) => e()?.selectNode(id),
      nudge: (axis, d) => e()?.nudge(axis, d),
      setNodeDv: (id, dv) => e()?.setNodeDv(id, dv),
      shiftNode: (f) => e()?.shiftNode(f),
      executeNode: () => e()?.executeNode(),
      cancelAutopilot: () => e()?.cancelAutopilot(),
      setIntegrator: (i) => e()?.setIntegrator(i),
      setModel: (m) => e()?.setModel(m),
      setRails: (on) => e()?.setRails(on),
      setCompare: (on) => e()?.setCompare(on),
      setTechnique: (k, on) => e()?.setTechnique(k, on),
      setQuality: (q) => e()?.setQuality(q),
      setParams: (p) => e()?.setParams(p),
      runLab: (n) => e()?.runLab(n),
      cycleFocus: () => e()?.cycleFocus(),
      resetCamera: () => e()?.resetCamera(),
    };
  }, []);

  return (
    <Stage no={no} readout="Live figure · three.js" live>
    <Console
      snap={snap}
      on={handlers}
      waiting={!ready}
      stageRef={stageRef}
      overlayRef={overlayRef}
      energyRef={energyRef}
      labRef={labRef}
      viewport={
        <>
          {!ready && <Still />}
          <div ref={hostRef} className="ob-canvas-host" data-ready={ready ? "" : undefined} />
        </>
      }
      touch={ready ? <TouchPad onInput={(v) => engineRef.current?.setInput(v)} /> : null}
    />
    </Stage>
  );
}

/**
 * Touch controls (shown on coarse pointers by the stylesheet): a pad for pitch
 * and yaw, and two buttons for roll. Dragging elsewhere on the view turns the
 * camera; pinching zooms.
 */
function TouchPad({ onInput }: { onInput: (v: [number, number, number]) => void }) {
  const padRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState<[number, number]>([0, 0]);
  const roll = useRef(0);
  const stick = useRef<[number, number]>([0, 0]);
  const send = () => onInput([stick.current[1], -stick.current[0], roll.current]);
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = padRef.current!.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, ((e.clientX - box.left) / box.width) * 2 - 1));
    const y = Math.max(-1, Math.min(1, ((e.clientY - box.top) / box.height) * 2 - 1));
    stick.current = [x, y];
    setKnob([x, y]);
    send();
  };
  const end = () => {
    stick.current = [0, 0];
    setKnob([0, 0]);
    send();
  };
  const rollBtn = (dir: number, label: string) => (
    <button
      type="button"
      className="ob-roll"
      aria-label={label}
      onPointerDown={() => {
        roll.current = dir;
        send();
      }}
      onPointerUp={() => {
        roll.current = 0;
        send();
      }}
      onPointerCancel={() => {
        roll.current = 0;
        send();
      }}
      onPointerLeave={() => {
        roll.current = 0;
        send();
      }}
    >
      {dir < 0 ? "⟲" : "⟳"}
    </button>
  );
  return (
    <div className="ob-touch toy-ui">
      {rollBtn(-1, "Roll left")}
      <div
        ref={padRef}
        className="ob-pad"
        aria-label="Pitch and yaw pad"
        role="presentation"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={(e) => e.buttons && move(e)}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <i style={{ transform: `translate(${knob[0] * 34}px, ${knob[1] * 34}px)` }} />
      </div>
      {rollBtn(1, "Roll right")}
    </div>
  );
}

"use client";

// The live bath: the engine (engine.ts) in the same stage as the face. It
// shows the still until the opening has been simulated and drawn, then swaps
// to the canvas; the still is a capture of that frame, so nothing moves.
// The loop runs only while the bath is on screen and the tab is visible.
// With reduced motion it draws that frame and waits for the visitor's hand.
//
// Each mount makes its own canvas and, on unmount, frees every GL object and
// releases the context.

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createFluid, type Readings } from "./engine";
import { INITIAL, JACOBI_STEPS, PCG_STEPS, sci, stepChoice, type Settings } from "./params";
import { FluidStage, type Handlers } from "./Stage";
import { STILL_ALT, Still } from "./Still";
import "./fluid.css";

type LiveProps = { no?: string; full?: boolean };

const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

export default function FluidLive({ no = "Fig. 1" }: LiveProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ReturnType<typeof createFluid> | null>(null);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(INITIAL);
  const [readings, setReadings] = useState<Readings | null>(null);
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    const host = hostRef.current;
    if (!frame || !host) return;
    const canvas = document.createElement("canvas");
    canvas.className = "fl-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-roledescription", "fluid simulation");
    canvas.setAttribute(
      "aria-label",
      `${STILL_ALT} Live: drag to stir. With the keyboard, the arrow keys move a pen that stirs (or draws walls with the wall tool), and Space or Enter drops ink.`,
    );
    host.append(canvas);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let engine: ReturnType<typeof createFluid>;
    try {
      engine = createFluid(canvas, frame, INITIAL, {
        onReady: () => flushSync(() => setReady(true)),
        onReadings: setReadings,
        onSettings: setSettings,
        onLost: () => fail(new Error("WebGL context lost")),
      });
    } catch (error) {
      canvas.remove();
      fail(error);
      return;
    }
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      const move = KEYS[e.key];
      if (move) {
        e.preventDefault();
        const big = e.shiftKey ? 2 : 1;
        engine.pen(move[0] * big, move[1] * big);
        setTouched(true);
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        engine.act("drop");
        setTouched(true);
      }
    };
    const onFocus = () => setFocused(true);
    const onBlur = () => setFocused(false);
    const onPointer = () => setTouched(true);
    canvas.addEventListener("keydown", onKey);
    canvas.addEventListener("focus", onFocus);
    canvas.addEventListener("blur", onBlur);
    canvas.addEventListener("pointerdown", onPointer);
    return () => {
      canvas.removeEventListener("keydown", onKey);
      canvas.removeEventListener("focus", onFocus);
      canvas.removeEventListener("blur", onBlur);
      canvas.removeEventListener("pointerdown", onPointer);
      engineRef.current = null;
      engine.dispose();
      canvas.remove();
    };
  }, []);

  const handlers: Handlers = {
    set: (patch) => engineRef.current?.set(patch),
    act: (action) => engineRef.current?.act(action),
    steps: (key, by) =>
      engineRef.current?.set({ [key]: stepChoice(key === "iterations" ? JACOBI_STEPS : PCG_STEPS, settings[key], by) }),
  };

  return (
    <FluidStage no={no} settings={settings} readings={readings} on={ready ? handlers : undefined} frameRef={frameRef}>
      {!ready && <Still />}
      <div ref={hostRef} className="fl-host" data-ready={ready ? "" : undefined} />
      {ready && (
        <>
          <Legend settings={settings} readings={readings} />
          {focused && readings && (
            <span
              className="fl-pen toy-ui"
              aria-hidden="true"
              style={{ left: `${readings.pen.x * 100}%`, bottom: `${readings.pen.y * 100}%` }}
            />
          )}
          {!touched && settings.scene === "drop" && (
            <span className="fl-hint mono toy-ui" aria-hidden="true">
              Drag to stir
            </span>
          )}
        </>
      )}
    </FluidStage>
  );
}

/** The current view's key, printed in the bath's lower left. */
function Legend({ settings, readings }: { settings: Settings; readings: Readings | null }) {
  const s = readings?.scales;
  let body: React.ReactNode = null;
  if (settings.view === "flow") {
    body = <span>Line integral convolution along the velocity · darker strokes are faster</span>;
  } else if (settings.view === "pressure" || settings.view === "vorticity") {
    const pressure = settings.view === "pressure";
    const span = pressure ? s?.pressure[1] ?? 0 : (s?.vorticity ?? 0) / 0.25;
    body = (
      <>
        <span>{pressure ? "low" : "clockwise"}</span>
        <i className="fl-bar diverging" />
        <span>{pressure ? "high" : "counter-clockwise"}</span>
        <span className="fl-legend-note">
          {pressure
            ? `pressure about its mean, ±${sci(span)} (solver units)`
            : `|ω| up to ${sci(span)} s⁻¹; full colour at a quarter of that`}
        </span>
      </>
    );
  } else if (settings.view === "divergence") {
    body = (
      <>
        <span>10⁻⁸</span>
        <i className="fl-bar sequential" />
        <span>1</span>
        <span className="fl-legend-note">|∇·u| after projection, per cell, over the largest before it; vermilion above 10⁻²</span>
      </>
    );
  }
  if (!body) return null;
  return <div className="fl-legend mono toy-ui">{body}</div>;
}

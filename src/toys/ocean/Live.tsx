"use client";

// The live ocean: a fresh canvas over the still, the control sheet and the
// instrument strip. The still stays until the first frame has been drawn
// (the programs compile in the background meanwhile), then the canvas takes
// its place. On unmount everything the engine made is freed and the context
// released. It renders the stage itself (its box is face.css, shared with
// the face). If WebGL 2 is missing or the context is lost, it throws and the
// face comes back.

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createOcean, type Ocean } from "./engine";
import { InspectFrames, Panel, Strip } from "./Panel";
import { INITIAL, NO_READINGS, type Readings, type Settings } from "./state";
import { STILL_ALT, Still } from "./Still";
import "./ocean.css";

export default function OceanLive() {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Ocean | null>(null);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(INITIAL);
  const [readings, setReadings] = useState<Readings>(NO_READINGS);
  const [open, setOpen] = useState(false);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    const host = hostRef.current;
    const stage = root?.closest<HTMLElement>(".oc-stage") ?? root;
    if (!root || !host || !stage) return;
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      `${STILL_ALT} Live. Drag to turn the camera, drag the boat to tow it, drag the sun to move it. With this focused: arrow keys turn, plus and minus zoom, W A S D drive the boat, [ and ] move the sun.`,
    );
    host.append(canvas);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let engine: Ocean;
    try {
      engine = createOcean(canvas, stage, {
        onReady: () =>
          flushSync(() => {
            setReady(true);
          }),
        onSettings: setSettings,
        onReadings: setReadings,
        onLost: fail,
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

  const disabled = !ready;
  return (
    <div className="oc-stage">
      <div className="oc-live" ref={rootRef}>
        {!ready && <Still />}
        <div ref={hostRef} className="oc-host" data-ready={ready ? "" : undefined} />
        <InspectFrames mode={ready ? settings.inspect : "off"} n={readings.fftSize} />
        <Panel
          settings={settings}
          disabled={disabled}
          open={open}
          noFft={readings.fallback !== null}
          on={{
            set: (patch) => engineRef.current?.set(patch),
            resetBoat: () => engineRef.current?.resetBoat(),
            toggleOpen: () => setOpen(!open),
            timeFft: () => engineRef.current?.timeFft(),
          }}
        />
        <Strip r={readings} settings={settings} />
        {readings.fallback && <p className="oc-fallback toy-ui">{readings.fallback}</p>}
      </div>
    </div>
  );
}

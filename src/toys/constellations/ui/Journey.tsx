"use client";

// Leaving the Sun: the button that starts it, and in flight the distance from
// the Sun, the speed, the way home, and (for touch) buttons to hold for thrust.

import type { Sky, Snapshot } from "../view/engine";
import { Slider } from "./Controls";
import { ly, pc } from "./format";
import { LY_PER_PC } from "../sky/photometry";

type Props = { snap: Snapshot; sky: Sky | null };

/** The speed slider is logarithmic: 0.1 to 1,000 light-years a second. */
const toSlider = (v: number) => Math.log10(v);
const fromSlider = (x: number) => Math.round(10 ** x * 100) / 100;

export function Journey({ snap, sky }: Props) {
  const flying = snap.mode !== "sky";
  if (!flying) return null;
  const busy = snap.mode !== "flight";
  const years = snap.distancePc * LY_PER_PC;
  const hold = (axis: "forward", value: number) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      sky?.setMove(axis, value);
    },
    onPointerUp: () => sky?.setMove(axis, 0),
    onPointerCancel: () => sky?.setMove(axis, 0),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") sky?.setMove(axis, value);
    },
    onKeyUp: () => sky?.setMove(axis, 0),
    onBlur: () => sky?.setMove(axis, 0),
  });
  return (
    <section className="cx-journey" aria-label="Flight">
      <dl className="cx-table compact">
        <div className="cx-row">
          <dt>From the Sun</dt>
          <dd>
            {ly(snap.distancePc)} · {pc(snap.distancePc)}
          </dd>
        </div>
        <div className="cx-row">
          <dt>Sunlight here left</dt>
          <dd>{years < 1 ? `${(years * 365.25).toFixed(0)} days ago` : `${Math.round(years).toLocaleString("en-US")} years ago`}</dd>
        </div>
      </dl>
      <Slider
        id="cx-speed"
        label="Speed"
        value={toSlider(snap.speed)}
        min={-1}
        max={3}
        step={0.01}
        shown={`${snap.speed < 1 ? snap.speed.toFixed(2) : Math.round(snap.speed).toLocaleString("en-US")} ly/s`}
        onInput={(x) => sky?.setSpeed(fromSlider(x))}
      />
      <div className="cx-inline">
        <button type="button" className="cx-btn" disabled={busy} aria-label="Hold to fly forward" {...hold("forward", 1)}>
          Hold · forward
        </button>
        <button type="button" className="cx-btn" disabled={busy} aria-label="Hold to fly back" {...hold("forward", -1)}>
          Hold · back
        </button>
      </div>
      <button type="button" className="cx-btn primary block" disabled={busy} onClick={() => sky?.returnHome()}>
        Return to the Sun
      </button>
      <p className="cx-small">
        Drag or arrows to turn · W S fly · A D R F slide · Q E roll · click a star, then “Go there and look back”.
      </p>
    </section>
  );
}

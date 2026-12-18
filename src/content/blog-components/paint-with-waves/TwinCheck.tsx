"use client";

// The twin check, run on the reader's own GPU: the same strike, 200 steps on
// the CPU (wave.ts) and on the GPU (tank.wgsl), compared cell by cell. The
// same check the toys project's smoke test runs (gpu.check.ts). Its code
// loads only when the reader presses the button.

import { useState, useSyncExternalStore } from "react";

const noop = () => () => {};

type State =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; ok: boolean; detail: string; ms: number }
  | { kind: "failed"; message: string };

export default function TwinCheck() {
  const [state, setState] = useState<State>({ kind: "idle" });
  // Disabled in the HTML: without the page's script the button could do nothing.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const run = async () => {
    setState({ kind: "running" });
    try {
      const adapter = await navigator.gpu?.requestAdapter();
      const device = await adapter?.requestDevice({ label: "twin check" });
      if (!device) {
        setState({ kind: "failed", message: "This browser has no WebGPU, so there is no GPU to check." });
        return;
      }
      const { checkTwin } = await import("@/toys/paint-with-waves/engine/gpu.check");
      const start = performance.now();
      const result = await checkTwin(device);
      const ms = performance.now() - start;
      device.destroy();
      setState({ kind: "done", ok: result.ok, detail: result.detail, ms });
    } catch (error) {
      setState({ kind: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  };
  return (
    <div className="essay-check">
      <button type="button" className="essay-check-run" onClick={run} disabled={!hydrated || state.kind === "running"}>
        {state.kind === "running" ? "Checking…" : state.kind === "idle" ? "Run the check on your GPU" : "Run it again"}
      </button>
      <output className="essay-check-out mono" aria-live="polite">
        {state.kind === "done" &&
          `${state.ok ? "Pass" : "Fail"}: ${state.detail}. Both runs and the comparison took ${Math.round(state.ms)} ms.`}
        {state.kind === "failed" && state.message}
      </output>
    </div>
  );
}

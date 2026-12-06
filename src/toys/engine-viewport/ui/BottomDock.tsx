// The bottom dock's four panels: the console (editor events, picks, shader
// compiles and their errors), the scene file (the document as JSON, editable
// live, checked as it is typed), the history (every command; a click goes back
// or forward to it) and the profiler (frame times, each pass's GPU time,
// what the renderer is doing).

import type { Ref } from "react";
import { EXAMPLES } from "../core/examples";
import { countNodes } from "../core/scene";
import type { Editor } from "../editor/editor";
import type { UiState } from "../editor/state";

type Props = { state: UiState; on?: Editor; graphRef?: Ref<HTMLCanvasElement> };

export function ConsolePanel({ state, on }: Props) {
  return (
    <div className="ev-console">
      <ol className="ev-lines" aria-label="Console" aria-live="off">
        {state.log.length === 0 && (
          <li>
            <span className="at">--:--.--</span> Waiting for the viewport to come into view.
          </li>
        )}
        {state.log.map((l, i) => (
          <li key={i} className={l.level}>
            <span className="at">{l.at}</span> {l.level !== "info" && <b>{l.level === "error" ? "Error" : "Warning"}: </b>}
            {l.text}
            {l.detail && <pre>{l.detail}</pre>}
          </li>
        ))}
      </ol>
      <div className="ev-ptools">
        <span className="ev-pnote">{state.log.filter((l) => l.level !== "info").length} warnings and errors</span>
        <span className="ev-sp" />
        <button type="button" disabled={!on} onClick={on ? () => on.clearLog() : undefined}>
          Clear
        </button>
      </div>
    </div>
  );
}

export function SceneFilePanel({ state, on }: Props) {
  const { json } = state;
  const ok = json.problems.length === 0;
  const kb = (new Blob([json.text]).size / 1024).toFixed(1);
  return (
    <div className="ev-file">
      <textarea
        className="ev-json"
        value={json.text}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-label="The scene file, as JSON: edit it to change the scene"
        aria-invalid={!ok}
        aria-describedby="ev-json-status"
        readOnly={!on}
        onChange={on ? (e) => on.editJson(e.target.value) : undefined}
        onBlur={on ? () => on.endJsonEdit() : undefined}
        onKeyDown={
          on
            ? (e) => {
          e.stopPropagation();
          if (e.key === "Tab" && !e.shiftKey && on && !e.altKey) {
            // Tab indents inside the file; Escape, then Tab, leaves it.
            if (e.currentTarget.dataset.escaped === "1") return;
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: a, selectionEnd: b, value } = el;
            on.editJson(value.slice(0, a) + "  " + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
          }
          if (e.key === "Escape") e.currentTarget.dataset.escaped = "1";
        }
            : undefined
        }
        onFocus={on ? (e) => (e.currentTarget.dataset.escaped = "0") : undefined}
      />
      <div className="ev-file-side">
        <p id="ev-json-status" className={ok ? "ev-valid" : "ev-invalid"} role="status">
          {ok ? `Valid · ${countNodes(state.scene)} nodes · ${kb} KB${json.editing ? " · applied as typed" : ""}` : `${json.problems.length} problem${json.problems.length > 1 ? "s" : ""}: the scene keeps its last valid state`}
        </p>
        {!ok && (
          <ul className="ev-problems">
            {json.problems.slice(0, 8).map((p, i) => (
              <li key={i}>
                <code>{p.path || "file"}</code> {p.message}
              </li>
            ))}
          </ul>
        )}
        <div className="ev-btncol">
          <button type="button" disabled={!on} onClick={on ? () => void on.copyText(json.text, "the scene file") : undefined}>
            Copy file
          </button>
          <button type="button" disabled={!on} onClick={on ? () => void on.shareLink() : undefined}>
            Copy link
          </button>
          <label className="ev-select">
            <span>Examples</span>
            <select
              value=""
              disabled={!on}
              onChange={
                on
                  ? (e) => {
                      if (e.target.value) on.loadExample(e.target.value);
                    }
                  : undefined
              }
            >
              <option value="">Open…</option>
              {EXAMPLES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={!on} onClick={on ? () => on.reset() : undefined}>
            Reset all
          </button>
        </div>
        <p className="ev-pnote">
          Autosave: {state.saved === "off" ? "off (no storage)" : state.saved === "saved" ? "saved in this browser" : "saving…"}
        </p>
      </div>
    </div>
  );
}

export function HistoryPanel({ state, on }: Props) {
  const { labels, index } = state.history;
  return (
    <ol className="ev-history" aria-label="Edit history">
      <li>
        <button type="button" aria-current={index === 0 ? "step" : undefined} disabled={!on} onClick={on ? () => on.jumpHistory(0) : undefined}>
          <span className="n">0</span> Opened the scene
        </button>
      </li>
      {labels.map((label, i) => (
        <li key={i} className={i + 1 > index ? "redo" : undefined}>
          <button type="button" aria-current={i + 1 === index ? "step" : undefined} disabled={!on} onClick={on ? () => on.jumpHistory(i + 1) : undefined}>
            <span className="n">{i + 1}</span> {label}
          </button>
        </li>
      ))}
    </ol>
  );
}

const SCOPE_NAMES: Record<string, string> = {
  scene: "Scene pass (march + shade)",
  accumulate: "Accumulate",
  bloom: "Bloom",
  composite: "Composite",
};

export function ProfilerPanel({ state, graphRef }: Props) {
  const r = state.readings;
  const c = state.compile;
  const fmt = (v: number | null, d = 2) => (v === null ? "—" : v.toFixed(d));
  const total = r.scopes.reduce((a, [, v]) => a + v, 0);
  return (
    <div className="ev-profiler">
      <div className="ev-graphbox">
        <div className="ev-bhead">
          <span className="ev-cap">Frame time</span>
          <span>last 150 frames · white: GPU</span>
        </div>
        <canvas className="ev-graph" ref={graphRef} role="img" aria-label="Frame time over the last 150 frames" />
      </div>
      <dl className="ev-statgrid">
        <div>
          <dt>Frame</dt>
          <dd>
            {fmt(r.frameMs)} ms{r.frameMs ? ` · ${Math.round(1000 / r.frameMs)} fps` : ""}
          </dd>
        </div>
        <div>
          <dt>Worst</dt>
          <dd>{r.worstMs ? `${r.worstMs.toFixed(1)} ms` : "—"}</dd>
        </div>
        <div>
          <dt>CPU</dt>
          <dd>{fmt(r.cpuMs, 3)} ms</dd>
        </div>
        <div>
          <dt>GPU</dt>
          <dd>{r.gpuTimer === false ? "no timer" : `${fmt(r.gpuMs)} ms`}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>{r.width ? `${r.width}×${r.height} @ ${state.settings.scale.toFixed(2)}` : "—"}</dd>
        </div>
        <div>
          <dt>Samples</dt>
          <dd>{r.accumulated ? `${r.accumulated} / 64` : "—"}</dd>
        </div>
        <div>
          <dt>Shader</dt>
          <dd>
            {c.lines ? `${c.lines} lines · ${c.ms?.toFixed(0)} ms` : "—"}
            {c.parallel === false ? " · blocking" : ""}
          </dd>
        </div>
        <div>
          <dt>State</dt>
          <dd>{r.state}</dd>
        </div>
        <div className="wide">
          <dt>Device</dt>
          <dd title={r.device}>{r.device}</dd>
        </div>
      </dl>
      <div className="ev-scopes">
        <span className="ev-cap">GPU per pass</span>
        {r.scopes.length === 0 && <p className="ev-pnote">{r.gpuTimer === false ? "This browser has no GPU timer queries." : "Measuring…"}</p>}
        <ul>
          {r.scopes.map(([name, ms]) => {
            const lumped = r.wholeFrameTimer && name !== "scene";
            return (
              <li key={name} className={lumped ? "lumped" : undefined}>
                <span>{SCOPE_NAMES[name] ?? name}</span>
                <i style={{ width: `${lumped ? 0 : total ? (ms / (r.wholeFrameTimer ? (r.gpuMs ?? total) : total)) * 100 : 0}%` }} aria-hidden="true" />
                <b>{lumped ? "in total" : `${ms.toFixed(2)} ms`}</b>
              </li>
            );
          })}
        </ul>
        {r.wholeFrameTimer && (
          <p className="ev-pnote">This driver times whole command buffers, so each pass reports the frame&apos;s total; the scene pass&apos;s figure is the frame&apos;s GPU time, the passes after it are in it.</p>
        )}
      </div>
    </div>
  );
}

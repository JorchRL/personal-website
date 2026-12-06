// The two overlays: the command palette (type to find any action, arrows to
// choose, Enter to run) and the help sheet (every shortcut, and what the
// mouse, the trackpad and a finger do). Both are modal dialogs that give
// focus back where it was when they close. Live only: the face has neither.

import { ACTIONS, keyLabel, type Action } from "../editor/actions";
import type { Editor } from "../editor/editor";
import type { UiState } from "../editor/state";

/** Actions whose label has every word of the query, best first. */
export function searchActions(query: string): Action[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return ACTIONS;
  return ACTIONS.map((a) => {
    const label = `${a.menu} ${a.label}`.toLowerCase();
    if (!words.every((w) => label.includes(w))) return null;
    const start = a.label.toLowerCase().startsWith(words[0]) ? 0 : 1;
    return { a, score: start * 100 + label.indexOf(words[0]) };
  })
    .filter((x): x is { a: Action; score: number } => x !== null)
    .sort((p, q) => p.score - q.score)
    .map((x) => x.a);
}

export function Palette({ state, on }: { state: UiState; on: Editor }) {
  const results = searchActions(state.palette.query).slice(0, 60);
  const index = Math.min(state.palette.index, Math.max(results.length - 1, 0));
  const run = (a: Action) => {
    on.setOverlay(null);
    if (a.enabled && !a.enabled(on.state)) return on.log(`${a.label}: not available now.`, "warn");
    a.run(on);
  };
  return (
    <div className="ev-modal" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && on.setOverlay(null)}>
      <div className="ev-dialog ev-palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <input
          className="ev-palette-input"
          autoFocus
          role="combobox"
          aria-expanded={true}
          aria-controls="ev-palette-list"
          aria-activedescendant={results[index] ? `ev-pa-${results[index].id}` : undefined}
          placeholder="Type an action: add sphere, undo, bloom, focus…"
          value={state.palette.query}
          onChange={(e) => on.setPalette(e.target.value, 0)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "ArrowDown") on.setPalette(state.palette.query, Math.min(index + 1, results.length - 1));
            else if (e.key === "ArrowUp") on.setPalette(state.palette.query, Math.max(index - 1, 0));
            else if (e.key === "Enter" && results[index]) run(results[index]);
            else if (e.key === "Escape") on.setOverlay(null);
            else return;
            e.preventDefault();
          }}
        />
        <ul id="ev-palette-list" role="listbox" aria-label="Actions">
          {results.map((a, i) => {
            const off = a.enabled ? !a.enabled(state) : false;
            return (
              <li
                key={a.id}
                id={`ev-pa-${a.id}`}
                role="option"
                aria-selected={i === index}
                aria-disabled={off || undefined}
                className={i === index ? "on" : undefined}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => run(a)}
                ref={i === index ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              >
                <span className="m">{a.menu}</span>
                <span className="l">
                  {a.label}
                  {a.checked?.(state) && <i> · on</i>}
                </span>
                {a.keys && <kbd>{keyLabel(a.keys[0])}</kbd>}
              </li>
            );
          })}
          {results.length === 0 && <li className="none">No action matches.</li>}
        </ul>
      </div>
    </div>
  );
}

const POINTER: [string, string][] = [
  ["Click", "select what is under the pointer (lights and the camera by their icons)"],
  ["Drag", "orbit about the target"],
  ["Shift + drag, middle drag", "pan"],
  ["Right drag", "look around; hold it and use W A S D (Q, E down and up, Shift faster) to fly"],
  ["Wheel, pinch", "dolly in and out"],
  ["Alt + drag", "orbit, even over a gizmo"],
  ["Drag a gizmo handle", "move along an axis or in a plane, rotate on a ring, scale"],
  ["Ctrl while dragging", "snap (0.25 m, 15°, 0.1×), or stop snapping if it is on"],
  ["Double-click", "focus the selection"],
  ["Click the corner axes", "view down that axis"],
  ["Drag a number", "scrub it (Shift ×10, Alt ×0.1); click it to type, arithmetic allowed"],
  ["Drag outliner rows", "reorder, or drop onto a group or modifier to put it inside"],
  ["One finger · two fingers", "orbit · pinch to dolly and pan; tap to select"],
];

export function Help({ on }: { on: Editor }) {
  const menus = ["Edit", "View", "Help"] as const;
  return (
    <div className="ev-modal" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && on.setOverlay(null)}>
      <div className="ev-dialog ev-help" role="dialog" aria-modal="true" aria-labelledby="ev-help-h">
        <div className="ev-help-head">
          <h2 id="ev-help-h">Keyboard and mouse</h2>
          <button type="button" autoFocus onClick={() => on.setOverlay(null)}>
            Close <kbd>Esc</kbd>
          </button>
        </div>
        <div className="ev-help-cols">
          {menus.map((m) => (
            <section key={m}>
              <h3>{m}</h3>
              <dl>
                {ACTIONS.filter((a) => a.menu === m && a.keys).map((a) => (
                  <div key={a.id}>
                    <dt>
                      {a.keys!.map((k) => (
                        <kbd key={k}>{keyLabel(k)}</kbd>
                      ))}
                    </dt>
                    <dd>{a.label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          <section>
            <h3>Viewport</h3>
            <dl>
              {POINTER.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
              <div>
                <dt>
                  <kbd>←</kbd>
                  <kbd>→</kbd>
                  <kbd>↑</kbd>
                  <kbd>↓</kbd>
                </dt>
                <dd>orbit, with the viewport focused (PageUp, PageDown dolly)</dd>
              </div>
            </dl>
          </section>
        </div>
        <p className="ev-pnote">Ctrl means ⌘ on a Mac. In the outliner, the arrows walk the tree; in the scene file, Tab indents (Escape, then Tab, leaves it).</p>
      </div>
    </div>
  );
}

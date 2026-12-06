// The editor's workspace, as markup: the menu bar, the viewport (its tools,
// overlays and the timeline under it), the right dock (outliner, then details
// or render settings), the bottom dock (console, scene file, history,
// profiler), the splitters between them and the status bar. The face renders
// it with the still, the starting state and every control disabled; the live
// part with its canvases, the live state and the editor. Same boxes either
// way, so nothing moves when the live part mounts.
//
// No hooks here (the face is a server component): what a panel needs to
// remember lives in the editor's state. Every panel carries `toy-ui`, so
// `pnpm verify` leaves them out when it compares the page with JavaScript on
// and off.

import type { CSSProperties, KeyboardEvent, ReactNode, Ref } from "react";
import { find } from "./core/scene";
import { kindOf } from "./core/kinds";
import { ACTIONS, keyLabel, type Action } from "./editor/actions";
import type { Editor } from "./editor/editor";
import type { UiState } from "./editor/state";
import { VIEW_MODES } from "./render/glsl";
import { ConsolePanel, HistoryPanel, ProfilerPanel, SceneFilePanel } from "./ui/BottomDock";
import { Details } from "./ui/Details";
import { Segmented } from "./ui/fields";
import { Outliner } from "./ui/Outliner";
import { Help, Palette } from "./ui/Overlays";
import { AddMenu, PanelTabs } from "./ui/PanelTabs";
import { RenderPanel } from "./ui/RenderPanel";

type Props = {
  state: UiState;
  /** The canvas host and overlay (live) or the still (face). */
  viewport: ReactNode;
  on?: Editor;
  rootRef?: Ref<HTMLDivElement>;
  viewportRef?: Ref<HTMLDivElement>;
  graphRef?: Ref<HTMLCanvasElement>;
};

const MENUS = ["File", "Edit", "Add", "View", "Render", "Help"] as const;

const isTextField = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

/** After a menu item runs, focus goes back to its menu's button (the item is gone). */
const refocusMenu = (menu: string) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`.ev-menubtn[data-menu="${menu}"]`)?.focus());

function MenuItems({ menu, state, on }: { menu: (typeof MENUS)[number]; state: UiState; on: Editor }) {
  if (menu === "Add") return <AddMenu on={on} />;
  const items = ACTIONS.filter((a) => a.menu === menu);
  const run = (a: Action) => {
    on.setMenu(null);
    a.run(on);
    if (!on.state.overlay) refocusMenu(menu);
  };
  return (
    <div className="ev-menu" role="menu" aria-label={menu}>
      {items.map((a) => {
        const checked = a.checked?.(state);
        return (
          <button
            key={a.id}
            type="button"
            role={a.checked ? "menuitemcheckbox" : "menuitem"}
            aria-checked={a.checked ? !!checked : undefined}
            disabled={a.enabled ? !a.enabled(state) : false}
            onClick={() => run(a)}
          >
            <span className="ck" aria-hidden="true">
              {checked ? "✓" : ""}
            </span>
            <span className="l">{a.label}</span>
            {a.keys && <kbd>{keyLabel(a.keys[0])}</kbd>}
          </button>
        );
      })}
    </div>
  );
}

function Splitter({ which, label, on, value }: { which: "right" | "bottom" | "split"; label: string; on?: Editor; value: number }) {
  const vertical = which === "right";
  return (
    <div
      className={`ev-split ev-split-${which}`}
      role="separator"
      aria-orientation={vertical ? "vertical" : "horizontal"}
      aria-label={label}
      aria-valuenow={Math.round(value)}
      tabIndex={on ? 0 : -1}
      onPointerDown={
        on
          ? (e) => {
              e.preventDefault();
              const frame = (which === "split" ? e.currentTarget.parentElement! : e.currentTarget.closest(".ev-ws")!).getBoundingClientRect();
              on.beginResize(which, e.nativeEvent, frame);
            }
          : undefined
      }
      onKeyDown={
        on
          ? (e) => {
              const l = on.state.layout;
              const d = e.key === "ArrowLeft" || e.key === "ArrowUp" ? 1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? -1 : 0;
              if (!d) return;
              e.preventDefault();
              e.stopPropagation();
              if (which === "right") on.setLayout({ right: Math.max(240, l.right + d * 24) });
              else if (which === "bottom") on.setLayout({ bottom: Math.max(120, l.bottom + d * 24) });
              else on.setLayout({ split: Math.min(0.85, Math.max(0.15, l.split - d * 0.05)) });
            }
          : undefined
      }
    />
  );
}

export function Workspace({ state, viewport, on, rootRef, viewportRef, graphRef }: Props) {
  const { settings, layout, compile, readings } = state;
  const mode = VIEW_MODES.find((m) => m.mode === settings.mode) ?? VIEW_MODES[0];
  const sel = state.selection ? find(state.scene, state.selection) : null;
  const fps = readings.frameMs ? Math.round(1000 / readings.frameMs) : null;
  const steps = settings.mode === 3 || settings.mode === 4;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (on?.handleKey(e.nativeEvent)) e.preventDefault();
  };

  const style = {
    "--ev-right": layout.rightOpen ? `${layout.right}px` : "30px",
    "--ev-bottom": layout.bottomOpen ? `${layout.bottom}px` : "0px",
    "--ev-split": `${layout.split * 100}%`,
  } as CSSProperties;

  return (
    <div
      className="ev-ws"
      ref={rootRef}
      style={style}
      data-right={layout.rightOpen ? "open" : "closed"}
      data-bottom={layout.bottomOpen ? "open" : "closed"}
      onKeyDown={on ? onKeyDown : undefined}
      onCopy={
        on
          ? (e) => {
              if (isTextField(e.target)) return;
              const text = on.copy();
              if (text) {
                e.clipboardData.setData("text/plain", text);
                e.preventDefault();
              }
            }
          : undefined
      }
      onCut={
        on
          ? (e) => {
              if (isTextField(e.target)) return;
              const text = on.cut();
              if (text) {
                e.clipboardData.setData("text/plain", text);
                e.preventDefault();
              }
            }
          : undefined
      }
      onPaste={
        on
          ? (e) => {
              if (isTextField(e.target)) return;
              e.preventDefault();
              on.paste(e.clipboardData.getData("text/plain") || undefined);
            }
          : undefined
      }
    >
      {/* ---- the menu bar ---- */}
      <nav className="ev-menubar toy-ui" aria-label="Editor menus">
        {MENUS.map((m) => (
          <div key={m} className="ev-menuwrap">
            <button
              type="button"
              className="ev-menubtn"
              data-menu={m}
              aria-haspopup="menu"
              aria-expanded={state.menu === m}
              disabled={!on}
              onClick={on ? () => on.setMenu(state.menu === m ? null : m) : undefined}
              onPointerEnter={on && state.menu && state.menu !== m && MENUS.includes(state.menu as (typeof MENUS)[number]) ? () => on.setMenu(m) : undefined}
            >
              {m}
            </button>
            {on && state.menu === m && <MenuItems menu={m} state={state} on={on} />}
          </div>
        ))}
        <span className="ev-sp" />
        <span className="ev-docname" title="The scene's name">
          {state.scene.name}
          {state.saved === "unsaved" ? " •" : ""}
        </span>
        <button type="button" className="ev-search" disabled={!on} onClick={on ? () => on.setOverlay("palette") : undefined}>
          Search actions <kbd>Ctrl K</kbd>
        </button>
        <button type="button" className="ev-icon ev-helpbtn" aria-label="Keyboard and mouse help" title="Keyboard and mouse (?)" disabled={!on} onClick={on ? () => on.setOverlay("help") : undefined}>
          ?
        </button>
      </nav>
      {on && state.menu && <div className="ev-backdrop" onPointerDown={() => on.setMenu(null)} aria-hidden="true" />}

      {/* ---- the viewport ---- */}
      <section className="ev-panel ev-view toy-ui" aria-labelledby="ev-h-view">
        <PanelTabs tabs={[{ id: "view", label: "Viewport" }]} active="view" hot idPrefix="ev-h" meta={`${compile.shapes || "—"} shapes · ${compile.lines || "—"} lines of GLSL`} />
        <div className="ev-vtools" role="toolbar" aria-label="Viewport tools">
          <Segmented
            label="View mode"
            className="ev-modes"
            options={VIEW_MODES.map((m, i) => ({ value: m.mode, label: m.label, title: `${m.name} (Alt+${i + 1})` }))}
            value={settings.mode}
            onPick={on ? (m) => on.setMode(m) : undefined}
          />
          <span className="ev-sp" />
          <Segmented
            label="Gizmo"
            className="ev-tools"
            options={[
              { value: "translate", label: "Move", title: "Move (W)" },
              { value: "rotate", label: "Rotate", title: "Rotate (E)" },
              { value: "scale", label: "Scale", title: "Scale (R)" },
            ]}
            value={state.gizmo}
            onPick={on ? (g) => on.setGizmo(g) : undefined}
          />
          <button type="button" className="ev-tog" aria-pressed={state.space === "local"} title="Gizmo axes: world or local (X)" disabled={!on} onClick={on ? () => on.toggleSpace() : undefined}>
            {state.space === "local" ? "Local" : "World"}
          </button>
          <button type="button" className="ev-tog" aria-pressed={state.snapping} title="Snap 0.25 m, 15°, 0.1× (hold Ctrl to flip)" disabled={!on} onClick={on ? () => on.toggleSnapping() : undefined}>
            Snap
          </button>
          <button type="button" className="ev-tog" aria-pressed={settings.toggles.grid} title="Grid (G)" disabled={!on} onClick={on ? () => on.toggle("grid") : undefined}>
            Grid
          </button>
          <button type="button" className="ev-tog" title="Focus the selection (F)" disabled={!on} onClick={on ? () => on.focusSelection() : undefined}>
            Focus
          </button>
        </div>
        <div className={steps ? "ev-vp steps" : "ev-vp"} ref={viewportRef}>
          {viewport}
          <div className="ev-ov ev-ov-tl">
            <b>Perspective</b> · {mode.name}
            <br />
            {readings.width ? `${readings.width} × ${readings.height} · ${settings.scale.toFixed(2)}×` : "—"}
            {readings.accumulated > 0 && readings.accumulated < 64 && ` · ${readings.accumulated}/64`}
          </div>
          <div className="ev-ov ev-ov-tr">
            <span className={readings.frameMs !== null && readings.frameMs > 20 ? "ev-fps warn" : "ev-fps"}>{fps ? `${fps} fps` : "—"}</span>
            <br />
            {readings.gpuMs !== null ? `GPU ${readings.gpuMs.toFixed(2)} ms` : readings.frameMs !== null ? `${readings.frameMs.toFixed(1)} ms` : ""}
            {compile.status === "compiling" && (
              <>
                <br />
                <span className="ev-compiling">compiling shader…</span>
              </>
            )}
            {compile.status === "error" && (
              <>
                <br />
                <span className="ev-error">shader error · see console</span>
              </>
            )}
          </div>
          <div className="ev-legend" aria-hidden="true">
            <span>0</span>
            <i />
            <span>{settings.mode === 4 ? "3000" : settings.steps}</span>
            <span>{settings.mode === 4 ? "node evaluations" : "steps"}</span>
          </div>
          <div className="ev-ov ev-ov-br">drag orbit · shift-drag pan · right-drag + WASD fly · wheel dolly · ? help</div>
        </div>
        <div className="ev-transport" role="group" aria-label="Timeline">
          <button type="button" className="ev-play" aria-pressed={state.playing} disabled={!on} onClick={on ? () => on.togglePlay() : undefined} title="Play or pause (Space)">
            <i className="ev-led" aria-hidden="true" />
            {state.playing ? "Pause" : "Play"}
          </button>
          <span className="ev-time">
            {state.time.toFixed(2).padStart(5, "0")} / {state.duration.toFixed(0)} s
          </span>
          <input
            type="range"
            className="ev-scrub"
            min={0}
            max={state.duration}
            step={0.01}
            value={state.time}
            aria-label="Time"
            disabled={!on}
            readOnly={!on}
            onChange={on ? (e) => on.setTime(Number(e.target.value)) : undefined}
          />
          <span className="ev-pnote">animates expressions; edits stay as typed</span>
        </div>
      </section>

      <Splitter which="right" label="Resize the side panels" on={layout.rightOpen ? on : undefined} value={layout.right} />

      {/* ---- the right dock ---- */}
      <div className="ev-right">
        {layout.rightOpen ? (
          <>
            <Outliner state={state} on={on} />
            <Splitter which="split" label="Resize the outliner" on={on} value={layout.split * 100} />
            <section className="ev-panel ev-details toy-ui" aria-labelledby={`ev-r-${layout.rightTab}`}>
              <PanelTabs
                idPrefix="ev-r"
                tabs={[
                  { id: "details", label: "Details" },
                  { id: "render", label: "Render" },
                ]}
                active={layout.rightTab}
                onPick={on ? (t) => on.setLayout({ rightTab: t }) : undefined}
                meta={layout.rightTab === "details" ? (sel ? kindOf(sel.node.kind).label : "Scene") : "techniques"}
                collapse={{ open: true, label: "Hide the side panels", onToggle: on ? () => on.setLayout({ rightOpen: false }) : undefined }}
              />
              <div className="ev-tabpanel">
                {layout.rightTab === "details" ? <Details state={state} on={on} /> : <RenderPanel state={state} on={on} />}
              </div>
            </section>
          </>
        ) : (
          <button type="button" className="ev-reopen toy-ui" onClick={on ? () => on.setLayout({ rightOpen: true }) : undefined} disabled={!on} aria-label="Show the side panels">
            ◂
          </button>
        )}
      </div>

      <Splitter which="bottom" label="Resize the bottom panels" on={layout.bottomOpen ? on : undefined} value={layout.bottom} />

      {/* ---- the bottom dock ---- */}
      <section className="ev-panel ev-bottom toy-ui" aria-labelledby={`ev-b-${layout.bottomTab}`}>
        <PanelTabs
          idPrefix="ev-b"
          tabs={[
            { id: "console", label: "Console" },
            { id: "file", label: "Scene file" },
            { id: "history", label: "History" },
            { id: "profiler", label: "Profiler" },
          ]}
          active={layout.bottomTab}
          onPick={on ? (t) => on.setLayout({ bottomTab: t, bottomOpen: true }) : undefined}
          meta={
            layout.bottomTab === "console"
              ? `${state.log.length} entries`
              : layout.bottomTab === "history"
                ? `${state.history.index} of ${state.history.labels.length} edits`
                : layout.bottomTab === "file"
                  ? "edit live · JSON"
                  : readings.state
          }
          collapse={{
            open: layout.bottomOpen,
            label: layout.bottomOpen ? "Hide the bottom panels" : "Show the bottom panels",
            onToggle: on ? () => on.setLayout({ bottomOpen: !layout.bottomOpen }) : undefined,
          }}
        />
        {layout.bottomOpen && (
          <div className="ev-tabpanel">
            {layout.bottomTab === "console" && <ConsolePanel state={state} on={on} />}
            {layout.bottomTab === "file" && <SceneFilePanel state={state} on={on} />}
            {layout.bottomTab === "history" && <HistoryPanel state={state} on={on} />}
            {layout.bottomTab === "profiler" && <ProfilerPanel state={state} on={on} graphRef={graphRef} />}
          </div>
        )}
      </section>

      {/* ---- the status bar ---- */}
      <footer className="ev-statusbar toy-ui" aria-label="Status">
        <span className={`ev-st ${compile.status}`}>
          <i aria-hidden="true" />
          {compile.status === "waiting" ? "Waiting" : compile.status === "compiling" ? "Compiling" : compile.status === "error" ? "Shader error" : "Ready"}
          {compile.ms !== null && compile.status === "ready" ? ` · ${compile.ms.toFixed(0)} ms` : ""}
        </span>
        <span>{sel ? `${sel.node.name} · ${kindOf(sel.node.kind).label}` : "Scene selected"}</span>
        <span className="hide-s">{state.gizmo === "translate" ? "Move" : state.gizmo === "rotate" ? "Rotate" : "Scale"} · {state.space}{state.snapping ? " · snap" : ""}</span>
        <span className="hide-s">{fps ? `${fps} fps` : "— fps"}{readings.gpuMs !== null ? ` · GPU ${readings.gpuMs.toFixed(1)} ms` : ""}</span>
        <span className="hide-s">{readings.accumulated >= 64 ? "converged" : readings.accumulated ? `${readings.accumulated}/64 samples` : "—"}</span>
        <span className="r">{state.saved === "off" ? "not saved" : state.saved === "saved" ? "autosaved" : "saving…"}</span>
      </footer>

      {on && state.overlay === "palette" && <Palette state={state} on={on} />}
      {on && state.overlay === "help" && <Help on={on} />}
    </div>
  );
}

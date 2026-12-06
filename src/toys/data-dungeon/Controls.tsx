// The toy's lettered controls: levels, plugins, the renderer's techniques and
// its resolution beside the world; the brushes beside the plan. Rendered by
// the face as a placeholder (same boxes, hidden) and by the live part.
//
// No hooks here: the face is a server component, the live part a client one.

import { Fragment } from "react";
import type { Brush } from "./editor";
import type { LegendEntry } from "./runtime/level";
import type { Options } from "./runtime/render";

export type LevelInfo = { id: string; name: string };
export type PluginInfo = { id: string; name: string; lines: number; sound?: boolean };

export type UiState = {
  level: string;
  plugins: Record<string, boolean>;
  options: Options;
  pixels: number;
  brush: Brush;
};

export type Action =
  | { level: string }
  | { reset: true }
  | { plugin: string }
  | { option: keyof Options }
  | { pixels: number }
  | { brush: Brush }
  | { use: true };

export const PIXELS = [320, 480, 640];

export const TECHNIQUES: { key: keyof Options; label: string }[] = [
  { key: "textures", label: "Textures" },
  { key: "floors", label: "Floor casting" },
  { key: "shading", label: "Distance shading" },
  { key: "sprites", label: "Sprites" },
  { key: "fisheyeFix", label: "Fisheye fix" },
];

export const THING_BRUSHES = ["gem", "key", "lamp", "pillar", "urn"];

type Props = {
  state: UiState;
  levels: LevelInfo[];
  plugins: PluginInfo[];
  on?: (action: Action) => void;
};

function makeButton(on: Props["on"]) {
  // eslint-disable-next-line react/display-name -- a render helper, not a component
  return (label: React.ReactNode, action: Action, pressed?: boolean, aria?: string) => (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={aria}
      onClick={on ? () => on(action) : undefined}
      disabled={!on}
    >
      {label}
    </button>
  );
}

export function WorldControls({ state, levels, plugins, on }: Props) {
  const button = makeButton(on);
  return (
    <dl className="mono">
      <dt>
        <b>a</b>Levels
      </dt>
      <dd>
        {levels.map((l) => (
          <Fragment key={l.id}>{button(l.name, { level: l.id }, state.level === l.id)}</Fragment>
        ))}
        {button("Reset", { reset: true }, undefined, "Reload the level's original data")}
      </dd>
      <dt>
        <b>b</b>Plugins
      </dt>
      <dd>
        {plugins.map((p) => (
          <Fragment key={p.id}>
            {button(
              <>
                {p.name}
                {p.sound ? " (sound)" : ""} <span className="dd-n" style={{ marginLeft: 2, fontSize: 10 }}>
                  {p.lines}
                </span>
              </>,
              { plugin: p.id },
              !!state.plugins[p.id],
              `${p.name}${p.sound ? ", with sound" : ""}: ${p.lines} lines`,
            )}
          </Fragment>
        ))}
      </dd>
      <dt>
        <b>c</b>Renderer
      </dt>
      <dd>
        {TECHNIQUES.map((t) => (
          <Fragment key={t.key}>{button(t.label, { option: t.key }, state.options[t.key])}</Fragment>
        ))}
      </dd>
      <dt>
        <b>d</b>Pixels
      </dt>
      <dd>
        {PIXELS.map((p) => (
          <Fragment key={p}>{button(`${p} wide`, { pixels: p }, state.pixels === p)}</Fragment>
        ))}
        {button("Use", { use: true }, undefined, "Use: open the door ahead")}
      </dd>
    </dl>
  );
}

const describe = (e: LegendEntry) =>
  e.kind === "wall" ? `${e.wall} wall` : e.kind === "door" ? `${e.locked ? "locked " : ""}${e.door} door` : `${e.floor}, light ${e.light}`;

export function Brushes({ state, legend, on }: { state: UiState; legend: [string, LegendEntry][]; on?: Props["on"] }) {
  const button = makeButton(on);
  const b = state.brush;
  return (
    <dl className="mono">
      <dt>
        <b>e</b>Cells
      </dt>
      <dd>
        {legend.map(([c, e]) => (
          <Fragment key={c}>
            {button(
              <>
                <span className="dd-char" style={{ fontWeight: 600 }}>
                  {c}
                </span> {describe(e)}
              </>,
              { brush: { kind: "cell", char: c } },
              b.kind === "cell" && b.char === c,
              `Paint "${c}": ${describe(e)}`,
            )}
          </Fragment>
        ))}
      </dd>
      <dt>
        <b>f</b>Things
      </dt>
      <dd>
        {THING_BRUSHES.map((t) => (
          <Fragment key={t}>{button(t, { brush: { kind: "thing", type: t } }, b.kind === "thing" && b.type === t, `Place or remove a ${t}`)}</Fragment>
        ))}
      </dd>
    </dl>
  );
}

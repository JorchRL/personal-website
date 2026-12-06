// The toy's desk as the sheet prints it: the world on one side (its view,
// its keys, its controls), the level's data on the other (the text, the plan
// drawn from it, the brushes). The face renders it with a still, a read-only
// copy of the text and the plan as SVG; the live part with its canvases, the
// editor and live controls. Both have the same boxes, so nothing moves when
// the live part mounts.
//
// No hooks here: the face is a server component, the live part a client one.
//
// The desk's layout is in inline styles (st, below), and what needs a media
// query (the two columns, a phone's sizes) in face.css: the face prints before
// the toy's own stylesheet loads (data-dungeon.css, with the live part), so the
// face and the live part share one box with JavaScript off and on.
// data-dungeon.css holds only the live part's own pieces and what moves
// nothing.

import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from "react";
import type { Level } from "./runtime/level";

const code: CSSProperties = {
  fontFamily: "var(--mono)",
  fontSize: "var(--dd-fs)",
  lineHeight: "var(--dd-lh)",
  fontFeatureSettings: '"zero" 1',
  tabSize: 2,
};

const file: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "baseline",
  gap: 12,
  minHeight: 34,
  padding: "8px 0 6px",
  borderTop: "2px solid var(--rule)",
};

const kbd: CSSProperties = {
  display: "inline-block",
  minWidth: "1.6em",
  padding: "0 4px",
  border: "1px solid var(--hair)",
  borderBottomColor: "var(--ink-3)",
  fontFamily: "var(--mono)",
  fontSize: 10.5,
  lineHeight: 1.5,
  textAlign: "center",
  color: "var(--ink)",
};

/** The desk's inline styles (see the head of this file). */
export const st = {
  view: { "--aspect": "16 / 10", "--aspect-narrow": "4 / 3", background: "#07090c" } as CSSProperties,
  keys: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px var(--dd-kg)",
    margin: "12px 0 0",
    color: "var(--ink-2)",
  },
  controls: { gridColumn: "auto", marginTop: 14 },
  cap: { marginTop: 22 },
  file,
  fileLabel: { whiteSpace: "nowrap" },
  status: { minWidth: 0, textAlign: "right", fontSize: 11, color: "var(--ink-2)" },
  editor: {
    position: "relative",
    height: "var(--dd-eh)",
    overflow: "hidden",
    background: "var(--paper-2)",
    borderBottom: "1px solid var(--rule)",
    "--ink-3": "#5b6169",
  } as CSSProperties,
  code: { ...code, margin: 0, height: "100%", overflow: "auto", padding: "8px 10px 8px 0", whiteSpace: "pre", color: "var(--ink)" },
  ln: {
    display: "inline-block",
    width: 34,
    marginRight: 10,
    paddingRight: 8,
    textAlign: "right",
    color: "var(--ink-3)",
    borderRight: "1px solid var(--hair)",
    userSelect: "none",
  },
  detail: { height: 52, overflow: "auto", padding: "6px 0 0", fontSize: 11, color: "var(--ink-2)" },
  planHead: { ...file, marginTop: 6 },
  planNote: { fontSize: 10.5, color: "var(--ink-3)", textAlign: "right" },
  plan: { position: "relative", background: "var(--paper)", borderBottom: "1px solid var(--rule)" },
  planSvg: { position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" },
} satisfies Record<string, CSSProperties>;

function K({ children }: { children: ReactNode }) {
  return <kbd style={kbd}>{children}</kbd>;
}

type Props = {
  no: string;
  readout: ReactNode;
  view: ReactNode;
  viewProps?: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> };
  controls: ReactNode;
  file: string;
  /** One short line beside the file's name: valid, or the error's line. */
  status: ReactNode;
  /** Under the editor, in a box of fixed height: the error in full, or how to edit. */
  detail: ReactNode;
  editor: ReactNode;
  plan: ReactNode;
  /** The plan's shape: the level's width and height in cells. */
  planSize: [number, number];
  brushes: ReactNode;
  /** The face: reserve the controls' boxes, show nothing in them. */
  placeholder?: boolean;
};

export function Workspace({ no, readout, view, viewProps, controls, file, status, detail, editor, plan, planSize, brushes, placeholder }: Props) {
  const hidden = placeholder ? { "data-placeholder": "", "aria-hidden": true, inert: true } : {};
  return (
    <figure className="plate dd" aria-label="Data dungeon: the running world beside the level's data" aria-describedby="dd-cap">
      <div className="plate-head grid untitled">
        <span className="fig">{no}</span>
        <span className="readout mono toy-ui" aria-live="off">
          {readout}
        </span>
      </div>
      <div className="dd-desk">
        <div className="dd-world">
          <div
            {...viewProps}
            className={`frame toy-sheet dd-view ${viewProps?.className ?? ""}`.trim()}
            style={st.view}
          >
            {view}
          </div>
          <p className="dd-keys mono" style={st.keys}>
            <span>
              <K>W</K> <K>A</K> <K>S</K> <K>D</K> walk
            </span>
            <span>
              <K>←</K> <K>→</K> or drag to turn
            </span>
            <span>
              <K>Space</K> or tap: use
            </span>
            <span>
              <K>Shift</K> run
            </span>
          </p>
          <div className="controls dd-controls toy-ui" style={st.controls} {...hidden}>
            {controls}
          </div>
          <div className="cap dd-cap" id="dd-cap" style={st.cap}>
            <p>
              <b>{no} — A level is data.</b> The runtime knows no level: it reads the level&rsquo;s text, checks it
              against its schema and runs it. Edit the text or paint on the plan and the world changes on the next
              frame, with you still standing where you were; a mistake is shown at its line while the last valid level
              keeps running. The levels load other data files; the plugins switch on and off features that live outside
              the runtime.
            </p>
          </div>
        </div>
        <div className="dd-data">
          <div className="dd-file" style={st.file}>
            <span className="label" style={st.fileLabel}>
              {file}
            </span>
            <span className="dd-status mono toy-ui" style={st.status}>
              {status}
            </span>
          </div>
          <div className="dd-editor toy-sheet" style={st.editor}>
            {editor}
          </div>
          <div className="dd-detail mono toy-ui" style={st.detail} aria-live="polite">
            {detail}
          </div>
          <div className="dd-file dd-plan-head" style={st.planHead}>
            <span className="label" style={st.fileLabel}>
              Plan
            </span>
            <span className="mono dd-plan-note" style={st.planNote}>
              drawn from the text; a click paints with the brush
            </span>
          </div>
          <div className="dd-plan toy-sheet" style={{ ...st.plan, aspectRatio: `${planSize[0]} / ${planSize[1]}` }}>
            {plan}
          </div>
          <div className="controls dd-brushes toy-ui" style={st.controls} {...hidden}>
            {brushes}
          </div>
        </div>
      </div>
    </figure>
  );
}

/** The level's text with line numbers: the face's read-only copy of the editor. */
export function StaticText({ text }: { text: string }) {
  const lines = text.replace(/\n$/, "").split("\n");
  return (
    <pre className="dd-code" style={st.code} aria-label="The level's data">
      {lines.map((line, i) => (
        <span key={i} className="dd-line">
          <span className="dd-ln" style={st.ln} aria-hidden="true">
            {i + 1}
          </span>
          {line + "\n"}
        </span>
      ))}
    </pre>
  );
}

const S = 10;

// The plan's marks, coloured inline (no stylesheet reaches the face): walls
// and open doors in ink, locked doors, gems, keys, lamps and the start in the
// accent, other things in ink-3, each cell's character in small mono.
const INK = { fill: "var(--ink)" };
const ACCENT = { fill: "var(--accent)" };
const THING = { fill: "var(--ink-3)" };
const CHAR = { fontFamily: "var(--mono)", fontSize: "6.2px", textAnchor: "middle", fill: "#9aa0a7" } as CSSProperties;
const WALL_CHAR = { ...CHAR, fill: "#5b6169" };

/** The plan as SVG, for the face: the same drawing the live part makes on its canvas. */
export function PlanSvg({ level, text }: { level: Level; text: string }) {
  const rows = level.source.rows.map((start) => text.slice(start, start + level.w));
  const cells: ReactNode[] = [];
  const marks: ReactNode[] = [];
  const chars: ReactNode[] = [];
  for (let y = 0; y < level.h; y++) {
    for (let x = 0; x < level.w; x++) {
      const i = y * level.w + x;
      const k = level.kind[i];
      const key = `${x},${y}`;
      if (k === 1) cells.push(<rect key={key} x={x * S} y={y * S} width={S} height={S} style={INK} />);
      else {
        const shade = (1 - level.light[i]) * 0.22;
        if (shade > 0.005)
          cells.push(<rect key={key} x={x * S} y={y * S} width={S} height={S} fill={`rgba(11,12,14,${shade.toFixed(3)})`} />);
        if (k === 2) {
          const across = level.axis[i] === 1;
          marks.push(
            <rect
              key={`${key}d`}
              x={across ? x * S : x * S + S * 0.38}
              y={across ? y * S + S * 0.38 : y * S}
              width={across ? S : S * 0.24}
              height={across ? S * 0.24 : S}
              style={level.locked[i] ? ACCENT : INK}
            />,
          );
        }
      }
      chars.push(
        <text key={`${key}t`} x={x * S + S / 2} y={y * S + S * 0.7} style={k === 1 ? WALL_CHAR : CHAR}>
          {rows[y][x]}
        </text>,
      );
    }
  }
  const lit = (type: string) => type === "gem" || type === "key" || type === "lamp";
  return (
    <svg className="dd-plan-svg" style={st.planSvg} viewBox={`0 0 ${level.w * S} ${level.h * S}`} aria-hidden="true">
      {cells}
      {marks}
      {chars}
      {level.things.map((t, i) => (
        <circle key={`t${i}`} cx={t.x * S} cy={t.y * S} r={lit(t.type) ? 1.8 : 2.4} style={lit(t.type) ? ACCENT : THING} />
      ))}
      <path
        d="M 4 0 L -3 -3 L -3 3 Z"
        style={ACCENT}
        transform={`translate(${level.start.x * S} ${level.start.y * S}) rotate(${(level.start.angle * 180) / Math.PI}) scale(1.1)`}
      />
    </svg>
  );
}

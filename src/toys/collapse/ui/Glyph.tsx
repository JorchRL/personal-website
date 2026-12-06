// A tile as its drawing: the 3 × 3 letters as coloured squares, the same data
// the sockets are read from. Used in the palette, the inspector and the
// sockets diagram. No hooks: the face renders it on the server.

import type { Theme } from "../core/rules";

type Props = {
  grid: readonly string[];
  theme: Theme;
  size?: number;
  /** Writes the four sockets around the glyph. */
  sockets?: readonly string[];
  title?: string;
};

export function Glyph({ grid, theme, size = 24, sockets, title }: Props) {
  const pad = sockets ? 14 : 0;
  const full = size + pad * 2;
  const cell = size / 3;
  return (
    <svg
      className="co-glyph"
      width={full}
      height={full}
      viewBox={`0 0 ${full} ${full}`}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {grid.map((row, j) =>
        row.split("").map((ch, i) => (
          <rect
            key={`${i}${j}`}
            x={pad + i * cell}
            y={pad + j * cell}
            width={cell + 0.25}
            height={cell + 0.25}
            fill={theme.colors[ch] ?? "#999"}
          />
        )),
      )}
      <rect x={pad + 0.5} y={pad + 0.5} width={size - 1} height={size - 1} fill="none" stroke="var(--ink)" strokeOpacity="0.35" />
      {sockets && (
        <g className="co-sockets" fontSize="9.5">
          <text x={full / 2} y={10} textAnchor="middle">
            {sockets[0]}
          </text>
          <text x={full - 10} y={full / 2} textAnchor="middle" transform={`rotate(90 ${full - 10} ${full / 2})`}>
            {sockets[1]}
          </text>
          <text x={full / 2} y={full - 3} textAnchor="middle" transform={`rotate(180 ${full / 2} ${full - 6.5})`}>
            {sockets[2]}
          </text>
          <text x={10} y={full / 2} textAnchor="middle" transform={`rotate(-90 10 ${full / 2})`}>
            {sockets[3]}
          </text>
        </g>
      )}
    </svg>
  );
}

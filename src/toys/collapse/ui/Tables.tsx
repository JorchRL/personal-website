// The tile set's adjacency, drawn: what may sit on each side of one tile, and
// the table for one side over every pair of prototypes (how many of their
// turns fit). Read straight from the rules the solver uses. No hooks.

import { has } from "../core/bitset";
import type { Rules } from "../core/rules";
import { SIDES } from "../core/tiles";
import { Glyph } from "./Glyph";

const SIDE_NAMES = ["north", "east", "south", "west"];

export function Fits({ rules, proto }: { rules: Rules; proto: number }) {
  const theme = rules.theme;
  const base = rules.variants.find((v) => v.proto === proto)!;
  const { n, words: w, compat } = rules;
  return (
    <div className="co-fits">
      {SIDES.map((s, d) => {
        const fits = rules.variants.filter((v) => has(compat, (d * n + base.index) * w, v.index));
        return (
          <div key={s} className="co-fit-row">
            <span className="mono co-fit-side" title={`To the ${SIDE_NAMES[d]}: socket ${base.sockets[d]}`}>
              {s} <code>{base.sockets[d]}</code>
            </span>
            <span className="co-fit-list">
              {fits.slice(0, 40).map((v) => (
                <Glyph key={v.index} grid={v.grid} theme={theme} size={18} title={theme.protos[v.proto].name} />
              ))}
              {fits.length > 40 && <span className="mono">+{fits.length - 40}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Matrix({ rules, side }: { rules: Rules; side: number }) {
  const theme = rules.theme;
  const { n, words: w, compat } = rules;
  const P = theme.protos.length;
  const byProto = theme.protos.map((_, i) => rules.variants.filter((v) => v.proto === i));
  const cell = 12;
  const head = 16;
  const size = head + P * cell;
  return (
    <figure className="co-matrix">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Adjacency on the ${SIDE_NAMES[side]} side`}>
        {theme.protos.map((p, i) => (
          <g key={p.id}>
            <g transform={`translate(0 ${head + i * cell}) scale(${(cell - 1) / 24})`}>
              <Glyph grid={p.grid} theme={theme} size={24} />
            </g>
            <g transform={`translate(${head + i * cell} 0) scale(${(cell - 1) / 24})`}>
              <Glyph grid={p.grid} theme={theme} size={24} />
            </g>
          </g>
        ))}
        {byProto.map((as, i) =>
          byProto.map((bs, j) => {
            let fit = 0;
            for (const a of as) for (const b of bs) if (has(compat, (side * n + a.index) * w, b.index)) fit++;
            const f = fit / (as.length * bs.length);
            return f > 0 ? (
              <rect
                key={`${i}-${j}`}
                x={head + j * cell + 0.5}
                y={head + i * cell + 0.5}
                width={cell - 1}
                height={cell - 1}
                fill="var(--ink)"
                fillOpacity={0.18 + 0.82 * f}
              >
                <title>{`${theme.protos[i].name} with ${theme.protos[j].name} to its ${SIDE_NAMES[side]}: ${fit} of ${as.length * bs.length} turn pairs fit`}</title>
              </rect>
            ) : null;
          }),
        )}
      </svg>
      <figcaption className="co-hint">
        Row: a tile. Column: a tile to its {SIDE_NAMES[side]}. Darker: more of their turns fit. The {SIDES[(side + 2) % 4]} table is
        this one flipped over its diagonal; a test checks it, and that every entry matches the drawings.
      </figcaption>
    </figure>
  );
}

"use client";

// Find a star or a constellation: a combobox (type, arrows to move through the
// hits, Enter to fly to one, Escape to clear).

import { useId, useMemo, useState } from "react";
import type { Catalogue } from "../sky/catalogue";
import { searchSky, type Hit } from "../sky/search";

type Props = { cat: Catalogue; onPick: (hit: Hit) => void; disabled?: boolean };

export function Search({ cat, onPick, disabled }: Props) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const hits = useMemo(() => searchSky(cat, query), [cat, query]);
  const show = open && query.trim().length > 0;

  const choose = (hit: Hit | undefined) => {
    if (!hit) return;
    onPick(hit);
    setQuery(hit.label);
    setOpen(false);
  };

  return (
    <div className="cx-search">
      <label htmlFor={`${id}-q`} className="cx-label-text">
        Find a star or constellation
      </label>
      <input
        id={`${id}-q`}
        type="search"
        role="combobox"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={show && hits[active] ? `${id}-h${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="Betelgeuse, α Cen, Orion, Great Bear…"
        value={query}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, hits.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            choose(hits[active]);
          } else if (e.key === "Escape") {
            setQuery("");
            setOpen(false);
          }
        }}
      />
      <ul id={`${id}-list`} role="listbox" className="cx-hits" hidden={!show}>
        {show && hits.length === 0 && <li className="cx-none">Nothing by that name in this catalogue.</li>}
        {show &&
          hits.map((h, k) => (
            <li
              key={`${h.kind}${h.index}`}
              id={`${id}-h${k}`}
              role="option"
              aria-selected={k === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(h);
              }}
              onMouseEnter={() => setActive(k)}
            >
              <span className="cx-hit-name">{h.label}</span>
              <span className="cx-hit-detail">{h.kind === "constellation" ? `Constellation · ${h.detail}` : h.detail}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}

"use client";

// The essay's contents, following the reader: a list beside the text on a wide
// window, a line pinned over it on a narrower one that opens into the list.
// The whole list is in the HTML; without JavaScript it stands above the text.

import { useEffect, useRef, useState } from "react";
import type { Part } from "./headings";

/** The last heading the reader has passed: above this share of the window's height. */
const READING_LINE = 0.5;

export default function Contents({ parts }: { parts: Part[] }) {
  const nav = useRef<HTMLElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const ids = parts.flatMap((p) => [p.id, ...p.under.map((u) => u.id)]);
    let asked = 0;
    const look = () => {
      asked = 0;
      let last: string | null = null;
      for (const id of ids) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top === undefined || top > window.innerHeight * READING_LINE) break;
        last = id;
      }
      setAt(last);
      setReady(true);
    };
    const ask = () => {
      asked ||= requestAnimationFrame(look);
    };
    ask();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(asked);
      removeEventListener("scroll", ask);
      removeEventListener("resize", ask);
    };
  }, [parts]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !nav.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener("pointerdown", away);
    addEventListener("keydown", away);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", away);
    };
  }, [open]);

  const n = parts.findIndex((p) => p.id === at || p.under.some((u) => u.id === at));
  const part = parts[n];
  const under = part?.under.find((u) => u.id === at);
  const mark = (id: string) => (id === at ? ("location" as const) : undefined);

  return (
    <nav
      ref={nav}
      className="essay-contents"
      aria-label="Contents"
      data-ready={ready || undefined}
      data-open={open || undefined}
    >
      <button type="button" className="essay-contents-now" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="mono">{part ? `${n + 1}/${parts.length}` : "Contents"}</span>
        {part && <b>{part.text}</b>}
        {under && <span className="essay-contents-under">{under.text}</span>}
      </button>
      <ol>
        {parts.map((p) => (
          <li key={p.id} data-here={p === part || undefined}>
            <a href={`#${p.id}`} aria-current={mark(p.id)} onClick={() => setOpen(false)}>
              {p.text}
            </a>
            {p.under.length > 0 && (
              <ol>
                {p.under.map((u) => (
                  <li key={u.id}>
                    <a href={`#${u.id}`} aria-current={mark(u.id)} onClick={() => setOpen(false)}>
                      {u.text}
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

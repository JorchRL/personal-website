"use client";

// Leave a note on anything on the page, for an agent to act on (dev server
// only, DevNotes.tsx). With "Leave a note" on, a click picks what the note is
// about instead of using it: text, a picture, a button, a toy. Selected words
// go with the note. Notes are numbered on the page; an answered one shows what
// was done, until it is cleared.

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { announce, onMode } from "./mode";
import { find, placeOf, targetAt } from "./note-target";
import type { Change, Note, Target } from "./notes-file";
import "./edit.css";

const KEY = "leave-notes";
const OURS = ".edit-bar, .note-ui, nextjs-portal";
const PRESSES = ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "dblclick"] as const;

/** The note being written: a new one, or one already left. */
type Open = { target: Target; note?: Note };

export function Notes() {
  const pathname = usePathname();
  const [on, setOn] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState("");
  const [, moved] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    const response = await fetch("/dev/notes").catch(() => null);
    if (response?.ok) setNotes((await response.json()).notes);
  }, []);
  const send = useCallback(async (change: Change): Promise<boolean> => {
    const result = await fetch("/dev/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    })
      .then((response) => response.json())
      .catch((e: Error) => ({ error: e.message }));
    setError(result.error ?? "");
    if (result.notes) setNotes(result.notes);
    return !result.error;
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- the server's HTML can't know it
  useEffect(() => setOn(sessionStorage.getItem(KEY) === "1"), []);
  // Answers written while the page is open show up by themselves.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set once the answer arrives
    void load();
    window.addEventListener("focus", load);
    const timer = on ? setInterval(load, 4000) : undefined;
    return () => {
      window.removeEventListener("focus", load);
      clearInterval(timer);
    };
  }, [load, on]);

  /** Keeps what is written in the open box. False when it could not be saved: the box stays, with the reason. */
  const keep = useCallback(async (): Promise<boolean> => {
    const text = area.current?.value.trim() ?? "";
    if (open && text && text !== open.note?.note) {
      const saved = await send(
        open.note
          ? { op: "edit", id: open.note.id, note: text }
          : {
              op: "add",
              page: location.pathname + location.search,
              viewport: `${innerWidth}x${innerHeight}`,
              target: open.target,
              note: text,
            },
      );
      if (!saved) return false;
    }
    setOpen(null);
    return true;
  }, [open, send]);

  const turn = useCallback((to: boolean) => {
    sessionStorage.setItem(KEY, to ? "1" : "0");
    setOn(to);
    setError("");
    if (to) announce("notes");
  }, []);
  useEffect(
    () =>
      onMode((mode) => {
        if (mode === "text") void keep().then((kept) => kept && turn(false));
      }),
    [keep, turn],
  );

  // While on, a press goes to the note, never to the page: not to a link, nor to a toy's water.
  useEffect(() => {
    if (!on) return;
    document.documentElement.dataset.noting = "";
    const ours = (event: Event) => event.target instanceof Element && event.target.closest(OURS) !== null;
    const hold = (event: Event) => {
      if (ours(event)) return;
      event.stopPropagation();
      // A menu opens on the press itself. Elsewhere the press may start a selection.
      // (A touch held back here would never become a click.)
      const opens = (event.target as Element).closest("select, button, input, canvas, img, a");
      if (opens && !event.type.startsWith("touch")) event.preventDefault();
    };
    const click = (event: MouseEvent) => {
      if (ours(event) || !(event.target instanceof Element)) return;
      event.preventDefault();
      event.stopPropagation();
      const target = targetAt(event.target, event.clientX, event.clientY);
      void keep().then((kept) => kept && setOpen({ target }));
    };
    const redraw = () => moved((n) => n + 1);
    const size = new ResizeObserver(redraw);
    size.observe(document.body);
    for (const type of PRESSES) window.addEventListener(type, hold, { capture: true, passive: false });
    window.addEventListener("click", click, true);
    window.addEventListener("scroll", redraw, { capture: true, passive: true });
    window.addEventListener("resize", redraw);
    return () => {
      delete document.documentElement.dataset.noting;
      size.disconnect();
      for (const type of PRESSES) window.removeEventListener(type, hold, true);
      window.removeEventListener("click", click, true);
      window.removeEventListener("scroll", redraw, true);
      window.removeEventListener("resize", redraw);
    };
  }, [on, keep]);

  // The box takes the keyboard, and keeps it from the page: Space in a note must not run a toy.
  useEffect(() => {
    const field = area.current;
    if (!open || !field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
    const key = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") setOpen(null);
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void keep();
    };
    field.addEventListener("keydown", key);
    return () => field.removeEventListener("keydown", key);
  }, [open, keep]);

  const here = (note: Note) => note.page.split("?")[0] === pathname;
  const waiting = notes.filter((note) => note.status === "open").length;
  const answered = notes.length - waiting;
  const spot = on && open ? (placeOf(open.target) ?? { left: 16, top: 80 }) : null;
  const show = (note: Note) => {
    find(note.target)?.scrollIntoView({ block: "center" });
    void keep().then((kept) => kept && setOpen({ target: note.target, note }));
  };

  return (
    <>
      {on &&
        notes.map((note, i) => {
          const place = here(note) ? placeOf(note.target) : null;
          return (
            place && (
              <button
                key={note.id}
                type="button"
                className="note-ui note-pin"
                data-status={note.status}
                style={place}
                aria-label={`Note ${i + 1}: ${note.note}`}
                onClick={() => show(note)}
              >
                {i + 1}
              </button>
            )
          );
        })}
      {spot && open && (
        <div
          key={open.note?.id ?? open.target.selector + open.target.x + open.target.y}
          className="note-ui note-box"
          style={{
            left: Math.max(8, Math.min(spot.left + 14, innerWidth - 336)),
            top: Math.max(8, Math.min(spot.top + 14, innerHeight - 260)),
          }}
        >
          <p className="note-about">{open.target.quote || open.target.text || open.target.selector.split(" > ").at(-1)}</p>
          {open.note?.reply && <p className="note-reply">{open.note.reply}</p>}
          <textarea ref={area} rows={4} aria-label="Note" placeholder="What should change here?" defaultValue={open.note?.note} />
          <p>{error ? `Not saved. ${error}` : "⌘↵ or click away to keep · Esc to cancel"}</p>
          <div>
            {open.note && (
              <button
                type="button"
                onClick={() => {
                  const { id } = open.note!;
                  void send({ op: "remove", id }).then((gone) => gone && setOpen(null));
                }}
              >
                {open.note.status === "done" ? "Clear" : "Delete"}
              </button>
            )}
            <button type="button" onClick={() => void keep()}>
              Keep
            </button>
          </div>
        </div>
      )}
      {on && notes.length > 0 && (
        <ol className="note-ui note-list" aria-label="Notes">
          {notes.map((note) => (
            <li key={note.id} data-status={note.status}>
              {here(note) ? (
                <button type="button" onClick={() => show(note)}>
                  {note.note}
                </button>
              ) : (
                <a href={note.page}>
                  {note.note} <small>{note.page}</small>
                </a>
              )}
              {note.reply && <p className="note-reply">{note.reply}</p>}
            </li>
          ))}
        </ol>
      )}
      <div className="edit-bar">
        {on && <span role="status">Click anything, or select words first</span>}
        <span id="edit-text-slot" />
        <button
          type="button"
          aria-pressed={on}
          onClick={() => (on ? void keep().then((kept) => kept && turn(false)) : turn(true))}
        >
          {on ? "Done" : "Leave a note"}
          {!on && waiting + answered > 0 && ` · ${waiting} open${answered ? `, ${answered} answered` : ""}`}
        </button>
      </div>
    </>
  );
}

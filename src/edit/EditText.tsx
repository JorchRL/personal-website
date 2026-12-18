"use client";

// Edit a post where you read it (dev server only, Editable.tsx). With "Edit
// text" on, a click on a paragraph, a heading, a list item or a table swaps it
// for its Markdown source, in place. Leaving it, or ⌘↵, saves it to the file;
// Esc drops the change. The page is then drawn again from the file.
//
// The box is plain DOM beside the hidden block, not React's: the page's text
// is server-rendered, and the block comes back as it was once redrawn.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { announce, onMode } from "./mode";
import "./edit.css";

const KEY = "edit-text";
const blocks = () => [...document.querySelectorAll<HTMLElement>(".markdown [data-lines]")];

type Open = { block: HTMLElement; box: HTMLElement; save: () => Promise<boolean> };

export function EditText({ file, version }: { file: string; version: string }) {
  const router = useRouter();
  const [on, setOn] = useState(false);
  const [note, setNote] = useState("");
  const [undos, setUndos] = useState(0);
  const [pending, startTransition] = useTransition();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const open = useRef<Open | null>(null);
  const current = useRef(version);
  const redrawn = useRef<(() => void)[]>([]);

  useEffect(() => {
    current.current = version;
  }, [version]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the server's HTML can't know them
    setOn(sessionStorage.getItem(KEY) === "1");
    setSlot(document.getElementById("edit-text-slot")); // in the notes' bar, on every page
  }, []);

  /** Draws the page again from the file; resolves once it shows. */
  const redraw = useCallback(
    () =>
      new Promise<void>((resolve) => {
        redrawn.current.push(resolve);
        startTransition(() => router.refresh());
      }),
    [router],
  );
  useEffect(() => {
    if (!pending) for (const done of redrawn.current.splice(0)) done();
  }, [pending]);

  /** A block's Markdown source, from the file. */
  const read = useCallback(
    async (block: HTMLElement): Promise<{ from: number; to: number; text?: string; error?: string }> => {
      const [from, to] = block.dataset.lines!.split("-").map(Number);
      const query = new URLSearchParams({ file, version: current.current, from: `${from}`, to: `${to}` });
      return { from, to, ...(await (await fetch(`/dev/text?${query}`)).json()) };
    },
    [file],
  );

  const post = useCallback(
    async (body: object): Promise<{ error?: string; undo?: number }> => {
      const response = await fetch("/dev/text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file, version: current.current, ...body }),
      });
      return response.json();
    },
    [file],
  );

  const edit = useCallback(
    async (clicked: HTMLElement) => {
      let block = clicked;
      let source = await read(block);
      if (source.error) {
        // The file changed since the page was drawn (an undo, another editor):
        // draw it again and take the block at the same place.
        const index = blocks().indexOf(block);
        await redraw();
        block = blocks()[index];
        if (!block) return;
        source = await read(block);
      }
      const { from, to, text, error } = source;
      if (error || text === undefined) return setNote(error ?? "Could not read the file");
      setNote("");
      const box = document.createElement("div");
      box.className = "edit-box";
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("aria-label", "Markdown source");
      area.spellcheck = true;
      const look = getComputedStyle(block);
      area.style.font = look.font;
      area.style.letterSpacing = look.letterSpacing;
      const hint = document.createElement("p");
      hint.textContent = "⌘↵ or click away to save · Esc to cancel";
      box.append(area, hint);
      box.style.margin = look.margin;
      const fit = () => {
        area.style.height = "0";
        area.style.height = `${area.scrollHeight + 2}px`;
      };
      let closed = false;
      const close = () => {
        // First: removing the box blurs it, and a blur saves.
        if (closed) return;
        closed = true;
        box.remove();
        block.style.display = "";
        if (open.current?.box === box) open.current = null;
      };
      let saving: Promise<boolean> | null = null;
      const save = (): Promise<boolean> =>
        (saving ??= (async () => {
          if (area.value === text) {
            close();
            return true;
          }
          hint.textContent = "Saving…";
          const result = await post({ from, to, text: area.value }).catch((e: Error) => ({ error: e.message, undo: undefined }));
          if (result.error) {
            // Left open, with the reason: nothing typed is lost.
            hint.textContent = `Not saved. ${result.error}`;
            hint.dataset.error = "";
            saving = null;
            return false;
          }
          setUndos(result.undo ?? 0);
          setNote("Saved");
          await redraw();
          close();
          return true;
        })());
      area.addEventListener("input", fit);
      area.addEventListener("keydown", (event) => {
        event.stopPropagation(); // the page's own keys stay out of it
        if (event.key === "Escape") close();
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void save();
        }
      });
      area.addEventListener("blur", () => {
        if (!closed && document.hasFocus()) void save();
      });
      block.after(box);
      block.style.display = "none";
      open.current = { block, box, save };
      fit();
      area.focus({ preventScroll: true });
    },
    [read, post, redraw],
  );

  useEffect(() => {
    if (!on) return;
    document.documentElement.dataset.editing = "";
    const onClick = async (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest(".edit-box, .edit-bar")) return;
      let block = target.closest<HTMLElement>(".markdown [data-lines]");
      if (!block) return;
      // Before the page sees it: a link or a Try in the text is being edited, not used.
      event.preventDefault();
      event.stopPropagation();
      const was = open.current;
      if (was) {
        // The save before this one can move the lines below it: find the
        // clicked block again, by its place, once the page is redrawn.
        const before = blocks();
        const index = before.indexOf(block);
        const after = index > before.indexOf(was.block);
        if (!(await was.save())) return;
        const now = blocks();
        block = now[after ? index + now.length - before.length : index];
      }
      if (block) void edit(block);
    };
    document.addEventListener("click", onClick, true);
    return () => {
      delete document.documentElement.dataset.editing;
      document.removeEventListener("click", onClick, true);
    };
  }, [on, edit]);

  /** False when an open block could not be saved: it stays open, and the editor on. */
  const turn = useCallback(async (to: boolean): Promise<boolean> => {
    if (!to && open.current && !(await open.current.save())) return false;
    sessionStorage.setItem(KEY, to ? "1" : "0");
    setOn(to);
    setNote("");
    if (to) announce("text");
    return true;
  }, []);
  useEffect(() => {
    if (!on) return;
    return onMode((mode) => {
      if (mode === "notes") void turn(false).then((off) => off || announce("text"));
    });
  }, [on, turn]);
  const undo = async () => {
    const result = await post({ undo: true });
    await redraw();
    setNote(result.error ?? "Undone");
    setUndos(result.undo ?? 0);
  };

  if (!slot) return null;
  return createPortal(
    <>
      {on && <span role="status">{note || "Click any text to edit it"}</span>}
      {on && undos > 0 && (
        <button type="button" onClick={undo}>
          Undo
        </button>
      )}
      <button type="button" aria-pressed={on} onClick={() => void turn(!on)}>
        {on ? "Done" : "Edit text"}
      </button>
    </>,
    slot,
  );
}

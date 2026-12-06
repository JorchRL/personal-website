"use client";

// The live editor: one Editor (the document, history and settings), the
// viewport (GL, the frame loop, input; editor/viewport.ts) on a canvas made
// for this mount, and the workspace's panels reading the editor's state. It
// shows the still until the first frame is drawn, then swaps. Unmounting
// stops the loop and releases every GL object and the context. The workspace
// sits in its .ev box (its look, engine-viewport.css, loads with this part);
// the face holds the same outer box with face.css.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { Editor } from "./editor/editor";
import { createViewport } from "./editor/viewport";
import { Still } from "./Still";
import { Workspace } from "./Workspace";
import "./engine-viewport.css";
import "./live.css";

export default function EngineViewportLive() {
  const [editor] = useState(() => new Editor());
  const state = useSyncExternalStore(editor.subscribe, editor.get, editor.get);
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const graphRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const box = viewportRef.current;
    const overlay = overlayRef.current;
    if (!host || !box || !overlay) return;
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute(
      "aria-label",
      "The editor's viewport. Click to select, drag to orbit, Shift-drag to pan, the wheel to dolly; the arrow keys orbit. Press ? for every shortcut.",
    );
    host.append(canvas);
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    let viewport: ReturnType<typeof createViewport>;
    try {
      viewport = createViewport(
        editor,
        { canvas, overlay, box, graph: () => graphRef.current },
        () => flushSync(() => setReady(true)),
        () => fail(new Error("WebGL context lost")),
      );
    } catch (error) {
      canvas.remove();
      fail(error);
      return;
    }
    editor.attach(rootRef.current);
    void editor.restore();
    return () => {
      editor.attach(null);
      editor.dispose();
      viewport.dispose();
      canvas.remove();
    };
  }, [editor]);

  // Keys pressed with nothing focused (after a click on the canvas's surroundings, or once a
  // menu item has gone) still reach the editor, if the workspace was the last thing clicked.
  useEffect(() => {
    const onPointer = (e: PointerEvent) => editor.setActive(!!rootRef.current?.contains(e.target as Node));
    const onKey = (e: KeyboardEvent) => {
      const a = document.activeElement;
      if (!editor.isActive || e.defaultPrevented || (a && a !== document.body && a !== document.documentElement)) return;
      if (editor.handleKey(e)) e.preventDefault();
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [editor]);

  // The console follows its newest line.
  const lines = state.log.length;
  useEffect(() => {
    const el = rootRef.current?.querySelector(".ev-lines");
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, state.layout.bottomTab]);

  return (
    <div className="ev">
      <Workspace
        state={state}
        on={ready ? editor : undefined}
        rootRef={rootRef}
        viewportRef={viewportRef}
        graphRef={graphRef}
        viewport={
          <>
            {!ready && <Still />}
            <div ref={hostRef} className="ev-canvas-host" data-ready={ready ? "" : undefined} />
            <canvas ref={overlayRef} className="ev-overlay ev-ov" aria-hidden="true" />
          </>
        }
      />
    </div>
  );
}

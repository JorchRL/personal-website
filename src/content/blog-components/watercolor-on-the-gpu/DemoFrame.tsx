"use client";

// Runs one demo in a frame. It shows a still until the reader starts it; from
// then on they have said yes to the simulator, so the next ones start by
// themselves as they come near (not for a reader who asked for less motion).
// A demo waits while it is out of sight (the simulator's src/essay/demo.ts).

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PANEL_IS_UP, PANEL_PATH } from "./panel";
import stills from "./stills.json";

const ANSWERS_WITHIN_MS = 12_000;
const noop = () => () => {};
let asked = false; // any demo on this page was started
const others = new Set<() => void>();

export default function DemoFrame({ name, title }: { name: string; title: string }) {
  const figure = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [started, setStarted] = useState(false);
  const [height, setHeight] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const ready =
    useSyncExternalStore(
      noop,
      () => true,
      () => false,
    ) && PANEL_IS_UP;

  useEffect(() => {
    if (started || !ready || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let near: IntersectionObserver | null = null;
    const watch = () => {
      if (near || !figure.current) return;
      near = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setStarted(true), {
        rootMargin: "50% 0px",
      });
      near.observe(figure.current);
    };
    if (asked) watch();
    others.add(watch);
    return () => {
      others.delete(watch);
      near?.disconnect();
    };
  }, [started, ready]);

  useEffect(() => {
    if (!started) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin) return;
      const said = event.data as { type?: string; height?: number };
      if (said?.type === "concept:height" && typeof said.height === "number") {
        clearTimeout(late);
        setHeight(said.height);
      }
    };
    const late = setTimeout(() => setFailed(true), ANSWERS_WITHIN_MS);
    addEventListener("message", onMessage);
    // Only now: it may say its height before anyone listens.
    if (frame.current) frame.current.src = name === "twins" ? `${PANEL_PATH}/twins.html` : `${PANEL_PATH}/demo.html#${name}`;
    return () => {
      clearTimeout(late);
      removeEventListener("message", onMessage);
    };
  }, [started, name]);

  const start = () => {
    asked = true;
    setStarted(true);
    for (const watch of others) watch();
  };
  const still = stills[name as keyof typeof stills];

  return (
    <div ref={figure} className="essay-demo" data-live={height !== null || undefined}>
      {height === null && (
        <>
          <Image
            src={`/blog/watercolor-on-the-gpu/demos/${name}.jpg`}
            alt={title}
            width={still.width}
            height={still.height}
            sizes="(min-width: 1000px) 45vw, 100vw"
          />
          {failed && <p className="essay-tank-fail">The simulator did not answer. The essay reads on without it.</p>}
          {ready && !failed && (
            <button type="button" className="essay-run" disabled={started} onClick={start}>
              {started ? "Starting…" : name === "twins" ? "Run both" : "Paint on it"}
            </button>
          )}
        </>
      )}
      {started && <iframe ref={frame} className="essay-widget-frame" title={title} style={{ height: height ?? 0 }} />}
    </div>
  );
}

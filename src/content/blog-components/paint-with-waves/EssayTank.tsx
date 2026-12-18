"use client";

// The pinned tank: beside the essay on a wide screen, a strip across the top
// on a narrow one (essay.css). Before the reader presses Run it shows the
// still of the section they are reading; once it runs, it shows that
// section's scene live (essay-scenes.ts), switching as they scroll. Once the
// reader edits the design it stops switching on its own and offers the
// section's scene instead, so their work is never thrown away (undo brings it
// back after they take the offer).
//
// The toy's code loads only on Run (or on a Try in the text): hovering or
// focusing Run fetches it early, as the site's RunSlot does.

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PaintToy } from "@/toys/paint-with-waves/engine";
import { applyScene, essayScene } from "@/toys/paint-with-waves/engine/essay-scenes";
import { pointAtPanel, sceneInView, stepAsideForFigures } from "../essay/scene-in-view";
import { tank } from "./store";

const engine = () => import("@/toys/paint-with-waves/engine");
const NARROW = "(max-width: 999px)";
const noop = () => () => {};

export default function EssayTank({ first }: { first: string }) {
  const host = useRef<HTMLDivElement>(null);
  const toyRef = useRef<PaintToy | null>(null);
  const starting = useRef<Promise<PaintToy | null> | null>(null);
  const edited = useRef(false);
  const [scene, setScene] = useState(first);
  const [live, setLive] = useState(false);
  const [opening, setOpening] = useState(false); // the plate grows before the toy measures it
  const [offer, setOffer] = useState<string | null>(null); // a scene the reader has not taken yet
  const [failed, setFailed] = useState<string | null>(null);
  const [yours, setYours] = useState(false); // the tank shows the reader's own design
  // A Try can show another section's scene; the caption names what is shown.
  const [tried, setTried] = useState<string | null>(null);
  const shown = essayScene(tried ?? scene);
  // Read after the first render, so the server's HTML and the first client render agree.
  // False in the server's HTML: without the page's script there is nothing to run.
  const ready = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const hasLink = useSyncExternalStore(
    noop,
    () => location.hash.includes("d="),
    () => false,
  );

  const start = useCallback((): Promise<PaintToy | null> => {
    if (starting.current) return starting.current;
    starting.current = (async () => {
      const el = host.current;
      if (!el) return null;
      setOpening(true);
      await new Promise((r) => requestAnimationFrame(r));
      try {
        const { mount } = await engine();
        // A shared design opens here: this page's address, #d=… (chapter 6).
        const params = new URLSearchParams(location.hash.slice(1));
        const shared = params.has("d");
        const toy = await mount(el, {
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          params,
          simple: matchMedia(NARROW).matches,
          mode: "free",
          shareUrl: (code) => `${location.origin}${location.pathname}#d=${code}`,
        });
        toyRef.current = toy;
        const now = essayScene(sceneInView() ?? first);
        if (shared) {
          edited.current = true;
          setYours(true);
        } else if (now) applyScene(toy, now);
        toy.onEdit(() => {
          edited.current = true;
          setYours(true);
        });
        setLive(true);
        tank.set(toy);
        return toy;
      } catch (error) {
        setFailed(error instanceof Error ? error.message : String(error));
        return null;
      }
    })();
    return starting.current;
  }, [first]);

  // Follow the reader through the sections.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        stepAsideForFigures();
        const name = sceneInView() ?? first;
        setScene((was) => (was === name ? was : name));
      });
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
    };
  }, [first]);

  // A new section: show its scene, or offer it if the reader has been editing.
  useEffect(() => {
    const toy = toyRef.current;
    const next = essayScene(scene);
    if (!toy || !next) return;
    setTried(null);
    if (edited.current) setOffer(scene);
    else applyScene(toy, next);
  }, [scene]);

  // A Try in the text acts on the tank, starting it first if need be.
  useEffect(() => {
    tank.startWith(start);
    const tries = document.querySelectorAll<HTMLButtonElement>("[data-essay-try]");
    for (const b of tries) b.disabled = false;
    const onClick = async (event: MouseEvent) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-essay-try]");
      if (!button) return;
      const toy = await start();
      if (!toy) return;
      pointAtPanel();
      const { knob, value, print, scene: name } = button.dataset;
      if (name) {
        const s = essayScene(name);
        if (s) applyScene(toy, s);
        setTried(name);
        edited.current = false;
        setYours(false);
        setOffer(null);
      }
      if (knob && value) toy.knob(knob as Parameters<PaintToy["knob"]>[0], Number(value));
      if (print) toy.print(print as Parameters<PaintToy["print"]>[0]);
    };
    document.addEventListener("click", onClick);
    return () => {
      tank.startWith(null);
      document.removeEventListener("click", onClick);
    };
  }, [start]);

  useEffect(
    () => () => {
      toyRef.current?.dispose();
      toyRef.current = null;
      tank.set(null);
    },
    [],
  );

  const take = () => {
    const toy = toyRef.current;
    const next = offer ? essayScene(offer) : undefined;
    if (toy && next) applyScene(toy, next);
    setTried(null);
    edited.current = false;
    setYours(false);
    setOffer(null);
  };

  return (
    <div className="essay-tank" data-ready={ready || undefined} data-live={live || opening || undefined}>
      <p className="essay-tank-label mono" aria-live="polite">
        <span>{live && yours ? "Your design. Undo steps back through it." : shown?.title}</span>
        {offer && (
          <button type="button" className="essay-chip" onClick={take}>
            Show this section&rsquo;s scene
          </button>
        )}
      </p>
      <div className="essay-tank-plate" ref={host}>
        {!live && shown && (
          <Image
            className="essay-tank-still"
            src={`/blog/paint-with-waves/scenes/${shown.name}.jpg`}
            alt={shown.title}
            fill
            sizes="(min-width: 1000px) 50vw, 100vw"
            // The first still is the page's largest picture: fetched early, as a cover is.
            preload={shown.name === first}
            fetchPriority={shown.name === first ? "high" : undefined}
          />
        )}
        {ready && !live && !failed && (
          <button
            type="button"
            className="essay-run"
            onClick={() => void start()}
            onPointerEnter={() => void engine()}
            onFocus={() => void engine()}
          >
            {hasLink ? "Open the shared design" : "Run the tank"}
          </button>
        )}
        {failed && <p className="essay-tank-fail">{failed}</p>}
      </div>
    </div>
  );
}

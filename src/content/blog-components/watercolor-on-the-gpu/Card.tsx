"use client";

// The pinned card: the simulator's panel in a frame (panel.ts), beside the
// text on a wide screen and a strip across the top on a narrow one. Before Run
// it shows the still of the section being read; once it runs, it plays that
// section's scene, switching as the reader scrolls. Once they paint on it, it
// stops switching on its own and offers the section's scene instead. The frame
// loads only on Run, or on a Try in the text.

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { pointAtPanel, sceneInView, stepAsideForFigures } from "../essay/scene-in-view";
import { MIXES, PAINTS, PANEL, PANEL_IS_UP, PANEL_PATH, SOLVERS, VIEWS, type Ask, type Mix, type PanelState } from "./panel";
import { sceneNamed } from "./scenes";

const noop = () => () => {};
const ANSWERS_WITHIN_MS = 12_000;

const clock = (s: number) =>
  s < 100 ? `${Math.round(s)} s` : s < 6000 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;

/** What differs from the simulator as it ships, in words. */
function changes(state: PanelState): string[] {
  return [
    ...state.off.map((name) => `${SOLVERS[name] ?? name} off`),
    ...Object.keys(state.swapped).map((name) => `${SOLVERS[name] ?? name} simplified`),
    ...(Object.keys(state.tuned).length > 0 ? ["a number moved"] : []),
  ];
}

export default function Card({ first }: { first: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const waiting = useRef<Ask[]>([]); // asked before the panel answered
  const answered = useRef(false);
  const [started, setStarted] = useState(false);
  const [scene, setScene] = useState(first); // the section's
  const [state, setState] = useState<PanelState | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [offer, setOffer] = useState(false);
  const [mix, setMix] = useState<Mix>("coffee");
  const [paint, setPaint] = useState<string | null>("synthetic ultramarine");
  const yours = useRef(false);
  // False in the server's HTML: without the page's script there is nothing to run.
  const ready =
    useSyncExternalStore(
      noop,
      () => true,
      () => false,
    ) && PANEL_IS_UP;
  const live = state?.state === "running";
  const shown = sceneNamed((live && state.scene) || scene);

  const tell = useCallback((asks: Ask[]) => {
    setStarted(true);
    if (!answered.current) {
      waiting.current.push(...asks);
      return;
    }
    for (const ask of asks)
      frame.current?.contentWindow?.postMessage({ to: PANEL, ...ask }, location.origin);
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin) return;
      const said = event.data as PanelState;
      if (said?.from !== PANEL) return;
      setState(said);
      yours.current = said.yours;
      if (said.state === "failed") setFailed(said.why);
      if (said.state === "running" && !answered.current) {
        answered.current = true;
        tell(waiting.current.splice(0));
      }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [tell]);

  useEffect(() => {
    if (!started) return;
    const late = setTimeout(() => {
      if (!answered.current) setFailed("The simulator did not answer. The essay reads on without it.");
    }, ANSWERS_WITHIN_MS);
    return () => clearTimeout(late);
  }, [started]);

  // Follow the reader through the sections.
  const at = useRef(first);
  useEffect(() => {
    let pending = 0;
    const onScroll = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        stepAsideForFigures();
        const name = sceneInView() ?? first;
        if (name === at.current) return;
        at.current = name;
        setScene(name);
        if (!answered.current) return;
        if (yours.current) setOffer(true);
        else tell([{ do: "reset" }, { do: "scene", name }]);
      });
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(pending);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
    };
  }, [first, tell]);

  // A Try in the text acts on the card, starting it first if need be.
  useEffect(() => {
    if (!ready) return;
    const tries = document.querySelectorAll<HTMLButtonElement>("[data-essay-try]");
    for (const b of tries) b.disabled = false;
    const onClick = (event: MouseEvent) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-essay-try]");
      if (!button?.dataset.essayTry) return;
      setOffer(false);
      tell(JSON.parse(button.dataset.essayTry) as Ask[]);
      pointAtPanel();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [ready, tell]);

  const play = () => {
    setOffer(false);
    tell([{ do: "reset" }, { do: "scene", name: scene }]);
  };
  const takePaint = (pigment: string | null, as: Mix) => {
    setPaint(pigment);
    setMix(as);
    tell([{ do: "paint", pigment, mix: as }]);
  };
  const changed = live ? changes(state) : [];

  return (
    <div className="essay-tank essay-card" data-ready={ready || undefined} data-live={started || undefined}>
      <p className="essay-tank-label mono">
        <span aria-live="polite">{live && state.yours ? "Your sheet" : shown?.title}</span>
        {offer ? (
          <button type="button" className="essay-chip" onClick={play}>
            Play this section&rsquo;s scene
          </button>
        ) : (
          live && (
            <span className="essay-card-clock">
              {clock(state.paperTimeS)} on the paper · {Math.round(state.fps)} fps
            </span>
          )
        )}
      </p>
      <div className="essay-tank-plate essay-card-plate">
        {!live && shown && (
          <Image
            className="essay-card-still"
            src={`/blog/watercolor-on-the-gpu/scenes/${shown.name}.jpg`}
            alt={shown.title}
            fill
            sizes="(min-width: 1000px) 50vw, 100vw"
            preload={shown.name === first}
            fetchPriority={shown.name === first ? "high" : undefined}
          />
        )}
        {started && !failed && PANEL_IS_UP && (
          <iframe
            ref={frame}
            className="essay-card-frame"
            data-live={live || undefined}
            src={`${PANEL_PATH}/essay.html#${scene}`}
            title="The watercolor simulator: paint on the sheet"
          />
        )}
        {ready && !started && (
          <button type="button" className="essay-run" onClick={() => tell([])}>
            Run the simulator
          </button>
        )}
        {live && state.closer > 1 && (
          <span role="group" aria-label="What a drag on the card does" className="essay-card-group essay-card-drag mono">
            {(["move", "paint"] as const).map((as) => (
              <button
                key={as}
                type="button"
                className="essay-chip"
                aria-pressed={state.drag === as}
                onClick={() => tell([{ do: "drag", as }])}
              >
                {as === "move" ? "Drag to move" : "Drag to paint"}
              </button>
            ))}
          </span>
        )}
        {changed.length > 0 && (
          <button
            type="button"
            className="essay-chip essay-card-back"
            onClick={() => tell([{ do: "reset" }, { do: "replay" }])}
          >
            {changed.join(", ")}: put back
          </button>
        )}
        {failed && <p className="essay-tank-fail">{failed}</p>}
      </div>
      {live && !failed && (
        <div className="essay-card-controls mono">
          <div className="essay-card-row">
            <button type="button" className="essay-chip" onClick={() => tell([{ do: "replay" }])}>
              Replay
            </button>
            <button type="button" className="essay-chip" onClick={() => tell([{ do: "clear" }])}>
              New sheet
            </button>
            <span role="group" aria-label="How fast time runs on the paper" className="essay-card-group">
              {[1, 10, 100].map((times) => (
                <button
                  key={times}
                  type="button"
                  className="essay-chip"
                  aria-pressed={state.speed === times}
                  onClick={() => tell([{ do: "speed", times }])}
                >
                  ×{times}
                </button>
              ))}
            </span>
            <button
              type="button"
              className="essay-chip"
              aria-pressed={state.closer > 1}
              onClick={() => tell([{ do: "closer", times: state.closer > 1 ? 1 : 3 }])}
            >
              Look closer
            </button>
            <label className="essay-card-see">
              See{" "}
              <select
                value={state.view ?? ""}
                onChange={(event) => tell([{ do: "view", field: event.target.value || null }])}
              >
                {VIEWS.map((v) => (
                  <option key={v.label} value={v.field ?? ""}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="essay-card-row">
            <span role="group" aria-label="The paint on your brush" className="essay-card-group">
              {PAINTS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="essay-card-paint"
                  aria-pressed={paint === p.pigment}
                  aria-label={p.label}
                  title={p.label}
                  style={{ background: p.colour }}
                  onClick={() => takePaint(p.pigment, mix)}
                />
              ))}
            </span>
            <label className="essay-card-see">
              as{" "}
              <select value={mix} onChange={(event) => takePaint(paint, event.target.value as Mix)}>
                {MIXES.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

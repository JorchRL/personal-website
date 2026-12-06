"use client";

// The live explorer: fetches the catalogue, makes a fresh canvas, mounts the
// engine (view/engine.ts) on it, and lays the panels over the sky. The still
// stays until the first frame is drawn, then fades out. Unmounting disposes
// the engine, which frees every GL object and releases the context.
//
// The address can carry a view (?t=2026-06-21T05:30Z&lat=…&lon=…&az=…&alt=…&fov=…&lim=…),
// which is how the still is captured and how a view can be shared.

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { loadCatalogue, type Catalogue } from "./sky/catalogue";
import type { Hit } from "./sky/search";
import { createSky, type Sky, type Snapshot, type StartOptions } from "./view/engine";
import { PLACES, manualPlace } from "./view/places";
import { Card } from "./ui/Card";
import { LayerControls, PlaceControls, SkyControls, TimeControls } from "./ui/Controls";
import { count, lat, localDateTime, lon } from "./ui/format";
import { QuizCard, TourCard } from "./ui/Guides";
import { Journey } from "./ui/Journey";
import { Search } from "./ui/Search";
import { Still } from "./Still";
import "./constellations.css";

type Tab = "time" | "place" | "sky" | "layers";
const TABS: { key: Tab; label: string }[] = [
  { key: "time", label: "Time" },
  { key: "place", label: "Place" },
  { key: "sky", label: "Sky" },
  { key: "layers", label: "Layers" },
];

/** A view named in the address, if any. */
function fromAddress(): StartOptions {
  const q = new URLSearchParams(window.location.search);
  const out: StartOptions = {};
  const t = q.get("t");
  if (t && Number.isFinite(Date.parse(t))) out.ms = Date.parse(t);
  const a = Number(q.get("lat"));
  const b = Number(q.get("lon"));
  if (q.has("lat") && q.has("lon") && Math.abs(a) <= 90 && Math.abs(b) <= 180) {
    out.place = PLACES.find((p) => Math.abs(p.lat - a) < 0.01 && Math.abs(p.lon - b) < 0.01) ?? manualPlace(a, b);
  }
  const az = Number(q.get("az"));
  const alt = Number(q.get("alt"));
  const fov = Number(q.get("fov"));
  if (q.has("az") && q.has("alt") && Number.isFinite(az) && Number.isFinite(alt))
    out.view = { az, alt, fov: Number.isFinite(fov) && fov > 0 ? fov : 80 };
  const lim = Number(q.get("lim"));
  if (q.has("lim") && lim >= 2 && lim <= 7) out.limit = lim;
  return out;
}

export default function ConstellationsLive() {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const [cat, setCat] = useState<Catalogue | null>(null);
  const [sky, setSky] = useState<Sky | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("time");
  const [, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const labelsEl = labelsRef.current;
    const root = rootRef.current;
    if (!host || !labelsEl || !root) return;
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error;
      });
    const abort = new AbortController();
    let engine: Sky | null = null;
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "The night sky, live. Drag or use the arrow keys to look around, + and − to zoom; click a star for its catalogue entry.",
    );
    canvas.className = "cx-canvas";
    host.append(canvas);

    // Keeps the bottom controls on screen while the stage runs past the window's foot.
    const stage = (root.closest(".cx-stage") as HTMLElement | null) ?? root;
    const lift = () => {
      const below = stage.getBoundingClientRect().bottom - window.innerHeight;
      root.style.setProperty("--lift", `${Math.max(0, Math.round(below))}px`);
    };
    lift();
    window.addEventListener("scroll", lift, { passive: true });
    window.addEventListener("resize", lift);

    loadCatalogue("/toys/constellations", abort.signal).then(
      (catalogue) => {
        if (abort.signal.aborted) return;
        try {
          engine = createSky(
            canvas,
            labelsEl,
            catalogue,
            {
              onSnapshot: setSnap,
              onReady: () =>
                flushSync(() => {
                  setReady(true);
                  if (window.matchMedia("(min-width: 901px)").matches) setOpen(true);
                }),
              onLost: () => fail(new Error("WebGL context lost")),
            },
            fromAddress(),
          );
        } catch (error) {
          fail(error);
          return;
        }
        setSky(engine);
        setCat(catalogue);
      },
      (error) => {
        if (!abort.signal.aborted) fail(error);
      },
    );
    return () => {
      abort.abort();
      window.removeEventListener("scroll", lift);
      window.removeEventListener("resize", lift);
      engine?.dispose();
      canvas.remove();
    };
  }, []);

  const onPick = (hit: Hit) => {
    if (!sky) return;
    sky.select(hit.kind === "star" ? { kind: "star", index: hit.index } : { kind: "constellation", index: hit.index }, true);
  };
  const flying = snap ? snap.mode !== "sky" : false;
  const local = snap ? localDateTime(snap.ms, snap.place.zone) : null;

  return (
    <div
      className="cx-live"
      ref={rootRef}
      data-mode={snap?.mode ?? "sky"}
      data-ready={ready && snap && cat ? "" : undefined}
    >
      <div className="cx-still-wrap" data-gone={ready ? "" : undefined} aria-hidden={ready || undefined}>
        <Still />
      </div>
      <div ref={hostRef} className="cx-canvas-host" data-ready={ready ? "" : undefined} />
      <div ref={labelsRef} className="cx-labels toy-ui" aria-hidden="true" />
      <div className="cx-ui toy-ui">
        <div className="cx-side">
          {cat && <Search cat={cat} onPick={onPick} disabled={!ready} />}
          {snap?.notice && (
            <p className="cx-notice" role="status">
              {snap.notice}
              {snap.selection && snap.mode === "sky" && /below the horizon/.test(snap.notice) && (
                <button type="button" className="cx-link" onClick={() => sky?.waitForSelection()}>
                  Wait until it is up
                </button>
              )}
            </p>
          )}
          {cat && snap && <TourCard cat={cat} snap={snap} sky={sky} />}
          {cat && snap && <QuizCard cat={cat} snap={snap} sky={sky} />}
          {cat && snap && !snap.tour && !(snap.quiz && snap.quiz.answer >= 0) && <Card cat={cat} snap={snap} sky={sky} />}
        </div>

        <div className="cx-dock">
          <div className="cx-bar">
            {!flying ? (
              <button type="button" className="cx-btn primary" disabled={!ready} onClick={() => {
                  setOpen(false);
                  sky?.leaveEarth();
                }}>
                Leave Earth ↗
              </button>
            ) : (
              <span className="cx-mode mono">{snap?.mode === "flight" ? "In flight" : snap?.mode === "landing" ? "Landing" : "Under way"}</span>
            )}
            <button type="button" className="cx-btn" disabled={!ready || flying} onClick={() => sky?.startTour()}>
              Tour
            </button>
            <button type="button" className="cx-btn" disabled={!ready || flying} onClick={() => sky?.startQuiz()}>
              Quiz
            </button>
            <button
              type="button"
              className="cx-btn"
              aria-pressed={snap?.playing ?? false}
              disabled={!ready || snap?.reduced}
              onClick={() => sky?.setPlaying(!snap?.playing)}
            >
              {snap?.playing ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              className="cx-btn"
              aria-expanded={open}
              aria-controls="cx-panel"
              disabled={!ready}
              onClick={() => setOpen(!open)}
            >
              Controls
            </button>
          </div>
          {snap && <Journey snap={snap} sky={sky} />}
          <div className="cx-panel" id="cx-panel" hidden={!open || !snap}>
            <div className="cx-tabs" role="tablist" aria-label="Controls">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  id={`cx-tab-${t.key}`}
                  aria-selected={tab === t.key}
                  aria-controls={`cx-pane-${t.key}`}
                  tabIndex={tab === t.key ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  onKeyDown={(e) => {
                    const i = TABS.findIndex((x) => x.key === tab);
                    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
                    if (next === null) return;
                    e.preventDefault();
                    const k = TABS[(next + TABS.length) % TABS.length].key;
                    setTab(k);
                    document.getElementById(`cx-tab-${k}`)?.focus();
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {snap && (
              <div className="cx-pane" role="tabpanel" id={`cx-pane-${tab}`} aria-labelledby={`cx-tab-${tab}`}>
                {tab === "time" && <TimeControls snap={snap} sky={sky} />}
                {tab === "place" && <PlaceControls key={snap.place.name + snap.place.lat + snap.place.lon} snap={snap} sky={sky} />}
                {tab === "sky" && <SkyControls snap={snap} sky={sky} />}
                {tab === "layers" && <LayerControls snap={snap} sky={sky} />}
              </div>
            )}
          </div>
        </div>

        <div className="cx-readout mono" aria-live="off">
          {snap && (
            <>
              <div className="cx-scale" aria-hidden="true">
                <span style={{ width: `${Math.round(snap.scaleBar.px)}px` }} />
                {snap.scaleBar.label}
              </div>
              <p>
                {local?.long} {local?.offset}
              </p>
              <p>
                {snap.place.name} · {lat(snap.place.lat)} {lon(snap.place.lon)}
              </p>
              <p>
                limit {snap.effectiveLimit.toFixed(1)} · {count(snap.visible)} stars visible · {count(snap.drawn)} drawn
              </p>
              <p>
                {snap.frameMs === null ? "frame —" : `frame ${snap.frameMs.toFixed(1)} ms`}
                {snap.gpuMs !== null ? ` · GPU ${snap.gpuMs.toFixed(2)} ms` : ""} · {snap.scale.toFixed(2)}× px
                {snap.reduced ? " · still (reduced motion)" : ""}
              </p>
            </>
          )}
          {!snap && <p>Loading 15,544 stars…</p>}
        </div>
      </div>
    </div>
  );
}

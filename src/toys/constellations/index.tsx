// Constellations, built with Claude Code (src/widgets/constellations/ on the
// with-toys branch), brought into this section as it is: a star atlas on real
// data that can leave the Earth. The figure is a stage as tall as the screen,
// black as the night sky, with the toy's panels over it; the page's head is
// its title. The face is the opening view as a picture; the live part mounts
// over it when the visitor presses Run.
//
// The stage's box is inline here, so the face and the live part hold the same
// one with JavaScript off and on; the toy's own stylesheet loads with its live
// part (constellations.css). The star data is in public/toys/constellations/,
// with d3-celestial's licence notice beside it.

import type { CSSProperties } from "react";
import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Still } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "constellations",
  title: "Constellations",
  description:
    "A star atlas on 15,500 real stars for any night and place on Earth, which can leave the Sun to show the constellations come apart. Built with Claude Code.",
};

/** The stage: the screen's height, at least 600 px (560 px up to 760 px wide, where the panels stack). */
const STAGE: CSSProperties = {
  position: "relative",
  height: "100svh",
  minHeight: "clamp(560px, (100vw - 760px) * 1000, 600px)",
  overflow: "hidden",
  background: "#000",
  color: "#e6eaec",
  isolation: "isolate",
};

const FILL: CSSProperties = { position: "absolute", inset: 0 };

function StillFace() {
  return (
    <div className="cx-live" style={FILL}>
      <div className="cx-still-wrap" style={{ ...FILL, zIndex: 1 }}>
        <Still />
      </div>
    </div>
  );
}

const CREDITS: CSSProperties = { margin: "14px 0 0", maxWidth: "46em", fontSize: 14, lineHeight: 1.5, color: "var(--ink-2)" };

export function Face({ no = "Fig. 1" }: FaceProps) {
  return (
    <>
      <div className="cx-stage" style={STAGE} role="group" aria-label={`${no}: Constellations`}>
        <RunSlot label={manifest.title} load={live} face={<StillFace />} props={{ full: true, no }} />
      </div>
      <p style={CREDITS}>
        Data: star positions, magnitudes, colours, names, stick figures and the IAU boundaries from{" "}
        <a href="https://github.com/ofrohn/d3-celestial">d3-celestial</a> by Olaf Frohn (© 2015, BSD 3-Clause; its
        notice is kept beside the data), compiled from XHIP and the Hipparcos catalogue; parallaxes and spectral
        classes from <a href="https://www.wikidata.org/">Wikidata</a> (CC0 1.0).
      </p>
    </>
  );
}

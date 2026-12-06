// The netcode lab, built with Claude Code (src/widgets/netcode-lab/ on the
// with-toys branch), brought into this section as it is: how fast-paced
// multiplayer games hide latency, as one instrument. Two clients and a server
// in one page, joined by a simulated network. The face is the sheet with a
// still of each canvas; the live part (Live.tsx) mounts over it when the
// visitor presses Run.
//
// face.css holds the face's two media queries (the views stacked on a phone,
// the fire button hidden without JavaScript); the rest of the sheet's layout
// is inline (Plate.tsx).

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import "./face.css";
import { live } from "./load";
import { Controls, NO_READOUTS, NetPlate, Sheet, type ControlState } from "./Plate";
import { OPENING_PRESET, configFor } from "./presets";
import { STILLS } from "./Still";

export { live };

export const manifest: ToyManifest = {
  slug: "netcode-lab",
  title: "Netcode lab",
  description:
    "Two clients and an authoritative server over a simulated network you can make worse, with client-side prediction, reconciliation, interpolation and lag compensation each switched on and off. Built with Claude Code.",
};

const opening = configFor(OPENING_PRESET);

/** The controls as the opening leaves them: what the live part starts with. */
const FACE_STATE: ControlState = {
  preset: OPENING_PRESET,
  techniques: opening.techniques,
  latency: [opening.links[0].latency, opening.links[1].latency],
  jitter: opening.links[0].jitter,
  loss: Math.round(opening.links[0].loss * 100),
  tickRate: opening.tickRate,
  sendRate: opening.sendRate,
  p2: "script",
  running: true,
  speed: 1,
};

function StillFace({ no }: FaceProps) {
  return (
    <NetPlate no={no} readout="Still frame · broadband" placeholder controls={<Controls state={FACE_STATE} />}>
      <Sheet slots={STILLS} readouts={NO_READOUTS} p2="script" />
    </NetPlate>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

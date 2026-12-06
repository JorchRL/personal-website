// Squish, built with Claude Code (the bench's SQ1 toy, brought into this
// section): five soft letters that fall into a pile and can be grabbed. The
// face is a still of the frame it opens on, the letters lined up at rest; the
// live part (Live.tsx) mounts over it when the visitor presses Run. The face
// wraps itself in RunSlot (kit), like the ripple tank.

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Plate } from "./Plate";

export { live };

export const manifest: ToyManifest = {
  slug: "squish",
  title: "Squish",
  description:
    "Five soft letters that fall into a pile and can be grabbed and dragged, simulated as particles held by links and drawn in five materials with WebGL2. Built with Claude Code.",
};

function StillFace({ no = "Fig. 1" }: FaceProps) {
  return <Plate no={no} readout="Still frame · the line-up at rest" />;
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} />} props={{ full: true, no }} />;
}

// Paint with waves, the first toy rebuilt in sprints (the private toys
// project; engine/ is its synced copy). The face is a still of its opening
// screen; the game (Live.tsx) starts in its place by itself once on screen.

import { getPagePost } from "@/content/posts";
import { postPath } from "@/seo/urls";
import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { live } from "./load";
import { Plate } from "./Plate";

export { live };

export const manifest: ToyManifest = {
  slug: "paint-with-waves",
  title: "Paint with waves",
  description: "A ripple tank you can draw on, with six levels to solve. It runs on your GPU. Built with Claude Code.",
};

function Still({ no, readout }: { no: string; readout: string }) {
  return (
    <Plate no={no} readout={readout}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a palette PNG: lossy compression ruins the halftone */}
      <img
        className="still"
        src="/toys/paint-with-waves.png"
        width={1360}
        height={914}
        alt="A still of the tank: waves from a line at the left pass through two gaps in a wall and fan out toward a piece of glass, printed as a black halftone."
        decoding="async"
      />
    </Plate>
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  // The essay on how it's built, where this build has its page.
  const essay = getPagePost(manifest.slug);
  return (
    <RunSlot
      auto
      label={manifest.title}
      load={live}
      face={<Still no={no} readout="Still frame" />}
      failed={<Still no={no} readout="Still frame · the toy needs WebGPU" />}
      props={{ no, essayUrl: essay && postPath(essay.slug) }}
    />
  );
}

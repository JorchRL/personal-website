"use client";

// The live game: the toy's own engine (engine/, a synced copy), mounted as its
// page in the toys project mounts it, with both modes. A shared link opens
// here as #d=…, as it does on the essay. Without WebGPU, or if the tank can't
// start, it throws and the still comes back (kit/RunSlot.tsx).

import { useEffect, useRef, useState } from "react";
import type { PaintToy } from "./engine";
import { mount } from "./engine";
import { Plate } from "./Plate";
import "./paint-with-waves.css";

export default function PaintWithWavesLive({ no, essayUrl }: { no?: string; essayUrl?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let gone = false;
    let toy: PaintToy | null = null;
    void (async () => {
      // React's development double mount undoes the first effect at once:
      // waiting a moment means only the one that stays opens a GPU device.
      await Promise.resolve();
      if (gone) return;
      try {
        const opened = await mount(host, {
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          params: new URLSearchParams(location.hash.slice(1)),
          simple: matchMedia("(max-width: 700px)").matches,
          essayUrl,
          shareUrl: (code) => `${location.origin}${location.pathname}#d=${code}`,
        });
        if (gone) opened.dispose();
        else toy = opened;
      } catch (error) {
        if (!gone)
          setFailed(() => {
            throw error;
          });
      }
    })();
    return () => {
      gone = true;
      toy?.dispose();
    };
  }, [essayUrl]);

  return (
    <Plate no={no} readout="Live · WebGPU">
      <div ref={hostRef} className="waves-host" />
    </Plate>
  );
}

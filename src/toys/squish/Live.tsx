"use client";

// The live part: the plate with its controls, and Squish started in it once React has
// put it on the page. If it cannot start (no WebGL2) or the GPU drops it later, the
// error is thrown from a state update, so the page puts the face back.

import { useEffect, useRef, useState } from "react";
import { mountSquish } from "./mount";
import { Plate } from "./Plate";
import "./squish.css";

export default function Live({ no = "Fig. 1" }: { full?: boolean; no?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [, setFailed] = useState(false);

  useEffect(() => {
    const fail = (error: unknown) =>
      setFailed(() => {
        throw error instanceof Error ? error : new Error(String(error));
      });
    let stop: (() => void) | undefined;
    try {
      stop = mountSquish(root.current!, (message) => fail(new Error(message)));
    } catch (error) {
      fail(error);
    }
    return () => stop?.();
  }, []);

  return (
    <div ref={root}>
      <Plate no={no} live readout="starting" />
    </div>
  );
}

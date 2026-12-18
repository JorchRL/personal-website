"use client";

// The pinned tank, shared by the essay's pieces: the panel (EssayTank) starts
// it; a Try in the text, the inspector and the twin check reach it here. One
// module, so every piece that imports it sees the same tank.

import type { PaintToy } from "@/toys/paint-with-waves/engine";

type Listener = (toy: PaintToy | null) => void;

let current: PaintToy | null = null;
let starter: (() => Promise<PaintToy | null>) | null = null;
const listeners = new Set<Listener>();

export const tank = {
  get(): PaintToy | null {
    return current;
  },
  set(toy: PaintToy | null): void {
    current = toy;
    for (const listener of listeners) listener(toy);
  },
  /** The panel says how to start the tank; a Try uses it before the reader has pressed Run. */
  startWith(start: (() => Promise<PaintToy | null>) | null): void {
    starter = start;
  },
  async start(): Promise<PaintToy | null> {
    return current ?? (starter ? starter() : null);
  },
  watch(listener: Listener): () => void {
    listeners.add(listener);
    listener(current);
    return () => listeners.delete(listener);
  },
};

// The essay's frame: the text, and the pinned tank beside it (above it on a
// narrow screen). Server-rendered: every word is in the HTML; the tank's
// panel is the only client part, and its toy loads only on Run.

import type { ReactNode } from "react";
import { essayScene } from "@/toys/paint-with-waves/engine/essay-scenes";
import EssayTank from "./EssayTank";
import { EssayLayout, SceneCue } from "../essay/parts";

export function Essay({ first, children }: { first: string; children?: ReactNode }) {
  if (!essayScene(first)) throw new Error(`<Essay first="${first}">: no such scene in essay-scenes.ts.`);
  return (
    <EssayLayout label="The tank" panel={<EssayTank first={first} />}>
      {children}
    </EssayLayout>
  );
}

/** Where a section's scene begins: the tank shows it once the reader gets here. */
export function Scene({ name }: { name: string }) {
  const scene = essayScene(name);
  if (!scene) throw new Error(`<Scene name="${name}">: no such scene in essay-scenes.ts.`);
  return <SceneCue name={name} title={scene.title} button={<Try scene={name}>Show it</Try>} />;
}

/**
 * A line in the text that acts on the tank: a knob, a print or a scene.
 * Disabled until the page's script runs (EssayTank enables it).
 */
export function Try({
  knob,
  value,
  print,
  scene,
  children,
}: {
  knob?: string;
  value?: number;
  print?: string;
  scene?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className="essay-try"
      data-essay-try=""
      data-knob={knob}
      data-value={value}
      data-print={print}
      data-scene={scene}
      disabled
    >
      {children}
    </button>
  );
}

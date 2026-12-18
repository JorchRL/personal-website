// The watercolour essay's parts. Server-rendered but for the panel: every word
// is in the HTML, and a Try is a button the panel brings to life.

import type { ReactNode } from "react";
import { EssayLayout, SceneCue } from "../essay/parts";
import Card from "./Card";
import { SOLVERS, VIEWS, type Ask } from "./panel";
import { sceneNamed } from "./scenes";
import "./card.css";

const known = (where: string, name: string) => {
  const scene = sceneNamed(name);
  if (!scene) throw new Error(`${where}: no scene "${name}" in scenes.ts.`);
  return scene;
};

export function Essay({ first, children }: { first: string; children?: ReactNode }) {
  known("<Essay first>", first);
  return (
    <EssayLayout label="The simulator" panel={<Card first={first} />}>
      {children}
    </EssayLayout>
  );
}

/** Where a section's scene begins: the panel plays it once the reader gets here. */
export function Scene({ name }: { name: string }) {
  const { title } = known("<Scene>", name);
  return <SceneCue name={name} title={title} button={<Try scene={name}>Watch it</Try>} />;
}

type TryProps = {
  scene?: string;
  off?: string;
  swap?: string; // "airLayer:evaporation"
  tune?: string; // "WaterParams.surfaceTensionNPerM:0.02"
  view?: string; // a field's name, or "paint"
  speed?: number;
  closer?: number; // 1 (the whole card) to 4
  put?: "back"; // everything as it ships
  children?: ReactNode;
};

/** The asks one Try sends, in order. What changes the physics plays the scene again, so its effect shows from the start. */
export function asksOf({ scene, off, swap, tune, view, speed, closer, put }: TryProps): Ask[] {
  const asks: Ask[] = [];
  if (put || scene) asks.push({ do: "reset" });
  if (off) {
    if (!SOLVERS[off]) throw new Error(`<Try off="${off}">: not in SOLVERS (panel.ts).`);
    asks.push({ do: "solver", name: off, on: false });
  }
  if (swap) {
    const [name, by] = swap.split(":");
    asks.push({ do: "swap", name, by });
  }
  if (tune) {
    const [id, value] = tune.split(":");
    asks.push({ do: "tune", id, value: Number(value) });
  }
  if (scene) asks.push({ do: "scene", name: known("<Try scene>", scene).name });
  else if (off || swap || tune || put) asks.push({ do: "replay" });
  if (view) {
    const field = view === "paint" ? null : view;
    if (!VIEWS.some((v) => v.field === field)) throw new Error(`<Try view="${view}">: not in VIEWS (panel.ts).`);
    asks.push({ do: "view", field });
  }
  if (speed !== undefined) asks.push({ do: "speed", times: speed });
  if (closer !== undefined) asks.push({ do: "closer", times: closer });
  if (asks.length === 0) throw new Error("<Try>: says nothing to do.");
  return asks;
}

/** A line in the text that acts on the card. Disabled until the panel's script runs (Card enables it). */
export function Try({ children, ...what }: TryProps) {
  return (
    <button type="button" className="essay-try" data-essay-try={JSON.stringify(asksOf(what))} disabled>
      {children}
    </button>
  );
}

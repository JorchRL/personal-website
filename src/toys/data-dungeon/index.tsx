// The data dungeon, built with Claude Code (src/widgets/data-dungeon/ on the
// with-toys branch), brought into this section as it is: a first-person
// raycaster built to make one idea playable, a generic runtime (runtime/) that
// knows no level, levels that are only data (levels/*.json), and features that
// live outside the runtime as plugins (plugins/*.ts) against a small API
// (runtime/api.ts). The face is the desk (the world beside the level's data)
// with a still, a read-only copy of the text and the plan as SVG; the live
// part (Live.tsx) mounts over it when the visitor presses Run.
//
// face.css holds the desk's two columns and a phone's sizes; the rest of the
// desk's layout is inline (Workspace.tsx).

import { RunSlot } from "../kit/RunSlot";
import type { FaceProps, ToyManifest } from "../types";
import { Brushes, WorldControls, type UiState } from "./Controls";
import "./face.css";
import cistern from "./levels/cistern.json";
import { live } from "./load";
import { formatLevel } from "./runtime/format";
import { parseLevel } from "./runtime/level";
import { DEFAULT_OPTIONS } from "./runtime/render";
import { pluginSizes } from "./source";
import { Still } from "./Still";
import { PlanSvg, StaticText, Workspace } from "./Workspace";

export { live };

export const manifest: ToyManifest = {
  slug: "data-dungeon",
  title: "Data dungeon",
  description:
    "A first-person raycaster whose levels are data you edit while it runs, and whose features are plugins you switch on and off. Built with Claude Code.",
};

const TEXT = formatLevel(cistern);
const PARSED = parseLevel(TEXT);
if (!PARSED.ok) throw new Error(`levels/cistern.json: ${JSON.stringify(PARSED.errors)}`);
const LEVEL = PARSED.level;

const LEVEL_LIST = [
  { id: "cistern", name: "The Cistern" },
  { id: "lantern-hall", name: "Lantern Hall" },
  { id: "open-court", name: "Open Court" },
  { id: "signal-annex", name: "Signal Annex" },
];
const PLUGIN_LIST = [
  { id: "minimap", name: "Minimap" },
  { id: "guide", name: "Guide" },
  { id: "debug-rays", name: "Debug rays" },
  { id: "frame-graph", name: "Frame graph" },
  { id: "audio", name: "Footsteps & doors", sound: true },
];
const INITIAL: UiState = {
  level: "cistern",
  plugins: { minimap: true, guide: true },
  options: DEFAULT_OPTIONS,
  pixels: 320,
  brush: { kind: "cell", char: "#" },
};

function StillFace({ no = "Fig. 1", sizes }: FaceProps & { sizes: Record<string, number> }) {
  return (
    <Workspace
      no={no}
      readout="Still frame · Canvas 2D"
      view={<Still />}
      controls={<WorldControls state={INITIAL} levels={LEVEL_LIST} plugins={PLUGIN_LIST.map((p) => ({ ...p, lines: sizes[p.id] ?? 0 }))} />}
      file="levels/cistern.json"
      status="Read only"
      detail="A read-only copy of the level file. The live editor replaces it when the toy runs."
      editor={<StaticText text={TEXT} />}
      plan={<PlanSvg level={LEVEL} text={TEXT} />}
      planSize={[LEVEL.w, LEVEL.h]}
      brushes={<Brushes state={INITIAL} legend={LEVEL.legend} />}
      placeholder
    />
  );
}

export function Face({ no = "Fig. 1" }: FaceProps) {
  const sizes = pluginSizes();
  return <RunSlot label={manifest.title} load={live} face={<StillFace no={no} sizes={sizes} />} props={{ full: true, no, sizes }} />;
}

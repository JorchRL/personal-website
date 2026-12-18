// The inspector, rendered on the server with a scene's design, so the page's
// HTML shows the data before the tank runs. The client part then follows the
// tank.

import { essayScene } from "@/toys/paint-with-waves/engine/essay-scenes";
import Inspector from "./Inspector";
import { designText } from "./design-text";

export function InspectorAt({ scene }: { scene: string }) {
  const design = essayScene(scene)?.design;
  if (!design) throw new Error(`<Inspector scene="${scene}">: that scene has no design of its own in essay-scenes.ts.`);
  return <Inspector initial={designText(design)} />;
}

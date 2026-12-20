// 01 Showcase: a few of the best things to show (content/showcase.ts), all of
// them in one list; the selected one's figure shows beside it
// (src/widgets/showcase/Picker.tsx). Every row and figure is rendered here,
// on the server.

import { showcase } from "@content/showcase";
import { SectionHead, sub } from "@/ui/SectionHead";
import type { FaceProps, WidgetManifest } from "../types";
import { resolveShowcase } from "./items";
import { Picker } from "./Picker";
import { Item } from "./Slide";

export const manifest: WidgetManifest = {
  slug: "showcase",
  title: "Showcase",
  description: "A few of his best things, all in one list.",
  size: "full",
  order: 20,
  section: { id: "showcase" },
};

export function Face({ no }: FaceProps) {
  const slides = resolveShowcase(showcase);
  return (
    <section className="sec showcase" id="showcase" aria-labelledby="h-showcase">
      <SectionHead no={no} id="showcase" title="Showcase" />
      <Picker
        ids={slides.map((s) => s.id).join(" ")}
        aliases={slides.flatMap((s) => s.aliases.map((a) => `${a}=${s.id}`)).join(" ")}
        count={slides.length}
      >
        {slides.map((s, i) => (
          <Item key={s.id} slide={s} no={sub(no, i)} row={i + 1} current={i === 0} />
        ))}
      </Picker>
    </section>
  );
}

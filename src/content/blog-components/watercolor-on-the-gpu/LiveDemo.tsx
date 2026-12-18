// A demo in the text: the real simulator again, on up to four papers under
// one hand (the simulator's demo.html, its src/essay/demos.ts). Its still and
// caption are in the HTML; the frame that runs it is DemoFrame's.

import type { ReactNode } from "react";
import DemoFrame from "./DemoFrame";

export default function LiveDemo({ name, title, children }: { name: string; title: string; children?: ReactNode }) {
  return (
    <figure className="essay-widget">
      <DemoFrame name={name} title={title} />
      <figcaption className="mdx-cap">
        <b>{title}</b>
        {children}
      </figcaption>
    </figure>
  );
}

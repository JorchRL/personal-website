"use client";

// The design in the tank, as the data it is: what undo copies and what a
// link carries (chapter 4). Before the tank runs, it shows the design of the
// section's scene, from essay-scenes.ts, so the HTML has it too. Once the
// tank runs it follows the tank: each edit, each scene, each knob.

import { useEffect, useState } from "react";
import type { Design } from "@/toys/paint-with-waves/engine/document";
import { designText } from "./design-text";
import { tank } from "./store";

export default function Inspector({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const [link, setLink] = useState<number | null>(null);
  useEffect(() => {
    let stop: (() => void) | null = null;
    let timer = 0;
    let last = "";
    const unwatch = tank.watch((toy) => {
      stop?.();
      clearInterval(timer);
      if (!toy) return;
      const show = (design: Design) => {
        const next = JSON.stringify(design);
        if (next === last) return;
        last = next;
        setText(designText(design));
        void toy.link().then((code) => setLink(code.length));
      };
      show(toy.design());
      const off = toy.onEdit(show);
      // Scenes and knobs set from the text are not the reader's edits; look again now and then.
      timer = window.setInterval(() => show(toy.design()), 600);
      stop = () => {
        off();
      };
    });
    return () => {
      unwatch();
      stop?.();
      clearInterval(timer);
    };
  }, []);
  return (
    <figure className="essay-inspector">
      <figcaption className="essay-label mono">
        The design in the tank{link !== null && <> · as a link: {link} characters</>}
      </figcaption>
      <pre>
        <code>{text}</code>
      </pre>
    </figure>
  );
}

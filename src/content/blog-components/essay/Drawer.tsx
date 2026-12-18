"use client";

// On a narrow screen the panel is a drawer along the bottom of the window:
// closed, only this handle shows, and the text has the screen. A line in the
// text that acts on the panel opens it (pointAtPanel). Without the script the
// panel stays a strip above the text (essay.css), so nothing here is needed.

import { useEffect, useRef, useState } from "react";

export default function Drawer({ label }: { label: string }) {
  const handle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const panel = handle.current?.closest(".essay-panel");
    if (!panel) return;
    panel.setAttribute("data-drawer", "");
    const seen = new MutationObserver(() => setOpen(panel.hasAttribute("data-open")));
    seen.observe(panel, { attributes: true, attributeFilter: ["data-open"] });
    return () => seen.disconnect();
  }, []);

  const toggle = () => handle.current?.closest(".essay-panel")?.toggleAttribute("data-open");

  return (
    <button type="button" ref={handle} className="essay-drawer-handle mono" aria-expanded={open} onClick={toggle}>
      <span>{label}</span>
      <span aria-hidden="true">{open ? "Hide ↓" : "Show ↑"}</span>
    </button>
  );
}

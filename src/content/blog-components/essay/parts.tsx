// What every interactive essay shares: its contents, the text beside its pinned
// panel (a drawer along the bottom on a narrow screen), a decision, and a contract.
// Server-rendered: every word is in the HTML.

import type { ReactNode } from "react";
import Contents from "./Contents";
import Drawer from "./Drawer";
import { contentsOf } from "./headings";
import "./essay.css";

export function EssayLayout({ label, panel, children }: { label: string; panel: ReactNode; children?: ReactNode }) {
  return (
    <div className="essay">
      <Contents parts={contentsOf(children)} />
      <aside className="essay-panel" aria-label={label}>
        <Drawer label={label} />
        {panel}
      </aside>
      <div className="essay-text">{children}</div>
    </div>
  );
}

/**
 * Where a section's scene begins: the panel shows it once the reader gets
 * here, and this line points at the panel. `button` plays it again.
 */
export function SceneCue({ name, title, button }: { name: string; title: string; button: ReactNode }) {
  return (
    <div className="essay-scene" data-essay-scene={name}>
      <p>
        On the display <span className="essay-scene-beside">to the right</span>
        <span className="essay-scene-above">below</span>: <b>{title}</b>
      </p>
      {button}
    </div>
  );
}

/** A decision, with what was turned down. */
export function Decision({ turnedDown, children }: { turnedDown?: string; children?: ReactNode }) {
  return (
    <aside className="essay-decision">
      <p className="essay-label mono">Decision</p>
      <div>{children}</div>
      {turnedDown && (
        <p className="essay-turned-down">
          <span className="mono">Turned down:</span> {turnedDown}
        </p>
      )}
    </aside>
  );
}

/** A contract: the code at a seam, with the file it lives in. */
export function Contract({ file, children }: { file: string; children?: ReactNode }) {
  return (
    <figure className="essay-contract">
      <figcaption className="essay-label mono">
        Contract · <code>{file}</code>
      </figcaption>
      {children}
    </figure>
  );
}

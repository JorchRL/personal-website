// Small pieces the panels share: a dock's tab strip (one tab or several,
// with a note on the right and an optional collapse button), and the menu of
// node kinds that "Add" opens.

import type { ReactNode } from "react";
import { KINDS, type Category } from "../core/kinds";
import type { Editor } from "../editor/editor";

type Tab<T extends string> = { id: T; label: string };

export function PanelTabs<T extends string>({
  tabs,
  active,
  onPick,
  meta,
  hot,
  collapse,
  idPrefix = "ev-h",
}: {
  tabs: Tab<T>[];
  active: T;
  onPick?: (id: T) => void;
  meta?: ReactNode;
  hot?: boolean;
  collapse?: { open: boolean; label: string; onToggle?: () => void };
  idPrefix?: string;
}) {
  const single = tabs.length === 1;
  return (
    <div className="ev-tabs">
      {single ? (
        <h2 className={hot ? "ev-tab hot" : "ev-tab"} id={`${idPrefix}-${tabs[0].id}`}>
          <i aria-hidden="true" />
          {tabs[0].label}
        </h2>
      ) : (
        // Toggle buttons rather than ARIA tabs: the dock shows one panel at a time, picked by name.
        <div role="group" className="ev-tablist" aria-label={`${tabs.map((t) => t.label).join(", ")} panels`}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              id={`${idPrefix}-${t.id}`}
              aria-pressed={t.id === active}
              className={t.id === active ? "ev-tab on" : "ev-tab"}
              disabled={!onPick}
              onClick={onPick ? () => onPick(t.id) : undefined}
            >
              <i aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
      )}
      {meta !== undefined && <span className="ev-tab-meta">{meta}</span>}
      {collapse && (
        <button
          type="button"
          className="ev-collapse"
          aria-expanded={collapse.open}
          aria-label={collapse.label}
          title={collapse.label}
          disabled={!collapse.onToggle}
          onClick={collapse.onToggle}
        >
          {collapse.open ? "–" : "+"}
        </button>
      )}
    </div>
  );
}

const GROUPS: { category: Category; label: string }[] = [
  { category: "shape", label: "Shapes" },
  { category: "container", label: "Groups and modifiers" },
  { category: "light", label: "Lights" },
  { category: "camera", label: "Camera" },
];

/** The kinds a visitor can add, grouped; a pick adds one at the view's target, into or after the selection. */
export function AddMenu({ on }: { on: Editor }) {
  return (
    <div className="ev-menu ev-addmenu" role="menu" aria-label="Add a node">
      {GROUPS.map((g) => (
        <div key={g.category} role="group" aria-label={g.label}>
          <span className="ev-menu-cap">{g.label}</span>
          {KINDS.filter((k) => k.category === g.category).map((k) => (
            <button
              key={k.kind}
              type="button"
              role="menuitem"
              onClick={() => {
                on.setMenu(null);
                on.add(k.kind);
              }}
            >
              <span className="g" aria-hidden="true">
                {k.glyph}
              </span>
              {k.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

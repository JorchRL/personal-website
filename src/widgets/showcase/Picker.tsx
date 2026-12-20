"use client";

// The showcase's list (src/widgets/showcase): every item is a row, and the
// selected row's figure shows beside the list (under its row on a phone).
// The server renders every row and figure; this only marks which one is
// selected, from a click on a row or from an address that names an item.
// Without JavaScript the first item shows, and a row's link (#id) shows its
// own through :target.

import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  /** Each item's id, in order, space separated. */
  ids: string;
  /** Older addresses that open an item, as "alias=id", space separated. */
  aliases: string;
  count: number;
  children: ReactNode;
};

export function Picker({ ids, aliases, count, children }: Props) {
  const ref = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const list = ids.split(" ");
    const named = new Map(
      aliases
        .split(" ")
        .filter(Boolean)
        .map((pair) => pair.split("=") as [string, string]),
    );
    const items = [...root.children] as HTMLElement[];

    const show = (i: number) => {
      items.forEach((item, j) => {
        item.toggleAttribute("data-current", j === i);
        item.querySelector(".sc-row")?.setAttribute("aria-current", j === i ? "true" : "false");
      });
    };
    const fromHash = () => {
      const name = decodeURIComponent(location.hash.slice(1));
      const i = list.indexOf(named.get(name) ?? name);
      if (i < 0) return;
      show(i);
      // The item itself lays out no box (display: contents), so the browser
      // cannot scroll to it: bring its row to the top.
      items[i].querySelector(".sc-row")?.scrollIntoView({ block: "start", behavior: "instant" });
    };
    const onClick = (event: MouseEvent) => {
      const row = (event.target as Element).closest<HTMLAnchorElement>("a.sc-row");
      if (!row || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      const i = items.findIndex((item) => item.contains(row));
      show(i);
      history.replaceState(history.state, "", `#${list[i]}`);
    };

    root.dataset.on = "";
    fromHash();
    root.addEventListener("click", onClick);
    window.addEventListener("hashchange", fromHash);
    return () => {
      root.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", fromHash);
      delete root.dataset.on;
    };
  }, [ids, aliases]);

  return (
    <ol ref={ref} className="sc" style={{ "--n": count } as React.CSSProperties}>
      {children}
    </ol>
  );
}

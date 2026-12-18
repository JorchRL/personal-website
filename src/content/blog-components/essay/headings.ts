// An essay's headings, read from its rendered parts: the h2s with the h3s under
// each. They need an id (Mdx.tsx gives every heading one). Pure.

import { Children, isValidElement, type ReactNode } from "react";

export interface Entry {
  id: string;
  text: string;
}
export interface Part extends Entry {
  under: Entry[];
}

const textOf = (node: ReactNode): string =>
  Children.toArray(node)
    .map((n) =>
      isValidElement<{ children?: ReactNode }>(n) ? textOf(n.props.children) : typeof n === "object" ? "" : String(n),
    )
    .join("");

export function contentsOf(children: ReactNode): Part[] {
  const parts: Part[] = [];
  for (const node of Children.toArray(children)) {
    if (!isValidElement<{ id?: string; children?: ReactNode }>(node)) continue;
    const { id, children: inside } = node.props;
    if (!id) continue;
    const entry = { id, text: textOf(inside) };
    if (node.type === "h2") parts.push({ ...entry, under: [] });
    else if (node.type === "h3") parts.at(-1)?.under.push(entry);
  }
  return parts;
}

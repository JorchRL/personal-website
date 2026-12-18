// Marks each block of a post's text with the lines it comes from
// (data-lines="12-15", counted in the body, under the frontmatter), so the
// in-place editor (EditText.tsx) knows what a click on it edits. Used only
// under `pnpm dev`: no built page carries the marks.

import type { Element, Root } from "hast";

const BLOCK = /^(p|h[1-6]|table)$/;

/** Whether pages are rendered for editing: the dev server only. */
export const editing = process.env.NODE_ENV === "development";

type Parent = { children?: unknown[] };

export function sourceLines(tree: Root) {
  const visit = (parent: Parent) => {
    for (const child of (parent.children ?? []) as Element[]) {
      const at = child.position;
      if (child.type === "element" && at) {
        if (BLOCK.test(child.tagName)) mark(child, at.start.line, at.end.line);
        else if (child.tagName === "li") {
          // A loose item holds paragraphs, marked on their own. A tight one is
          // its own text, up to a list inside it.
          const inner = child.children.filter((c): c is Element => c.type === "element");
          if (!inner.some((c) => c.tagName === "p")) {
            const nested = inner.find((c) => /^[uo]l$/.test(c.tagName))?.position?.start.line;
            mark(child, at.start.line, nested && nested > at.start.line ? nested - 1 : at.end.line);
          }
        }
      }
      visit(child);
    }
  };
  visit(tree);
}

function mark(node: Element, from: number, to: number) {
  node.properties = { ...node.properties, dataLines: `${from}-${to}` };
}

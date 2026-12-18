// From a click to what a note points at, and back to its place on the page.

import type { Target } from "./notes-file";

const short = (text: string | null | undefined, length: number) =>
  (text ?? "").replace(/\s+/g, " ").trim().slice(0, length);
const textOf = (el: Element) => short((el as HTMLElement).innerText || el.getAttribute("aria-label"), 160);

/** A CSS path to the element, from the nearest id that a person wrote. */
export function pathTo(el: Element): string {
  const parts: string[] = [];
  for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) {
    if (/^[a-z][\w-]*$/i.test(at.id) && document.querySelectorAll(`#${at.id}`).length === 1) {
      parts.unshift(`#${at.id}`);
      return parts.join(" > ");
    }
    const tag = at.localName;
    const same = [...(at.parentElement?.children ?? [])].filter((other) => other.localName === tag);
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(at) + 1})` : tag);
  }
  return ["body", ...parts].join(" > ");
}

/** In a figure, such as a toy, the text it shows: which screen it is on. Elsewhere, the heading above. */
function aroundOf(el: Element): string {
  const figure = el.closest<HTMLElement>(".frame, figure");
  if (figure) return short(figure.innerText, 400);
  const above = [...document.querySelectorAll<HTMLElement>("h1, h2, h3")].filter(
    (heading) => heading.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
  return short(above.at(-1)?.innerText, 400);
}

export function targetAt(el: Element, clientX: number, clientY: number): Target {
  const box = el.getBoundingClientRect();
  const quote = short(getSelection()?.toString(), 600);
  return {
    selector: pathTo(el),
    x: box.width ? (clientX - box.left) / box.width : 0,
    y: box.height ? (clientY - box.top) / box.height : 0,
    text: textOf(el),
    ...(quote && { quote }),
    around: aroundOf(el),
  };
}

/** The element a note points at, or null when this page, or this screen of a toy, doesn't show it. */
export function find(target: Target): Element | null {
  const at = document.querySelector(target.selector);
  if (at && (!target.text || textOf(at) === target.text)) return at;
  // Moved by an edit above it: the element of its kind with the same words.
  const tag = target.selector.match(/([a-z][\w-]*)(:nth-of-type\(\d+\))?$/)?.[1];
  const moved =
    tag && target.text && !target.selector.endsWith(`#${tag}`)
      ? [...document.querySelectorAll(tag)].find((el) => textOf(el) === target.text)
      : undefined;
  // Or its words changed, perhaps because the note asked for it.
  return moved ?? at;
}

/** Its place in the window. */
export function placeOf(target: Target): { left: number; top: number } | null {
  const box = find(target)?.getBoundingClientRect();
  if (!box || (box.width === 0 && box.height === 0)) return null;
  return { left: box.left + target.x * box.width, top: box.top + target.y * box.height };
}

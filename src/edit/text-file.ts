// A content file as the in-place editor sees it: its frontmatter, left alone,
// and the lines of its body. Pure functions; the route that reads and writes
// the file is src/app/dev/text/route.dev.ts.

import { createHash } from "node:crypto";

/** The files the editor may change: posts and work pages. */
export const EDITABLE = /^content\/(blog|work)\/[\w-][\w.-]*\.mdx?$/;

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

/** Which text a page was rendered from: a save against any other is refused. */
export const versionOf = (raw: string): string => createHash("sha1").update(raw).digest("hex").slice(0, 12);

export function splitFile(raw: string): { head: string; body: string } {
  const head = raw.match(FRONTMATTER)?.[0] ?? "";
  return { head, body: raw.slice(head.length) };
}

/** Lines `from` to `to` of the body, counted from 1, both included. */
export function readLines(raw: string, from: number, to: number): string {
  return lines(raw, from, to).body.slice(from - 1, to).join("\n");
}

/** The file with those lines replaced by `text`; with no text, the block goes, and the blank line after it. */
export function replaceLines(raw: string, from: number, to: number, text: string): string {
  const { head, body } = lines(raw, from, to);
  const clean = text.replace(/\r\n/g, "\n").replace(/^\n+|\s+$/g, "");
  const end = clean === "" && body[to]?.trim() === "" ? to + 1 : to;
  body.splice(from - 1, end - from + 1, ...(clean === "" ? [] : clean.split("\n")));
  return head + body.join("\n");
}

function lines(raw: string, from: number, to: number): { head: string; body: string[] } {
  const { head, body } = splitFile(raw);
  const all = body.split("\n");
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > all.length) {
    throw new RangeError(`no lines ${from}-${to}`);
  }
  return { head, body: all };
}

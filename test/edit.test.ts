// The in-place editor and the notes (src/edit/): what the editor may change in a
// content file, which lines each block of text says it comes from, and what
// becomes of a note.

import { existsSync, readFileSync } from "node:fs";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import { sourceLines } from "@/edit/source-lines";
import { applyChange, type Change } from "@/edit/notes-file";
import { EDITABLE, readLines, replaceLines } from "@/edit/text-file";

const RAW = "---\ntitle: x\n---\n\nOne\nstill one.\n\nTwo.\n\nThree.\n";

describe("a content file's lines", () => {
  it("are read and replaced by body line, the frontmatter left alone", () => {
    expect(readLines(RAW, 2, 3)).toBe("One\nstill one.");
    expect(replaceLines(RAW, 2, 3, "1.")).toBe("---\ntitle: x\n---\n\n1.\n\nTwo.\n\nThree.\n");
    expect(replaceLines(RAW, 5, 5, "Two.\n\nAnd a half.\n")).toBe(RAW.replace("Two.", "Two.\n\nAnd a half."));
    expect(replaceLines(RAW, 2, 3, readLines(RAW, 2, 3))).toBe(RAW);
  });

  it("go with the blank line after them when the text is emptied", () => {
    expect(replaceLines(RAW, 5, 5, " \n")).toBe("---\ntitle: x\n---\n\nOne\nstill one.\n\nThree.\n");
  });

  it("outside the body are refused", () => {
    for (const [from, to] of [[0, 1], [3, 2], [1, 99], [NaN, 1]]) {
      expect(() => readLines(RAW, from, to)).toThrow(RangeError);
    }
  });
});

describe("the files it may change", () => {
  it("are posts and work pages, nothing else", () => {
    expect(EDITABLE.test("content/blog/paint-with-waves.mdx")).toBe(true);
    expect(EDITABLE.test("content/work/lumen.md")).toBe(true);
    for (const file of ["content/site.ts", "content/blog/../site.ts", "content/blog/../../x.md", "/etc/x.md", "content/blog/a/b.md", "src/x.mdx"]) {
      expect(EDITABLE.test(file), file).toBe(false);
    }
  });
});

describe("a block of text", () => {
  it("carries its lines: paragraphs, headings, and a list item up to the list inside it", () => {
    const html = String(
      unified().use(remarkParse).use(remarkRehype).use(() => sourceLines).use(rehypeStringify).processSync("# A\n\nOne\ntwo\n\n- x\n  - y\n- z\n"),
    );
    expect(html).toContain('<h1 data-lines="1-1">');
    expect(html).toContain('<p data-lines="3-4">');
    expect(html).toMatch(/<li data-lines="6-6">x\n<ul>\n<li data-lines="7-7">y/);
    expect(html).toContain('<li data-lines="8-8">z');
  });
});

describe("a note on a page", () => {
  const now = { id: "a", at: "2026-12-15T12:00:00.000Z" };
  const target = { selector: "#main > p", x: 0.5, y: 0.5, text: "One", around: "A" };
  const add: Change = { op: "add", page: "/blog/x", viewport: "1440x900", target, note: " Shorter. " };
  const left = applyChange([], add, now);

  it("is left open, answered, and open again once its words change", () => {
    expect(left).toEqual([{ ...now, page: "/blog/x", viewport: "1440x900", target, note: "Shorter.", status: "open" }]);
    const answered = applyChange(left, { op: "answer", id: "a", reply: "Cut in half." }, now);
    expect(answered[0]).toMatchObject({ status: "done", reply: "Cut in half.", note: "Shorter." });
    const again = applyChange(answered, { op: "edit", id: "a", note: "Shorter still." }, now);
    expect(again[0]).toMatchObject({ status: "open", reply: undefined, note: "Shorter still." });
    expect(applyChange(again, { op: "remove", id: "a" }, now)).toEqual([]);
  });

  it("is refused when empty, or when it is not there", () => {
    expect(() => applyChange([], { ...add, note: " " }, now)).toThrow("empty");
    expect(() => applyChange(left, { op: "answer", id: "b", reply: "x" }, now)).toThrow("no note b");
  });
});

describe("the routes that write", () => {
  it("have a name only the dev server treats as a route", () => {
    for (const route of ["text", "notes"]) {
      expect(existsSync(`src/app/dev/${route}/route.dev.ts`)).toBe(true);
      expect(existsSync(`src/app/dev/${route}/route.ts`)).toBe(false);
    }
    expect(readFileSync("next.config.ts", "utf8")).toContain('process.env.NODE_ENV === "development" ? ["dev.ts"] : []');
  });
});

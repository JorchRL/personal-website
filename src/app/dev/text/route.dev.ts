// The in-place editor's route: reads a block of a post's source, saves it, and
// undoes the last save. It exists only under `pnpm dev`: next.config.ts adds
// the `.dev.ts` page extension there alone, so no build has this route. It
// answers only requests made to localhost from the site's own pages.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { compileMdx } from "@/content/Mdx";
import { refused, reply } from "@/edit/local-only";
import { EDITABLE, readLines, replaceLines, splitFile, versionOf } from "@/edit/text-file";

export const dynamic = "force-dynamic";

type Save = { was: string; now: string };
// Kept on globalThis: the dev server reloads this module when it changes.
const saves = ((globalThis as { textSaves?: Map<string, Save[]> }).textSaves ??= new Map<string, Save[]>());

const STALE = "The file changed since this page was drawn. Try again.";

const fileAt = (name: string): string => {
  if (!EDITABLE.test(name)) throw new Error(`not an editable file: ${name}`);
  return path.join(process.cwd(), name);
};

export async function GET(request: Request) {
  const no = refused(request);
  if (no) return no;
  const query = new URL(request.url).searchParams;
  try {
    const raw = readFileSync(fileAt(query.get("file") ?? ""), "utf8");
    if (versionOf(raw) !== query.get("version")) return reply({ error: STALE }, 409);
    return reply({ text: readLines(raw, Number(query.get("from")), Number(query.get("to"))) });
  } catch (error) {
    return reply({ error: (error as Error).message }, 400);
  }
}

export async function POST(request: Request) {
  const no = refused(request);
  if (no) return no;
  try {
    const { file, version, from, to, text, undo } = (await request.json()) as {
      file: string;
      version: string;
      from: number;
      to: number;
      text: string;
      undo?: boolean;
    };
    const at = fileAt(file);
    const raw = readFileSync(at, "utf8");
    const done = saves.get(file) ?? [];
    if (undo) {
      const last = done.at(-1);
      if (last?.now !== raw) return reply({ error: "Nothing to undo, or the file changed since." }, 409);
      writeFileSync(at, last.was);
      done.pop();
      return reply({ undo: done.length });
    }
    if (versionOf(raw) !== version) return reply({ error: STALE }, 409);
    const now = replaceLines(raw, from, to, text);
    if (now !== raw) {
      // A mistake in MDX would break the whole page: it is refused, with the reason.
      if (file.endsWith(".mdx")) {
        const { head, body } = splitFile(now);
        await compileMdx({
          slug: path.basename(file, ".mdx"),
          body,
          file,
          bodyStart: head.split("\n").length - 1,
        });
      }
      writeFileSync(at, now);
      saves.set(file, [...done, { was: raw, now }]);
    }
    return reply({ undo: saves.get(file)?.length ?? 0 });
  } catch (error) {
    return reply({ error: (error as Error).message }, 400);
  }
}

// The notes left on the site's pages (src/edit/Notes.tsx), kept in
// .notes/notes.json, which git ignores. Like the text editor's route, it exists
// only under `pnpm dev` (next.config.ts) and answers only localhost.

import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { refused, reply } from "@/edit/local-only";
import { applyChange, type Change, type Note } from "@/edit/notes-file";

export const dynamic = "force-dynamic";

const FILE = path.join(process.cwd(), ".notes", "notes.json");
const read = (): Note[] => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : []);

export async function GET(request: Request) {
  return refused(request) ?? reply({ notes: read() });
}

export async function POST(request: Request) {
  const no = refused(request);
  if (no) return no;
  try {
    const change = (await request.json()) as Change;
    const notes = applyChange(read(), change, { id: randomUUID().slice(0, 8), at: new Date().toISOString() });
    mkdirSync(path.dirname(FILE), { recursive: true });
    // Written beside it and moved into place: a reader never sees half a file.
    writeFileSync(`${FILE}.tmp`, `${JSON.stringify(notes, null, 2)}\n`);
    renameSync(`${FILE}.tmp`, FILE);
    return reply({ notes });
  } catch (error) {
    return reply({ error: (error as Error).message }, 400);
  }
}

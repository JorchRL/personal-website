// Notes left on the site's pages for an agent to act on: what one holds, and
// what each request does to the list. Pure; the route that keeps them in
// .notes/notes.json is src/app/dev/notes/route.dev.ts.

/** What a note points at: enough to find it again on the page, and in the code. */
export type Target = {
  /** A CSS path to the element. */
  selector: string;
  /** Where in it, as a fraction of its width and height. */
  x: number;
  y: number;
  /** The element's own text, cut short. */
  text: string;
  /** The words selected when the note was left, if any. */
  quote?: string;
  /** The heading above it or, in a figure, the text it shows: which screen of a toy. */
  around: string;
};

export type Note = {
  id: string;
  at: string;
  page: string;
  /** The window, as "1440x900". */
  viewport: string;
  target: Target;
  note: string;
  status: "open" | "done";
  /** What was done about it, from whoever did it. */
  reply?: string;
};

export type Change =
  | { op: "add"; page: string; viewport: string; target: Target; note: string }
  | { op: "edit"; id: string; note: string }
  | { op: "answer"; id: string; reply: string }
  | { op: "remove"; id: string };

export function applyChange(notes: Note[], change: Change, now: { id: string; at: string }): Note[] {
  const words = (text: unknown): string => {
    if (typeof text !== "string" || text.trim() === "") throw new Error("the note is empty");
    return text.trim();
  };
  if (change.op === "add") {
    const { page, viewport, target } = change;
    if (!page?.startsWith("/") || !target?.selector) throw new Error("a note needs its page and what it points at");
    return [...notes, { ...now, page, viewport, target, note: words(change.note), status: "open" }];
  }
  if (!notes.some((note) => note.id === change.id)) throw new Error(`no note ${change.id}`);
  const update = (fields: Partial<Note>) => notes.map((note) => (note.id === change.id ? { ...note, ...fields } : note));
  switch (change.op) {
    case "edit":
      // Changed words are a new request: it opens again, without the old answer.
      return update({ note: words(change.note), status: "open", reply: undefined });
    case "answer":
      return update({ status: "done", reply: words(change.reply) });
    case "remove":
      return notes.filter((note) => note.id !== change.id);
    default:
      throw new Error("unknown change");
  }
}

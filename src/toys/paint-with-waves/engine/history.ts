// Copied from the toys project (src/toys/paint-with-waves/history.ts) by its tools/sync-site.mjs: change it there.
// Undo as a history of designs. The toy edits its design live while a drag
// lasts, then commits it here once the edit is done. Each commit keeps a
// copy, so undo is "go back to the previous copy": no edit needs to know how
// to reverse itself. A design is a few kilobytes, so a hundred copies cost
// little.

export interface History<T> {
  /** Records a finished edit. One equal to the present is not recorded. */
  commit(next: T): void;
  /** The state before the present, or null at the start. A copy. */
  undo(): T | null;
  /** The state undone last, or null. A copy. */
  redo(): T | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export function createHistory<T>(initial: T, limit = 100): History<T> {
  const past: string[] = [];
  const future: string[] = [];
  let present = JSON.stringify(initial);
  return {
    commit(next) {
      const text = JSON.stringify(next);
      if (text === present) return;
      past.push(present);
      if (past.length > limit) past.shift();
      present = text;
      future.length = 0;
    },
    undo() {
      const before = past.pop();
      if (before === undefined) return null;
      future.push(present);
      present = before;
      return JSON.parse(present) as T;
    },
    redo() {
      const after = future.pop();
      if (after === undefined) return null;
      past.push(present);
      present = after;
      return JSON.parse(present) as T;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
  };
}

// Every edit is a command: plain data that says what changes. Applying one
// returns the new scene and the command that undoes it (computed from the
// scene as it was), so undo and redo are the same operation run on a stack.
// A gesture (a drag of a gizmo or a scrub of a field) sends many commands
// under one merge key; the history keeps one entry for it, with the first
// inverse and the last forward command, so one undo takes the whole drag back.

import { DEFAULT_ENVIRONMENT, find, getPath, insertNode, isAncestor, mapNode, removeNode, setPath, canHaveChildren } from "./scene";
import type { Environment, Scene, SceneNode } from "./scene";

export type Command =
  | { type: "set"; id: string; path: string; value: unknown }
  | { type: "insert"; parent: string | null; index: number; node: SceneNode }
  | { type: "remove"; id: string }
  | { type: "move"; id: string; parent: string | null; index: number }
  | { type: "environment"; key: keyof Environment; value: unknown }
  | { type: "replace"; scene: Scene }
  | { type: "batch"; commands: Command[] };

export class CommandError extends Error {}

/** Applies a command; returns the new scene and the command that takes it back. */
export function apply(scene: Scene, cmd: Command): { scene: Scene; inverse: Command } {
  switch (cmd.type) {
    case "set": {
      const loc = find(scene, cmd.id);
      if (!loc) throw new CommandError(`No node ${cmd.id}`);
      const old = structuredCloneOrSame(getPath(loc.node, cmd.path));
      return {
        scene: mapNode(scene, cmd.id, (n) => setPath(n, cmd.path, cmd.value)),
        inverse: { type: "set", id: cmd.id, path: cmd.path, value: old },
      };
    }
    case "insert": {
      if (find(scene, cmd.node.id)) throw new CommandError(`Id ${cmd.node.id} is taken`);
      if (cmd.parent !== null) {
        const p = find(scene, cmd.parent);
        if (!p || !canHaveChildren(p.node)) throw new CommandError(`${cmd.parent} cannot hold children`);
      }
      return {
        scene: insertNode(scene, cmd.parent, cmd.index, cmd.node),
        inverse: { type: "remove", id: cmd.node.id },
      };
    }
    case "remove": {
      const loc = find(scene, cmd.id);
      if (!loc) throw new CommandError(`No node ${cmd.id}`);
      return {
        scene: removeNode(scene, cmd.id),
        inverse: { type: "insert", parent: loc.parent?.id ?? null, index: loc.index, node: loc.node },
      };
    }
    case "move": {
      const loc = find(scene, cmd.id);
      if (!loc) throw new CommandError(`No node ${cmd.id}`);
      if (cmd.parent !== null) {
        if (cmd.parent === cmd.id || isAncestor(scene, cmd.id, cmd.parent))
          throw new CommandError("A node cannot go inside itself");
        const p = find(scene, cmd.parent);
        if (!p || !canHaveChildren(p.node)) throw new CommandError(`${cmd.parent} cannot hold children`);
      }
      const without = removeNode(scene, cmd.id);
      return {
        scene: insertNode(without, cmd.parent, cmd.index, loc.node),
        inverse: { type: "move", id: cmd.id, parent: loc.parent?.id ?? null, index: loc.index },
      };
    }
    case "environment": {
      const env = scene.environment ?? DEFAULT_ENVIRONMENT;
      return {
        scene: { ...scene, environment: { ...env, [cmd.key]: cmd.value } },
        inverse: { type: "environment", key: cmd.key, value: env[cmd.key] },
      };
    }
    case "replace":
      return { scene: cmd.scene, inverse: { type: "replace", scene } };
    case "batch": {
      let s = scene;
      const inverses: Command[] = [];
      for (const c of cmd.commands) {
        const r = apply(s, c);
        s = r.scene;
        inverses.unshift(r.inverse);
      }
      return { scene: s, inverse: { type: "batch", commands: inverses } };
    }
  }
}

function structuredCloneOrSame<T>(v: T): T {
  return v !== null && typeof v === "object" ? structuredClone(v) : v;
}

export type Entry = {
  label: string;
  forward: Command;
  inverse: Command;
  /** Commands under the same key, while the entry is open, fold into it. */
  mergeKey?: string;
  open: boolean;
  /** The selection before and after, so undo puts it back too. */
  selBefore: string | null;
  selAfter: string | null;
};

/** The undo and redo stacks. */
export class History {
  undoStack: Entry[] = [];
  redoStack: Entry[] = [];
  constructor(private limit = 200) {}

  /**
   * Runs a command and records it. With a merge key equal to the open top
   * entry's, the entry keeps its inverse and takes the new forward command.
   */
  execute(
    scene: Scene,
    cmd: Command,
    label: string,
    opts: { mergeKey?: string; selBefore?: string | null; selAfter?: string | null } = {},
  ): Scene {
    const { scene: next, inverse } = apply(scene, cmd);
    const top = this.undoStack[this.undoStack.length - 1];
    if (opts.mergeKey && top && top.open && top.mergeKey === opts.mergeKey) {
      top.forward = cmd;
      top.selAfter = opts.selAfter ?? top.selAfter;
    } else {
      this.close();
      this.undoStack.push({
        label,
        forward: cmd,
        inverse,
        mergeKey: opts.mergeKey,
        open: !!opts.mergeKey,
        selBefore: opts.selBefore ?? null,
        selAfter: opts.selAfter ?? opts.selBefore ?? null,
      });
      if (this.undoStack.length > this.limit) this.undoStack.shift();
    }
    this.redoStack.length = 0;
    return next;
  }

  /** Ends the current gesture: the next command starts a new entry. */
  close() {
    const top = this.undoStack[this.undoStack.length - 1];
    if (top) top.open = false;
  }

  /** Takes back an open gesture as if it never happened (Escape during a drag). */
  abort(scene: Scene): Scene | null {
    const top = this.undoStack[this.undoStack.length - 1];
    if (!top || !top.open) return null;
    this.undoStack.pop();
    return apply(scene, top.inverse).scene;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  undo(scene: Scene): { scene: Scene; entry: Entry } | null {
    const e = this.undoStack.pop();
    if (!e) return null;
    e.open = false;
    const r = apply(scene, e.inverse);
    // The forward command is re-derived on redo from the scene as it then is.
    this.redoStack.push({ ...e, inverse: r.inverse });
    return { scene: r.scene, entry: e };
  }

  redo(scene: Scene): { scene: Scene; entry: Entry } | null {
    const e = this.redoStack.pop();
    if (!e) return null;
    const r = apply(scene, e.inverse);
    this.undoStack.push({ ...e, inverse: r.inverse, forward: e.inverse });
    return { scene: r.scene, entry: e };
  }

  clear() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}

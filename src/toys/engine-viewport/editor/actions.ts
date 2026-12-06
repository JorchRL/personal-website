// Every action the editor offers, as data: an id, a label, the menu it sits
// in, its keyboard shortcut and what it does. The menus, the command palette,
// the help overlay and the keyboard all read this one list, so a new action
// shows up everywhere at once. Shortcuts follow common editors: W/E/R for the
// gizmos, F to focus, Ctrl+D to duplicate, F2 to rename, Ctrl+K for commands.
// "Ctrl" means Command on a Mac.

import { EXAMPLES } from "../core/examples";
import { KINDS } from "../core/kinds";
import { VIEW_MODES } from "../render/glsl";
import type { Editor } from "./editor";
import { TOGGLE_NAMES, type Toggles, type UiState } from "./state";

export type Action = {
  id: string;
  label: string;
  menu: "File" | "Edit" | "Add" | "View" | "Render" | "Help";
  keys?: string[];
  run: (e: Editor) => void;
  /** Greyed out in the menus when false. */
  enabled?: (s: UiState) => boolean;
  /** Shown checked in the menus. */
  checked?: (s: UiState) => boolean;
};

const hasSel = (s: UiState) => s.selection !== null;

export const ACTIONS: Action[] = [
  // ---- file ----
  ...EXAMPLES.map(
    (ex): Action => ({ id: `file.example.${ex.id}`, label: `Open example: ${ex.label}`, menu: "File", run: (e) => e.loadExample(ex.id) }),
  ),
  { id: "file.share", label: "Copy a link to this scene", menu: "File", run: (e) => void e.shareLink() },
  {
    id: "file.copy",
    label: "Copy the scene file (JSON)",
    menu: "File",
    run: (e) => void e.copyText(e.state.json.text, "the scene file"),
  },
  { id: "file.edit", label: "Edit the scene file", menu: "File", run: (e) => e.setLayout({ bottomOpen: true, bottomTab: "file" }) },
  { id: "file.reset", label: "Reset everything (clears the autosave)", menu: "File", run: (e) => e.reset() },

  // ---- edit ----
  { id: "edit.undo", label: "Undo", menu: "Edit", keys: ["Ctrl+Z"], run: (e) => e.undo(), enabled: (s) => s.history.index > 0 },
  {
    id: "edit.redo",
    label: "Redo",
    menu: "Edit",
    keys: ["Ctrl+Shift+Z", "Ctrl+Y"],
    run: (e) => e.redo(),
    enabled: (s) => s.history.index < s.history.labels.length,
  },
  { id: "edit.copy", label: "Copy", menu: "Edit", keys: ["Ctrl+C"], run: (e) => void copyToClipboard(e, false), enabled: hasSel },
  { id: "edit.cut", label: "Cut", menu: "Edit", keys: ["Ctrl+X"], run: (e) => void copyToClipboard(e, true), enabled: hasSel },
  { id: "edit.paste", label: "Paste", menu: "Edit", keys: ["Ctrl+V"], run: (e) => void pasteFromClipboard(e) },
  { id: "edit.duplicate", label: "Duplicate", menu: "Edit", keys: ["Ctrl+D"], run: (e) => e.duplicate(), enabled: hasSel },
  { id: "edit.delete", label: "Delete", menu: "Edit", keys: ["Delete", "Backspace"], run: (e) => e.remove(), enabled: hasSel },
  { id: "edit.rename", label: "Rename", menu: "Edit", keys: ["F2"], run: (e) => e.startRename(), enabled: hasSel },
  { id: "edit.hide", label: "Hide or show", menu: "Edit", keys: ["H"], run: (e) => e.toggleHidden(), enabled: hasSel },
  { id: "edit.group", label: "Group", menu: "Edit", keys: ["Ctrl+G"], run: (e) => e.wrap("group"), enabled: hasSel },
  { id: "edit.wrap.mirror", label: "Wrap in a mirror", menu: "Edit", run: (e) => e.wrap("mirror"), enabled: hasSel },
  { id: "edit.wrap.repeat", label: "Wrap in a repeat", menu: "Edit", run: (e) => e.wrap("repeat"), enabled: hasSel },
  { id: "edit.wrap.twist", label: "Wrap in a twist", menu: "Edit", run: (e) => e.wrap("twist"), enabled: hasSel },
  { id: "edit.wrap.bend", label: "Wrap in a bend", menu: "Edit", run: (e) => e.wrap("bend"), enabled: hasSel },
  { id: "edit.up", label: "Move up", menu: "Edit", keys: ["Alt+ArrowUp"], run: (e) => e.reorder(-1), enabled: hasSel },
  { id: "edit.down", label: "Move down", menu: "Edit", keys: ["Alt+ArrowDown"], run: (e) => e.reorder(1), enabled: hasSel },
  { id: "edit.indent", label: "Into the group above", menu: "Edit", keys: ["Alt+ArrowRight"], run: (e) => e.indent(1), enabled: hasSel },
  { id: "edit.outdent", label: "Out of its group", menu: "Edit", keys: ["Alt+ArrowLeft"], run: (e) => e.indent(-1), enabled: hasSel },
  { id: "edit.deselect", label: "Select nothing", menu: "Edit", keys: ["Escape"], run: (e) => e.select(null), enabled: hasSel },
  { id: "tool.translate", label: "Move tool", menu: "Edit", keys: ["W"], run: (e) => e.setGizmo("translate"), checked: (s) => s.gizmo === "translate" },
  { id: "tool.rotate", label: "Rotate tool", menu: "Edit", keys: ["E"], run: (e) => e.setGizmo("rotate"), checked: (s) => s.gizmo === "rotate" },
  { id: "tool.scale", label: "Scale tool", menu: "Edit", keys: ["R"], run: (e) => e.setGizmo("scale"), checked: (s) => s.gizmo === "scale" },
  { id: "tool.space", label: "Local axes for the gizmo", menu: "Edit", keys: ["X"], run: (e) => e.toggleSpace(), checked: (s) => s.space === "local" },
  { id: "tool.snap", label: "Snapping (hold Ctrl to flip)", menu: "Edit", run: (e) => e.toggleSnapping(), checked: (s) => s.snapping },

  // ---- add ----
  ...KINDS.map((k): Action => ({ id: `add.${k.kind}`, label: `Add ${k.label.toLowerCase()}`, menu: "Add", run: (e) => e.add(k.kind) })),

  // ---- view ----
  { id: "view.focus", label: "Focus the selection", menu: "View", keys: ["F"], run: (e) => e.focusSelection() },
  { id: "view.all", label: "Frame the whole scene", menu: "View", keys: ["Home"], run: (e) => e.frameAll() },
  { id: "view.camera", label: "Look through the scene camera", menu: "View", run: (e) => e.lookThroughCamera() },
  { id: "view.setCamera", label: "Move the scene camera to this view", menu: "View", run: (e) => e.cameraToView() },
  ...VIEW_MODES.map(
    (m, i): Action => ({
      id: `view.mode.${m.key}`,
      label: `View: ${m.name}`,
      menu: "View",
      keys: [`Alt+${i + 1}`],
      run: (e) => e.setMode(m.mode),
      checked: (s) => s.settings.mode === m.mode,
    }),
  ),
  { id: "view.grid", label: "Grid", menu: "View", keys: ["G"], run: (e) => e.toggle("grid"), checked: (s) => s.settings.toggles.grid },
  { id: "view.play", label: "Play or pause the timeline", menu: "View", keys: ["Space"], run: (e) => e.togglePlay(), checked: (s) => s.playing },
  { id: "view.rewind", label: "Back to the timeline's start", menu: "View", keys: ["Shift+Space"], run: (e) => e.setTime(0) },
  { id: "panel.console", label: "Show the console", menu: "View", run: (e) => e.setLayout({ bottomOpen: true, bottomTab: "console" }) },
  { id: "panel.history", label: "Show the history", menu: "View", run: (e) => e.setLayout({ bottomOpen: true, bottomTab: "history" }) },
  { id: "panel.profiler", label: "Show the profiler", menu: "View", run: (e) => e.setLayout({ bottomOpen: true, bottomTab: "profiler" }) },
  { id: "panel.render", label: "Show the render settings", menu: "View", run: (e) => e.setLayout({ rightOpen: true, rightTab: "render" }) },
  { id: "panel.right", label: "Show or hide the side panels", menu: "View", run: (e) => e.setLayout({ rightOpen: !e.state.layout.rightOpen }) },
  { id: "panel.bottom", label: "Show or hide the bottom panels", menu: "View", run: (e) => e.setLayout({ bottomOpen: !e.state.layout.bottomOpen }) },

  // ---- render ----
  ...(Object.keys(TOGGLE_NAMES) as (keyof Toggles)[]).map(
    (key): Action => ({
      id: `render.${key}`,
      label: TOGGLE_NAMES[key],
      menu: "Render",
      run: (e) => e.toggle(key),
      checked: (s) => s.settings.toggles[key],
    }),
  ),
  { id: "render.low", label: "Quality: low", menu: "Render", run: (e) => e.setQuality("low") },
  { id: "render.medium", label: "Quality: medium", menu: "Render", run: (e) => e.setQuality("medium") },
  { id: "render.high", label: "Quality: high", menu: "Render", run: (e) => e.setQuality("high") },

  // ---- help ----
  { id: "help.palette", label: "Search every action", menu: "Help", keys: ["Ctrl+K"], run: (e) => e.setOverlay("palette") },
  { id: "help.keys", label: "Keyboard and mouse", menu: "Help", keys: ["?"], run: (e) => e.setOverlay("help") },
];

async function copyToClipboard(e: Editor, cut: boolean) {
  const text = cut ? e.cut() : e.copy();
  if (text)
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* the editor's own clipboard still holds it */
    }
}

async function pasteFromClipboard(e: Editor) {
  try {
    e.paste(await navigator.clipboard.readText());
  } catch {
    e.paste();
  }
}

type Chord = { key: string; ctrl: boolean; shift: boolean; alt: boolean };

function parse(keys: string): Chord {
  const parts = keys.split("+");
  const key = parts.pop()!;
  return { key: key === "Space" ? " " : key, ctrl: parts.includes("Ctrl"), shift: parts.includes("Shift"), alt: parts.includes("Alt") };
}

const CHORDS = ACTIONS.flatMap((a) => (a.keys ?? []).map((k) => ({ action: a, chord: parse(k) })));

/** The action a key press asks for, if any. Copy, cut and paste are left to the browser's own events. */
export function actionFor(e: KeyboardEvent): Action | null {
  const ctrl = e.ctrlKey || e.metaKey;
  // Alt+digit types a symbol on some layouts: match the physical digit.
  const digit = /^Digit(\d)$/.exec(e.code)?.[1];
  for (const { action, chord } of CHORDS) {
    if (["edit.copy", "edit.cut", "edit.paste"].includes(action.id)) continue;
    const key = chord.key.length === 1 ? chord.key.toLowerCase() : chord.key;
    const pressed = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const same = pressed === key || (chord.alt && digit !== undefined && digit === key) || (key === "?" && e.key === "?");
    if (!same || chord.ctrl !== ctrl || chord.alt !== e.altKey) continue;
    if (key !== "?" && chord.shift !== e.shiftKey) continue;
    return action;
  }
  return null;
}

/** "Ctrl+Shift+Z" for display ("⌘" on a Mac is spelt "Ctrl" here, as in the help). */
export function keyLabel(keys: string): string {
  return keys.replace("ArrowUp", "↑").replace("ArrowDown", "↓").replace("ArrowLeft", "←").replace("ArrowRight", "→");
}

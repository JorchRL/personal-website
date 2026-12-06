// The outliner: the scene tree as rows. A row selects its node; containers
// fold; rows drag onto other rows (above or below one, or into a group or
// modifier) and the keyboard walks and edits the tree: arrows move, Left and
// Right fold and unfold, Alt+arrows reorder and reparent, F2 renames, Delete
// deletes. The buttons above the tree do the same for a pointer or a finger.

import type { DragEvent, KeyboardEvent } from "react";
import { kindOf, OPS } from "../core/kinds";
import { countNodes, flatten, type SceneNode } from "../core/scene";
import type { Editor } from "../editor/editor";
import type { UiState } from "../editor/state";
import { AddMenu, PanelTabs } from "./PanelTabs";

type Props = { state: UiState; on?: Editor };

function zoneOf(e: DragEvent<HTMLElement>, container: boolean): "before" | "after" | "inside" {
  const r = e.currentTarget.getBoundingClientRect();
  const f = (e.clientY - r.top) / r.height;
  if (container) return f < 0.28 ? "before" : f > 0.72 ? "after" : "inside";
  return f < 0.5 ? "before" : "after";
}

export function Outliner({ state, on }: Props) {
  const { scene, selection, collapsed, renaming } = state;
  const folded = new Set(collapsed);
  const hiddenBy = new Set<string>();
  const rows = flatten(scene).filter((r) => {
    if (r.parent && (hiddenBy.has(r.parent.id) || folded.has(r.parent.id))) {
      hiddenBy.add(r.node.id);
      return false;
    }
    return true;
  });

  const onTreeKey = (e: KeyboardEvent<HTMLElement>) => {
    if (!on || e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const sel = selection ? rows.find((r) => r.node.id === selection) : null;
    switch (e.key) {
      case "ArrowDown":
        on.selectStep(1);
        break;
      case "ArrowUp":
        on.selectStep(-1);
        break;
      case "Home":
        on.select(null, { focusRow: true });
        break;
      case "End":
        on.select(rows[rows.length - 1]?.node.id ?? null, { focusRow: true });
        break;
      case "ArrowLeft":
        if (sel?.node.children && !folded.has(sel.node.id) && sel.node.children.length) on.toggleCollapsed(sel.node.id);
        else on.select(sel?.parent?.id ?? null, { focusRow: true });
        break;
      case "ArrowRight":
        if (sel?.node.children?.length) {
          if (folded.has(sel.node.id)) on.toggleCollapsed(sel.node.id);
          else on.select(sel.node.children[0].id, { focusRow: true });
        }
        break;
      case "Enter":
        on.focusSelection();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const clearDrop = (el: HTMLElement) => el.removeAttribute("data-drop");

  const rowFor = (node: SceneNode, depth: number, index: number) => {
    const k = kindOf(node.kind);
    const selected = node.id === selection;
    const isContainer = k.category === "container";
    const open = !folded.has(node.id);
    const op = node.op && index > 0 && (node.op.type !== "union" || node.op.k > 0) ? OPS.find((o) => o.op === node.op!.type) : null;
    const hiddenAbove = node.hidden;
    return (
      <div
        key={node.id}
        role="treeitem"
        aria-level={depth + 2}
        aria-selected={selected}
        aria-expanded={isContainer && node.children?.length ? open : undefined}
        tabIndex={on ? (selected ? 0 : -1) : undefined}
        data-node={node.id}
        className={`ev-node${selected ? " sel" : ""}${hiddenAbove ? " off" : ""}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        draggable={!!on && renaming !== node.id}
        onClick={on ? () => on.select(node.id) : undefined}
        onDoubleClick={on ? () => on.startRename(node.id) : undefined}
        onDragStart={
          on
            ? (e) => {
                on.startDrag(node.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", node.name);
              }
            : undefined
        }
        onDragEnd={
          on
            ? () => {
                on.takeDrag();
              }
            : undefined
        }
        onDragOver={
          on
            ? (e) => {
                const id = on.dragged;
                if (!id) return;
                const zone = zoneOf(e, isContainer);
                if (!on.dropTarget(id, node.id, zone)) return clearDrop(e.currentTarget);
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                e.currentTarget.dataset.drop = zone;
              }
            : undefined
        }
        onDragLeave={on ? (e) => clearDrop(e.currentTarget) : undefined}
        onDrop={
          on
            ? (e) => {
                e.preventDefault();
                clearDrop(e.currentTarget);
                const id = on.takeDrag();
                if (id) on.drop(id, node.id, zoneOf(e, isContainer));
              }
            : undefined
        }
      >
        {isContainer ? (
          <button
            type="button"
            className="ev-fold"
            tabIndex={-1}
            aria-label={open ? `Fold ${node.name}` : `Unfold ${node.name}`}
            disabled={!on || !node.children?.length}
            onClick={
              on
                ? (e) => {
                    e.stopPropagation();
                    on.toggleCollapsed(node.id);
                  }
                : undefined
            }
          >
            {node.children?.length ? (open ? "▾" : "▸") : "·"}
          </button>
        ) : (
          <span className="ev-fold" aria-hidden="true" />
        )}
        <span className="g" aria-hidden="true">
          {k.glyph}
        </span>
        {renaming === node.id && on ? (
          <input
            className="ev-rename"
            defaultValue={node.name}
            aria-label={`New name for ${node.name}`}
            autoFocus
            maxLength={48}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") on.finishRename(node.id, e.currentTarget.value);
              if (e.key === "Escape") on.finishRename(node.id, null);
            }}
            onBlur={(e) => on.finishRename(node.id, e.currentTarget.value)}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="n">{node.name}</span>
        )}
        {op && (
          <span className={`ev-op ${op.op}`} title={`${op.label}${node.op!.k ? `, smooth ${node.op!.k}` : ""}`}>
            {op.glyph}
            {node.op!.k > 0 && <i aria-hidden="true">~</i>}
          </span>
        )}
        <span className="t">{k.label}</span>
        <button
          type="button"
          className="ev-eye"
          tabIndex={-1}
          aria-label={node.hidden ? `Show ${node.name}` : `Hide ${node.name}`}
          aria-pressed={!node.hidden}
          disabled={!on}
          onClick={
            on
              ? (e) => {
                  e.stopPropagation();
                  on.toggleHidden(node.id);
                }
              : undefined
          }
        >
          {node.hidden ? "◌" : "●"}
        </button>
      </div>
    );
  };

  const sceneSelected = selection === null;
  return (
    <section className="ev-panel ev-outliner toy-ui" aria-labelledby="ev-h-outl">
      <PanelTabs tabs={[{ id: "outl", label: "Outliner" }]} active="outl" meta={`${countNodes(scene)} nodes`} />
      <div className="ev-ptools" role="toolbar" aria-label="Outliner tools">
        <button type="button" disabled={!on} onClick={on ? () => on.setMenu(state.menu === "add-tree" ? null : "add-tree") : undefined} aria-expanded={state.menu === "add-tree"}>
          + Add
        </button>
        {state.menu === "add-tree" && on && <AddMenu on={on} />}
        <span className="ev-sp" />
        {(
          [
            ["↑", "Move up (Alt+↑)", (e: Editor) => e.reorder(-1)],
            ["↓", "Move down (Alt+↓)", (e: Editor) => e.reorder(1)],
            ["→", "Into the group above (Alt+→)", (e: Editor) => e.indent(1)],
            ["←", "Out of its group (Alt+←)", (e: Editor) => e.indent(-1)],
            ["⧉", "Duplicate (Ctrl+D)", (e: Editor) => e.duplicate()],
            ["✕", "Delete (Delete)", (e: Editor) => e.remove()],
          ] as const
        ).map(([glyph, title, run]) => (
          <button key={title} type="button" className="ev-icon" title={title} aria-label={title} disabled={!on || !selection} onClick={on ? () => run(on) : undefined}>
            {glyph}
          </button>
        ))}
      </div>
      <div className="ev-tree" role="tree" aria-label="Scene nodes" onKeyDown={on ? onTreeKey : undefined}>
        <div
          role="treeitem"
          aria-level={1}
          aria-selected={sceneSelected}
          aria-expanded={true}
          tabIndex={on ? (sceneSelected ? 0 : -1) : undefined}
          data-node="scene"
          className={`ev-node root${sceneSelected ? " sel" : ""}`}
          onClick={on ? () => on.select(null) : undefined}
          onDragOver={
            on
              ? (e) => {
                  if (!on.dragged) return;
                  e.preventDefault();
                  e.currentTarget.dataset.drop = "inside";
                }
              : undefined
          }
          onDragLeave={on ? (e) => clearDrop(e.currentTarget) : undefined}
          onDrop={
            on
              ? (e) => {
                  e.preventDefault();
                  clearDrop(e.currentTarget);
                  const id = on.takeDrag();
                  if (id) on.drop(id, "scene", "inside");
                }
              : undefined
          }
        >
          <span className="ev-fold" aria-hidden="true">
            ▾
          </span>
          <span className="g" aria-hidden="true">
            ◫
          </span>
          <span className="n">{scene.name}</span>
          <span className="t">Scene</span>
        </div>
        {rows.map((r) => rowFor(r.node, r.depth, r.index))}
      </div>
    </section>
  );
}

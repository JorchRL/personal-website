// The details panel's fields, without hooks (the face renders them too): a
// number you drag sideways to change or click to type into (typed text may be
// arithmetic, "1/3" or "2*pi"), three of them for a vector, a colour well, a
// switch and a segmented choice. Each takes an `on` callback set; without it
// (the face) they render disabled with the same boxes.

import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { parseExpr } from "../core/expr";

export type NumProps = {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  axis?: "x" | "y" | "z";
  /** Live: a scrub writes with a merge key, a typed value without. */
  write?: (v: number, mergeKey?: string) => void;
  scrub?: (e: ReactPointerEvent<HTMLElement>, start: number, step: number, min: number, max: number, write: (v: number, key: string) => void) => void;
};

const digitsFor = (step: number) => (step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3);

export function fmtNum(v: number, step: number) {
  const d = digitsFor(step);
  const s = v.toFixed(d);
  return s === `-${(0).toFixed(d)}` ? (0).toFixed(d) : s;
}

function evaluate(text: string): number | null {
  try {
    const v = parseExpr(text.replace(/,/g, "."))(0);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

export function Num({ id, label, value, min, max, step, unit, axis, write, scrub }: NumProps) {
  const shown = fmtNum(value, step);
  const fill = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  const commit = (el: HTMLInputElement) => {
    const v = evaluate(el.value);
    if (v === null || !write) {
      el.value = shown;
      return;
    }
    const c = Math.min(max, Math.max(min, v));
    if (fmtNum(c, step) !== shown) write(c);
    el.value = fmtNum(c, step);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      commit(e.currentTarget);
      e.currentTarget.select();
    } else if (e.key === "Escape") {
      e.currentTarget.value = shown;
      e.currentTarget.blur();
    } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && write) {
      e.preventDefault();
      const k = (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * (e.key === "ArrowUp" ? 1 : -1);
      write(Math.min(max, Math.max(min, value + step * k)));
    } else return;
    e.stopPropagation();
  };
  const onDown = (e: ReactPointerEvent<HTMLInputElement>) => {
    if (!write || !scrub || document.activeElement === e.currentTarget || e.button !== 0) return;
    e.preventDefault();
    scrub(e, value, scrubStep(step, min, max), min, max, (v, key) => write(v, key));
  };
  return (
    <span className="ev-num" data-axis={axis} style={{ "--f": fill } as CSSProperties}>
      {axis && (
        <b className="ev-num-axis" aria-hidden="true">
          {axis.toUpperCase()}
        </b>
      )}
      <input
        key={shown}
        id={id}
        type="text"
        inputMode="decimal"
        spellCheck={false}
        autoComplete="off"
        defaultValue={shown}
        aria-label={label}
        disabled={!write}
        onKeyDown={write ? onKey : undefined}
        onBlur={write ? (e) => commit(e.currentTarget) : undefined}
        onFocus={write ? (e) => e.currentTarget.select() : undefined}
        onPointerDown={write ? onDown : undefined}
      />
      {unit && <span className="ev-num-unit">{unit}</span>}
    </span>
  );
}

/** How far one pixel of drag moves a value: its step, or a share of its range for wide ranges. */
function scrubStep(step: number, min: number, max: number) {
  return Math.max(step, Math.min((max - min) / 400, step * 10)) * (step >= 1 ? 0.5 : 1);
}

export function Row({ label, htmlFor, children, wide }: { label: string; htmlFor?: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "ev-row wide" : "ev-row"}>
      <label className="ev-row-label" htmlFor={htmlFor}>
        {label}
      </label>
      <div className="ev-row-value">{children}</div>
    </div>
  );
}

export function Color({ id, label, value, write, end }: { id: string; label: string; value: string; write?: (v: string, key: string) => void; end?: () => void }) {
  return (
    <span className="ev-color">
      <input
        id={id}
        type="color"
        value={value}
        aria-label={label}
        disabled={!write}
        onChange={write ? (e) => write(e.target.value, `color:${id}`) : undefined}
        readOnly={!write}
        onBlur={end}
      />
      <span className="ev-color-hex">{value}</span>
    </span>
  );
}

export function Switch({ label, note, checked, onToggle }: { label: string; note?: string; checked: boolean; onToggle?: () => void }) {
  return (
    <button type="button" role="switch" className="ev-switch" aria-checked={checked} disabled={!onToggle} onClick={onToggle}>
      <i className="ev-check" aria-hidden="true" />
      <span>{label}</span>
      {note && <span className="t">{note}</span>}
    </button>
  );
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onPick,
  className = "",
}: {
  label: string;
  options: { value: T; label: ReactNode; title?: string }[];
  value: T;
  onPick?: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={`ev-seg ${className}`.trim()} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          title={o.title}
          disabled={!onPick}
          onClick={onPick ? () => onPick(o.value) : undefined}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

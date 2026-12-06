"use client";

// The panel's controls, in the site's print language: a labelled slider with
// its value printed beside it, a slider on a logarithmic scale for the
// compliances (its far left is exactly zero, "rigid"), a switch for a
// technique, and a row of choices (radio buttons). All native inputs and
// buttons, so they work by keyboard as they are.

import type { CSSProperties, ReactNode } from "react";

type SliderProps = {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  disabled?: boolean;
  onInput: (value: number) => void;
};

export function Slider({ id, label, value, min, max, step, shown, disabled, onInput }: SliderProps) {
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return (
    <div className="cl-ctl">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{shown}</output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={shown}
        style={{ "--f": fill } as CSSProperties}
        onChange={(e) => onInput(Number(e.currentTarget.value))}
      />
    </div>
  );
}

/** Slider position 0 is 0 (rigid); 1–100 spread 10^lo … 10^hi evenly in the exponent. */
export function toCompliance(pos: number, lo: number, hi: number): number {
  return pos <= 0 ? 0 : 10 ** (lo + ((hi - lo) * (pos - 1)) / 99);
}

export function fromCompliance(value: number, lo: number, hi: number): number {
  if (value <= 0) return 0;
  return Math.round(Math.max(1, Math.min(100, 1 + (99 * (Math.log10(value) - lo)) / (hi - lo))));
}

export function compliance(value: number, unit: string): string {
  if (value <= 0) return "0 · rigid";
  const e = Math.floor(Math.log10(value));
  const m = value / 10 ** e;
  return `${m.toFixed(1)}e${e} ${unit}`;
}

type LogProps = Omit<SliderProps, "min" | "max" | "step" | "shown" | "value" | "onInput"> & {
  value: number;
  lo: number;
  hi: number;
  unit: string;
  onInput: (value: number) => void;
};

export function LogSlider({ id, label, value, lo, hi, unit, disabled, onInput }: LogProps) {
  return (
    <Slider
      id={id}
      label={label}
      value={fromCompliance(value, lo, hi)}
      min={0}
      max={100}
      step={1}
      shown={compliance(value, unit)}
      disabled={disabled}
      onInput={(pos) => onInput(toCompliance(pos, lo, hi))}
    />
  );
}

export function Toggle({ on, label, note, disabled, onToggle }: { on: boolean; label: string; note?: string; disabled?: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="cl-toggle" role="switch" aria-checked={on} disabled={disabled} onClick={onToggle}>
      <i aria-hidden="true" />
      <span>{label}</span>
      {note && <small>{note}</small>}
    </button>
  );
}

export function Choice<T extends string>({
  name,
  legend,
  value,
  options,
  disabled,
  onChoose,
}: {
  name: string;
  legend: string;
  value: T;
  options: { value: T; label: ReactNode; key?: string }[];
  disabled?: boolean;
  onChoose: (value: T) => void;
}) {
  return (
    <fieldset className="cl-choice" disabled={disabled}>
      <legend>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? "on" : undefined}>
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChoose(o.value)} />
            <span>{o.label}</span>
            {o.key && <kbd aria-hidden="true">{o.key}</kbd>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

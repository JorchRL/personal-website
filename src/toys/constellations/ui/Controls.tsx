"use client";

// The panels' controls: the clock, the place, the sky's darkness and the
// render quality, and the switches for each layer and technique.

import { useState, type CSSProperties, type ReactNode } from "react";
import { skyName } from "../sky/atmosphere";
import { fromCivil } from "../sky/time";
import { RATES, type Quality, type Sky, type Snapshot, type Toggles } from "../view/engine";
import { PLACES, manualPlace } from "../view/places";
import { count, lat, localDateTime, lon, utcTime } from "./format";

type Props = { snap: Snapshot; sky: Sky | null };

const RATE_NAMES: Record<number, string> = {
  1: "real time",
  60: "1 min / s",
  600: "10 min / s",
  3600: "1 h / s",
  21600: "6 h / s",
};

export function Slider({
  id,
  label,
  value,
  min,
  max,
  step,
  shown,
  onInput,
  disabled,
}: {
  id: string;
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: ReactNode;
  onInput: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="cx-slider">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onInput(Number(e.target.value))}
        style={{ "--f": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <output htmlFor={id}>{shown}</output>
    </div>
  );
}

export function TimeControls({ snap, sky }: Props) {
  const zone = snap.place.zone;
  const local = localDateTime(snap.ms, zone);
  const c = local.civil;
  // The night slider runs from noon to noon, around the evening the clock is in.
  const eveningStart = fromCivil(zone, c.year, c.month, c.day, 12, 0) - (c.hour < 12 ? 86400000 : 0);
  const nightMinutes = Math.round((snap.ms - eveningStart) / 60000);
  const yearStart = fromCivil(zone, c.year, 1, 1, c.hour, c.minute);
  const dayOfYear = Math.floor((snap.ms - yearStart) / 86400000 + 0.5) + 1;
  return (
    <div className="cx-group">
      <div className="cx-inline">
        <button
          type="button"
          className="cx-btn"
          aria-pressed={snap.playing}
          disabled={snap.reduced}
          onClick={() => sky?.setPlaying(!snap.playing)}
        >
          {snap.playing ? "Pause" : "Play"}
        </button>
        <label className="cx-select">
          <span className="cx-label-text">Speed</span>
          <select value={snap.rate} onChange={(e) => sky?.setRate(Number(e.target.value))}>
            {RATES.map((r) => (
              <option key={r} value={r}>
                {RATE_NAMES[r]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="cx-btn" onClick={() => sky?.now()}>
          Now
        </button>
      </div>
      <div className="cx-inline">
        <label className="cx-field">
          <span className="cx-label-text">Date</span>
          <input
            type="date"
            value={local.date}
            onChange={(e) => {
              const [y, m, d] = e.target.value.split("-").map(Number);
              if (y && m && d) sky?.setTime(fromCivil(zone, y, m, d, c.hour, c.minute));
            }}
          />
        </label>
        <label className="cx-field">
          <span className="cx-label-text">Time ({local.offset})</span>
          <input
            type="time"
            value={local.time}
            onChange={(e) => {
              const [h, m] = e.target.value.split(":").map(Number);
              if (Number.isFinite(h) && Number.isFinite(m)) sky?.setTime(fromCivil(zone, c.year, c.month, c.day, h, m));
            }}
          />
        </label>
      </div>
      <Slider
        id="cx-night"
        label="Through the night"
        value={nightMinutes}
        min={0}
        max={1439}
        step={5}
        shown={`${local.time}`}
        onInput={(v) => sky?.setTime(eveningStart + v * 60000)}
      />
      <Slider
        id="cx-year"
        label="Through the year"
        value={Math.min(365, Math.max(1, dayOfYear))}
        min={1}
        max={365}
        step={1}
        shown={local.long.split(",")[0]}
        onInput={(v) => sky?.setTime(yearStart + (v - 1) * 86400000)}
      />
      <p className="cx-small">
        {utcTime(snap.ms)} · Sun {snap.sunAlt >= 0 ? "up" : `${Math.abs(snap.sunAlt).toFixed(0)}° below the horizon`}
      </p>
    </div>
  );
}

export function PlaceControls({ snap, sky }: Props) {
  const preset = PLACES.find((p) => p.name === snap.place.name);
  const [latText, setLat] = useState(snap.place.lat.toFixed(4));
  const [lonText, setLon] = useState(snap.place.lon.toFixed(4));
  const [status, setStatus] = useState<string | null>(null);
  const applyManual = () => {
    const a = Number(latText);
    const b = Number(lonText);
    if (!(Math.abs(a) <= 90) || !(Math.abs(b) <= 180)) {
      setStatus("Latitude runs from −90 to 90, longitude from −180 to 180.");
      return;
    }
    setStatus(null);
    sky?.setPlace(manualPlace(a, b));
  };
  return (
    <div className="cx-group">
      <label className="cx-select wide">
        <span className="cx-label-text">City</span>
        <select
          value={preset ? preset.name : "custom"}
          onChange={(e) => {
            const p = PLACES.find((x) => x.name === e.target.value);
            if (p) sky?.setPlace(p);
          }}
        >
          {PLACES.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} · {lat(p.lat)}
            </option>
          ))}
          {!preset && <option value="custom">{snap.place.name}</option>}
        </select>
      </label>
      <form
        className="cx-inline"
        onSubmit={(e) => {
          e.preventDefault();
          applyManual();
        }}
      >
        <label className="cx-field">
          <span className="cx-label-text">Latitude °</span>
          <input inputMode="decimal" value={latText} onChange={(e) => setLat(e.target.value)} onBlur={applyManual} />
        </label>
        <label className="cx-field">
          <span className="cx-label-text">Longitude ° (east +)</span>
          <input inputMode="decimal" value={lonText} onChange={(e) => setLon(e.target.value)} onBlur={applyManual} />
        </label>
      </form>
      <div className="cx-inline">
        <button
          type="button"
          className="cx-btn"
          onClick={() => {
            if (!("geolocation" in navigator)) {
              setStatus("This browser cannot share a location.");
              return;
            }
            setStatus("Asking the browser…");
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                const p = manualPlace(pos.coords.latitude, pos.coords.longitude);
                const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
                sky?.setPlace({ ...p, name: "Your location", zone: zone || p.zone });
                setStatus(null);
              },
              () => setStatus("No location: the browser declined or could not find one."),
              { maximumAge: 600000, timeout: 15000 },
            );
          }}
        >
          Use my location
        </button>
      </div>
      <p className="cx-small" role="status">
        {status ?? `${snap.place.name} · ${lat(snap.place.lat)}, ${lon(snap.place.lon)} · clock in ${snap.place.zone}`}
      </p>
    </div>
  );
}

export function SkyControls({ snap, sky }: Props) {
  return (
    <div className="cx-group">
      <Slider
        id="cx-limit"
        label="Limiting magnitude"
        value={snap.limit}
        min={2}
        max={7}
        step={0.1}
        shown={snap.limit.toFixed(1)}
        onInput={(v) => sky?.setLimit(v)}
      />
      <p className="cx-small">
        {skyName(snap.limit)} sky ·{" "}
        {snap.mode === "sky"
          ? `${count(snap.visible)} stars above the horizon now, of ${count(snap.inSky)} in the whole sky to this limit`
          : `${count(snap.visible)} stars brighter than ${snap.effectiveLimit.toFixed(1)} from here`}
        {snap.mode === "sky" && snap.effectiveLimit < snap.limit - 0.05 ? ` (twilight and moonlight allow ${snap.effectiveLimit.toFixed(1)})` : ""}
      </p>
      <label className="cx-select wide">
        <span className="cx-label-text">Quality</span>
        <select value={snap.quality} onChange={(e) => sky?.setQuality(e.target.value as Quality)}>
          <option value="auto">Auto ({snap.qualityResolved})</option>
          <option value="low">Low · 1× pixels, coarser Milky Way</option>
          <option value="medium">Medium · up to 1.5× pixels</option>
          <option value="high">High · up to 2× pixels</option>
        </select>
      </label>
    </div>
  );
}

export const LAYERS: { key: keyof Toggles; label: string }[] = [
  { key: "figures", label: "Figures" },
  { key: "boundaries", label: "Boundaries" },
  { key: "names", label: "Names" },
  { key: "planets", label: "Sun, Moon, planets" },
  { key: "equatorial", label: "Equatorial grid" },
  { key: "ecliptic", label: "Ecliptic" },
  { key: "horizonGrid", label: "Alt-az grid" },
  { key: "milkyWay", label: "Milky Way" },
  { key: "atmosphere", label: "Atmosphere" },
  { key: "refraction", label: "Refraction" },
  { key: "twinkle", label: "Twinkle" },
  { key: "glow", label: "Glow" },
  { key: "tonemap", label: "Tone map" },
  { key: "adaptive", label: "Adaptive res." },
];

export function LayerControls({ snap, sky }: Props) {
  return (
    <div className="cx-group">
      <div className="cx-chips" role="group" aria-label="Layers and techniques">
        {LAYERS.map((l) => (
          <button key={l.key} type="button" className="cx-chip" aria-pressed={snap.toggles[l.key]} onClick={() => sky?.toggle(l.key)}>
            {l.label}
          </button>
        ))}
      </div>
    </div>
  );
}

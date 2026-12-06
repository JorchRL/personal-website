"use client";

// A map of one layer, printed as a plate: the image, a mark where the camera
// is and which way it looks, and the legend. Also the octave strip (stage 1's
// layers one by one) and the Whittaker diagram (stage 6: the biome regions by
// temperature and precipitation, with a sample of the island's cells plotted).

import { useEffect, useRef } from "react";
import { BIOMES, whittaker, whittakerCeiling } from "../core/climate";
import { WORLD } from "../core/field";
import type { World } from "../core/pipeline";
import { type MapImage, renderOctave } from "./maps";

function useImage(ref: React.RefObject<HTMLCanvasElement | null>, data: Uint8ClampedArray | null, w: number, h: number) {
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !data) return;
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  }, [ref, data, w, h]);
}

export function MapView({ map, label, camera }: { map: MapImage | null; label: string; camera: { x: number; z: number; heading: number } | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useImage(ref, map?.data ?? null, map?.n ?? 1, map?.n ?? 1);
  const cx = camera ? (camera.x / WORLD) * 100 : -100;
  const cz = camera ? (camera.z / WORLD) * 100 : -100;
  const deg = camera ? (camera.heading * 180) / Math.PI : 0;
  const inside = camera && cx > 0 && cx < 100 && cz > 0 && cz < 100;
  return (
    <figure className="tr-map">
      <div className="tr-map-frame">
        <canvas ref={ref} role="img" aria-label={map ? `${label} map of the island` : `${label}: not made yet`} />
        {!map && <p className="tr-map-empty">Not made yet at this stage</p>}
        {inside && (
          <svg className="tr-map-you" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <g transform={`translate(${cx} ${cz}) rotate(${deg})`}>
              <path d="M0 -5 L3 3 L0 1.5 L-3 3 Z" />
            </g>
          </svg>
        )}
        <span className="tr-map-n" aria-hidden="true">
          N ↑
        </span>
      </div>
      {map && (
        <figcaption className="tr-legend">
          {map.legend.kind === "scale" ? (
            <>
              <span className="tr-legend-label">{map.legend.label}</span>
              <span className="tr-legend-scale">
                <span>{map.legend.from}</span>
                <i style={{ background: `linear-gradient(90deg, ${map.legend.colors.join(", ")})` }} />
                <span>{map.legend.to}</span>
              </span>
            </>
          ) : (
            <ul className="tr-legend-classes">
              {map.legend.items.map((item) => (
                <li key={item.name}>
                  <i style={{ background: item.color }} />
                  {item.name}
                </li>
              ))}
            </ul>
          )}
        </figcaption>
      )}
    </figure>
  );
}

export function OctaveStrip({ world }: { world: World }) {
  const octaves = world.octaves;
  return (
    <figure className="tr-octaves">
      <figcaption className="tr-legend-label">Each octave on its own · they add up to the height map</figcaption>
      <ol>
        {octaves.map((layer, k) => (
          <Octave key={k} layer={layer} n={world.n} k={k} />
        ))}
      </ol>
    </figure>
  );
}

function Octave({ layer, n, k }: { layer: Float32Array; n: number; k: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  let amp = 1e-6;
  for (let i = 0; i < layer.length; i += 7) amp = Math.max(amp, Math.abs(layer[i]));
  // Every second cell: the finest octaves alias if sampled more sparsely.
  const step = 2;
  const m = Math.floor(n / step);
  const data = renderOctave(layer, n, step, amp);
  useImage(ref, data, m, m);
  return (
    <li>
      <canvas ref={ref} aria-hidden="true" />
      <span>
        {k + 1} · ±{amp.toFixed(2)}
      </span>
    </li>
  );
}

const T_MIN = -15;
const T_MAX = 32;
const P_MAX = 450;

export function Whittaker({ world }: { world: World }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const W = 320;
  const H = 200;
  useEffect(() => {
    const canvas = ref.current;
    const climate = world.climate;
    if (!canvas || !climate) return;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // The regions, pale, inside the diagram's sloping ceiling.
    const img = ctx.createImageData(W, H);
    const cols = BIOMES.map((b) => [1, 3, 5].map((k) => parseInt(b.color.slice(k, k + 2), 16)));
    for (let y = 0; y < H; y++) {
      const p = (1 - y / H) * P_MAX;
      for (let x = 0; x < W; x++) {
        const t = T_MIN + (x / W) * (T_MAX - T_MIN);
        const i = 4 * (y * W + x);
        if (p > whittakerCeiling(t)) {
          img.data.set([238, 241, 242, 255], i);
          continue;
        }
        const c = cols[BIOMES.findIndex((b) => b.id === whittaker(t, p))];
        img.data.set([c[0] * 0.55 + 238 * 0.45, c[1] * 0.55 + 241 * 0.45, c[2] * 0.55 + 242 * 0.45, 255], i);
      }
    }
    ctx.putImageData(img, 0, 0);
    // The island's cells: every 97th land cell, as ink dots.
    ctx.fillStyle = "rgba(11, 12, 14, 0.55)";
    const h = world.heights[3];
    for (let i = 0; i < climate.temperature.length; i += 97) {
      if (!h || h[i] <= 0) continue;
      const t = climate.temperature[i];
      const p = Math.min(climate.precipitation[i], whittakerCeiling(t));
      const x = ((t - T_MIN) / (T_MAX - T_MIN)) * W;
      const y = (1 - p / P_MAX) * H;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }, [world, world.climate]);
  return (
    <figure className="tr-whittaker">
      <figcaption className="tr-legend-label">Whittaker diagram · the island&apos;s cells plotted</figcaption>
      <div className="tr-whittaker-plot">
        <span className="tr-axis-y" aria-hidden="true">
          Precipitation, cm/yr · {P_MAX}
        </span>
        <canvas
          ref={ref}
          role="img"
          aria-label="Biome regions by mean temperature (across) and precipitation (up), with a sample of the island's cells as dots."
        />
        <span className="tr-axis-x" aria-hidden="true">
          <span>{T_MIN} °C</span>
          <span>Mean temperature</span>
          <span>{T_MAX} °C</span>
        </span>
      </div>
    </figure>
  );
}

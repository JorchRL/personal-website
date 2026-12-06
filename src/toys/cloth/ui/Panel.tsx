"use client";

// The control panel beside the stage: the scene, the pointer's tool, the
// wind, the material's compliances, the solver's settings, the techniques
// (each can be switched off), the views and the quality. Folded into sections
// so a phone shows one at a time.

import type { Tool, Views } from "../engine";
import type { Quality } from "../render/stage";
import { SCENES, type SceneId } from "../sim/scenes";
import type { Params } from "../sim/solver";
import { Choice, LogSlider, Slider, Toggle } from "./controls";

export type PanelProps = {
  scene: SceneId;
  tool: Tool;
  params: Params;
  views: Views;
  quality: Quality;
  res: number;
  yaw: number;
  paused: boolean;
  ready: boolean;
  on: {
    scene: (id: SceneId) => void;
    tool: (t: Tool) => void;
    params: (p: Partial<Params>) => void;
    views: (v: Views) => void;
    quality: (q: Quality) => void;
    res: (n: number) => void;
    yaw: (y: number) => void;
    pause: () => void;
    reset: () => void;
  };
};

const TOOLS: { value: Tool; label: string; key: string }[] = [
  { value: "grab", label: "Grab", key: "G" },
  { value: "pin", label: "Pin", key: "P" },
  { value: "cut", label: "Cut", key: "X" },
  { value: "throw", label: "Throw", key: "T" },
];

const deg = (rad: number) => Math.round((((rad * 180) / Math.PI) % 360 + 360) % 360);

export function Panel({ scene, tool, params, views, quality, res, yaw, paused, ready, on }: PanelProps) {
  const off = !ready;
  const info = SCENES.find((s) => s.id === scene)!;
  const soft = scene === "jelly";
  const wind = params.wind;
  return (
    <div className="cl-panel-body">
      <section className="cl-sec">
        <Choice name="cl-scene" legend="Scene" value={scene} disabled={off} options={SCENES.map((s) => ({ value: s.id, label: s.name }))} onChoose={on.scene} />
        <p className="cl-hint">{info.hint}</p>
        <div className="cl-row">
          <button type="button" className="cl-btn" onClick={on.reset} disabled={off}>
            Reset scene
          </button>
          <button type="button" className="cl-btn" aria-pressed={paused} onClick={on.pause} disabled={off}>
            {paused ? "Play" : "Pause"}
          </button>
        </div>
      </section>

      <section className="cl-sec">
        <Choice name="cl-tool" legend="Pointer" value={tool} disabled={off} options={TOOLS} onChoose={on.tool} />
        <p className="cl-hint">
          {tool === "grab" && "Drag the cloth to pull it; the wheel pushes it away or near. Drag the empty air to set the wind."}
          {tool === "pin" && "Click a point of the cloth to pin it where it is, or to unpin it."}
          {tool === "cut" && "Drag across the cloth to cut it along the stroke."}
          {tool === "throw" && "Click to throw a ball where you point."}
        </p>
      </section>

      <details className="cl-sec" open>
        <summary>Wind</summary>
        <Slider id="cl-wind" label="Speed" value={wind.speed} min={0} max={14} step={0.1} shown={`${wind.speed.toFixed(1)} m/s`} disabled={off} onInput={(v) => on.params({ wind: { ...wind, speed: v } })} />
        <Slider id="cl-dir" label="Toward" value={deg(wind.azimuth)} min={0} max={359} step={1} shown={`${deg(wind.azimuth)}°`} disabled={off} onInput={(v) => on.params({ wind: { ...wind, azimuth: (v * Math.PI) / 180 } })} />
        <Slider id="cl-gust" label="Gusts" value={wind.gust} min={0} max={1} step={0.01} shown={`${Math.round(wind.gust * 100)}%`} disabled={off} onInput={(v) => on.params({ wind: { ...wind, gust: v } })} />
      </details>

      <details className="cl-sec">
        <summary>Material</summary>
        {soft ? (
          <>
            <LogSlider id="cl-soft" label="Edge compliance" value={params.soft} lo={-9} hi={-2} unit="m/N" disabled={off} onInput={(v) => on.params({ soft: v })} />
            <LogSlider id="cl-vol" label="Volume compliance" value={params.volume} lo={-12} hi={-4} unit="m⁵/N" disabled={off} onInput={(v) => on.params({ volume: v })} />
            <Slider id="cl-press" label="Ball pressure" value={params.pressure} min={0.6} max={1.6} step={0.01} shown={`${params.pressure.toFixed(2)} × rest volume`} disabled={off} onInput={(v) => on.params({ pressure: v })} />
          </>
        ) : (
          <>
            <LogSlider id="cl-stretch" label="Stretch compliance" value={params.stretch} lo={-9} hi={-3} unit="m/N" disabled={off} onInput={(v) => on.params({ stretch: v })} />
            <LogSlider id="cl-shear" label="Shear compliance" value={params.shear} lo={-9} hi={-2} unit="m/N" disabled={off} onInput={(v) => on.params({ shear: v })} />
          </>
        )}
        <LogSlider id="cl-bend" label="Bend compliance" value={params.bend} lo={soft ? -2 : 1} hi={soft ? 4 : 7} unit="1/(N·m)" disabled={off} onInput={(v) => on.params({ bend: v })} />
        <Slider id="cl-mass" label="Mass" value={params.massScale} min={0.25} max={4} step={0.05} shown={`× ${params.massScale.toFixed(2)}`} disabled={off} onInput={(v) => on.params({ massScale: v })} />
        {scene === "tear" && (
          <Slider id="cl-tear" label="Tears at strain" value={params.tearStrain} min={0.05} max={0.6} step={0.01} shown={`${Math.round(params.tearStrain * 100)}%`} disabled={off} onInput={(v) => on.params({ tearStrain: v })} />
        )}
      </details>

      <details className="cl-sec">
        <summary>Solver</summary>
        <Slider id="cl-sub" label="Substeps" value={params.substeps} min={1} max={40} step={1} shown={`${params.substeps} × ${(1000 / 60 / params.substeps).toFixed(2)} ms`} disabled={off} onInput={(v) => on.params({ substeps: v })} />
        <Slider id="cl-damp" label="Damping" value={params.damping} min={0} max={3} step={0.05} shown={`${params.damping.toFixed(2)} /s`} disabled={off} onInput={(v) => on.params({ damping: v })} />
        <Slider id="cl-res" label="Mesh" value={res} min={16} max={72} step={2} shown={`${res} particles a side`} disabled={off} onInput={on.res} />
      </details>

      <section className="cl-sec">
        <h3 className="cl-legend">Techniques</h3>
        <div className="cl-toggles">
          <Toggle on={params.selfCollision} label="Self-collision" note="hash" disabled={off} onToggle={() => on.params({ selfCollision: !params.selfCollision })} />
          <Toggle on={params.tearing} label="Tearing" disabled={off} onToggle={() => on.params({ tearing: !params.tearing })} />
          <Toggle on={params.tetherSlack > 0} label="Tethers" note="LRA" disabled={off} onToggle={() => on.params({ tetherSlack: params.tetherSlack > 0 ? 0 : 1.02 })} />
          <Toggle on={params.edgeDamping > 0} label="Edge damping" disabled={off} onToggle={() => on.params({ edgeDamping: params.edgeDamping > 0 ? 0 : 0.3 })} />
          <Toggle
            on={wind.drag > 0}
            label="Air"
            note="drag, lift"
            disabled={off}
            onToggle={() => on.params({ wind: { ...wind, drag: wind.drag > 0 ? 0 : 1, lift: wind.lift > 0 ? 0 : 1 } })}
          />
          <Toggle on={views.shadows} label="Shadows" disabled={off} onToggle={() => on.views({ ...views, shadows: !views.shadows })} />
        </div>
        <h3 className="cl-legend">Views</h3>
        <div className="cl-toggles">
          <Toggle on={views.strain} label="Strain" note="edges" disabled={off} onToggle={() => on.views({ ...views, strain: !views.strain })} />
          <Toggle on={views.shapes} label="Colliders" disabled={off} onToggle={() => on.views({ ...views, shapes: !views.shapes })} />
        </div>
      </section>

      <details className="cl-sec">
        <summary>View and quality</summary>
        <Slider id="cl-yaw" label="Turn view" value={Math.round((yaw * 180) / Math.PI)} min={-45} max={45} step={1} shown={`${Math.round((yaw * 180) / Math.PI)}°`} disabled={off} onInput={(v) => on.yaw((v * Math.PI) / 180)} />
        <Choice
          name="cl-quality"
          legend="Quality"
          value={quality}
          disabled={off}
          options={[
            { value: "low", label: "Low" },
            { value: "medium", label: "Medium" },
            { value: "high", label: "High" },
          ]}
          onChoose={on.quality}
        />
      </details>
    </div>
  );
}

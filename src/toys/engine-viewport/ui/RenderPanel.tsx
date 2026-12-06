// The render settings: a quality preset, then a switch for every technique
// the renderer has (each one costs something the profiler and the ray-steps
// view can show), the debug overlays, and the numbers behind the performance
// techniques: the step budget, the render scale and the frame-time budget
// that dynamic resolution holds.

import type { Editor } from "../editor/editor";
import { TOGGLE_NAMES, type Toggles, type UiState } from "../editor/state";
import { Num, Row, Segmented, Switch } from "./fields";

type Props = { state: UiState; on?: Editor };

const GROUPS: { title: string; items: { key: keyof Toggles; note: string }[] }[] = [
  {
    title: "Lighting",
    items: [
      { key: "shadows", note: "a march to each light, 48 steps" },
      { key: "ao", note: "5 taps along the normal" },
      { key: "reflections", note: "a second march, glossy surfaces" },
      { key: "fog", note: "exponential, toward the sky" },
    ],
  },
  {
    title: "Image",
    items: [
      { key: "taa", note: "64 jittered frames while still" },
      { key: "aces", note: "else a hard clip at 1" },
      { key: "bloom", note: "dual-filter blur, 5 levels" },
      { key: "vignette", note: "" },
      { key: "grain", note: "" },
    ],
  },
  {
    title: "Editor",
    items: [
      { key: "outline", note: "from the march's nearest miss" },
      { key: "grid", note: "the plane y = 0" },
      { key: "bounds", note: "each node's culling sphere" },
      { key: "slice", note: "the field on a plane" },
    ],
  },
  {
    title: "Performance",
    items: [
      { key: "cull", note: "skip nodes whose sphere is far" },
      { key: "relax", note: "over-relaxed sphere tracing" },
      { key: "adaptive", note: "holds the scene pass's budget" },
    ],
  },
];

export function RenderPanel({ state, on }: Props) {
  const s = state.settings;
  const t = s.toggles;
  const scrub = on ? (e: React.PointerEvent<HTMLElement>, a: number, b: number, c: number, d: number, w: (v: number, k: string) => void) => on.beginScrub(e.nativeEvent, a, b, c, d, w) : undefined;
  return (
    <div className="ev-pbody ev-render-body">
      <div className="ev-section">
        <Row label="Quality">
          <Segmented
            label="Quality preset"
            options={[
              { value: "low", label: "Low" },
              { value: "medium", label: "Medium" },
              { value: "high", label: "High" },
            ]}
            value={!t.reflections && !t.ao ? "low" : !t.reflections ? "medium" : "high"}
            onPick={on ? (q) => on.setQuality(q as "low" | "medium" | "high") : undefined}
          />
        </Row>
      </div>
      {GROUPS.map((g) => (
        <div className="ev-section" key={g.title}>
          <div className="ev-sect">
            <span className="ev-cap">{g.title}</span>
          </div>
          <ul className="ev-switches">
            {g.items.map((i) => (
              <li key={i.key}>
                <Switch label={TOGGLE_NAMES[i.key]} note={i.note} checked={t[i.key]} onToggle={on ? () => on.toggle(i.key) : undefined} />
              </li>
            ))}
          </ul>
          {g.title === "Image" && (
            <Row label="Bloom strength" htmlFor="ev-bloom">
              <Num id="ev-bloom" label="Bloom strength" value={s.bloomStrength} min={0} max={0.5} step={0.005} write={on ? (v) => on.setSetting("bloomStrength", v) : undefined} scrub={scrub} />
            </Row>
          )}
          {g.title === "Editor" && (
            <>
              <Row label="Slice plane">
                <Segmented<0 | 1 | 2>
                  label="Slice plane's axis"
                  options={[
                    { value: 0, label: "X" },
                    { value: 1, label: "Y" },
                    { value: 2, label: "Z" },
                  ]}
                  value={s.sliceAxis}
                  onPick={on ? (v) => on.setSetting("sliceAxis", v) : undefined}
                />
              </Row>
              <Row label="Slice offset" htmlFor="ev-slice">
                <Num id="ev-slice" label="Slice offset" value={s.sliceOffset} min={-10} max={10} step={0.01} unit="m" write={on ? (v) => on.setSetting("sliceOffset", v) : undefined} scrub={scrub} />
              </Row>
            </>
          )}
          {g.title === "Performance" && (
            <>
              <Row label="Max ray steps" htmlFor="ev-steps">
                <Num id="ev-steps" label="Max ray steps" value={s.steps} min={8} max={512} step={1} write={on ? (v) => on.setSetting("steps", Math.round(v)) : undefined} scrub={scrub} />
              </Row>
              <Row label="Render scale" htmlFor="ev-scale">
                <Num id="ev-scale" label="Render scale" value={s.scale} min={0.25} max={1} step={0.01} unit="×" write={on ? (v) => on.setSetting("scale", Math.round(v * 100) / 100) : undefined} scrub={scrub} />
              </Row>
              <Row label="GPU budget" htmlFor="ev-budget">
                <Num id="ev-budget" label="GPU budget for the scene pass" value={s.budget} min={2} max={33} step={0.5} unit="ms" write={on ? (v) => on.setSetting("budget", v) : undefined} scrub={scrub} />
              </Row>
            </>
          )}
        </div>
      ))}
      <p className="ev-note">Switch a technique off and watch the profiler, or the Ray steps and Cost views, to see what it costs.</p>
    </div>
  );
}

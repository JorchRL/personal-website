// The details panel: everything about the selected node, as fields built
// from its kind's parameter list (core/kinds.ts): its name, transform, how it
// joins its siblings, its parameters, its material and its animation. With
// nothing selected it shows the scene: its name and environment. Every edit
// is a command; a drag on a number is one command for the whole drag.

import { animatablePaths } from "../core/animate";
import { kindOf, MATERIAL_PARAMS, OPS, type BlendOp, type ParamSpec } from "../core/kinds";
import type { Vec3 } from "../core/math";
import { find, type SceneNode } from "../core/scene";
import { ENV_SPEC } from "../core/validate";
import type { Editor } from "../editor/editor";
import type { UiState } from "../editor/state";
import { Color, Num, Row, Segmented } from "./fields";

type Props = { state: UiState; on?: Editor };

const AXES = ["x", "y", "z"] as const;

function Vec({ id, label, value, min, max, step, unit, write, on }: { id: string; label: string; value: Vec3; min: number; max: number; step: number; unit?: string; write?: (v: Vec3, key?: string) => void; on?: Editor }) {
  return (
    <Row label={unit ? `${label} (${unit})` : label} htmlFor={`${id}-x`} wide>
      <span className="ev-vec">
        {AXES.map((a, i) => (
          <Num
            key={a}
            id={`${id}-${a}`}
            label={`${label} ${a.toUpperCase()}`}
            axis={a}
            value={value[i]}
            min={min}
            max={max}
            step={step}
            write={
              write
                ? (v, key) => {
                    const next = [...value] as Vec3;
                    next[i] = v;
                    write(next, key);
                  }
                : undefined
            }
            scrub={on ? (e, s, st, lo, hi, w) => on.beginScrub(e.nativeEvent, s, st, lo, hi, w) : undefined}
          />
        ))}
      </span>
    </Row>
  );
}

/** One field for one parameter spec, reading and writing through callbacks. */
function Field({ id, spec, value, write, on }: { id: string; spec: ParamSpec; value: unknown; write?: (v: unknown, key?: string) => void; on?: Editor }) {
  const fid = `ev-f-${id}-${spec.key}`;
  switch (spec.type) {
    case "number":
      return (
        <Row label={spec.label} htmlFor={fid}>
          <Num
            id={fid}
            label={spec.label}
            value={Number(value)}
            min={spec.min}
            max={spec.max}
            step={spec.step}
            unit={spec.unit}
            write={write}
            scrub={on ? (e, s, st, lo, hi, w) => on.beginScrub(e.nativeEvent, s, st, lo, hi, w) : undefined}
          />
        </Row>
      );
    case "vec3":
      return <Vec id={fid} label={spec.label} value={value as Vec3} min={spec.min} max={spec.max} step={spec.step} unit={spec.unit} write={write} on={on} />;
    case "bool":
      return (
        <Row label={spec.label} htmlFor={fid}>
          <button
            id={fid}
            type="button"
            role="switch"
            className="ev-mini-switch"
            aria-checked={!!value}
            disabled={!write}
            onClick={write ? () => write(!value) : undefined}
          >
            <i className="ev-check" aria-hidden="true" />
            {value ? "On" : "Off"}
          </button>
        </Row>
      );
    case "color":
      return (
        <Row label={spec.label} htmlFor={fid}>
          <Color id={fid} label={spec.label} value={String(value)} write={write ? (v, key) => write(v, key) : undefined} end={on ? () => on.endGesture() : undefined} />
        </Row>
      );
  }
}

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <div className="ev-section">
      <div className="ev-sect">
        <span className="ev-cap">{title}</span>
        {note && <span className="ev-sect-note">{note}</span>}
      </div>
      {children}
    </div>
  );
}

function NodeDetails({ node, index, on }: { node: SceneNode; index: number; on?: Editor }) {
  const k = kindOf(node.kind);
  const id = node.id;
  const set = (path: string) => (on ? (v: unknown, key?: string) => on.setValue(id, path, v, key) : undefined);
  const t = node.transform;
  return (
    <>
      <div className="ev-dhead">
        <span className="g" aria-hidden="true">
          {k.glyph}
        </span>
        <input
          key={`${id}:${node.name}`}
          className="ev-name"
          defaultValue={node.name}
          aria-label="Name"
          maxLength={48}
          disabled={!on}
          onKeyDown={
            on
              ? (e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    e.currentTarget.value = node.name;
                    e.currentTarget.blur();
                  }
                }
              : undefined
          }
          onBlur={on ? (e) => on.finishRename(id, e.currentTarget.value, false) : undefined}
        />
        <span className="ev-kind">
          {k.label} · <code>{id}</code>
        </span>
      </div>

      <Section title="Transform" note={k.category === "light" && node.kind === "directionalLight" ? "shines down its −Y" : node.kind === "camera" ? "looks down its −Z" : undefined}>
        <Vec id={`${id}-pos`} label="Location" value={t.position} min={-1000} max={1000} step={0.01} write={set("transform.position") as (v: Vec3, key?: string) => void} on={on} />
        <Vec id={`${id}-rot`} label="Rotation" value={t.rotation} min={-3600} max={3600} step={0.5} unit="°" write={set("transform.rotation") as (v: Vec3, key?: string) => void} on={on} />
        {k.category !== "light" && k.category !== "camera" && (
          <Vec id={`${id}-scl`} label="Scale" value={t.scale} min={0.001} max={1000} step={0.01} write={set("transform.scale") as (v: Vec3, key?: string) => void} on={on} />
        )}
      </Section>

      {node.op && (
        <Section title="Boolean" note={index === 0 ? "first in its list: nothing to join yet" : "joins what the rows above built"}>
          <Row label="Operation">
            <Segmented<BlendOp>
              label="Boolean operation"
              options={OPS.map((o) => ({ value: o.op, label: `${o.glyph} ${o.label}` }))}
              value={node.op.type}
              onPick={on ? (v) => on.setValue(id, "op.type", v) : undefined}
            />
          </Row>
          <Field id={`${id}-op`} spec={{ key: "k", label: "Smooth blend", type: "number", min: 0, max: 2, step: 0.005, default: 0, unit: "m" }} value={node.op.k} write={set("op.k")} on={on} />
        </Section>
      )}

      {k.params.length > 0 && (
        <Section title={k.category === "light" ? "Light" : k.category === "camera" ? "Lens" : k.category === "container" ? k.label : "Shape"}>
          {k.params.map((p) => (
            <Field key={p.key} id={id} spec={p} value={node.params[p.key]} write={set(`params.${p.key}`)} on={on} />
          ))}
          {node.kind === "camera" && on && (
            <div className="ev-btnrow">
              <button type="button" onClick={() => on.lookThroughCamera()}>
                Look through
              </button>
              <button type="button" onClick={() => on.cameraToView()}>
                Set from view
              </button>
            </div>
          )}
        </Section>
      )}

      {node.material && (
        <Section title="Material" note="metallic–roughness">
          {MATERIAL_PARAMS.map((p) => (
            <Field key={p.key} id={`${id}-m`} spec={p} value={node.material![p.key as keyof typeof node.material]} write={set(`material.${p.key}`)} on={on} />
          ))}
        </Section>
      )}

      <Section title="Animation" note="expressions in t, seconds">
        {Object.entries(node.animate ?? {}).map(([path, expr]) => (
          <div className="ev-anim" key={path}>
            <select
              aria-label="Animated property"
              value={path}
              disabled={!on}
              onChange={on ? (e) => on.setAnimation(id, e.target.value, expr, path) : undefined}
            >
              {animatablePaths(node).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              key={`${path}:${expr}`}
              className="ev-expr"
              defaultValue={expr}
              aria-label={`Expression for ${path}`}
              spellCheck={false}
              disabled={!on}
              onKeyDown={
                on
                  ? (e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") e.currentTarget.blur();
                    }
                  : undefined
              }
              onBlur={on ? (e) => e.currentTarget.value !== expr && on.setAnimation(id, path, e.currentTarget.value) : undefined}
            />
            <button type="button" className="ev-icon" aria-label={`Stop animating ${path}`} disabled={!on} onClick={on ? () => on.setAnimation(id, path, null) : undefined}>
              ✕
            </button>
          </div>
        ))}
        <div className="ev-btnrow">
          <button
            type="button"
            disabled={!on}
            onClick={
              on
                ? () => {
                    const used = new Set(Object.keys(node.animate ?? {}));
                    const path = ["transform.rotation.y", "transform.position.y", ...animatablePaths(node)].find((p) => !used.has(p) && animatablePaths(node).includes(p));
                    if (path) on.setAnimation(id, path, path.startsWith("transform.rotation") ? "t * 30" : "sin(t * 2) * 0.25");
                  }
                : undefined
            }
          >
            + Animate a property
          </button>
        </div>
      </Section>
    </>
  );
}

function SceneDetails({ state, on }: Props) {
  const env = state.scene.environment;
  return (
    <>
      <div className="ev-dhead">
        <span className="g" aria-hidden="true">
          ◫
        </span>
        <input
          key={state.scene.name}
          className="ev-name"
          defaultValue={state.scene.name}
          aria-label="Scene name"
          maxLength={48}
          disabled={!on}
          onKeyDown={
            on
              ? (e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") e.currentTarget.blur();
                }
              : undefined
          }
          onBlur={
            on
              ? (e) => {
                  const name = e.currentTarget.value.trim();
                  if (name && name !== state.scene.name) on.execute({ type: "replace", scene: { ...on.state.scene, name } }, `Renamed the scene to ${name}`);
                }
              : undefined
          }
        />
        <span className="ev-kind">Scene</span>
      </div>
      <Section title="Environment" note="sky light, fog, exposure">
        {ENV_SPEC.map((p) => (
          <Field
            key={p.key}
            id="env"
            spec={p}
            value={env[p.key as keyof typeof env]}
            write={on ? (v, key) => on.setEnvironment(p.key as keyof typeof env, v, key) : undefined}
            on={on}
          />
        ))}
      </Section>
      <p className="ev-note">Select a node in the outliner or the viewport to edit it. Directional lights also draw a sun in the sky.</p>
    </>
  );
}

export function Details({ state, on }: Props) {
  const loc = state.selection ? find(state.scene, state.selection) : null;
  return <div className="ev-pbody ev-details-body">{loc ? <NodeDetails key={loc.node.id} node={loc.node} index={loc.index} on={on} /> : <SceneDetails state={state} on={on} />}</div>;
}

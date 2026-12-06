// The toy's console, as markup: the stage (the view, its labels and the
// flight strip) and the instrument sheets beside it. The static face renders
// it with the still, the first instant's numbers and every control disabled;
// the live part with the canvas, live numbers and handlers. Same boxes
// either way, so nothing moves when the live part mounts.
//
// No hooks here: the face is a server component, the live part a client one.

import type { CSSProperties, ReactNode, Ref } from "react";
import { HOLDS, type Hold } from "../sim/flight";
import { INTEGRATORS, type Integrator } from "../sim/integrators";
import { SCENARIOS, SAFE_ALT } from "../sim/scenarios";
import { WREN } from "../sim/rocket";
import type { SystemParams } from "../sim/system";
import type { V3 } from "../sim/vec";
import { clock, deg, dist, dur, num, sci, speed } from "./format";
import { WARPS, type Snapshot } from "./readouts";
import { TECHNIQUE_LIST, type Quality, type Techniques } from "./settings";

export type Handlers = {
  setScenario: (id: string) => void;
  restart: () => void;
  setWarp: (i: number) => void;
  togglePause: () => void;
  setThrottle: (x: number) => void;
  setHold: (h: Hold) => void;
  setView: (v: "flight" | "map") => void;
  addNode: () => void;
  removeNode: (id: number) => void;
  selectNode: (id: number) => void;
  nudge: (axis: 0 | 1 | 2, delta: number) => void;
  setNodeDv: (id: number, dv: V3) => void;
  shiftNode: (fraction: number) => void;
  executeNode: () => void;
  cancelAutopilot: () => void;
  setIntegrator: (i: Integrator) => void;
  setModel: (m: "patched" | "nbody") => void;
  setRails: (on: boolean) => void;
  setCompare: (on: boolean) => void;
  setTechnique: (key: keyof Techniques, on: boolean) => void;
  setQuality: (q: Quality) => void;
  setParams: (p: SystemParams) => void;
  runLab: (perOrbit: number) => void;
  cycleFocus: () => void;
  resetCamera: () => void;
};

type Props = {
  snap: Snapshot;
  on?: Handlers;
  /** Live, but not yet drawing: controls stay disabled (and controlled, so they do not switch modes). */
  waiting?: boolean;
  /** The canvas host (live) or the still (face). */
  viewport: ReactNode;
  stageRef?: Ref<HTMLDivElement>;
  overlayRef?: Ref<HTMLDivElement>;
  energyRef?: Ref<HTMLCanvasElement>;
  labRef?: Ref<HTMLCanvasElement>;
  /** Touch controls, live only. */
  touch?: ReactNode;
};

const AXES = ["Prograde", "Normal", "Radial out"] as const;

/**
 * A form field's value: controlled with a handler when live, an initial value
 * on the face (a server component cannot hand the browser a function).
 */
function bind(on: Handlers | undefined, value: string | number, change: (on: Handlers, value: string) => void) {
  if (!on) return { defaultValue: value };
  return { value, onChange: (e: { target: { value: string } }) => change(on, e.target.value) };
}

function Sheet({ id, no, title, meta, children, className = "" }: { id: string; no: string; title: string; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`ob-sheet toy-ui ${className}`.trim()} aria-labelledby={`ob-h-${id}`}>
      <header className="ob-sheet-head">
        <span className="ob-no" aria-hidden="true">
          {no}
        </span>
        <h2 id={`ob-h-${id}`}>{title}</h2>
        {meta && <span className="ob-meta">{meta}</span>}
      </header>
      {children}
    </section>
  );
}

function Row({ k, v, sub }: { k: ReactNode; v: ReactNode; sub?: ReactNode }) {
  return (
    <div className="ob-row">
      <dt>{k}</dt>
      <dd>
        {v}
        {sub && <small>{sub}</small>}
      </dd>
    </div>
  );
}

function Switch({ label, note, on, disabled, onClick }: { label: string; note?: string; on: boolean; disabled: boolean; onClick?: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="ob-switch" disabled={disabled} onClick={onClick}>
      <i aria-hidden="true" />
      <span>{label}</span>
      {note && <small>{note}</small>}
    </button>
  );
}

export function Console({ snap, on, waiting, viewport, stageRef, overlayRef, energyRef, labRef, touch }: Props) {
  const off = !on || !!waiting;
  const s = snap;
  const node = s.nodes.find((n) => n.id === s.selected) ?? s.nodes[0] ?? null;
  const fps = s.frameMs ? Math.round(1000 / s.frameMs) : null;
  const warp = WARPS[s.warpIndex];
  const scenarioIndex = SCENARIOS.findIndex((x) => x.id === s.scenario.id);
  const fuelPct = Math.max(0, Math.min(100, (s.fuel / WREN.fuel) * 100));
  return (
    <div className="ob-console">
      <section className="ob-deck" aria-label="Flight">
        <div
          className={`ob-stage ${s.view === "map" ? "is-map" : ""}`}
          ref={stageRef}
          tabIndex={on ? 0 : -1}
          role="group"
          aria-label="The view. With it focused: W S pitch, A D yaw, Q E roll, Shift and Ctrl throttle, M map, comma and period warp, N node, B execute. Drag to turn the camera, wheel to zoom."
          aria-roledescription="flight view"
        >
          {viewport}
          <div className="ob-overlay toy-ui" ref={overlayRef} />
          <div className="ob-scen toy-ui">
            <div className="ob-scen-top">
              <label className="ob-cap" htmlFor="ob-scenario">
                Scenario {String(scenarioIndex + 1).padStart(2, "0")}
              </label>
              <select id="ob-scenario" {...bind(on, s.scenario.id, (o, v) => o.setScenario(v))} disabled={off}>
                {SCENARIOS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
              <button type="button" className="ob-mini" disabled={off} onClick={on?.restart}>
                Restart
              </button>
            </div>
            <p className="ob-goal">{s.scenario.goal}</p>
            <p className={`ob-status ${s.scenario.done ? "done" : ""}`} aria-live="polite">
              <i aria-hidden="true" />
              {s.crashed ? "Crashed. Restart to try again." : s.scenario.status}
            </p>
            <p className="ob-hint">{s.scenario.hint}</p>
          </div>
          <div className="ob-topright toy-ui">
            <div className="ob-seg" role="group" aria-label="View">
              <button type="button" aria-pressed={s.view === "flight"} disabled={off} onClick={on && (() => on.setView("flight"))}>
                Flight
              </button>
              <button type="button" aria-pressed={s.view === "map"} disabled={off} onClick={on && (() => on.setView("map"))}>
                Map <kbd>M</kbd>
              </button>
            </div>
            <p className="ob-perf" data-frame-readout="">
              {fps ? `${fps} fps · ${s.frameMs!.toFixed(1)} ms` : "— fps"}
              {s.gpuMs !== null && ` · GPU ${s.gpuMs.toFixed(1)} ms`}
              {` · ${s.scale.toFixed(2)}×`}
            </p>
          </div>
          <dl className="ob-tele toy-ui">
            <div>
              <dt>Alt · {s.body}</dt>
              <dd className="big">{dist(s.altitude)}</dd>
            </div>
            <div>
              <dt>Speed</dt>
              <dd>{speed(s.speed)}</dd>
            </div>
            <div>
              <dt>Mission</dt>
              <dd>T+ {clock(s.t)}</dd>
            </div>
          </dl>
          {s.view === "map" && (
            <p className="ob-maphint toy-ui">Click the path to place a node · drag its handles · V changes focus</p>
          )}
          {touch}
        </div>
        <div className="ob-strip toy-ui">
          <div className="ob-group ob-time" role="group" aria-label="Time">
            <button type="button" className="ob-btn" aria-pressed={s.paused} disabled={off} onClick={on?.togglePause}>
              {s.paused ? "Play" : "Pause"}
            </button>
            <button type="button" className="ob-btn sq" aria-label="Slower" disabled={off || s.warpIndex === 0} onClick={on && (() => on.setWarp(s.warpIndex - 1))}>
              −
            </button>
            <output className="ob-warp" aria-label="Time warp">
              <b>{num(warp)}×</b>
              <small>{s.onRails ? "on rails" : s.limited ? `limited ${num(s.warpActual)}×` : "integrated"}</small>
            </output>
            <button type="button" className="ob-btn sq" aria-label="Faster" disabled={off || s.warpIndex === WARPS.length - 1} onClick={on && (() => on.setWarp(s.warpIndex + 1))}>
              +
            </button>
          </div>
          <div className="ob-group ob-throttle">
            <label htmlFor="ob-thr" className="ob-cap">
              Throttle
            </label>
            <input
              id="ob-thr"
              type="range"
              min={0}
              max={100}
              step={1}
              {...bind(on, Math.round(s.throttle * 100), (o, v) => o.setThrottle(Number(v) / 100))}
              disabled={off}
              style={{ "--f": `${s.throttle * 100}%` } as CSSProperties}
            />
            <output htmlFor="ob-thr">{Math.round(s.throttle * 100)}%</output>
          </div>
          <div className="ob-group ob-holds" role="group" aria-label="Hold direction">
            {HOLDS.map((h) => (
              <button
                key={h.id}
                type="button"
                className={`ob-hold h-${h.id}`}
                aria-pressed={s.hold === h.id}
                disabled={off}
                title={`${h.label} (${h.key})`}
                aria-label={`Hold ${h.label}, key ${h.key}`}
                onClick={on && (() => on.setHold(h.id))}
              >
                <i aria-hidden="true" />
                <span aria-hidden="true">{h.short}</span>
              </button>
            ))}
          </div>
          <div className="ob-group ob-exec">
            {s.autopilot ? (
              <button type="button" className="ob-btn primary" disabled={off} onClick={on?.cancelAutopilot}>
                Abort burn · {s.autopilot}
              </button>
            ) : (
              <button type="button" className="ob-btn primary" disabled={off || !s.nodes.length} onClick={on?.executeNode}>
                Execute node <kbd>B</kbd>
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="ob-sheets">
        <Sheet id="orbit" no="A" title="Orbit" meta={`about ${s.body}`}>
          <dl className="ob-table">
            <Row k="Periapsis" v={dist(s.el.pe)} sub={s.body === "Ondra" && s.el.pe < SAFE_ALT ? "in the atmosphere" : undefined} />
            <Row k="Apoapsis" v={dist(s.el.ap)} />
            <Row k="Semi-major axis a" v={dist(s.el.a)} />
            <Row k="Eccentricity e" v={s.el.e.toFixed(4)} />
            <Row k="Inclination i" v={deg(s.el.i)} />
            <Row k="Period T" v={dur(s.el.T)} />
            <Row k="Node Ω · arg. pe ω" v={`${deg(s.el.raan, 1)} · ${deg(s.el.argp, 1)}`} />
            <Row k="True anomaly ν" v={deg(s.el.nu, 1)} />
            <Row k="Specific energy ε" v={`${num(s.energy / 1e6, 4)} MJ/kg`} />
          </dl>
        </Sheet>

        <Sheet id="craft" no="B" title="Craft · Wren" meta={`${num(s.mass)} kg`}>
          <div className="ob-bar" aria-hidden="true">
            <i style={{ width: `${fuelPct}%` }} />
          </div>
          <dl className="ob-table">
            <Row k="Δv left" v={speed(s.dvLeft, 0)} sub={`used ${speed(s.dvUsed, 0)}`} />
            <Row k="Propellant" v={`${num(s.fuel)} kg`} />
            <Row k="Thrust · vₑ" v={`${num(WREN.thrust / 1000)} kN · ${num(WREN.ve)} m/s`} />
            {s.target ? (
              <>
                <Row k="Target" v={s.target.name} />
                <Row k="Distance · rel. speed" v={`${dist(s.target.dist)} · ${speed(s.target.relV)}`} />
                <Row k="Phase angle" v={s.target.phase === null ? "—" : deg(s.target.phase, 1)} />
                <Row
                  k="Closest approach"
                  v={s.target.closest ? dist(s.target.closest.d) : "—"}
                  sub={s.target.closest ? `in ${dur(s.target.closest.t - s.t)}` : undefined}
                />
              </>
            ) : (
              <Row k="Target" v="none" />
            )}
          </dl>
        </Sheet>

        <Sheet id="node" no="C" title="Manoeuvre" meta={`${s.nodes.length} node${s.nodes.length === 1 ? "" : "s"}`}>
          <div className="ob-node-bar">
            <button type="button" className="ob-btn" disabled={off} onClick={on?.addNode}>
              Add node <kbd>N</kbd>
            </button>
            {s.nodes.map((n, i) => (
              <button
                key={n.id}
                type="button"
                className="ob-chip"
                aria-pressed={node?.id === n.id}
                disabled={off}
                onClick={on && (() => on.selectNode(n.id))}
              >
                {i + 1} · {n.dvMag.toFixed(1)} m/s
              </button>
            ))}
          </div>
          {node ? (
            <>
              {AXES.map((label, axis) => (
                <div className="ob-dv" key={label}>
                  <span className={`ob-axis a${axis}`}>{label}</span>
                  <button type="button" className="ob-btn sq" aria-label={`${label} −10 m/s`} disabled={off} onClick={on && (() => on.nudge(axis as 0 | 1 | 2, -10))}>
                    −10
                  </button>
                  <button type="button" className="ob-btn sq" aria-label={`${label} −1 m/s`} disabled={off} onClick={on && (() => on.nudge(axis as 0 | 1 | 2, -1))}>
                    −1
                  </button>
                  <input
                    type="number"
                    step={0.1}
                    aria-label={`${label} Δv, m/s`}
                    {...bind(on, Number(node.dv[axis].toFixed(2)), (o, text) => {
                      const v = Number(text);
                      if (!Number.isFinite(v)) return;
                      const dv = [...node.dv] as V3;
                      dv[axis] = v;
                      o.setNodeDv(node.id, dv);
                    })}
                    disabled={off}
                  />
                  <button type="button" className="ob-btn sq" aria-label={`${label} +1 m/s`} disabled={off} onClick={on && (() => on.nudge(axis as 0 | 1 | 2, 1))}>
                    +1
                  </button>
                  <button type="button" className="ob-btn sq" aria-label={`${label} +10 m/s`} disabled={off} onClick={on && (() => on.nudge(axis as 0 | 1 | 2, 10))}>
                    +10
                  </button>
                </div>
              ))}
              <div className="ob-dv">
                <span className="ob-axis">Time</span>
                <button type="button" className="ob-btn sq" aria-label="Earlier by a tenth of an orbit" disabled={off} onClick={on && (() => on.shiftNode(-0.1))}>
                  −⅒
                </button>
                <button type="button" className="ob-btn sq" aria-label="Earlier by a hundredth of an orbit" disabled={off} onClick={on && (() => on.shiftNode(-0.01))}>
                  −
                </button>
                <output>in {dur(node.t - s.t)}</output>
                <button type="button" className="ob-btn sq" aria-label="Later by a hundredth of an orbit" disabled={off} onClick={on && (() => on.shiftNode(0.01))}>
                  +
                </button>
                <button type="button" className="ob-btn sq" aria-label="Later by a tenth of an orbit" disabled={off} onClick={on && (() => on.shiftNode(0.1))}>
                  +⅒
                </button>
              </div>
              <dl className="ob-table">
                <Row k="Δv" v={speed(node.dvMag)} sub={node.dvMag > s.dvLeft ? "more than is left" : undefined} />
                <Row k="Burn time" v={dur(node.duration)} sub={`start in ${dur(node.start - s.t)}`} />
                {!node.onPath && <Row k="Note" v="not on the predicted path" />}
              </dl>
              <div className="ob-node-bar">
                <button type="button" className="ob-btn" disabled={off} onClick={on && (() => on.removeNode(node.id))}>
                  Delete node
                </button>
              </div>
            </>
          ) : (
            <p className="ob-note">
              No node. Add one at the next apoapsis (N), or open the map and click the path where the burn should be.
            </p>
          )}
        </Sheet>

        <Maths snap={s} />

        <Sheet id="energy" no="E" title="Energy" meta={`drift ${sci(s.drift)}`}>
          <canvas className="ob-graph" ref={energyRef} role="img" aria-label="Relative change of specific orbital energy since the last burn" />
          <div className="ob-seg wide" role="radiogroup" aria-label="Integrator">
            {INTEGRATORS.map((i) => (
              <button key={i.id} type="button" role="radio" aria-checked={s.integrator === i.id} disabled={off} onClick={on && (() => on.setIntegrator(i.id))}>
                {i.name}
                <small>
                  order {i.order} · {i.evals} eval{i.evals > 1 ? "s" : ""}
                </small>
              </button>
            ))}
          </div>
          <p className="ob-note">
            Coasting, ε should not move. Below 50× the craft is integrated at h = 0.02 s; what the line does is the
            integrator&rsquo;s error. Above it the craft rides its conic exactly.
          </p>
        </Sheet>

        <Sheet id="lab" no="F" title="Integrator lab" meta="this orbit, 20 revolutions">
          <canvas className="ob-graph tall" ref={labRef} role="img" aria-label="Energy error of explicit Euler, velocity Verlet and RK4 over 20 revolutions, log scale" />
          <div className="ob-node-bar">
            {[50, 200, 1000].map((n) => (
              <button key={n} type="button" className="ob-chip" aria-pressed={s.lab.perOrbit === n} disabled={off || s.lab.running} onClick={on && (() => on.runLab(n))}>
                Run · {n} steps/rev
              </button>
            ))}
          </div>
          {s.lab.result && (
            <p className="ob-note">
              After 20 revolutions: Euler {sci(s.lab.result.euler)}, Verlet {sci(s.lab.result.verlet)}, RK4 {sci(s.lab.result.rk4)}.
            </p>
          )}
        </Sheet>

        <Sheet id="model" no="G" title="Model" meta={s.model === "patched" ? "patched conics" : "n-body"}>
          <div className="ob-seg wide" role="radiogroup" aria-label="Gravity">
            <button type="button" role="radio" aria-checked={s.model === "patched"} disabled={off} onClick={on && (() => on.setModel("patched"))}>
              Patched conics<small>one body at a time</small>
            </button>
            <button type="button" role="radio" aria-checked={s.model === "nbody"} disabled={off} onClick={on && (() => on.setModel("nbody"))}>
              N-body<small>every body pulls</small>
            </button>
          </div>
          <div className="ob-switches">
            <Switch label="On rails at high warp" note="coasting, 50× and up" on={s.rails} disabled={off || s.model === "nbody"} onClick={on && (() => on.setRails(!s.rails))} />
            <Switch label="Show the n-body path" note="dotted, beside the conics" on={s.compare} disabled={off} onClick={on && (() => on.setCompare(!s.compare))} />
          </div>
          {s.compare && (
            <p className="ob-note">
              {s.compareResult
                ? `The two predictions part by ${num(s.compareResult.km, 1)} km after ${dur(s.compareResult.after)}.`
                : "Integrating the n-body path…"}
            </p>
          )}
        </Sheet>

        <Sheet id="tech" no="H" title="Techniques" meta={s.device}>
          <div className="ob-switches">
            {TECHNIQUE_LIST.map((t) => (
              <Switch key={t.key} label={t.label} note={t.note} on={s.techniques[t.key]} disabled={off} onClick={on && (() => on.setTechnique(t.key, !s.techniques[t.key]))} />
            ))}
          </div>
          <div className="ob-seg wide" role="radiogroup" aria-label="Quality">
            {(["low", "medium", "high"] as Quality[]).map((q) => (
              <button key={q} type="button" role="radio" aria-checked={s.quality === q} disabled={off} onClick={on && (() => on.setQuality(q))}>
                {q[0].toUpperCase() + q.slice(1)}
              </button>
            ))}
          </div>
          <dl className="ob-table">
            <Row k="Frame" v={s.frameMs ? `${s.frameMs.toFixed(2)} ms` : "—"} />
            <Row k="CPU in frame" v={s.cpuMs !== null ? `${s.cpuMs.toFixed(2)} ms` : "—"} />
            <Row k="GPU" v={s.gpuMs !== null ? `${s.gpuMs.toFixed(2)} ms` : "no timer"} />
          </dl>
        </Sheet>

        <Sheet id="sandbox" no="I" title="Sandbox" meta={s.scenario.id === "sandbox" ? "live" : "pick Sandbox to change"}>
          {(
            [
              ["ondraMass", "Ondra's mass"],
              ["pellMass", "Pell's mass"],
              ["pellDistance", "Pell's distance"],
              ["starMass", "Anvar's mass"],
            ] as [keyof SystemParams, string][]
          ).map(([key, label]) => (
            <label className="ob-slider" key={key}>
              <span>{label}</span>
              <input
                type="range"
                min={key === "pellDistance" ? 0.4 : 0.1}
                max={key === "pellDistance" ? 2.5 : 10}
                step={0.05}
                {...bind(on, s.params[key], (o, v) => o.setParams({ ...s.params, [key]: Number(v) }))}
                disabled={off || s.scenario.id !== "sandbox"}
              />
              <output>{s.params[key].toFixed(2)}×</output>
            </label>
          ))}
          <p className="ob-note">The craft keeps its state about its body; orbits, spheres of influence and the path follow at once.</p>
        </Sheet>

        <Sheet id="log" no="J" title="Log">
          <ol className="ob-log">
            {s.log.length === 0 && <li>Nothing yet.</li>}
            {s.log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
        </Sheet>

        <Sheet id="keys" no="K" title="Keys" meta="with the view focused">
          <dl className="ob-keys">
            <Row k="W S · A D · Q E" v="pitch · yaw · roll" />
            <Row k="Shift · Ctrl · Z · X" v="throttle up · down · full · cut" />
            <Row k="T · F · 1–9" v="stability · free · hold modes" />
            <Row k="M · V · C" v="map · map focus · reset camera" />
            <Row k=", · . · / · Space" v="warp down · up · 1× · pause" />
            <Row k="N · B · Delete" v="add node · execute · delete" />
            <Row k="I K · U O · L J" v="node prograde · normal · radial ±1 m/s (Alt ×10, Shift ×0.1)" />
            <Row k="[ · ]" v="node earlier · later" />
            <Row k="Arrows · + −" v="turn camera · zoom" />
            <Row k="Gamepad" v="sticks fly and look, triggers throttle, A execute, Y map" />
          </dl>
        </Sheet>
      </div>
    </div>
  );
}

function Maths({ snap: s }: { snap: Snapshot }) {
  const m = s.maths;
  const km = (x: number) => num(x / 1000, 1);
  const closed = s.el.e < 1;
  return (
    <Sheet id="maths" no="D" title="Show the maths" meta="this orbit, now">
      <div className="ob-maths">
        <p className="ob-eq-name">Vis-viva: speed from distance and size</p>
        <p className="ob-eq">
          v = √(μ(2/r − 1/a))
          <br />= √({sci(m.vis.mu, 3)} × (2/{km(m.vis.r)} km − 1/{closed ? `${km(m.vis.a)} km` : `(${km(m.vis.a)} km)`}))
          <br />= <b>{speed(m.vis.v)}</b>
        </p>
        <p className="ob-eq-name">Period</p>
        <p className="ob-eq">
          {closed ? (
            <>
              T = 2π √(a³/μ) = 2π √({km(m.vis.a)}³ km³ / μ)
              <br />= <b>{dur(m.period)}</b>
            </>
          ) : (
            <>T is undefined: e ≥ 1, the path is open.</>
          )}
        </p>
        <p className="ob-eq-name">Specific orbital energy</p>
        <p className="ob-eq">
          ε = v²/2 − μ/r = −μ/2a = <b>{num(s.energy / 1e6, 4)} MJ/kg</b>
        </p>
        {m.hohmann && (
          <>
            <p className="ob-eq-name">Hohmann transfer to {m.hohmann.name}</p>
            <p className="ob-eq">
              a<sub>t</sub> = (r₁ + r₂)/2 = ({km(m.hohmann.r1)} + {km(m.hohmann.r2)})/2 km
              <br />
              Δv₁ = √(μ/r₁)(√(2r₂/(r₁+r₂)) − 1) = <b>{speed(m.hohmann.dv1)}</b>
              <br />
              Δv₂ = √(μ/r₂)(1 − √(2r₁/(r₁+r₂))) = <b>{speed(m.hohmann.dv2)}</b>
              <br />
              t = π √(a<sub>t</sub>³/μ) = <b>{dur(m.hohmann.tof)}</b>
              <br />
              Lead angle at the burn: π − n₂t = <b>{deg(m.hohmann.phase, 1)}</b>
              {s.target?.phase !== null && s.target?.phase !== undefined && <> · now {deg(s.target.phase, 1)}</>}
            </p>
          </>
        )}
        <p className="ob-eq-name">Rocket equation</p>
        <p className="ob-eq">
          Δv = vₑ ln(m₀/m<sub>dry</sub>) = {num(m.rocket.ve)} × ln({num(m.rocket.m0)}/{num(m.rocket.dry)}) = <b>{speed(m.rocket.dv, 0)}</b>
        </p>
        {m.burn && (
          <p className="ob-eq">
            Next burn: m₁ = m₀e<sup>−Δv/vₑ</sup> = {num(m.burn.m1)} kg; t = (m₀ − m₁)vₑ/F = <b>{dur(m.burn.duration)}</b>, starting{" "}
            {dur(m.burn.lead)} before the node.
          </p>
        )}
      </div>
    </Sheet>
  );
}

"use client";

// The readouts, set as a title block along the foot of the stage: frame,
// GPU and solver time, substeps, constraints, the largest strain (with the
// tearing strain marked on its bar), the energy over the last half minute
// (a drifting total would mean the solver adds energy; it should only fall,
// or follow the wind), and how fast the simulation runs against real time.

import type { Readout } from "../engine";
import { ms } from "../../kit/meter";

function Spark({ series, label }: { series: { values: number[]; className: string }[]; label: string }) {
  const all = series.flatMap((s) => s.values);
  const lo = Math.min(0, ...all);
  const hi = Math.max(1e-6, ...all);
  const W = 120;
  const H = 26;
  const path = (values: number[]) =>
    values.map((v, i) => `${((i / 119) * W).toFixed(1)},${(H - ((v - lo) / (hi - lo)) * (H - 2) - 1).toFixed(1)}`).join(" ");
  return (
    <svg className="cl-spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label}>
      {series.map((s) => (
        <polyline key={s.className} className={s.className} points={path(s.values)} />
      ))}
    </svg>
  );
}

const joules = (v: number) => (Math.abs(v) >= 100 ? `${v.toFixed(0)} J` : `${v.toFixed(2)} J`);

export function Instruments({ readout, tearStrain, tearing }: { readout: Readout | null; tearStrain: number; tearing: boolean }) {
  const s = readout?.stats ?? null;
  const strain = s ? Math.max(0, s.maxStrain) : 0;
  const scale = Math.max(tearStrain * 1.25, 0.05);
  const constraints = s ? s.distance + s.bending + s.tethers + s.tets + s.volumes + s.selfPairs : null;
  const e = readout?.energy;
  const total = e?.total.at(-1);
  return (
    <dl className="cl-instruments">
      <div>
        <dt>Frame</dt>
        <dd>{ms(readout?.frameMs ?? null)}</dd>
      </div>
      <div>
        <dt>GPU</dt>
        <dd>{readout?.gpuMs != null ? ms(readout.gpuMs, 2) : "—"}</dd>
      </div>
      <div>
        <dt>Solver</dt>
        <dd>
          {s ? ms(s.solverMs, 1) : "—"}
          <small> a step</small>
        </dd>
      </div>
      <div>
        <dt>Substeps</dt>
        <dd>{s ? `${s.substeps} × 60/s` : "—"}</dd>
      </div>
      <div>
        <dt>Constraints</dt>
        <dd title={s ? `${s.distance} distance, ${s.bending} bending, ${s.tethers} tethers, ${s.tets} tetrahedra, ${s.volumes} volume, ${s.selfPairs} self-collision pairs` : undefined}>
          {constraints !== null ? constraints.toLocaleString("en-GB") : "—"}
          <small>{s ? ` · ${s.particles.toLocaleString("en-GB")} particles` : ""}</small>
        </dd>
      </div>
      <div className="cl-strain">
        <dt>Max strain</dt>
        <dd>
          {s ? `${(strain * 100).toFixed(1)}%` : "—"}
          <span className="cl-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, (strain / scale) * 100)}%` }} />
            {tearing && <b style={{ left: `${(tearStrain / scale) * 100}%` }} />}
          </span>
        </dd>
      </div>
      <div className="cl-energy">
        <dt>Energy</dt>
        <dd>
          {e && e.total.length > 1 ? (
            <Spark
              label={`Energy over the last ${Math.round(e.total.length / 4)} seconds; now ${total !== undefined ? joules(total) : "—"}`}
              series={[
                { values: e.total, className: "total" },
                { values: e.kinetic, className: "kinetic" },
              ]}
            />
          ) : null}
          <small>{total !== undefined ? joules(total) : "—"}</small>
        </dd>
      </div>
      <div>
        <dt>Sim</dt>
        <dd>{readout ? (readout.paused ? "paused" : `${Math.min(readout.speed, 1).toFixed(2)}× real time`) : "—"}</dd>
      </div>
    </dl>
  );
}

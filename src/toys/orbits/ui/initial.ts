// The readouts at the first instant of the default scenario, computed on the
// server for the static face: the numbers a visitor without JavaScript reads
// are the simulation's own.

import { Flight } from "../sim/flight";
import { SCENARIOS } from "../sim/scenarios";
import { DEFAULT_PARAMS } from "../sim/system";
import { readouts, type Snapshot } from "./readouts";
import { DEFAULT_TECHNIQUES } from "./settings";

/** The scenario the toy opens with. */
export const START_SCENARIO = "moon";

export function initialSnapshot(): Snapshot {
  const scenario = SCENARIOS.find((s) => s.id === START_SCENARIO)!;
  const flight = new Flight(scenario.setup(DEFAULT_PARAMS));
  flight.plan(true);
  return readouts(flight, {
    ready: false,
    paused: false,
    view: "flight",
    scenario,
    status: scenario.check(flight),
    doneAt: null,
    warpIndex: 0,
    warpActual: 1,
    limited: false,
    onRails: false,
    drift: 0,
    selected: null,
    compare: false,
    compareResult: null,
    techniques: { ...DEFAULT_TECHNIQUES },
    quality: "medium",
    params: { ...DEFAULT_PARAMS },
    frameMs: null,
    cpuMs: null,
    gpuMs: null,
    scale: 1,
    device: "—",
    lab: { running: false, perOrbit: 200, result: null },
    reduced: false,
  });
}

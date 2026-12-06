// The lab's presets and its opening. Shared by the face (server) and the live
// part, so both print the same controls.

import { direction, type Config, type Link, type Sim, type Techniques } from "./sim";

export type PresetName = "lan" | "broadband" | "mobile" | "off250";

export type Preset = {
  name: PresetName;
  label: string;
  tickRate: number;
  sendRate: number;
  links: [Link, Link];
  techniques: Techniques;
};

const ALL_ON: Techniques = {
  prediction: true,
  reconciliation: true,
  interpolation: true,
  lagCompensation: true,
  redundancy: true,
};

const ALL_OFF: Techniques = {
  prediction: false,
  reconciliation: false,
  interpolation: false,
  lagCompensation: false,
  redundancy: false,
};

export const PRESETS: Preset[] = [
  {
    name: "lan",
    label: "LAN",
    tickRate: 60,
    sendRate: 60,
    links: [
      { latency: 2, jitter: 1, loss: 0 },
      { latency: 2, jitter: 1, loss: 0 },
    ],
    techniques: ALL_ON,
  },
  {
    name: "broadband",
    label: "Broadband",
    tickRate: 30,
    sendRate: 30,
    links: [
      { latency: 40, jitter: 10, loss: 0.01 },
      { latency: 60, jitter: 10, loss: 0.01 },
    ],
    techniques: ALL_ON,
  },
  {
    name: "mobile",
    label: "Bad mobile",
    tickRate: 20,
    sendRate: 20,
    links: [
      { latency: 150, jitter: 60, loss: 0.08 },
      { latency: 90, jitter: 60, loss: 0.08 },
    ],
    techniques: ALL_ON,
  },
  {
    name: "off250",
    label: "All off, 250 ms",
    tickRate: 10,
    sendRate: 20,
    links: [
      { latency: 250, jitter: 0, loss: 0 },
      { latency: 250, jitter: 0, loss: 0 },
    ],
    techniques: ALL_OFF,
  },
];

export const RATES = [10, 20, 30, 60] as const;

export const SEED = 7;

/** The opening: the broadband preset, run this long before the first frame (the still shows that frame). */
export const OPENING_PRESET: PresetName = "broadband";
export const OPENING_MS = 2600;

/**
 * What player 1 does in the opening: walks down and to the right for 0.9 s,
 * stops, and fires 0.45 s before the first frame, so the frame shows a shot
 * judged by rewinding.
 */
export function runOpening(sim: Sim) {
  sim.advance(500);
  sim.setDir(0, direction(1, 0.4));
  sim.advance(900);
  sim.setDir(0, direction(0, 0));
  sim.advance(OPENING_MS - 500 - 900 - 450);
  sim.fire(0);
  sim.advance(450);
}

export function configFor(name: PresetName, p2: Config["p2"] = "script"): Config {
  const p = PRESETS.find((x) => x.name === name)!;
  return {
    seed: SEED,
    tickRate: p.tickRate,
    sendRate: p.sendRate,
    links: [{ ...p.links[0] }, { ...p.links[1] }],
    techniques: { ...p.techniques },
    p2,
  };
}

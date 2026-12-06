// The sea-state presets, from glassy calm to storm, named by the Beaufort
// scale, and the starting state of the toy (the still is its first frame).

import type { SeaParams } from "./spectrum";

export type SeaState = {
  id: string;
  beaufort: number;
  name: string;
  wind: number;
  fetch: number;
  swell: number;
  chop: number;
};

export const SEA_STATES: SeaState[] = [
  { id: "glass", beaufort: 1, name: "Glassy", wind: 2.5, fetch: 30_000, swell: 0.6, chop: 0.5 },
  { id: "calm", beaufort: 3, name: "Gentle", wind: 4.5, fetch: 80_000, swell: 0.4, chop: 0.7 },
  { id: "moderate", beaufort: 5, name: "Fresh", wind: 9, fetch: 200_000, swell: 0.2, chop: 0.85 },
  { id: "rough", beaufort: 7, name: "Near gale", wind: 14, fetch: 400_000, swell: 0.15, chop: 0.9 },
  { id: "gale", beaufort: 9, name: "Strong gale", wind: 20, fetch: 600_000, swell: 0.1, chop: 0.95 },
  { id: "storm", beaufort: 10, name: "Storm", wind: 25, fetch: 800_000, swell: 0.05, chop: 1 },
];

export const DEFAULT_STATE = SEA_STATES[2];

export function seaFrom(state: SeaState, windDir: number, kind: SeaParams["kind"] = "jonswap"): SeaParams {
  return { kind, wind: state.wind, windDir, fetch: state.fetch, swell: state.swell, chop: state.chop };
}

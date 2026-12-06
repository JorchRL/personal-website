// What the visitor can set, and what the toy reports back: the settings the
// panel shows (sea, sun, techniques, view, quality), their starting values
// (the still is the first frame drawn with them), and the readings.

import type { CameraMode } from "./camera";
import type { FftSize } from "./cascades";
import { DEFAULT_STATE } from "./presets";
import type { QualitySetting } from "./quality";
import type { InspectMode } from "./renderer";
import type { SpectrumKind } from "./spectrum";

export type Settings = {
  seaState: string;
  kind: SpectrumKind;
  waves: "fft" | "gerstner";
  wind: number;
  /** Degrees: the direction the wind blows toward. */
  windDir: number;
  /** Kilometres. */
  fetch: number;
  swell: number;
  chop: number;
  /** Degrees above the horizon. */
  sunElev: number;
  /** Degrees, the sun's bearing. */
  sunAz: number;
  cascades: [boolean, boolean, boolean];
  choppy: boolean;
  foam: boolean;
  sss: boolean;
  refraction: boolean;
  wake: boolean;
  wire: boolean;
  toneMap: "agx" | "aces";
  inspect: InspectMode | "off";
  camera: CameraMode;
  quality: QualitySetting;
  fft: FftSize | "auto";
};

export const INITIAL: Settings = {
  seaState: DEFAULT_STATE.id,
  kind: "jonswap",
  waves: "fft",
  wind: DEFAULT_STATE.wind,
  windDir: 200,
  fetch: DEFAULT_STATE.fetch / 1000,
  swell: DEFAULT_STATE.swell,
  chop: DEFAULT_STATE.chop,
  sunElev: 4.5,
  sunAz: 12,
  cascades: [true, true, true],
  choppy: true,
  foam: true,
  sss: true,
  refraction: true,
  wake: true,
  wire: false,
  toneMap: "agx",
  inspect: "off",
  camera: "orbit",
  quality: "auto",
  fft: "auto",
};

export const SUN_RANGE = { min: -5, max: 70 };

export type Readings = {
  frameMs: number | null;
  cpuMs: number | null;
  /** GPU time a frame from timer queries; null where there are none, or none to trust. */
  gpuMs: number | null;
  /** Why there is no GPU time, if there is none. */
  gpuNote: string | null;
  /** The FFT's time an update, by the wall clock (see timeFft in engine.ts). */
  fftMs: number | null;
  fftSize: number | null;
  cascades: number;
  width: number;
  height: number;
  scale: number;
  quality: string;
  gpu: string;
  heave: number;
  roll: number;
  pitch: number;
  speed: number;
  /** Why the FFT is unavailable, if it is. */
  fallback: string | null;
  reduced: boolean;
};

export const NO_READINGS: Readings = {
  frameMs: null,
  cpuMs: null,
  gpuMs: null,
  gpuNote: null,
  fftMs: null,
  fftSize: null,
  cascades: 3,
  width: 0,
  height: 0,
  scale: 0,
  quality: "—",
  gpu: "—",
  heave: 0,
  roll: 0,
  pitch: 0,
  speed: 0,
  fallback: null,
  reduced: false,
};

/** The unit vector toward the sun. */
export function sunDirection(elevDeg: number, azDeg: number): [number, number, number] {
  const e = (elevDeg * Math.PI) / 180;
  const a = (azDeg * Math.PI) / 180;
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
}

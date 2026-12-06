// Footsteps and doors: sounds made with Web Audio from noise and oscillators,
// no sound files. Off until switched on; switching it on is the click that
// lets the browser start audio. Switching it off closes the audio context.

import type { Plugin, WorldEvent } from "../runtime/api";

let audio: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let foot = 0;

/** A burst of filtered noise. */
function burst(freq: number, q: number, length: number, gain: number) {
  if (!audio || !noise) return;
  const t = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = noise;
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = q;
  const env = audio.createGain();
  env.gain.setValueAtTime(gain, t);
  env.gain.exponentialRampToValueAtTime(0.001, t + length);
  src.connect(filter).connect(env).connect(audio.destination);
  src.start(t, Math.random() * 0.5, length);
}

/** A tone gliding from one pitch to another. */
function tone(type: OscillatorType, from: number, to: number, length: number, gain: number, delay = 0) {
  if (!audio) return;
  const t = audio.currentTime + delay;
  const osc = audio.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  const env = audio.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(env).connect(audio.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

const sounds: Partial<Record<WorldEvent["type"], (e: WorldEvent) => void>> = {
  step: () => burst((foot++ & 1 ? 520 : 440) + Math.random() * 60, 1.2, 0.09, 0.35),
  bump: () => tone("sine", 90, 50, 0.12, 0.3),
  door: (e) => {
    const opening = e.type === "door" && e.opening;
    tone("sawtooth", opening ? 70 : 110, opening ? 110 : 60, 0.5, 0.07);
    burst(180, 0.7, 0.5, 0.25);
    if (!opening) tone("sine", 80, 40, 0.18, 0.4, 0.5);
  },
  locked: () => {
    tone("square", 140, 130, 0.12, 0.08);
    tone("square", 140, 130, 0.12, 0.08, 0.16);
  },
  pickup: () => {
    tone("triangle", 880, 880, 0.12, 0.2);
    tone("triangle", 1320, 1320, 0.2, 0.2, 0.09);
  },
};

const footsteps: Plugin = {
  id: "audio",
  name: "Footsteps & doors",
  attach() {
    audio = new AudioContext();
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    void audio.resume();
  },
  detach() {
    void audio?.close();
    audio = null;
    noise = null;
  },
  onEvent(_ctx, event) {
    sounds[event.type]?.(event);
  },
  onInteract(_ctx, target) {
    // Use against a bare wall: a knock.
    if (target.cell.kind === "wall" && target.distance < 1.2) burst(900, 4, 0.06, 0.3);
  },
};

export default footsteps;

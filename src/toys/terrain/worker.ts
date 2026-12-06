// The generator's worker: runs the pipeline off the main thread, so the page
// never freezes while a world is made. It keeps the world it last made, so a
// change to stage k re-runs only k onward. It steps the pipeline in slices of
// about 12 ms and posts, at most every 40 ms, the heightfield as it stands,
// and each stage's results when it is done (as copies, transferred). A new
// request replaces the one in flight.

import { type Params, type World, emptyWorld, generate } from "./core/pipeline";

export type Request = { type: "run"; id: number; seed: string; params: Params; from: number };

export type StagePayload = Partial<Omit<World, "seed" | "n" | "times" | "heights">> & { height?: Float32Array };

export type Reply =
  | { type: "progress"; id: number; stage: number; fraction: number; octave?: number; height?: Float32Array }
  | { type: "stage"; id: number; stage: number; ms: number; payload: StagePayload }
  | { type: "done"; id: number }
  | { type: "error"; id: number; message: string };

type Scope = {
  postMessage(message: Reply, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<Request>) => void) | null;
};
const scope = self as unknown as Scope;

let world: World | null = null;
/** Stages 0…valid-1 of `world` are complete and match the params they were made with. */
let valid = 0;
let current = 0;

const copy = (a: Float32Array) => a.slice();

function payloadFor(w: World, stage: number): [StagePayload, Transferable[]] {
  const out: StagePayload = {};
  const t: Transferable[] = [];
  const take = <T extends Float32Array | Uint8Array>(a: T): T => {
    const c = a.slice() as T;
    t.push(c.buffer);
    return c;
  };
  if (stage <= 3 && w.heights[stage]) out.height = take(w.heights[stage]);
  if (stage === 0) out.octaves = w.octaves.map(take);
  if (stage === 1 && w.mask) out.mask = take(w.mask);
  if (stage === 2 && w.erosion) out.erosion = { ...w.erosion, eroded: take(w.erosion.eroded), deposited: take(w.erosion.deposited) };
  if (stage === 3 && w.thermal) out.thermal = { eroded: take(w.thermal.eroded), deposited: take(w.thermal.deposited) };
  if (stage === 4 && w.water) {
    const x = w.water;
    out.water = {
      ...x,
      level: take(x.level),
      lake: take(x.lake),
      flow: take(x.flow),
      river: take(x.river),
      distance: take(x.distance),
      moisture: take(x.moisture),
    };
  }
  if (stage === 5 && w.climate) {
    const c = w.climate;
    out.climate = { ...c, temperature: take(c.temperature), precipitation: take(c.precipitation), biome: take(c.biome) };
  }
  if (stage === 6 && w.scatter) {
    const s = w.scatter;
    out.scatter = {
      ...s,
      conifer: take(s.conifer),
      broadleaf: take(s.broadleaf),
      bush: take(s.bush),
      rock: take(s.rock),
      grass: take(s.grass),
      grassDensity: take(s.grassDensity),
    };
  }
  return [out, t];
}

function run(request: Request) {
  const { id, seed, params } = request;
  if (!world || world.seed !== seed) {
    world = emptyWorld(seed);
    valid = 0;
  }
  const from = Math.min(request.from, valid);
  valid = from;
  const w = world;
  const steps = generate(w, params, from);
  let lastPost = 0;
  const slice = () => {
    if (id !== current) return; // replaced by a newer request
    const start = performance.now();
    try {
      for (;;) {
        const next = steps.next();
        if (next.done) {
          scope.postMessage({ type: "done", id });
          return;
        }
        const p = next.value;
        if (p.done) {
          valid = p.stage + 1;
          const [payload, transfer] = payloadFor(w, p.stage);
          scope.postMessage({ type: "stage", id, stage: p.stage, ms: w.times[p.stage] ?? 0, payload }, transfer);
        } else {
          const now = performance.now();
          if (p.height && (p.octave !== undefined || now - lastPost > 40)) {
            lastPost = now;
            const height = copy(p.height);
            scope.postMessage({ type: "progress", id, stage: p.stage, fraction: p.fraction, octave: p.octave, height }, [
              height.buffer,
            ]);
          }
        }
        if (performance.now() - start > 12) break;
      }
    } catch (error) {
      scope.postMessage({ type: "error", id, message: String(error) });
      return;
    }
    setTimeout(slice, 0);
  };
  slice();
}

scope.onmessage = (event) => {
  const request = event.data;
  if (request.type !== "run") return;
  current = request.id;
  run(request);
};

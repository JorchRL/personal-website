// What the worker does with each message, kept free of worker globals so the
// tests can drive it directly: build a scene (and run it on before the first
// frame), take the visitor's actions, run the steps asked for, and answer with
// the state (and the topology, when a tear or a cut has changed it).

import type { FromWorker, Group, Stats, ToWorker, Topology } from "./protocol";
import { buildScene, type Look } from "./scenes";
import { Sim } from "./solver";
import { SOFT } from "./topology";

export class SimHost {
  sim: Sim | null = null;
  private sent = -1;

  handle(msg: ToWorker): FromWorker[] {
    const out: FromWorker[] = [];
    if (msg.t === "init") {
      const built = buildScene(msg.scene, msg.res, msg.params);
      this.sim = built.sim;
      this.sent = -1;
      out.push({ t: "ready", info: built.info, params: built.sim.params, shapes: built.sim.shapes });
      if (msg.preroll) for (let k = 0; k < Math.round(built.info.preroll * 60); k++) this.sim.step(1 / 60);
      const snapshot = this.positions();
      out.push(this.topology(), this.state(snapshot, snapshot, this.balls(), 0, 0));
      return out;
    }
    const sim = this.sim;
    if (!sim) return out;
    switch (msg.t) {
      case "params":
        sim.setParams(msg.params);
        break;
      case "grab":
        sim.startGrab(msg.tri, msg.bary, msg.target);
        break;
      case "release":
        sim.endGrab();
        break;
      case "pin":
        sim.togglePin(msg.particle);
        break;
      case "throw":
        sim.throwBall(msg.from, msg.velocity);
        break;
      case "cut":
        sim.cut(msg.particles, msg.normal, msg.point);
        break;
      case "step": {
        if (msg.target) sim.moveGrab(msg.target);
        let prev = this.positions();
        let ballsPrev = this.balls();
        let ms = 0;
        for (let k = 0; k < msg.n; k++) {
          if (k === msg.n - 1) {
            prev = this.positions();
            ballsPrev = this.balls();
          }
          const version = sim.version;
          ms += sim.step(msg.h).ms;
          // A tear in the last step changes the particle count: no tween across it.
          if (k === msg.n - 1 && sim.version !== version) prev = this.positions();
        }
        if (sim.version !== this.sent) out.push(this.topology());
        out.push(this.state(prev, this.positions(), this.balls(), ms / Math.max(msg.n, 1), msg.n, ballsPrev));
        break;
      }
    }
    return out;
  }

  private positions(): Float32Array {
    const { world } = this.sim!;
    return Float32Array.from(world.x.subarray(0, world.n * 3));
  }

  private balls(): Float32Array {
    const out = new Float32Array(this.sim!.balls.length * 4);
    this.sim!.balls.forEach((b, i) => out.set([b.x[0], b.x[1], b.x[2], b.r], i * 4));
    return out;
  }

  topology(): Topology {
    const sim = this.sim!;
    const { world, cons } = sim;
    this.sent = sim.version;
    const groups: Group[] = world.bodies.map((b) => ({ start: b.triStart * 3, count: (b.triEnd - b.triStart) * 3, look: b.look as Look, kind: b.kind }));
    const edges: number[] = [];
    const rest: number[] = [];
    const kinds: number[] = [];
    for (let k = 0; k < cons.nd; k++) {
      if (cons.dKind[k] === SOFT) continue;
      edges.push(cons.da[k], cons.db[k]);
      rest.push(cons.dRest[k]);
      kinds.push(cons.dKind[k]);
    }
    return {
      t: "topology",
      version: sim.version,
      indices: Uint32Array.from(world.tris.subarray(0, world.nt * 3)),
      groups,
      uv: Float32Array.from(world.uv.subarray(0, world.n * 2)),
      edges: Uint32Array.from(edges),
      rest: Float32Array.from(rest),
      kinds: Uint8Array.from(kinds),
      particles: world.n,
    };
  }

  stats(ms: number, steps: number): Stats {
    const sim = this.sim!;
    const { world, cons } = sim;
    const e = sim.energy();
    const balloon = world.bodies.find((b) => b.kind === "balloon");
    return {
      solverMs: ms,
      steps,
      substeps: Math.round(sim.params.substeps),
      distance: cons.nd,
      bending: cons.nb,
      tethers: sim.params.tetherSlack > 0 ? cons.ntt : 0,
      tets: world.ntet,
      volumes: world.bodies.filter((b) => b.kind === "balloon").length,
      selfPairs: sim.params.selfCollision ? sim.selfPairs : 0,
      particles: world.n,
      triangles: world.nt,
      maxStrain: sim.maxStrain(),
      kinetic: e.kinetic,
      potential: e.gravity,
      elastic: e.elastic,
      volumeRatio: balloon && sim.volumes.length ? sim.volumes[0] / balloon.restVolume : null,
    };
  }

  private state(prev: Float32Array, curr: Float32Array, balls: Float32Array, ms: number, steps: number, ballsPrev = balls): FromWorker {
    const { world } = this.sim!;
    const pins: number[] = [];
    for (let i = 0; i < world.n; i++) if (world.pinned[i]) pins.push(i);
    return {
      t: "state",
      version: this.sim!.version,
      time: this.sim!.time,
      prev,
      curr,
      pins: Uint32Array.from(pins),
      ballsPrev: ballsPrev.length === balls.length ? ballsPrev : balls,
      balls,
      stats: this.stats(ms, steps),
    };
  }
}

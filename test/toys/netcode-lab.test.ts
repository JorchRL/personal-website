// The netcode lab's simulation (src/widgets/netcode-lab/sim.ts): determinism,
// and the properties each technique is there to give.

import { describe, expect, it } from "vitest";
import { OPENING_MS, OPENING_PRESET, configFor, runOpening } from "@/toys/netcode-lab/presets";
import {
  CMD_RATE,
  MAX_REWIND_MS,
  RADIUS,
  SPEED,
  Server,
  Sim,
  direction,
  interpDelay,
  move,
  mulberry32,
  type Config,
  type Link,
  type Techniques,
} from "@/toys/netcode-lab/sim";

const ON: Techniques = {
  prediction: true,
  reconciliation: true,
  interpolation: true,
  lagCompensation: true,
  redundancy: true,
};
const OFF: Techniques = {
  prediction: false,
  reconciliation: false,
  interpolation: false,
  lagCompensation: false,
  redundancy: false,
};

function config(link: Partial<Link>, rest: Partial<Config> = {}): Config {
  const l: Link = { latency: 0, jitter: 0, loss: 0, ...link };
  return {
    seed: 3,
    tickRate: 20,
    sendRate: 20,
    links: [{ ...l }, { ...l }],
    techniques: { ...ON },
    p2: "script",
    ...rest,
  };
}

/** Player 1 walks a fixed figure: a function of time only, so two runs see the same keys. */
function walk(sim: Sim, ms: number, fireEvery = 0) {
  for (let i = 0; i < ms; i++) {
    const phase = Math.floor(sim.now / 400) % 4;
    const dirs = [direction(1, 0), direction(0, 1), direction(-1, 1), direction(-1, -1)];
    sim.setDir(0, dirs[phase]);
    if (fireEvery && sim.now % fireEvery === 0) sim.fire(0);
    sim.step();
  }
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }, eps = 1e-9) =>
  Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;

describe("netcode lab: the random source and movement", () => {
  it("gives the same numbers for the same seed, in [0, 1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it("moves a command's worth (speed / 60 s) and stays in the arena", () => {
    const p = move({ x: 5, y: 5 }, direction(1, 0));
    expect(p.x - 5).toBeCloseTo(SPEED / CMD_RATE, 12);
    let q = { x: 5, y: 5 };
    for (let i = 0; i < 1000; i++) q = move(q, direction(-1, -1));
    expect(q).toEqual({ x: RADIUS, y: RADIUS });
  });
});

describe("netcode lab: determinism", () => {
  it("gives the same run, bit for bit, for the same seed and inputs", () => {
    const run = () => {
      const sim = new Sim(config({ latency: 90, jitter: 40, loss: 0.15 }, { techniques: { ...ON, redundancy: false } }));
      walk(sim, 4000, 333);
      return JSON.stringify({ server: sim.server, clients: sim.clients, log: sim.log, now: sim.now });
    };
    expect(run()).toBe(run());
  });

  it("loses different packets with a different seed", () => {
    const fates = (seed: number) => {
      const sim = new Sim(config({ latency: 50, jitter: 20, loss: 0.2 }, { seed }));
      sim.advance(3000);
      return sim.log.map((p) => (p.lost ? "x" : String(p.arrive - p.sent))).join(",");
    };
    expect(fates(1)).not.toBe(fates(2));
  });

  it("loses about the share of packets the link is set to lose", () => {
    const sim = new Sim(config({ latency: 20, loss: 0.2 }));
    let lost = 0;
    let sent = 0;
    for (let s = 0; s < 6; s++) {
      sim.advance(5000);
      lost += sim.log.filter((p) => p.lost && p.sent > sim.now - 5000).length;
      sent += sim.log.filter((p) => p.sent > sim.now - 5000).length;
    }
    expect(lost / sent).toBeGreaterThan(0.17);
    expect(lost / sent).toBeLessThan(0.23);
  });
});

describe("netcode lab: prediction and reconciliation", () => {
  it("never lets client and server diverge with zero latency and no loss", () => {
    // Every rate at 60 Hz: each command is sampled, sent, applied and acknowledged in the same millisecond.
    const sim = new Sim(config({}, { tickRate: 60, sendRate: 60 }));
    for (let i = 0; i < 3000; i++) {
      walk(sim, 1);
      expect(near(sim.clients[0].predicted, sim.server.pos[0])).toBe(true);
    }
    expect(sim.clients[0].corrections).toHaveLength(0);
  });

  it("makes no corrections with zero latency and no loss at any tick and send rate", () => {
    for (const [tickRate, sendRate] of [
      [10, 20],
      [20, 10],
      [30, 60],
      [60, 10],
    ]) {
      const sim = new Sim(config({}, { tickRate, sendRate }));
      walk(sim, 3000, 250);
      expect(sim.clients[0].corrections, `${tickRate}/${sendRate}`).toHaveLength(0);
      expect(sim.clients[1].corrections).toHaveLength(0);
    }
  });

  it("converges on the server's position after the inputs stop, through latency, jitter and loss", () => {
    for (const redundancy of [true, false]) {
      const sim = new Sim(config({ latency: 120, jitter: 40, loss: 0.12 }, { techniques: { ...ON, redundancy } }));
      walk(sim, 3000);
      sim.setDir(0, direction(0, 0));
      sim.advance(1500);
      expect(near(sim.clients[0].predicted, sim.server.pos[0]), `redundancy ${redundancy}`).toBe(true);
      expect(sim.error(0)).toBeLessThan(1e-9);
    }
  });

  it("replays exactly the commands the snapshot has not acknowledged", () => {
    const sim = new Sim(config({ latency: 100, jitter: 30, loss: 0.1 }, { techniques: { ...ON, redundancy: false } }));
    const client = sim.clients[0];
    const receive = client.receive.bind(client);
    let checked = 0;
    client.receive = (now, snap, t) => {
      const before = client.newestTick;
      receive(now, snap, t);
      if (client.newestTick === before) return; // a stale snapshot, dropped
      const expected = [];
      for (let s = client.ack + 1; s <= client.seq; s++) expected.push(s);
      expect(client.lastReplay).toEqual(expected);
      // And the result is the server's position with those commands applied in order.
      let p = { ...snap.pos[0] };
      for (const { cmd } of client.pending) p = move(p, cmd.dir);
      expect(near(client.predicted, p)).toBe(true);
      checked++;
    };
    walk(sim, 4000);
    expect(checked).toBeGreaterThan(50);
  });

  it("corrects visibly when inputs are lost without redundancy, and not with it", () => {
    const run = (redundancy: boolean) => {
      const sim = new Sim(config({ latency: 100, jitter: 50, loss: 0.2 }, { techniques: { ...ON, redundancy } }));
      walk(sim, 4000);
      return sim.clients[0].corrections.length;
    };
    expect(run(false)).toBeGreaterThan(5);
    expect(run(true)).toBe(0);
  });

  it("without prediction, the player waits a round trip to move; with it (and reconciliation), it moves at once", () => {
    for (const prediction of [false, true]) {
      const sim = new Sim(config({ latency: 250 }, { tickRate: 10, techniques: { ...OFF, prediction, reconciliation: prediction } }));
      sim.advance(500);
      const start = { ...sim.view(0).self };
      sim.setDir(0, direction(1, 0));
      sim.advance(400);
      const moved = sim.view(0).self.x - start.x;
      if (prediction) expect(moved).toBeGreaterThan(1.4);
      else expect(moved).toBe(0);
    }
  });

  it("without reconciliation, prediction snaps back on every snapshot while moving", () => {
    const sim = new Sim(config({ latency: 250 }, { tickRate: 10, techniques: { ...OFF, prediction: true } }));
    walk(sim, 3000);
    expect(sim.clients[0].correctionsPerSecond(sim.now)).toBeGreaterThanOrEqual(8);
    const sim2 = new Sim(config({ latency: 250 }, { tickRate: 10, techniques: { ...OFF, prediction: true, reconciliation: true } }));
    walk(sim2, 3000);
    expect(sim2.clients[0].corrections).toHaveLength(0);
  });
});

describe("netcode lab: interpolation", () => {
  it("shows the other player where the server had it at (server time − buffer delay), with no latency", () => {
    for (const tickRate of [10, 20, 60]) {
      const sim = new Sim(config({}, { tickRate }));
      sim.advance(1000);
      const D = interpDelay(tickRate);
      for (let i = 0; i < 2000; i++) {
        sim.step();
        const v = sim.view(0);
        expect(v.renderTime).toBe(sim.now - D);
        expect(near(v.remote, sim.server.positionAt(1, sim.now - D)), `${tickRate} Hz at ${sim.now}`).toBe(true);
      }
    }
  });

  it("and at (server time − latency − buffer delay) through a steady link", () => {
    const sim = new Sim(config({ latency: 80 }, { tickRate: 20 }));
    sim.advance(1000);
    const behind = 80 + interpDelay(20);
    for (let i = 0; i < 2000; i++) {
      sim.step();
      expect(near(sim.view(0).remote, sim.server.positionAt(1, sim.now - behind))).toBe(true);
    }
  });

  it("without it, the other player moves only when a snapshot lands", () => {
    const changes = (interpolation: boolean) => {
      const sim = new Sim(config({ latency: 50 }, { tickRate: 10, techniques: { ...ON, interpolation } }));
      sim.advance(1000);
      let last = sim.view(0).remote;
      let n = 0;
      for (let i = 0; i < 2000; i++) {
        sim.step();
        const r = sim.view(0).remote;
        if (!near(r, last)) n++;
        last = r;
      }
      return n;
    };
    expect(changes(false)).toBeLessThanOrEqual(20); // 10 snapshots a second, for two seconds
    expect(changes(true)).toBeGreaterThan(1000); // every millisecond the patrol is moving
  });
});

describe("netcode lab: lag compensation", () => {
  /** The shot results as they reach the shooter (the last eight). */
  const shots = (lagCompensation: boolean) => {
    const sim = new Sim(config({ latency: 100 }, { techniques: { ...ON, lagCompensation } }));
    sim.advance(500);
    walk(sim, 8000, 250);
    sim.advance(1000);
    return sim.clients[0].results;
  };

  it("judges a shot against what the shooter saw: every aimed shot hits, at the rewound position", () => {
    const results = shots(true);
    expect(results.length).toBeGreaterThanOrEqual(8);
    for (const r of results) {
      expect(r.hit).toBe(true);
      expect(r.rewound).not.toBeNull();
      expect(near(r.rewound!, r.aim, 1e-6)).toBe(true);
    }
  });

  it("without it, shots at a moving target land behind it and miss", () => {
    const results = shots(false);
    const misses = results.filter((r) => !r.hit).length;
    expect(misses / results.length).toBeGreaterThan(0.5);
  });

  it("rewinds no further than its cap", () => {
    const server = new Server();
    for (let t = 0; t <= 3000; t += 50) {
      server.receive(1, [{ seq: t / 50 + 1, dir: direction(1, 0), fire: null }]);
      server.run(t, true);
    }
    const now = 3050;
    server.receive(0, [{ seq: 1, dir: direction(0, 0), fire: { target: { x: 0, y: 0 }, viewTime: 0 } }]);
    server.run(now, true);
    const shot = server.shots.at(-1)!;
    expect(shot.rewound).toEqual(server.positionAt(1, now - MAX_REWIND_MS));
  });
});

describe("netcode lab: presets", () => {
  it("opens the same way every time, with a shot judged by rewinding and a hit", () => {
    const open = () => {
      const sim = new Sim(configFor(OPENING_PRESET));
      runOpening(sim);
      return sim;
    };
    const a = open();
    expect(a.now).toBe(OPENING_MS);
    expect(a.server.shots).toHaveLength(1);
    expect(a.server.shots[0].hit).toBe(true);
    expect(a.server.shots[0].rewound).not.toBeNull();
    expect(JSON.stringify(a.clients)).toBe(JSON.stringify(open().clients));
  });

  it("runs every preset", () => {
    for (const name of ["lan", "broadband", "mobile", "off250"] as const) {
      const sim = new Sim(configFor(name));
      walk(sim, 2000, 300);
      expect(Number.isFinite(sim.error(0)), name).toBe(true);
    }
  });
});

// The netcode lab's world: two clients, an authoritative server and the
// network between them, all in one process. Nothing here touches the DOM, so
// the tests drive it directly.
//
// Time is an integer count of milliseconds. `step()` advances it by one, and
// everything happens on its own fixed schedule within that: each client samples
// its input into a command 60 times a second and sends what it has at its send
// rate; the server runs at its tick rate. A packet's delay is the link's
// latency plus a uniform share of its jitter, rounded to the millisecond, and
// it is lost with the link's loss probability; both come from a seeded random
// source per link and direction, so the same seed and the same inputs give the
// same run, bit for bit.
//
// The model, after Gambetta's "Fast-Paced Multiplayer" and Valve's Source
// networking:
// - A command moves its player by dir · speed · (1/60 s), clamped to the arena.
//   The server applies a client's commands in sequence order, once each, at its
//   next tick; it skips a command it never received.
// - Each tick the server records where everyone is (for lag compensation) and
//   sends each client a snapshot: every position, and the last command of that
//   client's it has applied (the ack).
// - Prediction: the client moves its own player by each command as it samples
//   it. Reconciliation: on a snapshot, it starts from the server's position and
//   replays the commands the server has not applied yet. Without it, it takes
//   the server's position as it is.
// - Interpolation: the other player is drawn between the two snapshots around
//   (estimated server time − delay), the delay being two snapshot intervals.
// - Lag compensation: a shot carries the server time its shooter was looking
//   at; the server tests it against its recorded positions at that time.

export type Vec = { x: number; y: number };

/** The arena, in metres. */
export const ARENA = { w: 16, h: 10 } as const;
/** Each player is a disc this size; it is also the one hit shape. */
export const RADIUS = 0.5;
/** Metres a second. */
export const SPEED = 4;
/** Commands a second, on every client. */
export const CMD_RATE = 60;
const CMD_DT = 1 / CMD_RATE;
/** The interpolation delay, in snapshot intervals. */
export const INTERP_RATIO = 2;
/** The server rewinds a shot by at most this much (Source's sv_maxunlag). */
export const MAX_REWIND_MS = 1000;
/** How much of its own past the server keeps for rewinding. */
const HISTORY_MS = 1200;
/** With redundancy, a packet carries at most this many unacknowledged commands. */
export const REDUNDANT_MAX = 64;
/** How much of the packet log the instruments keep. */
export const LOG_MS = 6000;
/** How many recent snapshots the client's clock estimate looks at. */
const OFFSET_WINDOW = 20;
/** The other player's snapshots a client keeps for interpolation. */
const BUFFER_MAX = 64;
/** A shot result rides on every snapshot for this long, so one lost snapshot does not lose it. */
const SHOT_RESEND_MS = 500;
const EPS = 1e-9;

export const SPAWN: readonly [Vec, Vec] = [
  { x: 4, y: 5 },
  { x: 9, y: 3 },
];

export type Techniques = {
  prediction: boolean;
  reconciliation: boolean;
  interpolation: boolean;
  lagCompensation: boolean;
  redundancy: boolean;
};

export type Link = {
  /** One-way delay, ms. */
  latency: number;
  /** Extra one-way delay, uniform in [0, jitter] ms. */
  jitter: number;
  /** Probability of losing a packet, 0 to 1. */
  loss: number;
};

export type Config = {
  seed: number;
  /** Server ticks (and snapshots) a second. */
  tickRate: number;
  /** Client packets a second. */
  sendRate: number;
  links: [Link, Link];
  techniques: Techniques;
  /** Player 2 follows a fixed patrol, or the keys the page hands it. */
  p2: "script" | "keys";
};

export type Fire = {
  /** Where the shooter aimed: the other player as the shooter's screen showed it. */
  target: Vec;
  /** The server time that screen showed. */
  viewTime: number;
};

export type Command = { seq: number; dir: Vec; fire: Fire | null };

export type ShotResult = {
  id: number;
  shooter: 0 | 1;
  /** Server time the shot was judged. */
  time: number;
  aim: Vec;
  viewTime: number;
  /** The target where the server rewound it to (lag compensation), or null. */
  rewound: Vec | null;
  /** The target where the server has it now. */
  current: Vec;
  hit: boolean;
};

export type Snapshot = {
  tick: number;
  time: number;
  pos: [Vec, Vec];
  ack: number;
  shots: ShotResult[];
};

export type Packet = {
  id: number;
  link: 0 | 1;
  /** Client to server (inputs), or server to client (a snapshot). */
  up: boolean;
  sent: number;
  /** When it arrives; for a lost packet, when it would have. */
  arrive: number;
  lost: boolean;
  /** An input packet that carries a shot. */
  fire: boolean;
  /** The commands, for an input packet. */
  cmds?: Command[];
  snapshot?: Snapshot;
};

export type Correction = {
  time: number;
  /** Where the client had its player. */
  from: Vec;
  /** Where it has it after the snapshot. */
  to: Vec;
  /** The server's position in that snapshot. */
  server: Vec;
  size: number;
};

/** A shot as its shooter saw it leave. */
export type ShotFired = { seq: number; time: number; from: Vec; target: Vec };

export type View = {
  self: Vec;
  remote: Vec;
  /** The server time the other player is shown at. */
  renderTime: number;
  /** Interpolation ran out of snapshots and is holding the newest. */
  starved: boolean;
  /** The two snapshots being blended (indices into the buffer), or the one held. */
  from: number;
  to: number;
};

// ---------------------------------------------------------------------------

/** mulberry32: a small, fast, seedable generator with good enough statistics for this. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** One command's movement: the same function on the client and the server. */
export function move(p: Vec, dir: Vec): Vec {
  return {
    x: clamp(p.x + dir.x * SPEED * CMD_DT, RADIUS, ARENA.w - RADIUS),
    y: clamp(p.y + dir.y * SPEED * CMD_DT, RADIUS, ARENA.h - RADIUS),
  };
}

/** A direction of length 1 (or 0); held keys give eight of them. */
export function direction(x: number, y: number): Vec {
  const n = Math.hypot(x, y);
  return n < EPS ? { x: 0, y: 0 } : { x: x / n, y: y / n };
}

export function interpDelay(tickRate: number): number {
  return (INTERP_RATIO * 1000) / tickRate;
}

/** A fixed-rate schedule on the integer clock: due at ⌈k · 1000 / rate⌉ ms. */
class Schedule {
  next = 0;
  constructor(public rate: number) {}
  due(now: number): boolean {
    if (now < this.next) return false;
    this.next += 1000 / this.rate;
    if (this.next <= now) this.next = now + 1000 / this.rate;
    return true;
  }
}

/** Player 2's patrol: a rectangle with pauses at two corners, one entry per command. */
const PATROL: [Vec, number][] = [
  [{ x: 1, y: 0 }, 80],
  [{ x: 0, y: 0 }, 24],
  [{ x: 0, y: 1 }, 48],
  [{ x: -1, y: 0 }, 80],
  [{ x: 0, y: 0 }, 24],
  [{ x: 0, y: -1 }, 48],
];
const PATROL_LENGTH = PATROL.reduce((n, [, k]) => n + k, 0);

export function patrol(index: number): Vec {
  let i = index % PATROL_LENGTH;
  for (const [dir, n] of PATROL) {
    if (i < n) return dir;
    i -= n;
  }
  return { x: 0, y: 0 };
}

// ---------------------------------------------------------------------------

export class Server {
  pos: [Vec, Vec] = [{ ...SPAWN[0] }, { ...SPAWN[1] }];
  /** The last command of each client's applied. */
  lastSeq: [number, number] = [0, 0];
  tick = 0;
  /** Commands received since the last tick. */
  inbox: [Command[], Command[]] = [[], []];
  /** Where everyone was at each tick, oldest first. */
  history: { time: number; pos: [Vec, Vec] }[] = [];
  shots: ShotResult[] = [];
  shotsTotal = 0;
  hitsTotal = 0;
  /** Every command applied, by client, in order (the tests read it). */
  applied: [number[], number[]] = [[], []];
  private shotId = 0;

  receive(client: 0 | 1, cmds: Command[]) {
    this.inbox[client].push(...cmds);
  }

  /** Applies what has arrived, records the world, judges shots. */
  run(now: number, lagCompensation: boolean) {
    this.tick++;
    const fires: { shooter: 0 | 1; fire: Fire }[] = [];
    for (const i of [0, 1] as const) {
      const cmds = this.inbox[i].sort((a, b) => a.seq - b.seq);
      for (const cmd of cmds) {
        if (cmd.seq <= this.lastSeq[i]) continue; // a duplicate, or late
        this.pos[i] = move(this.pos[i], cmd.dir);
        this.lastSeq[i] = cmd.seq;
        this.applied[i].push(cmd.seq);
        if (cmd.fire) fires.push({ shooter: i, fire: cmd.fire });
      }
      this.inbox[i] = [];
    }
    this.history.push({ time: now, pos: [{ ...this.pos[0] }, { ...this.pos[1] }] });
    while (this.history.length > 2 && this.history[0].time < now - HISTORY_MS) this.history.shift();

    for (const { shooter, fire } of fires) {
      const target = (1 - shooter) as 0 | 1;
      const current = { ...this.pos[target] };
      const rewound = lagCompensation
        ? this.positionAt(target, clamp(fire.viewTime, now - MAX_REWIND_MS, now))
        : null;
      const tested = rewound ?? current;
      const hit = dist(fire.target, tested) <= RADIUS;
      this.shotsTotal++;
      if (hit) this.hitsTotal++;
      this.shots.push({
        id: ++this.shotId,
        shooter,
        time: now,
        aim: fire.target,
        viewTime: fire.viewTime,
        rewound,
        current,
        hit,
      });
    }
    while (this.shots.length > 16) this.shots.shift();
  }

  /** Where player `i` was at server time `t`, between the recorded ticks. */
  positionAt(i: 0 | 1, t: number): Vec {
    const h = this.history;
    if (!h.length) return { ...this.pos[i] };
    if (t <= h[0].time) return { ...h[0].pos[i] };
    for (let k = h.length - 1; k > 0; k--) {
      const a = h[k - 1];
      const b = h[k];
      if (t >= a.time) {
        if (t >= b.time) return { ...b.pos[i] };
        return lerp(a.pos[i], b.pos[i], (t - a.time) / (b.time - a.time));
      }
    }
    return { ...h[h.length - 1].pos[i] };
  }

  snapshotFor(client: 0 | 1, now: number): Snapshot {
    return {
      tick: this.tick,
      time: now,
      pos: [{ ...this.pos[0] }, { ...this.pos[1] }],
      ack: this.lastSeq[client],
      shots: this.shots.filter((s) => s.time > now - SHOT_RESEND_MS),
    };
  }
}

// ---------------------------------------------------------------------------

export class Client {
  readonly me: 0 | 1;
  readonly other: 0 | 1;
  seq = 0;
  /** Commands the server has not acknowledged, oldest first, with when each was first sent. */
  pending: { cmd: Command; sentAt: number | null }[] = [];
  private lastSent = 0;
  /** Its own player as it predicts it (or, without prediction, as the server last said). */
  predicted: Vec;
  /** Its own player in the newest snapshot. */
  serverSelf: Vec;
  ack = 0;
  newestTick = -1;
  /** The other player's snapshots: server time and position, oldest first. */
  buffer: { time: number; pos: Vec }[];
  /** (snapshot's server time − arrival) for recent snapshots; the clock estimate is their max. */
  private offsets: number[] = [];
  offset = 0;
  corrections: Correction[] = [];
  /** The commands replayed on the last snapshot. */
  lastReplay: number[] = [];
  rtt: number | null = null;
  fired: ShotFired[] = [];
  /** Shot results that reached this client, with when they did. */
  results: (ShotResult & { seen: number })[] = [];
  stale = 0;

  constructor(me: 0 | 1) {
    this.me = me;
    this.other = (1 - me) as 0 | 1;
    this.predicted = { ...SPAWN[me] };
    this.serverSelf = { ...SPAWN[me] };
    // The handshake: both clients start knowing the spawn points.
    this.buffer = [{ time: 0, pos: { ...SPAWN[this.other] } }];
  }

  /** Samples one command. A shot aims at the other player as this client shows it now. */
  sample(now: number, dir: Vec, fire: boolean, t: Techniques, tickRate: number): Command {
    const cmd: Command = { seq: ++this.seq, dir, fire: null };
    if (fire) {
      const v = this.view(now, t, tickRate);
      cmd.fire = { target: { ...v.remote }, viewTime: v.renderTime };
      this.fired.push({ seq: cmd.seq, time: now, from: { ...v.self }, target: { ...v.remote } });
      while (this.fired.length > 8) this.fired.shift();
    }
    if (t.prediction) this.predicted = move(this.predicted, dir);
    this.pending.push({ cmd, sentAt: null });
    return cmd;
  }

  /** The commands to send now: the new ones, or with redundancy every unacknowledged one. */
  outgoing(now: number, redundancy: boolean): Command[] | null {
    const fresh = this.pending.filter((p) => p.cmd.seq > this.lastSent);
    if (!fresh.length) return null;
    for (const p of fresh) p.sentAt = now;
    this.lastSent = fresh[fresh.length - 1].cmd.seq;
    return (redundancy ? this.pending.slice(-REDUNDANT_MAX) : fresh).map((p) => p.cmd);
  }

  receive(now: number, snap: Snapshot, t: Techniques) {
    if (snap.tick <= this.newestTick) {
      this.stale++; // overtaken by a newer one: jitter reordered them
      return;
    }
    this.newestTick = snap.tick;
    this.offsets.push(snap.time - now);
    if (this.offsets.length > OFFSET_WINDOW) this.offsets.shift();
    this.offset = Math.max(...this.offsets);
    this.buffer.push({ time: snap.time, pos: { ...snap.pos[this.other] } });
    if (this.buffer.length > BUFFER_MAX) this.buffer.shift();

    for (const s of snap.shots) {
      if (!this.results.some((r) => r.id === s.id)) this.results.push({ ...s, seen: now });
    }
    while (this.results.length > 8) this.results.shift();

    // The round trip: the newest acknowledged command, from its first send to this ack.
    if (snap.ack > this.ack) {
      const acked = this.pending.filter((p) => p.cmd.seq <= snap.ack && p.sentAt !== null);
      const last = acked[acked.length - 1];
      if (last?.sentAt != null) {
        const sample = now - last.sentAt;
        this.rtt = this.rtt === null ? sample : this.rtt + (sample - this.rtt) * 0.2;
      }
      this.ack = snap.ack;
    }
    this.pending = this.pending.filter((p) => p.cmd.seq > this.ack);
    this.serverSelf = { ...snap.pos[this.me] };

    const before = this.predicted;
    if (t.prediction && t.reconciliation) {
      this.predicted = this.replay();
    } else {
      this.predicted = { ...this.serverSelf };
      this.lastReplay = [];
    }
    const size = dist(before, this.predicted);
    if (t.prediction && size > EPS) {
      this.corrections.push({ time: now, from: before, to: { ...this.predicted }, server: { ...this.serverSelf }, size });
      while (this.corrections.length && this.corrections[0].time < now - 2000) this.corrections.shift();
    }
  }

  /** The server's position for this player, with every unacknowledged command replayed on it. */
  replay(): Vec {
    let p = { ...this.serverSelf };
    for (const { cmd } of this.pending) p = move(p, cmd.dir);
    this.lastReplay = this.pending.map((p) => p.cmd.seq);
    return p;
  }

  /** The client's estimate of the server's clock: no sync protocol, only the snapshots' timestamps. */
  serverClock(now: number): number {
    return now + this.offset;
  }

  view(now: number, t: Techniques, tickRate: number): View {
    const self = t.prediction ? this.predicted : this.serverSelf;
    const b = this.buffer;
    const last = b.length - 1;
    if (!t.interpolation) return { self, remote: b[last].pos, renderTime: b[last].time, starved: false, from: last, to: last };
    const rt = this.serverClock(now) - interpDelay(tickRate);
    if (rt >= b[last].time) return { self, remote: b[last].pos, renderTime: rt, starved: rt > b[last].time, from: last, to: last };
    if (rt <= b[0].time) return { self, remote: b[0].pos, renderTime: rt, starved: false, from: 0, to: 0 };
    let k = last;
    while (k > 0 && b[k - 1].time > rt) k--;
    const a = b[k - 1];
    const c = b[k];
    return { self, remote: lerp(a.pos, c.pos, (rt - a.time) / (c.time - a.time)), renderTime: rt, starved: false, from: k - 1, to: k };
  }

  correctionsPerSecond(now: number): number {
    return this.corrections.filter((c) => c.time > now - 1000).length;
  }
}

// ---------------------------------------------------------------------------

type Input = { dir: Vec; fire: boolean };

export class Sim {
  now = 0;
  config: Config;
  server = new Server();
  clients: [Client, Client] = [new Client(0), new Client(1)];
  /** Every packet sent in the last LOG_MS, delivered, in flight or lost. */
  log: Packet[] = [];
  /** When the server ticked, over the last LOG_MS. */
  ticks: number[] = [];
  private inFlight: Packet[] = [];
  private packetId = 0;
  /** One random stream per link and direction: [link 0 up, link 0 down, link 1 up, link 1 down]. */
  private rng: (() => number)[];
  private cmdClock = [new Schedule(CMD_RATE), new Schedule(CMD_RATE)];
  private sendClock: Schedule[];
  private tickClock: Schedule;
  private input: [Input, Input] = [
    { dir: { x: 0, y: 0 }, fire: false },
    { dir: { x: 0, y: 0 }, fire: false },
  ];

  constructor(config: Config) {
    this.config = structuredClone(config);
    this.rng = [0, 1, 2, 3].map((k) => mulberry32(config.seed * 4 + k + 1));
    this.sendClock = [new Schedule(config.sendRate), new Schedule(config.sendRate)];
    this.tickClock = new Schedule(config.tickRate);
  }

  get techniques() {
    return this.config.techniques;
  }

  setTechniques(t: Techniques) {
    const was = this.config.techniques;
    this.config.techniques = { ...t };
    // Prediction switched on: start from the server's word plus what it has not seen.
    if (t.prediction && !was.prediction) for (const c of this.clients) c.predicted = c.replay();
  }

  setRates(tickRate: number, sendRate: number) {
    this.config.tickRate = tickRate;
    this.config.sendRate = sendRate;
    this.tickClock.rate = tickRate;
    for (const s of this.sendClock) s.rate = sendRate;
  }

  setLink(i: 0 | 1, link: Link) {
    this.config.links[i] = { ...link };
  }

  setP2(mode: "script" | "keys") {
    this.config.p2 = mode;
  }

  /** The direction a player's keys (or finger) hold. */
  setDir(i: 0 | 1, dir: Vec) {
    this.input[i].dir = dir;
  }

  /** A shot, taken with the player's next command. */
  fire(i: 0 | 1) {
    this.input[i].fire = true;
  }

  private send(link: 0 | 1, up: boolean, body: { cmds?: Command[]; snapshot?: Snapshot }) {
    const { latency, jitter, loss } = this.config.links[link];
    const rng = this.rng[link * 2 + (up ? 0 : 1)];
    const delay = Math.round(latency + rng() * jitter);
    const lost = rng() < loss;
    const packet: Packet = {
      id: ++this.packetId,
      link,
      up,
      sent: this.now,
      arrive: this.now + delay,
      lost,
      fire: !!body.cmds?.some((c) => c.fire),
      ...body,
    };
    this.log.push(packet);
    if (!lost) this.inFlight.push(packet);
  }

  private deliver(up: boolean) {
    const due = this.inFlight.filter((p) => p.up === up && p.arrive <= this.now);
    if (!due.length) return;
    this.inFlight = this.inFlight.filter((p) => !(p.up === up && p.arrive <= this.now));
    due.sort((a, b) => a.arrive - b.arrive || a.id - b.id);
    for (const p of due) {
      if (up) this.server.receive(p.link, p.cmds!);
      else this.clients[p.link].receive(this.now, p.snapshot!, this.config.techniques);
    }
  }

  private inputFor(i: 0 | 1): Input {
    if (i === 1 && this.config.p2 === "script") {
      return { dir: patrol(this.clients[1].seq), fire: false };
    }
    const input = { dir: this.input[i].dir, fire: this.input[i].fire };
    this.input[i].fire = false;
    return input;
  }

  /** One millisecond. Returns true if the server ticked. */
  step(): boolean {
    this.now++;
    const now = this.now;
    const t = this.config.techniques;
    for (const i of [0, 1] as const) {
      const client = this.clients[i];
      if (this.cmdClock[i].due(now)) {
        const { dir, fire } = this.inputFor(i);
        client.sample(now, dir, fire, t, this.config.tickRate);
      }
      if (this.sendClock[i].due(now)) {
        const cmds = client.outgoing(now, t.redundancy);
        if (cmds) this.send(i, true, { cmds });
      }
    }
    this.deliver(true);
    let ticked = false;
    if (this.tickClock.due(now)) {
      this.server.run(now, t.lagCompensation);
      for (const i of [0, 1] as const) this.send(i, false, { snapshot: this.server.snapshotFor(i, now) });
      this.ticks.push(now);
      ticked = true;
    }
    this.deliver(false);
    while (this.log.length && this.log[0].sent < now - LOG_MS) this.log.shift();
    while (this.ticks.length && this.ticks[0] < now - LOG_MS) this.ticks.shift();
    return ticked;
  }

  advance(ms: number) {
    for (let i = 0; i < ms; i++) this.step();
  }

  /** Runs to the server's next tick (the step mode). */
  stepTick() {
    for (let i = 0; i < 2000; i++) if (this.step()) return;
  }

  view(i: 0 | 1): View {
    return this.clients[i].view(this.now, this.config.techniques, this.config.tickRate);
  }

  /** How far client i draws its own player from where the server has it now, in metres. */
  error(i: 0 | 1): number {
    return dist(this.view(i).self, this.server.pos[i]);
  }
}

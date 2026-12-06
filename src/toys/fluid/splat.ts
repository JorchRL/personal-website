// Splats: how a pointer's motion becomes forces and ink. A move from one
// sample to the next becomes a row of Gaussian splats along the segment,
// spaced at most half a radius apart, so a fast stroke is a continuous wake
// and not a dotted line. Each carries the pointer's velocity (the splat pulls
// the flow toward it, like a paddle) and ink in proportion to the length it
// covers, so the ink laid does not depend on how often the browser reports
// the pointer. Pure; the GPU pass (shaders/forces.ts) evaluates the same
// Gaussian. Tested in test/fluid.test.ts.

/** Positions and radii in domain units (the domain is one unit tall), velocities in units/s. */
export type Splat = {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  /** Ink added at the centre: sumi, Prussian blue, vermilion, and heat. */
  ink: [number, number, number, number];
  /** How strongly the flow is pulled to the splat's velocity at its centre, 0 to 1. */
  pull: number;
};

export type Sample = { x: number; y: number; t: number };

export type StrokeOptions = {
  radius: number;
  /** Fastest velocity a stroke can give the flow, units/s. */
  maxSpeed: number;
  /** Ink laid per unit of stroke length, at the splat's centre. */
  ink: [number, number, number, number];
  pull?: number;
};

/** The splat's weight at squared distance d2 from its centre: the same curve the shader evaluates. */
export function gaussian(d2: number, r: number): number {
  return Math.exp(-d2 / (r * r));
}

/** The splats for one pointer move. Nothing for a move shorter than a hundredth of the radius. */
export function strokeSplats(from: Sample, to: Sample, o: StrokeOptions): Splat[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < o.radius * 0.01) return [];
  // A pointer's timestamps can repeat or arrive late: never divide by less than 4 ms.
  const dt = Math.max(to.t - from.t, 0.004);
  let vx = dx / dt;
  let vy = dy / dt;
  const speed = Math.hypot(vx, vy);
  if (speed > o.maxSpeed) {
    vx *= o.maxSpeed / speed;
    vy *= o.maxSpeed / speed;
  }
  const n = Math.max(1, Math.ceil(dist / (o.radius * 0.5)));
  const share = dist / n;
  const out: Splat[] = [];
  for (let k = 1; k <= n; k++) {
    const f = k / n;
    out.push({
      x: from.x + dx * f,
      y: from.y + dy * f,
      r: o.radius,
      vx,
      vy,
      ink: o.ink.map((c) => (c * share) / o.radius) as Splat["ink"],
      pull: o.pull ?? 0.8,
    });
  }
  return out;
}

/** A drop of ink with no motion: a press that does not move, or Space from the keyboard. */
export function dropSplat(x: number, y: number, r: number, ink: Splat["ink"]): Splat {
  return { x, y, r, vx: 0, vy: 0, ink, pull: 0 };
}

/** The most splats one step takes; the rest wait for the next step. */
export const SPLATS_PER_STEP = 48;

/** The inks a stroke lays, by the Ink control: sumi, Prussian blue, vermilion, clear water. */
export const STROKE_INK: [number, number, number, number][] = [
  [1.0, 0, 0, 0],
  [0, 1.0, 0, 0],
  [0, 0, 1.1, 0],
  [0, 0, 0, 0],
];

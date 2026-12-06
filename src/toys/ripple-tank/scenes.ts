// The ripple tank's scenes: what each draws into the medium (on a 2D canvas,
// one pixel a cell: 0 wall, 153 lens, 255 open water), its sources, and its
// callouts. Geometry is in cells, y measured downwards as drawn on the canvas.

export type SceneName = "slit" | "lens" | "array" | "rain";

export const SCENE_NAMES: { name: SceneName; label: string }[] = [
  { name: "slit", label: "Double slit" },
  { name: "lens", label: "Lens" },
  { name: "array", label: "Phased array" },
  { name: "rain", label: "Rain" },
];

export type Source = { x: number; y: number; line: 0 | 1; ph: number };

export type Callout = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  k: string;
  t: string;
  left?: boolean;
  /** Its text and place change as the scene runs. */
  live?: boolean;
  hide?: boolean;
};

export type Kick = [x: number, y: number, radius: number, strength: number];

/** What a scene reads from the tank. */
export type Tank = {
  W: number;
  H: number;
  cssH: number;
  lambda: number;
  sponge: number;
  steps: number;
  kicks: Kick[];
  medium: CanvasRenderingContext2D;
};

export type Scene = {
  src: () => Source[];
  /** Runs before each step. */
  tick?: () => void;
  /** Whether `tick` moves the sources (they are packed again). */
  moving?: boolean;
  amp: number;
  gain: number;
  callouts: () => Callout[];
};

const fill = (ctx: CanvasRenderingContext2D, v: number) => {
  ctx.fillStyle = `rgb(${v},${v},${v})`;
};

export function makeScene(name: SceneName, tank: Tank, random: () => number): Scene {
  const { W, H, medium: m } = tank;
  switch (name) {
    case "slit": {
      const wx = Math.round(W * 0.3);
      const d = Math.round(Math.min(H * 0.3, 96));
      const sw = 7;
      const cy = H / 2;
      fill(m, 0);
      m.fillRect(wx - 2, 0, 4, H);
      fill(m, 255);
      m.fillRect(wx - 3, cy - d / 2 - sw / 2, 6, sw);
      m.fillRect(wx - 3, cy + d / 2 - sw / 2, 6, sw);
      const sx = tank.sponge + 6;
      return {
        src: () => [{ x: sx, y: cy, line: 1, ph: 0 }],
        amp: 0.05,
        gain: 4.2,
        callouts: () => [
          {
            x: sx,
            y: H * 0.2,
            dx: 26,
            dy: -16,
            k: "A",
            t: `Line source, λ = ${tank.lambda} cells`,
          },
          {
            x: wx,
            y: cy - d / 2,
            dx: 28,
            dy: -30,
            k: "B",
            t: `Two slits, ${sw} cells wide, ${d} apart`,
          },
          {
            x: W * 0.8,
            y: cy + H * 0.06,
            dx: -24,
            dy: (H * 0.26 * tank.cssH) / H,
            k: "C",
            t: "Fringes, far field",
            left: true,
          },
        ],
      };
    }
    case "lens": {
      const wide = W / H > 1.6;
      const lx = Math.round(W * (wide ? 0.3 : 0.32));
      const cy = H / 2;
      const focus = W * (wide ? 0.36 : 0.34);
      // A biconvex lens of index n = 1/0.6, its radius from the lensmaker's
      // equation for a thin lens: 1/f = (n − 1)·2/R.
      const n = 1 / 0.6;
      const R = focus * 2 * (n - 1);
      const a = Math.min(H * 0.38, R * 0.62);
      const s = R - Math.sqrt(R * R - a * a);
      m.save();
      m.beginPath();
      m.arc(lx + R - s, cy, R, 0, Math.PI * 2);
      m.clip();
      fill(m, 153);
      m.beginPath();
      m.arc(lx - R + s, cy, R, 0, Math.PI * 2);
      m.fill();
      m.restore();
      const sx = tank.sponge + 6;
      return {
        src: () => [{ x: sx, y: cy, line: 1, ph: 0 }],
        amp: 0.05,
        gain: 1.6,
        callouts: () => [
          {
            x: sx,
            y: H * 0.2,
            dx: 26,
            dy: -16,
            k: "A",
            t: `Line source, λ = ${tank.lambda} cells`,
          },
          {
            x: lx,
            y: cy - a * 0.72,
            dx: 30,
            dy: -24,
            k: "B",
            t: "Lens, c = 0.6 (n ≈ 1.67)",
          },
          {
            x: lx + focus * 0.9,
            y: cy,
            dx: 24,
            dy: 60,
            k: "C",
            t: "Focal region",
          },
        ],
      };
    }
    case "array": {
      const ax = tank.sponge + 18;
      const cy = H / 2;
      const N = 14;
      let theta = 0;
      let count = N;
      return {
        // Emitters half a wavelength apart, each delayed by π·k·sin θ, so their
        // waves add up in a beam leaving at θ.
        src: () => {
          const pitch = tank.lambda / 2;
          let n = N;
          while (n > 4 && (n - 1) * pitch > H * 0.62) n--;
          count = n;
          const out: Source[] = [];
          for (let i = 0; i < n; i++) {
            const k = i - (n - 1) / 2;
            out.push({
              x: ax,
              y: cy + k * pitch,
              line: 0,
              ph: Math.PI * k * Math.sin(theta),
            });
          }
          return out;
        },
        tick: () => {
          theta = 0.62 * Math.sin(tank.steps * 0.0011);
        },
        moving: true,
        amp: 0.5,
        gain: 1.25,
        callouts: () => {
          const r = Math.min(W * 0.52, (H * 0.42) / Math.max(0.25, Math.abs(Math.sin(theta)) + 0.0001));
          const deg = (theta * 180) / Math.PI;
          return [
            {
              x: ax,
              y: cy + (((count - 1) / 2) * tank.lambda) / 2,
              dx: 26,
              dy: 34,
              k: "A",
              t: `${count} emitters, λ/2 apart`,
            },
            {
              x: ax + r * Math.cos(theta),
              y: cy - r * Math.sin(theta),
              dx: 22,
              dy: -28,
              k: "B",
              t: `Beam steered to θ = ${deg >= 0 ? "+" : "−"}${Math.abs(deg).toFixed(1)}°`,
              live: true,
            },
          ];
        },
      };
    }
    case "rain":
      return {
        src: () => [],
        tick: () => {
          if (random() < 0.016) {
            const s = tank.sponge;
            tank.kicks.push([s + random() * (W - 2 * s), s + random() * (H - 2 * s), 2.6, 1.6]);
          }
        },
        amp: 0,
        gain: 3,
        callouts: () => [
          {
            x: W * 0.5,
            y: H * 0.5,
            dx: 26,
            dy: -26,
            k: "A",
            t: "Drops at random",
            hide: true,
          },
        ],
      };
  }
}

// The sky's physics: a spherical atmosphere over a sea-level observer, with
// Rayleigh scattering by air, Mie scattering and absorption by aerosols, and
// absorption by an ozone layer (the coefficients Hillaire 2020 uses, after
// Bruneton 2017). The sky shader marches single scattering through it; this
// CPU copy gives the sunlight that reaches the sea (its colour at dusk) and
// the numbers the tests check against closed forms.

export const EARTH_R = 6_360_000;
export const ATMOSPHERE_R = 6_460_000;
/** Rayleigh scattering at sea level, per metre (R, G, B at 680, 550, 440 nm). */
export const RAYLEIGH = [5.802e-6, 13.558e-6, 33.1e-6] as const;
export const RAYLEIGH_H = 8000;
export const MIE_SCATTER = 3.996e-6;
export const MIE_ABSORB = 4.4e-6;
export const MIE_H = 1200;
export const MIE_G = 0.8;
/** Ozone absorption at its peak, per metre; a tent 30 km wide around 25 km. */
export const OZONE = [0.65e-6, 1.881e-6, 0.085e-6] as const;
export const OZONE_CENTRE = 25_000;
export const OZONE_HALF_WIDTH = 15_000;
/** The sun's irradiance outside the atmosphere, in the renderer's units. */
export const SUN_E = 24;
/** The observer's height above the sea, metres. */
export const EYE_H = 10;

type RGB = [number, number, number];

/** Densities of air, aerosol and ozone at height h, relative to their reference. */
export function densities(h: number): [number, number, number] {
  return [
    Math.exp(-h / RAYLEIGH_H),
    Math.exp(-h / MIE_H),
    Math.max(0, 1 - Math.abs(h - OZONE_CENTRE) / OZONE_HALF_WIDTH),
  ];
}

/** Distance from height h, along a ray at cos(zenith) = mu, to the top of the atmosphere. */
export function distanceToTop(h: number, mu: number): number {
  const r = EARTH_R + h;
  const disc = r * r * (mu * mu - 1) + ATMOSPHERE_R * ATMOSPHERE_R;
  return -r * mu + Math.sqrt(Math.max(disc, 0));
}

/** True if a ray from height h at cos(zenith) = mu hits the ground. */
export function hitsGround(h: number, mu: number): boolean {
  const r = EARTH_R + h;
  return mu < 0 && r * r * (mu * mu - 1) + EARTH_R * EARTH_R >= 0;
}

/** Optical depth (Rayleigh, Mie, ozone column), metres of reference density, along a ray to space. */
export function opticalDepth(h: number, mu: number, steps = 256): [number, number, number] {
  const length = distanceToTop(h, mu);
  const ds = length / steps;
  const r0 = EARTH_R + h;
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < steps; i++) {
    const s = (i + 0.5) * ds;
    const r = Math.sqrt(r0 * r0 + s * s + 2 * r0 * s * mu);
    const d = densities(r - EARTH_R);
    out[0] += d[0] * ds;
    out[1] += d[1] * ds;
    out[2] += d[2] * ds;
  }
  return out;
}

/** Extinction per metre of each column, per channel. */
function extinction(depth: [number, number, number]): RGB {
  return [0, 1, 2].map(
    (c) => RAYLEIGH[c] * depth[0] + (MIE_SCATTER + MIE_ABSORB) * depth[1] + OZONE[c] * depth[2],
  ) as RGB;
}

/** The fraction of sunlight reaching height h from a sun at elevation `elev` (radians). */
export function sunTransmittance(elev: number, h = EYE_H): RGB {
  const mu = Math.sin(elev);
  if (hitsGround(h, mu)) return [0, 0, 0];
  return extinction(opticalDepth(h, mu)).map((t) => Math.exp(-t)) as RGB;
}

/** The sunlight at the sea, in the renderer's units. */
export function sunLight(elev: number): RGB {
  return sunTransmittance(elev).map((t) => t * SUN_E) as RGB;
}

/** The GLSL constants for the sky shader: one source for both. */
export function atmosphereGlsl(): string {
  const v = (a: readonly number[]) => `vec3(${a.map((x) => x.toExponential(4)).join(", ")})`;
  const f = (x: number) => x.toExponential(4);
  return `
const float EARTH_R = ${f(EARTH_R)};
const float ATMOSPHERE_R = ${f(ATMOSPHERE_R)};
const vec3 RAYLEIGH = ${v(RAYLEIGH)};
const float RAYLEIGH_H = ${f(RAYLEIGH_H)};
const float MIE_SCATTER = ${f(MIE_SCATTER)};
const float MIE_EXT = ${f(MIE_SCATTER + MIE_ABSORB)};
const float MIE_H = ${f(MIE_H)};
const float MIE_G = ${MIE_G.toFixed(3)};
const vec3 OZONE = ${v(OZONE)};
const float OZONE_CENTRE = ${f(OZONE_CENTRE)};
const float OZONE_HALF_WIDTH = ${f(OZONE_HALF_WIDTH)};
const float SUN_E = ${f(SUN_E)};
const float EYE_H = ${f(EYE_H)};
`;
}

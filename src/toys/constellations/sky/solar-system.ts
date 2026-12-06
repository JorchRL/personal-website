// The Sun, the Moon and the five bright planets, from compact analytic theories:
//   Sun — Meeus ch. 25, the low-accuracy solution (about 0.01°), with the
//     aberration term so it agrees with what is seen;
//   Moon — Meeus ch. 47 (Chapront's ELP-2000/82) cut to its 32 largest terms in
//     longitude and distance and 20 in latitude: about 0.01°–0.02°, then moved
//     from the Earth's centre to the observer (its parallax reaches 1°);
//   planets — JPL's Keplerian elements for 1800–2050 (Standish), the planet's
//     orbit minus the Earth–Moon barycentre's, with one light-time step: a few
//     arcminutes for Jupiter and Saturn at worst, better for the inner planets.
// Magnitudes: the Astronomical Almanac's phase laws (with Saturn's rings
// tilted by Meeus ch. 45's angle B). Everything is returned as J2000
// equatorial unit vectors, so it shares the stars' frame; nutation is left out.

import { DEG, J2000, mulVec, precessionMatrix, type Mat3, type Vec3 } from "./spherical";
import { centuriesTT, julianDate } from "./time";
import { obliquityDegrees } from "./frames";

const rev = (x: number) => ((x % 360) + 360) % 360;
const sin = (d: number) => Math.sin(d * DEG);
const cos = (d: number) => Math.cos(d * DEG);

export const AU_KM = 149597870.7;

/** Ecliptic longitude/latitude of date (degrees) to an equatorial-of-date vector, then to J2000. */
function eclipticOfDateToJ2000(lon: number, lat: number, T: number, jdTT: number): Vec3 {
  const eps = obliquityDegrees(T) * DEG;
  const [x, y, z] = [cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)];
  const equ: Vec3 = [x, y * Math.cos(eps) - z * Math.sin(eps), y * Math.sin(eps) + z * Math.cos(eps)];
  return mulVec(precessionMatrix(jdTT, J2000), equ);
}

export type Body = {
  id: "sun" | "moon" | "mercury" | "venus" | "mars" | "jupiter" | "saturn";
  name: string;
  /** Unit vector, J2000 equatorial, from the Earth's centre (the Moon's: from the observer, see topocentricMoon). */
  dir: Vec3;
  /** Distance from the Earth in km. */
  km: number;
  mag: number;
  /** B−V used for its colour. */
  bv: number;
  /** Angular radius in degrees. */
  radius: number;
  /** Fraction of the disc lit (1 for the Sun). */
  phase: number;
};

/** The Sun's geometric ecliptic longitude (degrees) and distance (AU), of date (Meeus 25.2–25.5). */
export function sunEcliptic(T: number): { lon: number; r: number; apparentLon: number } {
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  const lon = rev(L0 + C);
  const v = M + C;
  const r = (1.000001018 * (1 - e * e)) / (1 + e * cos(v));
  const omega = 125.04 - 1934.136 * T;
  return { lon, r, apparentLon: lon - 0.00569 - 0.00478 * sin(omega) };
}

export function sun(ms: number): Body {
  const jd = julianDate(ms);
  const T = centuriesTT(jd);
  const jdTT = J2000 + T * 36525;
  const s = sunEcliptic(T);
  // The aberration term (−20.5″) is kept: it is what makes the Sun appear where it does.
  const lonAb = s.lon - 0.00569;
  return {
    id: "sun",
    name: "Sun",
    dir: eclipticOfDateToJ2000(lonAb, 0, T, jdTT),
    km: s.r * AU_KM,
    mag: -26.74,
    bv: 0.65,
    radius: 959.63 / 3600 / s.r,
    phase: 1,
  };
}

// Meeus table 47.A: D, M, M′, F, Σl (1e-6°), Σr (1e-3 km).
const MOON_LR: [number, number, number, number, number, number][] = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379],
  [1, 1, 0, 0, 4987, -16675],
  [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650],
  [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003],
  [2, 0, -1, 2, -2602, 0],
  [2, -1, -2, 0, 2390, 10056],
  [1, 0, 1, 0, -2348, 6322],
  [2, -2, 0, 0, 2236, -9884],
];
// Meeus table 47.B: D, M, M′, F, Σb (1e-6°).
const MOON_B: [number, number, number, number, number][] = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065],
  [0, 1, -1, -1, -1870],
  [4, 0, -1, -1, 1828],
  [0, 1, 0, 1, -1794],
];

/** The Moon's geocentric ecliptic longitude and latitude of date (degrees) and distance (km), Meeus ch. 47. */
export function moonEcliptic(T: number): { lon: number; lat: number; km: number } {
  const Lp = rev(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T + T ** 3 / 538841 - T ** 4 / 65194000);
  const D = rev(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T + T ** 3 / 545868 - T ** 4 / 113065000);
  const M = rev(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + T ** 3 / 24490000);
  const Mp = rev(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T + T ** 3 / 69699 - T ** 4 / 14712000);
  const F = rev(93.272095 + 483202.0175233 * T - 0.0036539 * T * T - T ** 3 / 3526000 + T ** 4 / 863310000);
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const A1 = rev(119.75 + 131.849 * T);
  const A2 = rev(53.09 + 479264.29 * T);
  const A3 = rev(313.45 + 481266.484 * T);
  // Terms with the Sun's anomaly M shrink with the Earth's eccentricity: E per power of M.
  const eFactor = (m: number) => (Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E * E : 1);
  let sl = 0;
  let sr = 0;
  for (const [d, m, mp, f, l, r] of MOON_LR) {
    const arg = d * D + m * M + mp * Mp + f * F;
    sl += l * eFactor(m) * sin(arg);
    sr += r * eFactor(m) * cos(arg);
  }
  let sb = 0;
  for (const [d, m, mp, f, b] of MOON_B) sb += b * eFactor(m) * sin(d * D + m * M + mp * Mp + f * F);
  sl += 3958 * sin(A1) + 1962 * sin(Lp - F) + 318 * sin(A2);
  sb += -2235 * sin(Lp) + 382 * sin(A3) + 175 * sin(A1 - F) + 175 * sin(A1 + F) + 127 * sin(Lp - Mp) - 115 * sin(Lp + Mp);
  return { lon: rev(Lp + sl / 1e6), lat: sb / 1e6, km: 385000.56 + sr / 1000 };
}

/** The Moon seen from the Earth's centre (geocentric). */
export function moon(ms: number): Body {
  const jd = julianDate(ms);
  const T = centuriesTT(jd);
  const jdTT = J2000 + T * 36525;
  const m = moonEcliptic(T);
  const s = sunEcliptic(T);
  // Phase angle from the elongation (Meeus 48.2–48.3), and the lit fraction.
  const psi = Math.acos(cos(m.lat) * cos(m.lon - s.lon)) / DEG;
  const i = Math.atan2(s.r * AU_KM * sin(psi), m.km - s.r * AU_KM * cos(psi)) / DEG;
  const phase = (1 + cos(i)) / 2;
  return {
    id: "moon",
    name: "Moon",
    dir: eclipticOfDateToJ2000(m.lon, m.lat, T, jdTT),
    km: m.km,
    // Allen's law for the Moon's magnitude with phase angle (good to a few tenths away from new).
    mag: -12.73 + 0.026 * Math.abs(i) + 4e-9 * i ** 4,
    bv: 0.92,
    radius: Math.asin(1737.4 / m.km) / DEG,
    phase,
  };
}

/**
 * Moves the Moon from the Earth's centre to an observer on the surface, given
 * the observer's geocentric unit vector in J2000 (the zenith direction; the
 * Earth's flattening is ignored, at most 0.2′ here).
 */
export function topocentricMoon(geo: Body, zenithJ2000: Vec3): Body {
  const R = 6378.14;
  const v: Vec3 = [
    geo.dir[0] * geo.km - zenithJ2000[0] * R,
    geo.dir[1] * geo.km - zenithJ2000[1] * R,
    geo.dir[2] * geo.km - zenithJ2000[2] * R,
  ];
  const km = Math.hypot(...v);
  return { ...geo, dir: [v[0] / km, v[1] / km, v[2] / km], km, radius: Math.asin(1737.4 / km) / DEG };
}

// JPL "Keplerian elements for approximate positions of the major planets",
// table 1 (1800–2050): a (AU), e, I, L, ϖ, Ω (degrees), each with its rate per century.
type Elements = [number, number, number, number, number, number];
const PLANETS: Record<string, { el: Elements; rate: Elements; name: string; bv: number; radiusKm: number }> = {
  mercury: {
    name: "Mercury",
    el: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    rate: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    bv: 0.93,
    radiusKm: 2439.7,
  },
  venus: {
    name: "Venus",
    el: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    rate: [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
    bv: 0.82,
    radiusKm: 6051.8,
  },
  earth: {
    name: "Earth–Moon barycentre",
    el: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0],
    rate: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0],
    bv: 0,
    radiusKm: 6371,
  },
  mars: {
    name: "Mars",
    el: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    rate: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    bv: 1.36,
    radiusKm: 3389.5,
  },
  jupiter: {
    name: "Jupiter",
    el: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    rate: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    bv: 0.83,
    radiusKm: 69911,
  },
  saturn: {
    name: "Saturn",
    el: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    rate: [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    bv: 1.04,
    radiusKm: 58232,
  },
};

/** Heliocentric position in AU, J2000 ecliptic, at T centuries (JPL's recipe: solve Kepler, rotate by ω, I, Ω). */
export function heliocentric(id: keyof typeof PLANETS | string, T: number): Vec3 {
  const p = PLANETS[id];
  const [a, e, I, L, wbar, node] = p.el.map((x, k) => x + p.rate[k] * T);
  const w = wbar - node;
  let M = rev(L - wbar);
  if (M > 180) M -= 360;
  // Kepler's equation by Newton's method, in degrees with e* = e in degrees.
  const eStar = e / DEG;
  let E = M + eStar * sin(M);
  for (let k = 0; k < 8; k++) {
    const dE = (M - (E - eStar * sin(E))) / (1 - e * cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-8) break;
  }
  const xp = a * (cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * sin(E);
  const [cw, sw, cO, sO, cI, sI] = [cos(w), sin(w), cos(node), sin(node), cos(I), sin(I)];
  return [
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  ];
}

/** J2000 ecliptic to J2000 equatorial. */
function eclipticJ2000ToEquatorial(v: Vec3): Vec3 {
  const e = obliquityDegrees(0) * DEG;
  return [v[0], v[1] * Math.cos(e) - v[2] * Math.sin(e), v[1] * Math.sin(e) + v[2] * Math.cos(e)];
}

const LIGHT_DAYS_PER_AU = 0.0057755183;

export function planet(id: "mercury" | "venus" | "mars" | "jupiter" | "saturn", ms: number): Body {
  const T = centuriesTT(julianDate(ms));
  const earth = heliocentric("earth", T);
  // One light-time step: where the planet was when the light now arriving left it.
  let helio = heliocentric(id, T);
  let geo: Vec3 = [helio[0] - earth[0], helio[1] - earth[1], helio[2] - earth[2]];
  const tau = Math.hypot(...geo) * LIGHT_DAYS_PER_AU;
  helio = heliocentric(id, T - tau / 36525);
  geo = [helio[0] - earth[0], helio[1] - earth[1], helio[2] - earth[2]];
  const delta = Math.hypot(...geo);
  const r = Math.hypot(...helio);
  const R = Math.hypot(...earth);
  // Phase angle i: Sun–planet–Earth.
  const i = Math.acos(Math.max(-1, Math.min(1, (r * r + delta * delta - R * R) / (2 * r * delta)))) / DEG;
  const mag = planetMagnitude(id, r, delta, i, geo, T);
  const p = PLANETS[id];
  const eq = eclipticJ2000ToEquatorial(geo);
  return {
    id,
    name: p.name,
    dir: [eq[0] / delta, eq[1] / delta, eq[2] / delta],
    km: delta * AU_KM,
    mag,
    bv: p.bv,
    radius: Math.asin(p.radiusKm / (delta * AU_KM)) / DEG,
    phase: (1 + cos(i)) / 2,
  };
}

/** The Astronomical Almanac (1984) magnitudes; Saturn's with its rings' tilt B (Meeus 41 and 45). */
function planetMagnitude(id: string, r: number, delta: number, i: number, geoEcl: Vec3, T: number): number {
  const d = 5 * Math.log10(r * delta);
  switch (id) {
    case "mercury":
      return -0.42 + d + 0.038 * i - 0.000273 * i * i + 0.000002 * i ** 3;
    case "venus":
      return -4.4 + d + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3;
    case "mars":
      return -1.52 + d + 0.016 * i;
    case "jupiter":
      return -9.4 + d + 0.005 * i;
    default: {
      const lon = Math.atan2(geoEcl[1], geoEcl[0]) / DEG;
      const lat = Math.asin(geoEcl[2] / delta) / DEG;
      const inc = 28.075216 - 0.012998 * T + 0.000004 * T * T;
      const node = 169.50847 + 1.394681 * T + 0.000412 * T * T;
      const sinB = sin(inc) * cos(lat) * sin(lon - node) - cos(inc) * sin(lat);
      const B = Math.abs(Math.asin(sinB));
      return -8.88 + d + 0.044 * i - 2.6 * Math.sin(B) + 1.25 * Math.sin(B) ** 2;
    }
  }
}

export const PLANET_IDS = ["mercury", "venus", "mars", "jupiter", "saturn"] as const;

/** Every body at an instant, J2000 directions; the Moon topocentric for the given zenith. */
export function solarSystem(ms: number, zenithJ2000: Vec3): Body[] {
  return [sun(ms), topocentricMoon(moon(ms), zenithJ2000), ...PLANET_IDS.map((id) => planet(id, ms))];
}

/** The observer's zenith as a J2000 unit vector: the "up" row of the J2000→horizon matrix. */
export function zenithFrom(j2000ToHorizon: Mat3): Vec3 {
  return [j2000ToHorizon[6], j2000ToHorizon[7], j2000ToHorizon[8]];
}

/** Right ascension and declination of a body in J2000, for tests and the card. */
export function bodyRadec(b: Body): [number, number] {
  const [x, y, z] = b.dir;
  let ra = Math.atan2(y, x) / DEG;
  if (ra < 0) ra += 360;
  return [ra, Math.asin(z) / DEG];
}

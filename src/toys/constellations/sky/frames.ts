// The frames the sky is drawn in, as rotation matrices:
//   J2000 equatorial — the catalogue's frame, and the world frame of the 3D view;
//   equatorial of date — J2000 carried by precession to the observing date;
//   horizon — east, north, up at the observer (azimuth from north through east);
//   ecliptic and galactic — for the grids and the Milky Way.
// The observer's horizon is reached in two steps: precession, then a turn by
// the local sidereal time and a tilt by the latitude.

import { DEG, J2000, mulMat, precessionMatrix, rotX, type Mat3, type Vec3 } from "./spherical";
import { julianDate, lstDegrees } from "./time";

/** Mean obliquity of the ecliptic in degrees (IAU 1980, Meeus 22.2), T in Julian centuries of TT from J2000. */
export function obliquityDegrees(T: number): number {
  return 23.439291111 - (46.815 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
}

/**
 * Equatorial (of date) to horizon (east, north, up). Its rows are the three
 * horizon axes written in equatorial coordinates: east lies along the
 * equator 90° ahead of the meridian, up toward (RA = LST, Dec = latitude).
 */
export function equatorialToHorizon(latDeg: number, lstDeg: number): Mat3 {
  const p = latDeg * DEG;
  const t = lstDeg * DEG;
  const [sp, cp, st, ct] = [Math.sin(p), Math.cos(p), Math.sin(t), Math.cos(t)];
  return [-st, ct, 0, -sp * ct, -sp * st, cp, cp * ct, cp * st, sp];
}

/** Altitude and azimuth (degrees, azimuth from north through east in [0, 360)) of a horizon vector. */
export function altAz(h: Vec3): { alt: number; az: number } {
  const r = Math.hypot(h[0], h[1], h[2]);
  let az = Math.atan2(h[0], h[1]) / DEG;
  if (az < 0) az += 360;
  return { alt: Math.asin(Math.max(-1, Math.min(1, h[2] / r))) / DEG, az };
}

/** A horizon vector from altitude and azimuth in degrees. */
export function horizonVec(altDeg: number, azDeg: number): Vec3 {
  const a = altDeg * DEG;
  const z = azDeg * DEG;
  return [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)];
}

/** Where an observer stands: degrees, east longitude positive. */
export type Place = { lat: number; lon: number };

/**
 * J2000 equatorial to the observer's horizon at an instant (milliseconds, UTC):
 * precess to the date, then turn by the local sidereal time and tilt by the latitude.
 */
export function j2000ToHorizon(ms: number, place: Place): Mat3 {
  const jd = julianDate(ms);
  return mulMat(equatorialToHorizon(place.lat, lstDegrees(jd, place.lon)), precessionMatrix(J2000, jd));
}

/** J2000 equatorial to J2000 ecliptic. */
export const J2000_TO_ECLIPTIC: Mat3 = rotX(obliquityDegrees(0) * DEG);

/**
 * J2000 equatorial to galactic (the IAU 1958 frame carried to J2000, as in the
 * Hipparcos introduction, vol. 1 §1.5.3): rows are the galactic x (toward the
 * centre), y (toward l = 90°) and z (the north galactic pole) axes.
 */
export const J2000_TO_GALACTIC: Mat3 = [
  -0.0548755604, -0.8734370902, -0.4838350155, 0.4941094279, -0.44482963, 0.7469822445, -0.867666149, -0.1980763734,
  0.4559837762,
];

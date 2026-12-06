// Where the sky can be seen from: a few cities spread over latitude, and how
// the toy opens (the place, the time, and which way it looks).

import type { Catalogue } from "../sky/catalogue";
import { altAz, j2000ToHorizon } from "../sky/frames";
import { sun } from "../sky/solar-system";
import { mulVec } from "../sky/spherical";
import { civil, fromCivil } from "../sky/time";
import { figureCentre, TOUR } from "../sky/tour";

export type Observer = { name: string; lat: number; lon: number; zone: string };

export const PLACES: Observer[] = [
  { name: "Mexico City", lat: 19.4326, lon: -99.1332, zone: "America/Mexico_City" },
  { name: "Longyearbyen", lat: 78.2232, lon: 15.6267, zone: "Arctic/Longyearbyen" },
  { name: "Reykjavík", lat: 64.1466, lon: -21.9426, zone: "Atlantic/Reykjavik" },
  { name: "London", lat: 51.5074, lon: -0.1278, zone: "Europe/London" },
  { name: "New York", lat: 40.7128, lon: -74.006, zone: "America/New_York" },
  { name: "Tokyo", lat: 35.6762, lon: 139.6503, zone: "Asia/Tokyo" },
  { name: "Cairo", lat: 30.0444, lon: 31.2357, zone: "Africa/Cairo" },
  { name: "Mumbai", lat: 19.076, lon: 72.8777, zone: "Asia/Kolkata" },
  { name: "Quito", lat: -0.1807, lon: -78.4678, zone: "America/Guayaquil" },
  { name: "Nairobi", lat: -1.2921, lon: 36.8219, zone: "Africa/Nairobi" },
  { name: "Atacama (Paranal)", lat: -24.6272, lon: -70.4042, zone: "America/Santiago" },
  { name: "Sydney", lat: -33.8688, lon: 151.2093, zone: "Australia/Sydney" },
  { name: "Cape Town", lat: -33.9249, lon: 18.4241, zone: "Africa/Johannesburg" },
];

export const DEFAULT_PLACE = PLACES[0];

/** A place typed in by latitude and longitude, with the zone its longitude suggests (labelled as such). */
export function manualPlace(lat: number, lon: number): Observer {
  const hours = Math.round(lon / 15);
  return {
    name: `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? "E" : "W"}`,
    lat,
    lon,
    zone: hours === 0 ? "UTC" : `UTC${hours > 0 ? "+" : "−"}${Math.abs(hours)}`,
  };
}

/** The Sun's altitude at an instant and place, degrees. */
export function sunAltitude(ms: number, place: Observer): number {
  return altAz(mulVec(j2000ToHorizon(ms, place), sun(ms).dir)).alt;
}

/**
 * When the toy opens: now, if the Sun is 12° or more down; otherwise 22:00
 * local time tonight (or the next dark hour after it, at high latitudes in
 * summer), so a first visit by day still opens on a night sky.
 */
export function openingTime(now: number, place: Observer): { ms: number; moved: boolean } {
  if (sunAltitude(now, place) < -12) return { ms: now, moved: false };
  const c = civil(now, place.zone);
  let t = fromCivil(place.zone, c.year, c.month, c.day, 22, 0);
  if (t < now - 6 * 3600000) t += 86400000;
  for (let h = 0; h < 48 * 4 && sunAltitude(t, place) >= -12; h++) t += 900000;
  return { ms: t, moved: true };
}

/**
 * Which way to look first: toward one of the tour's constellations standing
 * between 22° and 65°, nearest 40° up and early in the tour's list, so a wide view holds it and the horizon.
 */
export function openingView(cat: Catalogue, ms: number, place: Observer, verticalHalfFov: number) {
  const m = j2000ToHorizon(ms, place);
  let best: { az: number; score: number; abbr: string } | null = null;
  for (const [rank, abbr] of TOUR.entries()) {
    const k = cat.constellations.findIndex((c) => c.abbr === abbr);
    const h = altAz(mulVec(m, figureCentre(cat, k).centre));
    if (h.alt < 22 || h.alt > 65) continue;
    // Nearest 40° up, and earlier in the tour's list (the brighter figures) breaks near-ties.
    const score = Math.abs(h.alt - 40) + rank * 3;
    if (!best || score < best.score) best = { az: h.az, score, abbr };
  }
  // With the horizon about a sixth of the way up the frame.
  return { az: best?.az ?? 180, alt: verticalHalfFov * 0.68, abbr: best?.abbr ?? null };
}

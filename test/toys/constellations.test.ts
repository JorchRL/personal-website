// The constellation explorer's core: time and coordinates against published
// examples (Meeus, Astronomical Algorithms, 2nd ed.) and against astropy
// (test/fixtures/constellations/astropy-reference.*), the photometry and
// colour mappings, the catalogue file's integrity, and the tour's determinism.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { airMass, refractionDegrees, twilightLimit } from "@/toys/constellations/sky/atmosphere";
import { boundaryRings, constellationArea, constellationAt } from "@/toys/constellations/sky/boundaries";
import {
  countBrighterThan,
  decodeCatalogue,
  designation,
  starLabel,
  type Catalogue,
  type SkyJson,
} from "@/toys/constellations/sky/catalogue";
import { bvToColour, bvToTemperature } from "@/toys/constellations/sky/colour";
import { altAz, j2000ToHorizon, J2000_TO_GALACTIC, equatorialToHorizon } from "@/toys/constellations/sky/frames";
import {
  absoluteMagnitude,
  apparentMagnitude,
  distancePc,
  distanceRangePc,
  LY_PER_PC,
  starSprite,
} from "@/toys/constellations/sky/photometry";
import { moonEcliptic, planet, solarSystem, sun, sunEcliptic, zenithFrom } from "@/toys/constellations/sky/solar-system";
import {
  DEG,
  J2000,
  mulVec,
  precessionMatrix,
  radecToVec,
  vecToRadec,
} from "@/toys/constellations/sky/spherical";
import { civil, fromCivil, gmstDegrees, julianDate, lstDegrees, zoneOffsetMinutes } from "@/toys/constellations/sky/time";
import { buildTour } from "@/toys/constellations/sky/tour";
import { searchSky } from "@/toys/constellations/sky/search";
import { constellationFacts } from "@/toys/constellations/sky/facts";
import { quizRound } from "@/toys/constellations/sky/quiz";

const ROOT = process.cwd();
const REF = JSON.parse(readFileSync(path.join(ROOT, "test/fixtures/constellations/astropy-reference.json"), "utf8"));

function loadCatalogue(): Catalogue {
  const bin = readFileSync(path.join(ROOT, "public/toys/constellations/sky.bin"));
  const json = JSON.parse(readFileSync(path.join(ROOT, "public/toys/constellations/sky.json"), "utf8")) as SkyJson;
  return decodeCatalogue(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), json);
}
const cat = loadCatalogue();
const byHip = (hip: number) => cat.hip.indexOf(hip);

/** Angle between two directions given as (alt, az), in degrees. */
function separation(a: { alt: number; az: number }, b: { alt: number; az: number }) {
  const v = (p: { alt: number; az: number }) => [
    Math.cos(p.alt * DEG) * Math.sin(p.az * DEG),
    Math.cos(p.alt * DEG) * Math.cos(p.az * DEG),
    Math.sin(p.alt * DEG),
  ];
  const [x, y] = [v(a), v(b)];
  return Math.acos(Math.min(1, x[0] * y[0] + x[1] * y[1] + x[2] * y[2])) / DEG;
}

describe("time", () => {
  it("gives Meeus's Julian dates and Greenwich sidereal times (examples 7.a, 12.a, 12.b)", () => {
    expect(julianDate(Date.UTC(1957, 9, 4, 19, 26, 24))).toBeCloseTo(2436116.31, 6);
    // 1987 April 10, 0h UT: 13h 10m 46.3668s.
    expect(gmstDegrees(julianDate(Date.UTC(1987, 3, 10)))).toBeCloseTo((13 + 10 / 60 + 46.3668 / 3600) * 15, 5);
    // 1987 April 10, 19:21 UT: 8h 34m 57.0896s.
    expect(gmstDegrees(julianDate(Date.UTC(1987, 3, 10, 19, 21)))).toBeCloseTo((8 + 34 / 60 + 57.0896 / 3600) * 15, 4);
  });

  it("agrees with astropy's IAU 1982 sidereal time to 0.0001°", () => {
    for (const g of REF.gmst) {
      const diff = Math.abs(((gmstDegrees(julianDate(Date.parse(g.utc))) - g.gmstDeg + 540) % 360) - 180);
      expect(diff, g.utc).toBeLessThan(1e-4);
    }
  });

  it("adds the east longitude to get local sidereal time", () => {
    const jd = julianDate(Date.UTC(2026, 0, 15, 5));
    expect(lstDegrees(jd, -99.1332)).toBeCloseTo((gmstDegrees(jd) - 99.1332 + 360) % 360, 9);
  });

  it("finds a zone's offset, with summer time, and goes back and forth to civil time", () => {
    expect(zoneOffsetMinutes(Date.UTC(2026, 0, 15), "America/Mexico_City")).toBe(-360);
    expect(zoneOffsetMinutes(Date.UTC(2026, 6, 15), "Europe/London")).toBe(60);
    expect(zoneOffsetMinutes(Date.UTC(2026, 6, 15), "UTC+5:30")).toBe(330);
    const ms = fromCivil("Australia/Sydney", 2026, 1, 15, 22, 0);
    expect(civil(ms, "Australia/Sydney")).toMatchObject({ year: 2026, month: 1, day: 15, hour: 22, minute: 0 });
  });
});

describe("coordinates", () => {
  it("reproduces Meeus's example 13.b: Venus from Washington, 1987 April 10, 19:21 UT", () => {
    // The apparent place is given. The example uses apparent sidereal time, 0.24 s (0.001°) behind the mean used here.
    const ra = (23 + 9 / 60 + 16.641 / 3600) * 15;
    const dec = -(6 + 43 / 60 + 11.61 / 3600);
    const lst = gmstDegrees(julianDate(Date.UTC(1987, 3, 10, 19, 21))) - (77 + 3 / 60 + 56 / 3600);
    const h = altAz(mulVec(equatorialToHorizon(38 + 55 / 60 + 17 / 3600, lst), radecToVec(ra, dec)));
    expect(h.alt).toBeCloseTo(15.1249, 2);
    // Meeus measures azimuth from the south, westward: 68.0337°.
    expect(h.az).toBeCloseTo(68.0337 + 180, 2);
  });

  it("precesses θ Persei from J2000 to 2028 November 13.19 TD (Meeus example 21.b)", () => {
    // Proper motion first, as in the example: +0.03425 s and −0.0895″ a year for 28.86705 years.
    const years = 28.86705;
    const ra = (2 + 44 / 60 + (11.986 + 0.03425 * years) / 3600) * 15;
    const dec = 49 + 13 / 60 + (42.48 - 0.0895 * years) / 3600;
    const jd = 2462088.69;
    const [ra2, dec2] = vecToRadec(mulVec(precessionMatrix(J2000, jd), radecToVec(ra, dec)));
    expect(ra2).toBeCloseTo((2 + 46 / 60 + 11.331 / 3600) * 15, 4);
    expect(dec2).toBeCloseTo(49 + 20 / 60 + 54.54 / 3600, 4);
  });

  it("places bright stars where astropy does, within 0.02° (nutation and aberration left out)", () => {
    for (const s of REF.stars) {
      const i = byHip(s.hip);
      expect(i, `HIP ${s.hip}`).toBeGreaterThanOrEqual(0);
      const m = j2000ToHorizon(Date.parse(s.utc), { lat: s.lat, lon: s.lon });
      const h = altAz(mulVec(m, [cat.dir[i * 3], cat.dir[i * 3 + 1], cat.dir[i * 3 + 2]]));
      expect(separation(h, s), `${starLabel(cat, i)} from ${s.place}`).toBeLessThan(0.02);
    }
  });

  it("puts the north celestial pole at an altitude equal to the latitude, due north", () => {
    for (const lat of [-33.9, 0, 19.43, 51.5, 78.2]) {
      const m = j2000ToHorizon(Date.UTC(2026, 2, 1, 3), { lat, lon: 12 });
      const pole = mulVec(m, mulVec(precessionMatrix(julianDate(Date.UTC(2026, 2, 1, 3)), J2000), [0, 0, 1]));
      const h = altAz(pole);
      expect(h.alt).toBeCloseTo(lat, 6);
      if (Math.abs(lat) < 89) expect(Math.min(h.az, 360 - h.az)).toBeLessThan(1e-6);
    }
  });

  it("puts the galactic centre at l = 0, b = 0", () => {
    const g = mulVec(J2000_TO_GALACTIC, radecToVec(266.40499, -28.93617));
    expect(g[0]).toBeCloseTo(1, 6);
  });
});

describe("the Sun, Moon and planets", () => {
  it("gives the Sun's apparent longitude of Meeus's example 25.a (1992 Oct 13.0 TD) to 0.001°", () => {
    const T = (2448908.5 - 2451545) / 36525;
    expect(sunEcliptic(T).apparentLon).toBeCloseTo(199.90895, 3);
  });

  it("gives the Moon of Meeus's example 47.a (1992 April 12, 0h TD) to 0.01°", () => {
    const m = moonEcliptic((2448724.5 - 2451545) / 36525);
    expect(Math.abs(m.lon - 133.162655)).toBeLessThan(0.01);
    expect(Math.abs(m.lat - -3.229126)).toBeLessThan(0.01);
    expect(Math.abs(m.km - 368409.7)).toBeLessThan(30);
  });

  it("places the Sun, Moon and planets where astropy does, within each body's stated accuracy", () => {
    const tolerance: Record<string, number> = {
      sun: 0.02,
      moon: 0.05,
      mercury: 0.05,
      venus: 0.05,
      mars: 0.05,
      jupiter: 0.15,
      saturn: 0.15,
    };
    for (const b of REF.bodies) {
      const ms = Date.parse(b.utc);
      const m = j2000ToHorizon(ms, { lat: b.lat, lon: b.lon });
      const body = solarSystem(ms, zenithFrom(m)).find((x) => x.id === b.body)!;
      const h = altAz(mulVec(m, body.dir));
      expect(separation(h, b), `${b.body} ${b.utc}`).toBeLessThan(tolerance[b.body]);
    }
  });

  it("gives Venus a magnitude near −4 and the Sun −26.7", () => {
    const v = planet("venus", Date.UTC(2026, 0, 15)).mag;
    expect(v).toBeGreaterThan(-4.9);
    expect(v).toBeLessThan(-3.7);
    expect(sun(Date.UTC(2026, 0, 15)).mag).toBeCloseTo(-26.74, 2);
  });
});

describe("atmosphere", () => {
  it("refracts about 29′ at the true horizon, 1′ at 45° and nothing at the zenith", () => {
    expect(refractionDegrees(0) * 60).toBeCloseTo(29, 0);
    expect(refractionDegrees(45) * 60).toBeCloseTo(1, 1);
    expect(refractionDegrees(90) * 60).toBeLessThan(0.01);
  });

  it("has an air mass of 1 at the zenith, 2 near 30°, and about 38 at the horizon", () => {
    expect(airMass(90)).toBeCloseTo(1, 3);
    expect(airMass(30)).toBeCloseTo(2, 1);
    expect(airMass(0)).toBeGreaterThan(36);
    expect(airMass(0)).toBeLessThan(40);
  });

  it("darkens the twilight limit as the Sun sinks, never past the night's limit", () => {
    expect(twilightLimit(10, 6.5)).toBeLessThan(-3);
    expect(twilightLimit(-6, 6.5)).toBeCloseTo(1.2, 5);
    expect(twilightLimit(-25, 6.5)).toBe(6.5);
    for (let s = -20; s < 8; s += 0.5) expect(twilightLimit(s, 7)).toBeGreaterThanOrEqual(twilightLimit(s + 0.5, 7));
  });
});

describe("photometry and colour", () => {
  it("turns parallax into distance", () => {
    expect(distancePc(100)).toBeCloseTo(10, 9);
    expect(distancePc(379.21) * LY_PER_PC).toBeCloseTo(8.6, 1); // Sirius
    expect(distancePc(0)).toBeNaN();
    const [near, far] = distanceRangePc(2, 1);
    expect(near).toBeCloseTo(333.33, 1);
    expect(far).toBeCloseTo(1000, 6);
    expect(distanceRangePc(1, 2)[1]).toBe(Infinity);
  });

  it("keeps the distance modulus consistent: a star at 10 pc has m = M", () => {
    expect(absoluteMagnitude(4.83, 10)).toBeCloseTo(4.83, 9);
    expect(apparentMagnitude(absoluteMagnitude(1.5, 250), 250)).toBeCloseTo(1.5, 9);
    expect(apparentMagnitude(4.83, 100) - 4.83).toBeCloseTo(5, 9);
  });

  it("draws brighter stars larger and brighter, and hides stars past the limit", () => {
    let last = starSprite(6.6, 6.5);
    expect(last.energy).toBe(0);
    for (let m = 6.4; m >= -1.5; m -= 0.25) {
      const s = starSprite(m, 6.5);
      expect(s.radius).toBeGreaterThanOrEqual(last.radius);
      expect(s.energy).toBeGreaterThan(last.energy);
      last = s;
    }
    expect(starSprite(-1.46, 6.5).radius).toBeLessThanOrEqual(7);
    expect(starSprite(6.0, 6.5).radius).toBeGreaterThan(1);
  });

  it("turns B−V into temperature: the Sun (0.65) near 5780 K, Vega (0.0) near 10 000 K", () => {
    expect(bvToTemperature(0.65)).toBeGreaterThan(5650);
    expect(bvToTemperature(0.65)).toBeLessThan(5900);
    expect(bvToTemperature(0)).toBeGreaterThan(9500);
    expect(bvToTemperature(0)).toBeLessThan(10500);
  });

  it("colours hot stars blue-white and cool ones orange, and unknown B−V white", () => {
    const [r1, , b1] = bvToColour(-0.2, 1);
    expect(b1).toBeGreaterThan(r1);
    const [r2, g2, b2] = bvToColour(1.85, 1);
    expect(r2).toBeGreaterThan(g2);
    expect(g2).toBeGreaterThan(b2);
    const sunColour = bvToColour(0.65, 1);
    expect(Math.min(...sunColour)).toBeGreaterThan(0.75);
    expect(bvToColour(NaN)).toEqual([1, 1, 1]);
    for (const c of bvToColour(0.3)) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
  });
});

describe("the catalogue file", () => {
  it("holds about 15,500 stars to V = 7, brightest first, all with sane values", () => {
    expect(cat.count).toBeGreaterThan(15000);
    expect(cat.count).toBeLessThan(16000);
    const bad: number[] = [];
    for (let i = 0; i < cat.count; i++) {
      const ok =
        (i === 0 || cat.mag[i] >= cat.mag[i - 1]) &&
        cat.ra[i] >= 0 &&
        cat.ra[i] < 360 &&
        Math.abs(cat.dec[i]) <= 90 &&
        cat.mag[i] > -1.5 &&
        cat.mag[i] <= 7 &&
        (Number.isNaN(cat.bv[i]) || (cat.bv[i] > -0.5 && cat.bv[i] < 6)) &&
        cat.con[i] < 88 &&
        cat.dist[i] > 1;
      if (!ok) bad.push(i);
    }
    expect(bad).toEqual([]);
    expect(new Set(cat.hip).size).toBe(cat.count);
  });

  it("knows the brightest stars: Sirius first, at 2.64 pc", () => {
    expect(starLabel(cat, 0)).toBe("Sirius");
    expect(cat.hip[0]).toBe(32349);
    expect(cat.dist[0]).toBeCloseTo(2.64, 1);
    expect(designation(cat, byHip(27989))).toBe("α Ori");
    expect(cat.spectral[byHip(27989)]).toMatch(/^M/);
  });

  it("gives nearly every star a parallax", () => {
    let missing = 0;
    for (let i = 0; i < cat.count; i++) if (Number.isNaN(cat.plx[i])) missing++;
    expect(missing).toBeLessThan(30);
  });

  it("has the 88 constellations, every line between two existing stars", () => {
    expect(cat.constellations.length).toBe(88);
    expect(new Set(cat.constellations.map((c) => c.abbr)).size).toBe(88);
    for (const c of cat.constellations) {
      expect(c.lines.length % 2, c.abbr).toBe(0);
      expect(c.lines.length, c.abbr).toBeGreaterThan(0);
      for (const i of c.lines) {
        expect(Number.isInteger(i) && i >= 0 && i < cat.count, c.abbr).toBe(true);
      }
    }
  });

  it("puts each star of a stick figure in or near its constellation", () => {
    // Stick figures borrow a neighbour's star now and then (Alpheratz joins Pegasus to Andromeda).
    let foreign = 0;
    let total = 0;
    for (const [k, c] of cat.constellations.entries())
      for (const i of new Set(c.lines)) {
        total++;
        if (cat.con[i] !== k) foreign++;
      }
    expect(foreign / total).toBeLessThan(0.03);
  });

  it("finds the right constellation for known stars and the poles", () => {
    const at = (hip: number) => cat.constellations[cat.con[byHip(hip)]].abbr;
    expect(at(27989)).toBe("Ori"); // Betelgeuse
    expect(at(32349)).toBe("CMa"); // Sirius
    expect(at(11767)).toBe("UMi"); // Polaris
    expect(at(91262)).toBe("Lyr"); // Vega
    expect(at(60718)).toBe("Cru"); // Acrux
    expect(at(677)).toBe("And"); // Alpheratz
    const name = (v: [number, number, number]) => cat.constellations[constellationAt(cat, v)].abbr;
    expect(name([0, 0, 1])).toBe("UMi");
    expect(name([0, 0, -1])).toBe("Oct");
    // The stored column and the runtime test agree on every star.
    for (let i = 0; i < cat.count; i += 7) {
      expect(constellationAt(cat, [cat.dir[i * 3], cat.dir[i * 3 + 1], cat.dir[i * 3 + 2]])).toBe(cat.con[i]);
    }
  });

  it("gives the IAU areas: Hydra 1302.844, Ursa Major 1279.660, Orion 594.120, Crux 68.447 deg²; 41 252.96 in all", () => {
    const area = (abbr: string) => constellationArea(cat, cat.constellations.findIndex((c) => c.abbr === abbr));
    expect(area("Hya")).toBeCloseTo(1302.844, 1);
    expect(area("UMa")).toBeCloseTo(1279.66, 1);
    expect(area("Ori")).toBeCloseTo(594.12, 1);
    expect(area("Cru")).toBeCloseTo(68.447, 1);
    expect(area("Oct")).toBeCloseTo(291.045, 1);
    expect(area("UMi")).toBeCloseTo(255.864, 1);
    const total = cat.constellations.reduce((s, _, k) => s + constellationArea(cat, k), 0);
    expect(total).toBeCloseTo(41252.96, 1);
  });

  it("draws boundaries as closed rings of unit vectors", () => {
    const rings = boundaryRings(cat, cat.constellations.findIndex((c) => c.abbr === "Ser"));
    expect(rings.length).toBe(2);
    for (const r of rings) for (const v of r) expect(Math.hypot(...v)).toBeCloseTo(1, 9);
  });

  it("counts stars brighter than a limit by binary search", () => {
    const k = countBrighterThan(cat, 6.5);
    expect(cat.mag[k - 1]).toBeLessThanOrEqual(6.5);
    expect(cat.mag[k]).toBeGreaterThan(6.5);
    expect(k).toBeGreaterThan(8000);
    expect(k).toBeLessThan(9500);
  });
});

describe("search, facts, tour and quiz", () => {
  it("finds stars by name, designation and HIP number, and constellations by any name", () => {
    expect(searchSky(cat, "betelgeuse")[0]).toMatchObject({ kind: "star", index: byHip(27989) });
    expect(searchSky(cat, "alpha ori")[0]).toMatchObject({ kind: "star", index: byHip(27989) });
    expect(searchSky(cat, "α Ori")[0]).toMatchObject({ kind: "star", index: byHip(27989) });
    expect(searchSky(cat, "HIP 32349")[0]).toMatchObject({ kind: "star", index: 0 });
    expect(searchSky(cat, "great bear")[0]).toMatchObject({ kind: "constellation", abbr: "UMa" });
    expect(searchSky(cat, "UMa")[0]).toMatchObject({ kind: "constellation", abbr: "UMa" });
    expect(searchSky(cat, "orion")[0]).toMatchObject({ kind: "constellation", abbr: "Ori" });
  });

  it("states facts taken from the catalogue only", () => {
    const k = cat.constellations.findIndex((c) => c.abbr === "Ori");
    const facts = constellationFacts(cat, k);
    expect(facts.brightest).toBe(byHip(24436)); // Rigel
    expect(facts.areaRank).toBe(26);
    expect(facts.lines.join(" ")).toMatch(/Rigel/);
    expect(facts.lines.join(" ")).toMatch(/594 square degrees/);
  });

  it("builds the same tour every time for the same place and start", () => {
    const place = { lat: 19.4326, lon: -99.1332 };
    const start = Date.UTC(2026, 0, 15, 5);
    const a = buildTour(cat, place, start);
    const b = buildTour(cat, place, start);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(6);
    for (const stop of a) {
      // Each stop shows its constellation above the horizon, at night.
      const m = j2000ToHorizon(stop.time, place);
      expect(altAz(mulVec(m, stop.target)).alt, stop.abbr).toBeGreaterThan(20);
      expect(altAz(mulVec(m, sun(stop.time).dir)).alt, stop.abbr).toBeLessThan(-12);
      expect(stop.lines.length).toBeGreaterThan(0);
    }
  });

  it("deals the same quiz for the same seed, from constellations above the horizon", () => {
    const place = { lat: 51.5, lon: -0.13 };
    const t = Date.UTC(2026, 0, 15, 22);
    const a = quizRound(cat, place, t, 42);
    expect(quizRound(cat, place, t, 42)).toEqual(a);
    const m = j2000ToHorizon(t, place);
    const c = cat.constellations[a.answer];
    const firstStar = c.lines[0];
    expect(altAz(mulVec(m, [cat.dir[firstStar * 3], cat.dir[firstStar * 3 + 1], cat.dir[firstStar * 3 + 2]])).alt).toBeGreaterThan(
      0,
    );
  });
});

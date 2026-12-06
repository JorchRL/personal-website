"use client";

// The selection set as an entry in a printed catalogue: the designations on
// top, then a ruled table of what the catalogue knows (magnitude, colour
// index, spectral class, parallax and the distance it allows, position), and
// the actions that make sense for it.

import { constellationFacts } from "../sky/facts";
import { bvToColour, bvToTemperature, linearToHex } from "../sky/colour";
import { designation, type Catalogue } from "../sky/catalogue";
import { distanceRangePc, UNCERTAIN_FRACTION } from "../sky/photometry";
import { formatDegrees, formatHours } from "../sky/time";
import type { Snapshot, Sky } from "../view/engine";
import { ly, pc, signedDeg } from "./format";
import { AU_KM, solarSystem, zenithFrom, bodyRadec } from "../sky/solar-system";
import { j2000ToHorizon } from "../sky/frames";

type Props = { cat: Catalogue; snap: Snapshot; sky: Sky | null };

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="cx-row">
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function Card({ cat, snap, sky }: Props) {
  const sel = snap.selection;
  if (!sel) return null;
  const onGround = snap.mode === "sky";
  const altaz = snap.selectionAltAz;
  const close = (
    <button type="button" className="cx-x" aria-label="Close the entry" onClick={() => sky?.select(null, false)}>
      ×
    </button>
  );

  if (sel.kind === "constellation") {
    const c = cat.constellations[sel.index];
    const facts = constellationFacts(cat, sel.index);
    return (
      <article className="cx-card" aria-label={`Catalogue entry: ${c.latin}`}>
        <header>
          <p className="cx-kicker">
            <span>Constellation</span>
            <span>{c.abbr}</span>
          </p>
          <h2>{c.latin}</h2>
          <p className="cx-sub">
            {c.english} · genitive {c.genitive}
          </p>
          {close}
        </header>
        <ul className="cx-facts">
          {facts.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {onGround && altaz && (
          <dl className="cx-table">
            <Row k="Centre alt / az">
              {signedDeg(altaz.alt)} · {altaz.az.toFixed(1)}°
            </Row>
          </dl>
        )}
        <div className="cx-actions">
          <button type="button" className="cx-btn" onClick={() => sky?.select(sel, true)}>
            Show it
          </button>
          {onGround && altaz && altaz.alt < 10 && (
            <button type="button" className="cx-btn" onClick={() => sky?.waitForSelection()}>
              Wait until it is up
            </button>
          )}
        </div>
      </article>
    );
  }

  if (sel.kind === "body") {
    const bodies = solarSystem(snap.ms, zenithFrom(j2000ToHorizon(snap.ms, snap.place)));
    const b = bodies.find((x) => x.id === sel.id)!;
    const [ra, dec] = bodyRadec(b);
    const accuracy =
      b.id === "sun"
        ? "about 0.01°"
        : b.id === "moon"
          ? "about 0.01°–0.02°"
          : b.id === "saturn" || b.id === "jupiter"
            ? "a few arcminutes"
            : "about 1′";
    return (
      <article className="cx-card" aria-label={`Catalogue entry: ${b.name}`}>
        <header>
          <p className="cx-kicker">
            <span>{b.id === "sun" ? "Star" : b.id === "moon" ? "Moon" : "Planet"}</span>
            <span>Solar System</span>
          </p>
          <h2>{b.name}</h2>
          <p className="cx-sub">Position from a compact analytic theory, good to {accuracy}</p>
          {close}
        </header>
        <dl className="cx-table">
          <Row k="V mag">{b.mag.toFixed(1)}</Row>
          <Row k="Distance">{b.km > 3e6 ? `${(b.km / AU_KM).toFixed(3)} au` : `${Math.round(b.km).toLocaleString("en-US")} km`}</Row>
          {b.id !== "sun" && <Row k="Lit">{Math.round(b.phase * 100)}%</Row>}
          <Row k="RA / Dec J2000">
            {formatHours(ra)} {formatDegrees(dec)}
          </Row>
          {altaz && (
            <Row k="Alt / Az">
              {signedDeg(altaz.alt)} · {altaz.az.toFixed(1)}°
            </Row>
          )}
        </dl>
      </article>
    );
  }

  const i = sel.index;
  const proper = cat.proper.get(i);
  const con = cat.constellations[cat.con[i]];
  const bv = cat.bv[i];
  const plx = cat.plx[i];
  const err = cat.plxErr[i];
  const [near, far] = distanceRangePc(plx, err);
  const uncertain = !(plx > 0) || err / plx > UNCERTAIN_FRACTION;
  const swatch = linearToHex(bvToColour(bv, 0.9));
  const flam = cat.flamsteed.get(i);
  return (
    <article className="cx-card" aria-label={`Catalogue entry: ${proper ?? designation(cat, i)}`}>
      <header>
        <p className="cx-kicker">
          <span>Star</span>
          <span>HIP {cat.hip[i]}</span>
        </p>
        <h2>{proper ?? designation(cat, i)}</h2>
        <p className="cx-sub">
          {[proper ? designation(cat, i) : null, cat.bayer.has(i) && flam ? `${flam} ${con.abbr}` : null, con.latin]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {close}
      </header>
      <dl className="cx-table">
        <Row k="V mag">{cat.mag[i].toFixed(2)}</Row>
        <Row k="B−V">
          {Number.isFinite(bv) ? (
            <>
              <span className="cx-swatch" style={{ background: swatch }} aria-hidden="true" />
              {bv.toFixed(2)} · ~{Math.round(bvToTemperature(bv) / 100) * 100} K
            </>
          ) : (
            "—"
          )}
        </Row>
        <Row k="Spectrum">{cat.spectral[i] || "—"}</Row>
        <Row k="Parallax">{plx > 0 ? `${plx.toFixed(2)} ± ${Number.isFinite(err) ? err.toFixed(2) : "?"} mas` : "none"}</Row>
        <Row k="Distance">
          {plx > 0 ? (
            <>
              {ly(1000 / plx)}
              <span className="cx-dim">
                {" "}
                ({ly(near).replace(" ly", "")}–{Number.isFinite(far) ? ly(far) : "∞"})
              </span>
            </>
          ) : (
            "unknown"
          )}
        </Row>
        <Row k="RA / Dec J2000">
          {formatHours(cat.ra[i])} {formatDegrees(cat.dec[i])}
        </Row>
        {onGround && altaz && (
          <Row k="Alt / Az">
            {signedDeg(altaz.alt)} · {altaz.az.toFixed(1)}°
          </Row>
        )}
        {!onGround && snap.selectionDistancePc !== null && <Row k="From here">{ly(snap.selectionDistancePc)} · {pc(snap.selectionDistancePc)}</Row>}
      </dl>
      {uncertain && (
        <p className="cx-note">
          {plx > 0
            ? "The parallax is uncertain by more than 20%: the distance could lie anywhere in the range, and the 3D view places it at the inverted parallax."
            : "No parallax: the 3D view places it 2,500 pc out, along its direction."}
        </p>
      )}
      <div className="cx-actions">
        {onGround ? (
          <>
            <button type="button" className="cx-btn" onClick={() => sky?.select(sel, true)}>
              Centre it
            </button>
            {altaz && altaz.alt < 10 && (
              <button type="button" className="cx-btn" onClick={() => sky?.waitForSelection()}>
                Wait until it is up
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" className="cx-btn primary" disabled={snap.mode !== "flight"} onClick={() => sky?.travelTo(i)}>
              Go there and look back
            </button>
            <button type="button" className="cx-btn" disabled={snap.mode !== "flight"} onClick={() => sky?.select(sel, true)}>
              Face it
            </button>
          </>
        )}
      </div>
    </article>
  );
}

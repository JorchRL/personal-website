"use client";

// The tour (one constellation at a time, with the facts the catalogue gives)
// and the quiz (find a constellation on the sky).

import type { Catalogue } from "../sky/catalogue";
import type { Sky, Snapshot } from "../view/engine";
import { localDateTime } from "./format";

type Props = { cat: Catalogue; snap: Snapshot; sky: Sky | null };

export function TourCard({ cat, snap, sky }: Props) {
  const tour = snap.tour;
  if (!tour) return null;
  const stop = tour.stops[tour.index];
  const c = cat.constellations[stop.index];
  const when = localDateTime(stop.time, snap.place.zone);
  return (
    <section className="cx-card cx-guide" aria-label="Tour" aria-live="polite">
      <header>
        <p className="cx-kicker">
          <span>
            Tour · {tour.index + 1} of {tour.stops.length}
          </span>
          <span>{c.abbr}</span>
        </p>
        <h2>{c.latin}</h2>
        <p className="cx-sub">
          {c.english} · seen {when.long} from {snap.place.name}
        </p>
        <button type="button" className="cx-x" aria-label="End the tour" onClick={() => sky?.endTour()}>
          ×
        </button>
      </header>
      <ul className="cx-facts">
        {stop.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <div className="cx-actions">
        <button type="button" className="cx-btn" disabled={tour.index === 0} onClick={() => sky?.tourGo(tour.index - 1)}>
          ← Previous
        </button>
        <button
          type="button"
          className="cx-btn primary"
          onClick={() => (tour.index + 1 < tour.stops.length ? sky?.tourGo(tour.index + 1) : sky?.endTour())}
        >
          {tour.index + 1 < tour.stops.length ? "Next →" : "End the tour"}
        </button>
      </div>
    </section>
  );
}

export function QuizCard({ cat, snap, sky }: Props) {
  const quiz = snap.quiz;
  if (!quiz || quiz.answer < 0) return null;
  const c = cat.constellations[quiz.answer];
  const r = quiz.result;
  return (
    <section className="cx-card cx-guide" aria-label="Quiz" aria-live="polite">
      <header>
        <p className="cx-kicker">
          <span>Quiz · {quiz.asked}</span>
          <span>
            {quiz.right} right of {quiz.asked - (r ? 0 : 1)}
          </span>
        </p>
        <h2>Find {c.latin}</h2>
        <p className="cx-sub">
          {c.english}. Point at it on the sky: anywhere inside its boundary counts.
        </p>
        <button type="button" className="cx-x" aria-label="End the quiz" onClick={() => sky?.endQuiz()}>
          ×
        </button>
      </header>
      {r && (
        <p className={`cx-result ${r.correct ? "ok" : "no"}`}>
          {r.correct ? "Right: that is " + c.latin + "." : `That is ${r.picked >= 0 ? cat.constellations[r.picked].latin : "no constellation"}. ${c.latin} is shown now.`}
        </p>
      )}
      <div className="cx-actions">
        <button type="button" className="cx-btn primary" disabled={!r} onClick={() => sky?.quizNext()}>
          Next
        </button>
        <button type="button" className="cx-btn" onClick={() => sky?.endQuiz()}>
          End
        </button>
      </div>
    </section>
  );
}

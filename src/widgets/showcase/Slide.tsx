// One item of the showcase: its row in the list (the number and kind, the
// name, the facts line, a line or two of its own description) and its figure
// with its links under it (a picture in a ruled frame; a work without one,
// its empty frame crossed corner to corner with what to record; Now, its
// dated lines; the art, a strip of paintings, each linked to its page). Every
// figure has the same frame, so the list keeps its height from one to the next.

import Image from "next/image";
import Link from "next/link";
import { Markdown } from "@/content/Markdown";
import { TodoText } from "@/content/TodoText";
import type { Slide as SlideData } from "./items";

export function Item({ slide, no, row, current }: { slide: SlideData; no: string; row: number; current: boolean }) {
  return (
    <li className="sc-item" id={slide.id} data-kind={slide.kind} data-current={current ? "" : undefined}>
      <a className="sc-row" href={`#${slide.id}`} style={{ gridRow: row }} aria-current={current ? "true" : "false"}>
        {/* Older addresses that open this item land on its row. */}
        {slide.aliases.map((alias) => (
          <span key={alias} id={alias} className="alias" aria-hidden="true" />
        ))}
        <span className="sc-no mono">
          <b>{no}</b> {slide.label}
        </span>
        <h3 className="sc-title" id={`h-${slide.id}`}>
          <TodoText text={slide.title} />
        </h3>
        {slide.facts.length > 0 && (
          <span className="sc-facts mono">
            {slide.facts.map((fact, i) => (
              <span key={i}>
                {i > 0 && " · "}
                <TodoText text={fact} />
              </span>
            ))}
          </span>
        )}
        {slide.note && <span className="sc-note">{slide.note}</span>}
        {slide.text && (
          <span className="sc-lead">
            <TodoText text={slide.text} />
          </span>
        )}
      </a>
      <div className="sc-fig">
        <Figure slide={slide} />
        {slide.links.length > 0 && (
          <p className="sc-links">
            {slide.links.map((link) =>
              link.newTab ? (
                <a key={link.href} className="more" href={link.href} target="_blank" rel="noopener">
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                <Link key={link.href} className="more" href={link.href}>
                  {link.label}
                  <span className="sr-only"> {slide.title}</span>
                </Link>
              ),
            )}
          </p>
        )}
      </div>
    </li>
  );
}

function Figure({ slide }: { slide: SlideData }) {
  const { figure } = slide;
  if (figure.type === "image") {
    return (
      <figure className="slide-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={figure.src}
          alt={figure.alt}
          width={figure.width}
          height={figure.height}
          loading="lazy"
          decoding="async"
        />
      </figure>
    );
  }
  if (figure.type === "missing") {
    return (
      <figure className="slide-frame empty">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false" aria-hidden="true">
          <line x1="0" y1="0" x2="100" y2="100" />
          <line x1="100" y1="0" x2="0" y2="100" />
        </svg>
        <figcaption className="slide-todo mono">
          <span className="mark">No recording yet</span>
          <TodoText text={figure.todo} />
        </figcaption>
      </figure>
    );
  }
  if (figure.type === "paintings") {
    return (
      <figure className="slide-frame paintings">
        <ol>
          {figure.paintings.map((p) => (
            <li key={p.href} style={{ "--ratio": (p.width / p.height).toFixed(4) } as React.CSSProperties}>
              <Link href={p.href}>
                <Image src={p.src} alt={p.alt} width={p.width} height={p.height} sizes="(max-width: 767px) 40vw, 18vw" loading="lazy" />
                <span className="mono">{p.no}</span>
              </Link>
            </li>
          ))}
        </ol>
      </figure>
    );
  }
  return (
    <div className="slide-frame now">
      <div className="slide-now">
        <Markdown source={figure.body} />
      </div>
    </div>
  );
}

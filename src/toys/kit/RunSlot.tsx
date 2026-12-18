"use client";

// A toy's slot on its page: shows the static face (its still, all a visitor
// without JavaScript sees) with a Run button over the still. The live part's
// code is fetched only when the visitor asks for it: on hover or focus of the
// button (a prefetch), and it starts on the click. If loading fails, or the
// live part throws while mounting or later (no WebGL, a lost context), the
// face stays or comes back.
//
// With `auto` the live part starts by itself once a good part of the slot is on
// screen, except for a visitor who asked for reduced motion or to save data:
// they get the button. It never takes the focus then.
//
// The button sits in a zero-height anchor at the top of the slot and is moved
// over the face's largest picture with a transform once the page has run, so
// it never moves anything else on the page. It is hidden until then, and
// without JavaScript (plate.css).

import {
  Component,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LivePart = { default: ComponentType<any> };

type Props = {
  /** The toy's name, for the button's accessible name ("Run Ripple tank"). */
  label: string;
  load: () => Promise<LivePart>;
  face: ReactNode;
  /** The props for the live part. */
  props?: Record<string, unknown>;
  /** Start without a click, when it comes into view. */
  auto?: boolean;
  /** Shown instead of the face if the live part fails: the face, saying why. */
  failed?: ReactNode;
};

type State = "idle" | "loading" | "live" | "failed";

export function RunSlot({ label, load, face, props, auto = false, failed = face }: Props) {
  const slot = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef<Promise<LivePart> | null>(null);
  const [state, setState] = useState<State>("idle");
  const [Part, setPart] = useState<LivePart["default"] | null>(null);
  const [placed, setPlaced] = useState(false);

  const fetchPart = useCallback(() => {
    pending.current ??= load();
    return pending.current;
  }, [load]);

  // Over the centre of the face's largest picture (or the slot's), by a transform only.
  useLayoutEffect(() => {
    if (state === "live") return;
    const box = slot.current;
    const at = anchor.current;
    const b = button.current;
    if (!box || !at || !b) return;
    const place = () => {
      const pictures = [...box.querySelectorAll("img")].map((img) => img.getBoundingClientRect());
      const target =
        pictures.filter((r) => r.width > 0 && r.height > 0).sort((p, q) => q.width * q.height - p.width * p.height)[0] ??
        box.getBoundingClientRect();
      const origin = at.getBoundingClientRect();
      const x = target.left + target.width / 2 - origin.left - b.offsetWidth / 2;
      const y = target.top + Math.min(target.height / 2, 260) - origin.top - b.offsetHeight / 2;
      b.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(0, y))}px)`;
      setPlaced(true);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    box.querySelectorAll("img").forEach((img) => img.addEventListener("load", place));
    return () => {
      observer.disconnect();
      box.querySelectorAll("img").forEach((img) => img.removeEventListener("load", place));
    };
  }, [state]);

  const clicked = useRef(false);
  useEffect(() => {
    if (state === "live" && clicked.current) slot.current?.focus({ preventScroll: true });
  }, [state]);

  const run = useCallback(() => {
    setState("loading");
    fetchPart().then(
      (part) => {
        setPart(() => part.default);
        setState("live");
      },
      () => setState("failed"),
    );
  }, [fetchPart]);

  useEffect(() => {
    const box = slot.current;
    if (!auto || state !== "idle" || !box) return;
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) run();
      },
      { threshold: 0.15 },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [auto, state, run]);

  return (
    <div ref={slot} className="live-slot run-slot" data-live={Part ? "live" : "face"} tabIndex={-1}>
      {state !== "live" && (
        <div ref={anchor} className="run-anchor">
          <button
            ref={button}
            type="button"
            className="btn btn-primary run-btn"
            data-placed={placed ? "" : undefined}
            aria-label={state === "failed" ? `${label} could not start` : `Run ${label}`}
            disabled={state !== "idle"}
            onPointerEnter={() => void fetchPart().catch(() => {})}
            onFocus={() => void fetchPart().catch(() => {})}
            onClick={() => {
              clicked.current = true;
              run();
            }}
          >
            {state === "idle" && (
              <>
                <span aria-hidden="true">▶</span> Run
              </>
            )}
            {state === "loading" && "Loading…"}
            {state === "failed" && "Could not start"}
          </button>
        </div>
      )}
      {Part ? (
        <FaceOnError face={failed}>
          <Part {...props} />
        </FaceOnError>
      ) : (
        face
      )}
    </div>
  );
}

class FaceOnError extends Component<{ face: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.face : this.props.children;
  }
}

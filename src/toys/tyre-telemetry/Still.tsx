// The toy's first frame (fourteen seconds of the auto-driver, the same every
// time), captured from the live part at the frame's three shapes: wide from
// 901 px, squarer from 561 px, a tall stack on a phone. The face shows it, and
// the live part shows it until its own first frame is drawn, so nothing jumps.
//
// The picture sits in the flow of the frame (an inline style over the kit's
// `.frame .still`), so its own width and height give the frame its shape at
// each width with JavaScript off; the live part's stylesheet gives the frame
// the same three aspect ratios (tyre-telemetry.css).
//
// A plain <picture>, not next/image: the files are already the sizes they
// show at, and next/image would add client JavaScript.

export const STILL_ALT =
  "A still of the tyre telemetry toy: the circuit in plan with the car in a bend and tyre marks, beside four friction circles, the tyres' lateral force curves, a g-g diagram and ten seconds of traces.";

export function Still({ alt = STILL_ALT }: { alt?: string }) {
  return (
    <picture>
      <source media="(max-width: 560px)" srcSet="/toys/tyre-telemetry-tall.webp" width={716} height={1647} />
      <source media="(max-width: 900px)" srcSet="/toys/tyre-telemetry-mid.webp" width={1480} height={1717} />
      <img
        className="still"
        src="/toys/tyre-telemetry-wide.webp"
        srcSet="/toys/tyre-telemetry-wide.webp 1360w, /toys/tyre-telemetry-wide@2x.webp 2720w"
        sizes="(max-width: 1440px) calc(100vw - 80px), 1360px"
        width={1360}
        height={780}
        alt={alt}
        loading="lazy"
        decoding="async"
        style={{ position: "static", display: "block", width: "100%", height: "auto" }}
      />
    </picture>
  );
}

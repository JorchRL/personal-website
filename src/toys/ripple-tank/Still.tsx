// The ripple tank's first frame (the phased array once the first wave has
// crossed the plate, halftone print), captured from the live part by
// the agents' capture script (not in this repository): the plate's face, and what the live part
// shows until its own first frame is ready, so nothing jumps. Two captures for
// the frame's two shapes: 12:5 from 701 px, nearly square on a phone. Palette PNGs: a halftone screen does not
// survive lossy compression, and two-ink PNG is smaller than WebP here.
//
// A plain <picture>, not next/image: the files are already the sizes they
// show at, and next/image would add client JavaScript to the home page.

export const STILL_ALT =
  "A still of the ripple tank: waves from a row of emitters at the left, printed as a black halftone, bending into a beam that crosses the plate.";

export function Still({ alt = STILL_ALT }: { alt?: string }) {
  return (
    <picture>
      <source media="(max-width: 700px)" srcSet="/toys/ripple-tank-tall.png" width={716} height={746} />
      <img
        className="still"
        src="/toys/ripple-tank-wide.png"
        srcSet="/toys/ripple-tank-wide.png 1360w, /toys/ripple-tank-wide@2x.png 2720w"
        sizes="(max-width: 1440px) calc(100vw - 80px), 1360px"
        width={1360}
        height={564}
        alt={alt}
        loading="lazy"
        decoding="async"
      />
    </picture>
  );
}

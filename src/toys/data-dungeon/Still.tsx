// The view's first frame, captured from the live part's own canvas by
// capture-still.mjs at its internal resolution (320 pixels across), and shown
// scaled up pixel for pixel: the face, and what the live part shows until its
// first frame is drawn. Two shapes: 16:10, and 4:3 on a phone.

export const STILL_ALT =
  "A still of the dungeon in first person, in chunky pixels: stone block walls, an oak door with iron bands straight ahead, a flagstone floor and an urn to the right.";

export function Still({ alt = STILL_ALT }: { alt?: string }) {
  return (
    <picture>
      <source media="(max-width: 700px)" srcSet="/toys/data-dungeon-tall.png" width={320} height={240} />
      <img
        className="still dd-still"
        src="/toys/data-dungeon-wide.png"
        width={320}
        height={200}
        alt={alt}
        decoding="async"
        style={{ imageRendering: "pixelated", objectFit: "fill" }}
      />
    </picture>
  );
}

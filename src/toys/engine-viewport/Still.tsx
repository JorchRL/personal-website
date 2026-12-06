// The default scene's first frame, captured from the canvas in two shapes
// (public/toys/engine-viewport*.webp): 3.1:1 for wide viewports, which keep
// the camera's vertical field of view, so cropping the sides of the still
// (object-fit: cover) gives what the live part draws; and 4:5 for a phone's
// viewport, which keeps the horizontal field (core/camera.ts, effectiveFov),
// so cropping top and bottom does. It is in the page's first screen, so it
// loads eagerly.

export const STILL_ALT =
  "A small scene editor's viewport: a gold sphere cut open around a glowing orange core, ringed by a chrome orbit, with a white stone cairn, a twisted teal column and an orange die on a dark plinth, in low warm light.";

/** Where the viewport is 4:5 (engine-viewport.css and face.css, under 700 px). */
export const TALL_QUERY = "(max-width: 699px)";

export function Still() {
  return (
    <picture>
      <source media={TALL_QUERY} srcSet="/toys/engine-viewport-tall.webp" width={800} height={1000} />
      <img className="ev-still" src="/toys/engine-viewport.webp" width={2000} height={640} alt={STILL_ALT} decoding="async" />
    </picture>
  );
}

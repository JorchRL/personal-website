# How to add a painting

A painting is one file, `content/art/<slug>.md`, its picture `public/art/<slug>.jpg`, and
the close-up viewer's files in `public/art/<slug>/`. /art shows the paintings newest first
(by `year`), numbered on Art's sheet: 4.1, 4.2… while Art is Sheet 04 (3.1… while /toys
is hidden: no toy released). Each gets its own page, link preview, markdown twin, sitemap and llms.txt
entry, and VisualArtwork JSON-LD, all from that one file.

A placeholder painting (a dummy picture, not his) carries `placeholder: "TODO(jorge): …"`,
so a production build fails while one is left (test/art.test.ts states the rule). The
first four were replaced by his scans on 2026-11-23. A portrait scan gets its sizes by
its longer side: `--lamp-sizes` (and `--layer-sizes`) as the widths that make the long
side 3072 and 2048 (the viewer picks a size by its longer side, `pick` in
`src/art/viewer/maps.ts`). When the cut by depth alone runs through the subject
(`cuts.png`), give it `--layers 1` (the Lamp alone) until it has a recipe.

1. Scan the painting: 600 dpi, PNG, the whole sheet, no auto-crop or auto-colour. The
   slug is the title in lower case with hyphens: `harbour-at-dusk`.
2. Run `pnpm art:prepare <scan.png> --slug harbour-at-dusk`. It runs on this machine
   only (the scan is never uploaded; the first run downloads the depth model's weights,
   about 100 MB, into `scripts/art-prepare/.model-cache/`, and installs the tool's own
   packages). It writes the picture, `public/art/harbour-at-dusk.jpg`, and the viewer's
   files, `public/art/harbour-at-dusk/`: the scan for the Lamp (`lamp/`, at 3072 and
   2048 px; the viewer estimates the paper's relief from it) and the Layers (`layers/`:
   the cut-out cards, the bare paper, the painting with its paper filled in, at 3072 and
   1536 px, and the depth, `height.webp`). It prints their size (about 9 MB on disk; a
   visitor loads one effect at one size, 2 to 3 MB).
3. Look at `.art-work/harbour-at-dusk/cuts.png`: one colour a layer, white for the bare
   paper. Without a recipe the layers are cut by depth alone; if a cut runs through
   something that should move as one piece, move the cuts and run it again (it reuses
   the depth, so it is quick): `--cuts 0.3,0.6,0.85` (depths from 0 at the back to 1 at
   the front; the ones used are in `.art-work/<slug>/cuts.json`). `--layers 3` makes
   fewer cards; `--layers 1` gives the Lamp alone.
4. Better layers come from a recipe, `scripts/art-prepare/recipes/<slug>.json`, used
   whenever it exists (Majora's Mask has one): rough regions drawn by hand (polygons in
   pixels of the scan at 1536 px wide), rules that give a pixel its layer when it is in
   a region and deeper than a threshold, and each layer's depth in the box, speck
   radius, outline and backlit rim (see `labelsFromRecipe` in `layers.mjs`). Run the
   tool again after editing it.
5. Create `content/art/harbour-at-dusk.md` (or rename a placeholder's file, then delete
   its `public/art/<old-slug>.placeholder.jpg` and `public/art/<old-slug>/`). In the
   frontmatter, set:
   - `title`, `year`;
   - `image: /art/harbour-at-dusk.jpg` and `alt` (what the picture shows, for someone
     who cannot see it);
   - `paper` (`baohong` or `arches`) and `available` (`true` shows "Interested in this
     painting? Email me", the subject "Painting: <title> (<year>)"; nothing is for sale
     for now, so every painting says `false`);
   - optional: `paints` (keys from `content/materials.ts`; the page lists their
     pigments), `medium` (when the paints do not say it all, e.g. "Watercolour and
     ink"), `size` (`{ width: 30, height: 23 }` in cm; leave it out for the usual
     sheet), `fanArt: true` (someone else's character: marked "Fan art", never offered
     or printed; it also needs `subject` and `owner`, for the label "Fan art of <subject>.
     Characters © <owner>. Not for sale."), `prints: https://…` (a "Get a print" link, shown only when set), `making` (one line on how it was made, in the facts block, the twin and llms.txt only when set).
6. Delete the `placeholder:` line if it was a placeholder. Under the frontmatter, write a
   short note in your own words, or nothing.
7. Run `pnpm check`. It fails on a missing field, a paint or paper not in
   `content/materials.ts`, fan art without its subject or owner, a missing
   picture or map, or a file in `public/art/` that no painting uses.

A missing fact can wait as a TODO: `year` and `paper` each take a quoted
`"TODO(jorge): …"` (Majora's Mask has them until he fills them in).

A new paint or paper goes in `content/materials.ts` once, with its pigments' codes; /art's
line on what he paints with follows. Then give it its entry in `content/pigments.ts`
(the same pigment codes, each described under `pigments`, the maker's ratings, one
sentence on how it behaves, a source for every fact): `pnpm check` fails until it has one.
`pigmentsCheck` in `content/materials.ts` is the TODO that marks the codes as
unconfirmed; set it to `""` once they match the tube labels, and delete each paint's
`check` in `content/pigments.ts` once its question is answered. The showcase's art
slide shows the newest three; to choose, write `{ kind: "art", slugs: ["…", "…", "…"] }`
(three or four) in `content/showcase.ts`.

## Paints: the swatches

/art opens with a colour chart (`src/art/pigments/`): one swatch per paint, in
`content/materials.ts`'s order. Each is a `<details>`: the swatch, its
name and codes, and inside, its pigment's sheet (Colour Index name and number,
chemistry, formula, class, history, the maker's ratings as marks, how it behaves, a
TODO for what to check against the tube, numbered sources). So without JavaScript each
swatch opens in place (a `<noscript>` style lays the chart out as a list). With it,
`PigmentChart.tsx` keeps one sheet open at a time, in a drawer under the chart: out of
flow, over the page below, as wide as the chart, never over the swatches. It slides
down out of the chart's bottom rule (200 ms, ease-out; it just appears with reduced
motion) when a sheet opens from closed; switching swatches swaps its content in place
while an accent tab on its top rule glides to the new swatch (shown only when that
swatch is in the chart's last row; the sheet's head names it by number in accent ink).
A sheet taller than the screen scrolls inside the drawer, its head kept at the top. A
mouse resting on a swatch opens it (after 140 ms) and leaving the chart closes it unless
a click pinned it; Escape, Close or a click outside closes it. It changes no text.
So nothing on the page moves: closing a sheet (or switching to a shorter one) while
the screen shows the part of the page the drawer added would make the browser pull
the page up to its new end, so the page's height is held at the screen's bottom until
the reader scrolls back up. `node scripts/pigment-drawer.mjs <url> [--shots <dir>]`
checks it at 1440 and 390 px (the swatches row and the title block stay put to 1 px,
the page never scrolls by itself, layout shift 0); `pnpm verify` step 8 runs it.

The swatches are drawn in SVG (`Swatch.tsx`): masstone at the top thinning to a wash,
over an ink stripe that a transparent paint leaves black and an opaque one veils;
specks for a granulating paint; a sheet's large swatch is a copy of its chip (an SVG
`<use>`), so each is written into the page once. Their colours (`look`) are approximate. To show his
own swatch instead, scan it, save it as `public/art/swatches/<paint-key>.jpg` (PNG or
WebP also work; about 600 × 750 px, the swatch's 4:5 shape), and set
`swatchImage: "/art/swatches/<paint-key>.jpg"` on the paint in `content/pigments.ts`. The page then says the swatch is scanned.
His own words on a paint go in `artistNote` there; its sheet shows them under "From my painting:" only when set.

## The close-up viewer

- The painting page shows the painting as a picture. Above it, under the head's rule,
  is the close-up's toolbar (`src/art/viewer/Inspect.tsx`): on the left the mode,
  "None · Lamp · Layers" (None, the plain picture, to start); on the right the mode's
  controls, or for None a line on what the others do. Only when a mode other than
  None is chosen do the viewer's code (`Stage.tsx`, through `import()`) and its files
  load, so the page's first load and Lighthouse are untouched (`test/viewer.test.ts`,
  and `pnpm verify` step 8 on the built page). Without JavaScript the toolbar is hidden.
- The toolbar has one fixed height in every mode, laid out by its own width
  (container queries in `art.css`): wide, the mode in 3 columns and its controls in
  the other 9, two rows (the controls; a line of keys and notes); medium, the mode
  above its controls; narrow (a phone), the mode above a "Controls" button that opens
  the controls over the painting. So choosing a mode moves nothing on the page: the
  toolbar, the painting and the facts stay put, the well keeps its colour (the Lamp
  draws the well's colour around the sheet), and the layout-shift score is 0.
  `node scripts/viewer-shift.mjs <url> [route] [--sweep] [--shots <dir>]` measures it
  (at many widths with `--sweep`), on the GPU (`--use-angle=metal`); `pnpm verify`
  step 8 runs it at 1440 and 390 px.
- Both effects are ports of their prototypes, with the prototypes' shaders unchanged,
  except that around the sheet the Lamp draws the well's colour, not the prototype's dark table:
  - the Lamp (`lamp/`): the relief estimated on the GPU from the scan (`estimate.ts`:
    grain, a procedural cotton tooth, ink, gouache, cockling, Sobel normals) and the
    paper shading (`render.ts`: Oren–Nayar, sheen, GGX per surface, height-field
    shadows, ACES); soft or raking lamp, height, relief, four views, zoom to 8× (wheel,
    pinch; double-click fits), keys R, S, N.
  - the Layers (`diorama/`): the shadow box (cards at their depths, cast shadows, a
    moving light, depth of field, click to focus) or the ray-marched depth field;
    three views, depth and blur sliders, tilt on phones.
- The canvas covers the well; at rest the sheet lies exactly over the picture. A
  phone (coarse pointer) gets the smaller files. With reduced motion nothing drifts
  by itself. No WebGL 2 (with float targets, for the Lamp): a note, and the picture.

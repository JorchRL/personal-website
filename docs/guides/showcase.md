# The home page's showcase

`src/widgets/showcase/` (01 Showcase) shows `content/showcase.ts`: every item is a row
in one list, and the selected item's figure sits beside the list. Rows and figures are
all rendered on the server (`index.tsx`, `Slide.tsx`), so every text and link is in the
HTML. Jorge, 2026-12-20, asked for the same shape for every project: a diagram, then
"try it on a new tab" and "read the post" where they exist.

- A row (`Item` in `Slide.tsx`): the number and kind, the name, the facts line (role ·
  period), the first sentences of the item's own description (`items.ts` takes all of
  it from the item's content). The row is an in-page link to its item (`#work-<slug>`).
  The first item of a kind also answers the old home sections' addresses (`#work`,
  `#experience`, `#writing`).
- A figure: the work page's own picture in a ruled frame (an architecture diagram,
  1200 × 630), or its empty frame crossed with its `TODO(jorge)`. Under it, the links:
  the work's own `links` from its frontmatter (one under `/apps/` or to another site
  opens in a new tab), then its page, labelled "Read the post" for a work with an essay
  and "Read more" otherwise.
- Choosing: `Picker.tsx` (the only client code) marks the chosen item (`data-current`)
  on a click or from an address that names it, and writes the hash with `replaceState`
  (no history entries). Nothing slides or scrolls.
- Layout (`globals.css`, "the showcase's list"): from 768 px the rows are the left
  column and the figure the right one, sticky while the rows scroll by. Under 768 px
  the figure opens under its own row.
- Without JavaScript the first figure shows, and a row's link shows its own through
  `:target`.
- The `post`, `now` and `art` kinds still resolve in `items.ts` (the list can show them
  again with one line each in `content/showcase.ts`); none is in the list today.
- To check it in a browser: `pnpm verify` (step 6, and the per-item screenshots).

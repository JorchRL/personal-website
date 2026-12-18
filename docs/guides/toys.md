# Releasing a toy

The toys are released one at a time, each once it has been rebuilt from scratch in
Jorge's toys project (a private repository; its `CLAUDE.md`, "Releasing a toy on the
site") and its post is written. The rebuilt folder replaces the agent-built one. One list
decides: `released` in `src/toys/released.ts` (slugs). On production a toy not on it has
no page, and its files in `public/toys/` answer 404 (`hiddenToyFiles` in
`next.config.ts`), so name them after its slug. The list lives apart from the registry because the running head, the footer and the TODO gate (a plain
Node script) read it without loading any toy's code.

- On a Vercel production deploy (`VERCEL_ENV=production`) only released toys exist:
  an unreleased toy has no page (a 404: `generateStaticParams` builds only the toys
  `shownToys()` gives), no row on /toys, no line in the sitemap or llms.txt
  (`publicToys()`). With none released, /toys itself is a 404 and Toys leaves the
  running head and the footer: `toysShown()` in `src/ui/sections.ts` is false, so
  the head reads 01 Work, 02 Blog, 03 Art, 04 About, CV 05, Work with me 06 and the
  paintings are 3.1, 3.2… (`shownSheets()`, `sheetLabel()`, `plateNo`); with one
  released, Toys is 03, Art 04 and the paintings 4.1, 4.2…
- `pnpm dev`, a local build and a preview deploy show every toy; an unreleased one is
  marked "Not released" on its row and in its page's head, and its page is `noindex`.
- A toy's line in `src/toys/registry.ts` can say `devOnly: true` (the throwaway dot):
  never on production, released or not.
- The section's own words (`content/toys.ts`, the /toys intro) are TODO-gated only
  once a toy is released (`scripts/todo-report.mjs`).
- Its stills and data in `public/toys/` are still deployed, released or not: no page
  links them, but anyone who knows a file's address can fetch it.
- Tests: `test/toys-hidden.test.ts` (both states, and the release functions with
  explicit lists), `test/site.test.ts` (the sheet numbers), `test/toys.test.ts`.

To release a toy:

1. Before the first one: write the /toys intro in `content/toys.ts` (it is a TODO).
2. Add the toy's slug to `released` in `src/toys/released.ts`.
3. `pnpm check`, then `VERCEL_ENV=production STRICT_TODOS=1 pnpm build` to see the
   production build pass with the toy in it.
4. Commit and deploy.

## How a toy sits in the section

- A toy built with Claude Code says so in its own description (its page's lead and its
  row on /toys): "Built with Claude Code." The write-up of how it works is a post: give
  the toy's line `post: "<slug>"` and its page links to it (`src/toys/ToyPost.tsx`):
  once published, or as a draft where drafts are built.
- The toys built with Claude Code come from the `with-toys` branch, each brought over
  as it is into its own folder. What they share is in `src/toys/kit/` (the plate,
  `ToyPlate.tsx` and `plate.css`; `RunSlot.tsx`; the WebGL helpers; the frame meter).
- A toy's face is its still, in the HTML, and the page's largest picture. Its live
  part starts only when the visitor asks: the face wraps itself in `RunSlot`, which
  puts a Run button over the still (keyboard-reachable, hidden without JavaScript,
  moved into place by a transform, so nothing on the page shifts). Hovering or
  focusing the button fetches the live code; the click starts it. Reduced motion
  changes nothing here; each toy's own reduced-motion behaviour holds once it runs.
- With `auto` on its `RunSlot`, a toy starts by itself once it is on screen (Paint with
  waves: its first screen is its showcase). With reduced motion or data saving on, the
  visitor gets the Run button instead. Such a toy must do no work while off screen.
- The face uses only the plate's classes and inline styles (the frame's shape:
  `aspect`, `aspectNarrow`), so it reads right without JavaScript. A toy's own
  stylesheet is imported by its live part, so it loads with that part, on its own page
  only: every toy page shares one route, so a stylesheet a face imported would load on
  all of them and on /toys (a few faces have a small `face.css`, under 2 KB each).

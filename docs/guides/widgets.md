# How to add a widget

A widget is one block of the home document: a folder, `src/widgets/<slug>/`, plus one
entry in `src/widgets/registry.ts`.

1. Create `src/widgets/<slug>/index.tsx` exporting:
   - `manifest`: `slug` (the folder name), `title`, `description` (one sentence),
     `size`, `order` (unique; the document runs by it, ascending: 10 intro, 20
     showcase, 80 contact, so pick a number between to place a new one),
     and optionally `section: { id, mark? }` (a numbered section; `mark` replaces the
     number, as in "Fig. 1"). The document shows widgets in `order` at every width, a
     phone included, and nothing reorders them with CSS (a test fails on an `order:`
     in `globals.css`), so keyboard focus follows the screen.
   - `Face`: a server component, rendered at build time, taking `{ no }` (its section
     number). It is all a visitor without JavaScript sees, so every text and link the
     widget has goes here. A content widget reads `content/` through the loaders in
     `src/content/`.
2. Import it in `registry.ts` and add it to the `all` list.
3. Run `pnpm check`: it fails on a duplicate slug or order, or a folder missing from
   the registry.

Sizes, from 1100 px on the 12-column grid: `full` all 12, `wide` 7, `m` 5, `s` 4.
Under 1100 px every widget takes the full width.

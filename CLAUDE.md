# jrlgs.dev

Jorge Romero's personal site. Its job: get him contacted about remote software
engineering roles (ideally game development) and contract work. The home page is a
document of numbered sections (each a widget); work, art, blog and about are one
click away on any device. Under the first screen, 01 Showcase is a deck of slides, one at a
time under a tab bar: a few of his best things (`content/showcase.ts`), moved sideways
only when the visitor asks; 02 Contact follows.

## Rules

1. No invented facts about Jorge. Every claim about him comes from his own words:
   his posts, his résumé, his project repositories and their docs, or what he has
   told you. A missing fact is written as the literal text
   `TODO(jorge): <what is missing>` in the content file, never guessed (in frontmatter, quote it: `description: "TODO(jorge): …"`).
   Pages show it marked; `<title>`, Open Graph, RSS and llms.txt drop its sentence
   (`stripTodos`). The old site's filler ("50+ projects", "20+ happy
   clients", "Creative Developer", "Available for projects", stock images) never comes back.
2. All text and links are in the HTML with JavaScript off: that HTML is all a visitor
   without JavaScript, or an agent, sees. Interactive pieces add to a page; they never
   delay, cover or break its text.
3. Motion respects `prefers-reduced-motion`. One theme. No contact form, no backend
   services; every route is static.
4. Never change Jorge's words in imported posts (they are his words, rule 1); fix only
   how they render.
5. The bar for a release: on mobile, Lighthouse performance, accessibility and SEO at
   95 or more on the home page, a long post, /art and a painting (`pnpm verify`), and
   no TODO left (so no placeholder painting).
6. This repository is public. Private notes (plans, reviews, reports, remarks on what
   is weak or unconfirmed) stay out of it: `docs/superpowers/`, `docs/first-pass-report.md`
   and `TODO-REPORT.md` are git-ignored for that reason.

## Commands

```sh
pnpm dev      # local preview at http://localhost:3000
pnpm build    # production build (every route static)
pnpm check    # lint + tsc --noEmit + vitest; run before every commit
pnpm test     # vitest only
pnpm todos    # list every TODO(jorge) in content/ into TODO-REPORT.md (git-ignored)
STRICT_TODOS=1 pnpm build   # the production build, locally: fails while any TODO(jorge) is left
STRICT_DRAFTS=1 pnpm build  # fails while any post has draft: true (set it on Vercel to make a draft block a deploy)
pnpm verify   # with `pnpm start` running: no-JS, 360 px, wide-screen and Lighthouse checks;
              # screenshots into docs/screenshots/ (once: pnpm exec playwright install chromium)
pnpm art:prepare <scan.png> --slug <slug>   # a painting's picture and close-up files
              # (see docs/guides/paintings.md; local only, the scan is never uploaded)
pnpm cv:pdf   # typeset public/cv.pdf with LaTeX from the CV's content (needs Tectonic:
              # brew install tectonic); run it after every change to the CV's content
```

Node 22.18 or later (`.nvmrc`; `engines` in `package.json` gives Vercel 22.x): the TODO
gate imports `.ts` files directly. pnpm 10 (`packageManager`).

## What reaches production

A Vercel production deploy (`VERCEL_ENV=production`) is stricter than everything else:
`pnpm dev`, a local build and a preview deploy show all of it, marked, so it can be read
before release.

- The TODO gate runs first in `pnpm build`. On a production deploy or with
  `STRICT_TODOS=1`, it fails the build and lists every TODO left. A local build or a
  preview deploy passes and prints how many are left, so the preview shows them marked.
  A draft's TODOs count only where drafts are built.
- Drafts: `draft: true` in a post's frontmatter keeps it unlisted everywhere and
  unbuilt on production. A post holding the AI first-draft line is a draft whatever its
  frontmatter says. See docs/guides/posts.md.
- Toys: only the slugs in `released` (`src/toys/released.ts`) exist on production.
  With none released, /toys is a 404 and leaves the running head and the footer, and
  the sheets after it move up a number. Each is released once Jorge has worked
  through its by-hand brief. See docs/guides/toys.md.

## Map

```
content/        Everything Jorge writes. The only place facts live; the core facts
                once, in site.ts (test/core-facts.test.ts fails on a copy elsewhere).
src/app/        Routes (Next.js App Router); globals.css holds the look.
src/ui/         Shared pieces: running head, title block, section heads, prose, closing.
src/content/    Loaders: the only code that reads content/.
src/seo/        Machine-readable forms: metadata, JSON-LD, RSS, llms.txt, markdown
                twins, Open Graph images.
src/widgets/    The home document: one folder per widget, the registry, the showcase deck.
src/art/        The art section's live parts: close-up viewer, enquiry, swatches.
src/toys/       The toys: registry, released list, shared kit, one folder per toy.
scripts/        check, todos, verify, art:prepare, cv:pdf and their helpers.
test/           vitest.
public/         Pictures and files; public/cv.pdf is generated by pnpm cv:pdf, never
                edited by hand.
docs/guides/    How-to guides (below). docs/screenshots/: written by pnpm verify.
```

## Guides

Open the one that matches the task before starting it.

- `docs/guides/map.md`: the repository file by file, to find where something lives.
- `docs/guides/posts.md`: adding or editing a post, drafts, `.md` or `.mdx`, MDX
  components, a post's own interactive piece. Also: editing text in place, and the
  notes Jorge leaves on the pages for you (`.notes/notes.json`).
- `docs/guides/work-pages.md`: adding or editing a work page.
- `docs/guides/paintings.md`: adding a painting (`pnpm art:prepare`), paints and
  papers, /art's swatches, the close-up viewer.
- `docs/guides/cv.md`: anything on /cv or `public/cv.pdf`, or a change to a work page's
  frontmatter, `site.ts` or `hire.ts` (they feed the CV).
- `docs/guides/widgets.md`: adding or changing a block of the home document.
- `docs/guides/showcase.md`: the home page's showcase deck: its slides, tabs, swipes,
  height and checks.
- `docs/guides/toys.md`: releasing a toy, and how a toy sits in /toys.
- `docs/guides/look.md`: colours, fonts, the grid, the shared classes, motion.
- `docs/guides/measurement.md`: the contact events sent to Vercel Analytics.

# Map

The repository, folder by folder. CLAUDE.md has the short version.

```
content/            Everything Jorge writes. The only place facts live.
  site.ts           The core facts, each written once: name, URL, the role line
                    (`role`), the proof line, what he
                    is open to, the availability line, what he is looking for,
                    city, location, time zone, the intro (meta description, built
                    from the others), email, social links. Every
                    page, the CV and PDF, JSON-LD and the machine forms read them from
                    here; test/core-facts.test.ts fails on a copy elsewhere. In
                    about.md, write one as {{site.lookingFor}} (src/content/pages.ts).
  home.ts           The contact notes, on the home page and /about.
  showcase.ts       The home page's showcase: its slides in order, each naming a work
                    page, a post, the Now list or the art (a few paintings), with an
                    optional tab name and one-line note. A name that names nothing
                    fails the build.
  cv.ts             The CV (/cv and public/cv.pdf): job titles, companies, outcome
                    lines, the summary (the CV's own), projects, skills.
  hire.ts           How to hire him: contract route, time zone, overlap, English (the
                    one place his languages are asked). Shown on /about
                    and the CV.
  about.ts          /about's sections: roles he would fit in a team (each a title, one
                    clause of proof and a link to the work page's section that tells
                    it), the
                    skills table (skill · used for · last used · depth; a cell can
                    come from a work page: { stackOf } or { endOf }, src/content/skills.ts).
  blog/<slug>.md    Posts, or blog/<slug>.mdx for one that embeds components (images
                    in public/blog/<slug>/).
  work/<slug>.md    Work pages: whiz-study, twinteraction, the-lone-wander, plain-engine,
                    lumen. Each opens with a diagram of its architecture (public/work/<slug>/).
  art/<slug>.md     Paintings (see paintings.md); their pictures and the
                    close-up viewer's files in public/art/.
  materials.ts      What he paints with, written once: papers, his usual sheet,
                    paints and their pigments' codes. A painting names its paper and
                    paints by key.
  pigments.ts       What each paint is made of, for /art's swatches: per pigment (by
                    Colour Index code) its chemistry, formula, class and history; per
                    paint the maker's ratings, how it behaves, its swatch colours and
                    an optional scanned swatch. Every fact names its
                    sources (`sources`, linked on the page).
  gallery.ts        The art section's words: /art's intro, the showcase slide's name and line.
  toys.ts           The toys section's words: the /toys intro, and its line while
                    no toy is up (see toys.md).
  about.md, now.md  The about page's opening text, and the showcase's Now slide (one
                    dated line per project, linked to its work page's next steps;
                    shown only while content/showcase.ts lists { kind: "now" }).
src/app/            Routes (Next.js App Router). layout.tsx holds the running head,
                    the title block, fonts, site-wide JSON-LD and analytics;
                    globals.css holds the look. A markdown post is rendered by
                    blog/[slug]; an .mdx post by mdx/blog/[slug], served at
                    /blog/<slug> by a rewrite in next.config.ts, so its components'
                    code and styles (src/content/mdx.css) never load on a markdown post.
src/ui/             Shared pieces: Header (the running head) and NavLinks, Footer (the
                    title block), PageHead (an inner page's head), SectionHead (a
                    numbered section's head), Prose (long-form text), Cover (a post's
                    cover image), Closing (the end of a post or a work page: the role
                    line, availability, Email me, CV), PostArticle (a post's page
                    around its body, for both kinds), Profiles, JsonLd, TrackContacts and
                    contactEvents.ts (the contact events sent to Vercel Analytics).
src/content/        Loaders: the only code that reads content/ (posts.ts, work.ts,
                    art.ts, schema.ts, pages.ts, skills.ts, cv.ts), image-size.ts (a
                    picture's size from its file's header), todos.ts, slug.ts (heading
                    ids: a work page's h2–h6 get ids from their text, so other pages
                    link to a section; a test checks every such link), Markdown.tsx (markdown → HTML),
                    Mdx.tsx (an .mdx post → HTML, at build time), mdx-components.tsx
                    (the only components a post can use), LiveSlot.tsx (mounts a
                    post's own interactive piece when it scrolls into view),
                    mdx-plain.ts (an .mdx body
                    parsed, and written back as plain markdown for its twin),
                    blog-components/<slug>/ (a post's own interactive pieces, and
                    plain.ts: their text for the twin), drafts.ts (which drafts
                    are built) and
                    TodoText.tsx (a frontmatter string with its TODOs marked).
src/seo/            Machine-readable forms: pageMetadata (title, canonical, Open
                    Graph), JSON-LD, RSS, llms.txt, the markdown twins, Open Graph
                    images (fonts in src/seo/fonts/; a painting's shows the
                    painting). Twins are served at /blog/<slug>.md,
                    /work/<slug>.md and /art/<slug>.md by src/app/md/ via a rewrite
                    in next.config.ts, which also redirects the old site's
                    /projects pages to /work; /cv.md and
                    /about.md have their own routes (src/app/<page>.md/).
src/art/            The art section's live parts: viewer/ (the close-up viewer on a
                    painting's page), Offer.tsx (the enquiry and the print link),
                    pigments/ (/art's "Paints": a swatch per paint, each opening
                    its pigment's sheet).
src/toys/           The toys: registry.ts (one line per toy), released.ts (the
                    released slugs), kit/ (what they share: the plate, RunSlot,
                    the WebGL helpers, the frame meter), one folder per toy,
                    ToyPost.tsx (a toy page's link to its post). See toys.md.
src/widgets/        The home document: one folder per widget (intro, showcase,
                    contact), the registry, Grid (the cells, numbered), showcase (01
                    Showcase: its slides, from content/showcase.ts) and Deck (slides
                    under a tab bar, in a sideways scroller; its numbers in
                    deckGeometry.ts).
scripts/            check.mjs (pnpm check), todo-report.mjs (pnpm todos),
                    art-prepare/ (pnpm art:prepare: a painting's picture and close-up files from
                    its scan; its own package.json, so its depth model never installs
                    on a deploy),
                    verify.mjs (pnpm verify; lib/edge-clip.mjs, its wide-screen check;
                    lib/viewer-shift.mjs and viewer-shift.mjs, the close-up's movement check;
                    lib/pigment-drawer.mjs and pigment-drawer.mjs, the swatches' drawer's),
                    cv-pdf.mjs (pnpm cv:pdf; lib/cv-tex.mjs, the CV's LaTeX layout;
                    lib/ts-paths.mjs, the aliases for scripts that load src/) and
                    one-off scripts.
public/cv.pdf       The CV as a PDF, typeset from the CV's content by pnpm cv:pdf. Never edit by hand.
test/               vitest: content checks, the widget registry and the sitemap,
                    LiveSlot (jsdom), the showcase (its items, its HTML, its tabs in
                    jsdom), the CV and /about with their machine forms
                    and the PDF, MDX posts (test/mdx.test.ts; its sample post is
                    test/fixtures/mdx/blog/, never published), drafts
                    (test/drafts.test.ts), the guided-building post's figures
                    (test/guided-post.test.ts) and the wide-screen rule
                    (test/edge-clip.test.ts), the paintings and the placeholder
                    rule, the enquiry and fan art (test/art.test.ts), the close-up
                    viewer's switches and its code kept out of the first load
                    (test/viewer.test.ts), the sheet numbers (test/site.test.ts), the
                    pigment facts and their sources (test/pigments.test.ts) and the
                    swatches' sheets from the keyboard and the mouse
                    (test/pigment-chart.test.ts, jsdom).
public/art/         The paintings' pictures (content/art/ names them), and each one's
                    close-up files in public/art/<slug>/ (pnpm art:prepare).
public/toys/        The toys' stills and data (deployed, released or not).
docs/guides/        These guides.
docs/screenshots/   The pages at 390 px and 1440 px, written by pnpm verify (the home
                    page at 1440 px: its first screen, then one per slide and section).
```

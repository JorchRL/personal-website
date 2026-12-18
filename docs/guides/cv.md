# The CV and its PDF

`/cv` and `public/cv.pdf` come from one object, `getCv()` in `src/content/cv.ts`:
`content/cv.ts` (job titles, companies, outcome lines, the summary, skills),
the dates, roles and stacks of the work pages it names, the core facts in
`content/site.ts` (the title is the engineering role line, `role`, without its full stop; the availability
line, under it; contact details; what he is looking for) and the hiring terms in
`content/hire.ts` (his English is the CV's "Languages" line). Each entry's id is its
work page's slug (`/cv#twinteraction`), and a work page's CV button opens it. In an
outcome line, `**…**` marks a key fact: bold on /cv and in the PDF.

`/cv` reads like the PDF: a white sheet in Latin Modern (`src/app/cv/fonts.ts`:
self-hosted woff2 subsets in `src/app/cv/fonts/`, loaded by `next/font/local` on /cv
only; GUST Font License), with the same layout as below, plus the summary and the
hiring terms the PDF leaves out. The meta row and the buttons above the sheet keep the
site's look; printed from a browser, the sheet prints alone.

`scripts/cv-pdf.mjs` (`pnpm cv:pdf`) typesets the PDF with LaTeX: it calls `getCv()`
directly (`scripts/lib/ts-paths.mjs` lets Node resolve the `@/` aliases), writes a
LaTeX document (`scripts/lib/cv-tex.mjs`, the layout) and compiles it with Tectonic, a
self-contained LaTeX engine (`brew install tectonic`; its first run downloads the packages).
It is a local step: the site's build never needs LaTeX, so commit `public/cv.pdf`.
The layout is a one-page résumé for applicant tracking systems: Letter, Latin Modern,
one column, each company once (its location on the right, an optional context line in
italics, `context` and `location` in `content/cv.ts`) with its role and dates under it, bullets (U+2022) with
key facts in bold, skills as "Group: items" lines, contact links as plain text joined
by " | ", every link absolute to `https://jrlgs.dev`. It leaves out the summary and the
hiring terms to fit one page (the header's availability line carries the essentials;
/cv shows both). Bullets read best at 150 to 215 characters (two lines); `pnpm cv:pdf`
lists the ones outside that window, and warns when the PDF runs past one page.
The PDF prints a hash of the CV (`rev. …`); `test/pages.test.ts` reads the PDF's text
back (`test/pdf-text.ts`; check by eye with `pdftotext public/cv.pdf -`) and fails
while that hash is old, while the PDF is over 2.5 MB or more than one page, when its
text lacks the name, the contact details, an entry or a bullet, or when a link names a
local server. So after editing the CV's content, a work page's frontmatter, `site.ts`
or `hire.ts`: `pnpm cv:pdf`, then commit `public/cv.pdf` with the change.

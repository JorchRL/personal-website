# How to add a work page

1. Create `content/work/<slug>.md` with frontmatter: `title`, `role`, `period`, `stack`
   (list), `description`, `order` (position in lists), `team` ("Solo", or the team's
   size), `figure`, optional `links` (list of `{ label, href }`). The page opens with
   `figure`: a picture or video (`{ src, alt, width, height, poster?, caption? }`, the
   file under `public/work/<slug>/`), or, until one exists, a quoted
   `"TODO(jorge): what to record"`, shown as an empty frame. Then the facts line:
   role · team · timeline · engine and stack.
2. Body: the problem, what Jorge did, the result. Plain first person, no hype; every
   sentence traceable to a source, gaps as `TODO(jorge): …`. A table (a status table,
   dated milestones) is plain Markdown.
3. Run `pnpm check`.

**When an essay is the project's page**, add `essay: <post slug>` and leave the body empty. The
row on /work opens the post, no /work/<slug> page is made, and the row is a draft for as long
as the post is. The figure is what a showcase slide shows.

`draft: true` (or the AI first-draft line) works as a post's: the page and its row on
/work, marked Draft, exist only where drafts are built, and nothing else reads it (the
CV, the sitemap, `llms.txt`). `getPageWork()` includes drafts; `getAllWork()` does not.

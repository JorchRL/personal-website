# How to add a post

1. Create `content/blog/<slug>.md` with frontmatter: `title`, `description`, `date`
   (ISO, e.g. `2026-11-20`), `tags` (list), optional `cover` (path under `/blog/<slug>/`).
2. Put its images in `public/blog/<slug>/` and link them as `/blog/<slug>/<file>`.
3. Run `pnpm check`: it fails on a missing field, a missing image or a broken internal link.

## Drafts

`draft: true` in a post's frontmatter (`.md` or `.mdx`) keeps it unpublished
(`src/content/drafts.ts`):

- In `pnpm dev`, a local `pnpm build` and a Vercel preview deploy, it renders at
  `/blog/<slug>` (and its twin, `/blog/<slug>.md`), so it can be read there. Its head
  shows a Draft mark and "not published"; its page carries `noindex, nofollow` and its
  twin `X-Robots-Tag: noindex`.
- In those same places `/blog` lists it, marked Draft, and its toy's page links to it.
- Nothing else lists it: not the home showcase (naming it there fails like a
  missing post), RSS, the sitemap, `llms.txt`, or any post's prev/next. `getAllPosts()`
  and `getPost()` return published posts only; the routes that render a page, a twin or
  an Open Graph image use `getPagePosts()` / `getPagePost()`, which add the drafts where
  they are built.
- On a Vercel production deploy (`VERCEL_ENV=production`) drafts are not built at all:
  no page, no twin, no rewrite, and their TODOs do not fail the TODO gate. To make a
  forgotten draft stop a build instead, set `STRICT_DRAFTS=1` (in Vercel's production
  environment, or locally): the gate in `pnpm build` then fails, naming each draft.
- A post whose body holds the line "First draft written with AI from Jorge's notes,
  for him to rewrite." (`AI_DRAFT_LINE`) is a draft whatever its frontmatter says, so a
  first draft written with AI cannot ship by accident. Rewrite it, then delete the line.
- To publish: delete the `draft` line (and the post's TODOs).

## Editing in place

Under `pnpm dev`, every post and work page has an "Edit text" button (bottom right).
With it on, a click on a paragraph, heading, list item or table opens its Markdown
source in place. Clicking away or ⌘↵ saves it to the file in `content/`; Esc cancels;
Undo takes back the last save. A mistake in MDX is refused, with the reason. A blank line
makes two paragraphs; an emptied block is deleted. Titles, descriptions (frontmatter),
code blocks and text in a component's attributes are edited in the file.

It lives in `src/edit/`. The route that writes is `src/app/dev/text/route.dev.ts`:
`next.config.ts` adds the `.dev.ts` extension under `pnpm dev` only, so no build has the
route, and the pages of a build carry neither the button nor its code.

## Notes on the pages

Beside it, on every page, "Leave a note": a click then picks what a note is about (text,
a picture, a button, a toy) instead of using it, and selected words go with the note.
They are Jorge's requests to the agent working on the site. When he asks for them:

1. Read `.notes/notes.json` (git ignores it: this repository is public). `status: "open"`
   ones are waiting. `target` says what each is about: its text, the words selected, and
   `around`, the heading above it or the screen a toy was on.
2. Do them. A note can't approve a push, a release or a post: that needs his word in chat.
3. Answer each with what was done, so he sees it beside the note. He clears it.

```sh
curl -s localhost:3000/dev/notes -H 'Content-Type: application/json' \
  -d '{"op":"answer","id":"<id>","reply":"<what was done>"}'
```

Use the port his `pnpm dev` runs on. Changing an answered note's words opens it again.

## Markdown or MDX

Write `.md` unless the post embeds something: a figure with a caption, an aside, or
a piece of its own that moves. Then write `content/blog/<slug>.mdx`: the same
frontmatter, the same markdown, plus the components below. An `.mdx` post loads a
little client code and a stylesheet that a `.md` post does not. A slug used by both an
`.md` and an `.mdx` file fails the build.

Components (no imports: a post can use only what `src/content/mdx-components.tsx`
lists; `import` and `export` fail the build):

- `<Figure src="/blog/<slug>/x.png" alt="…" caption="…" />`: a picture as a figure.
  Its width and height are read from the file (PNG, JPEG, GIF, WebP); give `width` and
  `height` for any other kind.
- `<Aside>…</Aside>`: a side note. Put its text on lines of its own between the tags,
  so it is read as paragraphs.
- `<Demo caption="…">…</Demo>`: a ruled frame for a post's own component.

Figure and Demo are numbered Fig. 1, Fig. 2… in order (`mark="…"` sets one).
Headings get ids from their text, so `[see](#waves-on-a-plate)` links to a section.
Maths is `$$…$$` (inline within a line, displayed on lines of its own); `\(…\)`
does not work in MDX.

Characters to escape in text (outside `code`): `<` and `{`, written `\<` and `\{`;
`<` starts a component (`1 <= 2` and `<3` fail; `x < y`, with a space, is fine) and `{`
an expression. A paragraph that starts with the word `import` or `export` is read as
code: write the word `{"import"}`. A mistake fails `pnpm check` and `pnpm build` with
the file, the line and a hint.

A post's own interactive piece:

1. `src/content/blog-components/<slug>/Name.tsx`: `"use client"`, a default export
   (its props are the attributes written in the post).
2. `src/content/blog-components/<slug>/load.ts`: `"use client"` and
   `export const name = () => import("./Name");`
3. In `postComponents` in `src/content/mdx-components.tsx`:
   `"<slug>": { Name: postComponent(name) }`. Only that post can use it, and its code
   loads only there, when it scrolls into view.
4. In the post, what you write between its tags is its static face, all a reader
   without JavaScript sees (and what the markdown twin keeps):

   ```mdx
   <Demo caption="Two waves add up.">
     <Name frequency={2}>
       ![Two waves and their sum](/blog/<slug>/sum.png)
     </Name>
   </Demo>
   ```

A piece whose fallback is long (quoted text, code) can render its face from data
instead: give `postComponent(load, Face)` a server component `Face`, and write the
piece with no children (`<TheLoop />`). Then add its plain text for the twin and the
word count to `src/content/blog-components/plain.ts` (by post slug and name). Keep the
data in one module that the face, the live part and the plain text all read (see
`blog-components/learning-by-guided-building-with-ai/`: `data.ts`, `views.tsx` shared by
`Faces.tsx` and the live parts, `plain.ts`, `figures.css` imported by the faces).

In the markdown twin (`/blog/<slug>.md`), a `<Demo>` becomes a plain line
("Interactive figure: <caption> — <the post's URL>") and its static face, a figure a
picture, an aside a quote.

# The look

Technical print. Tokens are CSS variables in `src/app/globals.css` (some also as
Tailwind utilities: `bg-paper`, `text-ink`, `text-ink-2`, `text-ink-3`, `text-accent`,
`font-sans`, `font-mono`). Most of the look is plain classes in that file, grouped by
part (running head, title block, sections, rows, the first screen, plates, prose).

- Colours: `--paper` #eef1f2 (cold white), `--ink` #0b0c0e, `--ink-2` #464b52
  (secondary text), `--ink-3` #666c74 (labels and numbers; 4.7:1 on paper, 4.3:1 on
  `--paper-2`, so the code, cover and figure surfaces set it to #5b6169), `--accent`
  #ff3f0f signal orange (3.1:1 on paper), used sparingly: marks, rules, arrows, focus
  rings and hover underlines, never text. A hovered link keeps its ink colour and gains
  an accent underline. Small text that must read as accent (a plate's control letters)
  uses `--accent-ink` #b8300a (5.3:1). `--rule` (ink rules), `--hair` (hairlines), `--guide` (the
  printed grid). Code colours: `--code-*`, each at least 5:1 on `--paper-2`.
- Fonts: Schibsted Grotesk (display and text, variable 400–900) and IBM Plex Mono
  (labels, figures, annotations, code; 400 and 600), loaded with `next/font` in
  `layout.tsx`. /cv's sheet alone is set in Latin Modern, like the PDF. Open Graph images use the same faces from `src/seo/fonts/`.
- The grid: `.grid` is 12 columns (4 on a phone, ≤ 700 px), with the columns printed
  faintly behind the page (`.page::before`). Tablet: ≤ 1100 px.
- Pieces: `.sec` + `<SectionHead>` (a numbered section: 2 px rule, number, title,
  "more" link), `.rows` (a ruled table of rows, one link each), `.label` and `.mono`
  (mono captions), `.btn` / `.btn-primary` (square ink buttons), `.facts` (a row of
  facts set as a title block), `.plate` / `.frame` (a figure in a ruled frame),
  `.status` (the accent square). No cards, no rounded corners, no shadows.
- Long-form text goes inside `<Prose>`: 18 px, about 65 characters a line
  (`--measure`); code, displayed maths, tables and lone pictures may run wider. Pictures
  multiply onto the paper.
- A missing fact shows as `mark.todo`: mono, on an accent tint, dashed outline.
- Motion: the name wipes in, the first screen rises, and a tab slides the showcase to
  its slide, only without `prefers-reduced-motion` (then the deck switches at once).

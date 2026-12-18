# The home page's showcase

`src/widgets/showcase/` (01 Showcase) shows `content/showcase.ts`: one slide per item,
in a deck (`src/widgets/Deck.tsx`, a client component around the slides, which are
rendered on the server, so every slide's text and links are in the HTML).

- A slide, the same frame for every kind (`Slide.tsx`): the figure (a work's picture,
  or its empty frame crossed with its `TODO(jorge)`; a post's cover, or its Open Graph
  image; for Now, its dated lines), then the kind and number, the name, the facts line
  (role · period; date · minutes), the first sentences of the item's own description,
  and an Open link to its page (`items.ts` takes all of it from the item's content).
  The art slide's figure is a strip of paintings, each linked to its page. A
  slide's address is its kind and slug (`#work-<slug>`, `#post-<slug>`, `#now`, `#art`); the
  first slide of a kind also answers the old home sections' addresses (`#work`,
  `#experience`, `#writing`).
- The bar: one cell per slide (number, kind, name), ruled like a title block, with
  previous and next in the last cell, in one row; from 768 to 1100 px, a bar of six
  slides or more takes rows of three.
- Without JavaScript, from 768 px, the slides stack as a list and the bar is in-page
  links. Under 768 px the slides are a row to swipe through (CSS scroll-snap, the next
  slide peeking at the edge), with or without JavaScript: the figures stacked would
  make the phone page very long, and a finger swipes sideways without catching the
  page's vertical scroll.
- The deck: where `DECK_QUERY` (`deckGeometry.ts`) matches, the stylesheet lays the
  same markup out as the deck from the first paint (the same query is written in `globals.css`; a test
  checks they match), and the component turns the links into tabs (`tablist`, `tab`,
  `tabpanel`, arrow keys, Home, End). Reduced motion keeps the deck; a tab switches at
  once instead of sliding.
- The page's vertical scroll and the deck are independent. The deck's view clips
  sideways (`overflow: hidden`, so no gesture scrolls it by itself and a vertical
  gesture over it, even with a little sideways drift, scrolls the page) and snaps to
  whole slides (`scroll-snap-type: x mandatory`). A tab slides it with a smooth
  scroll (instant with reduced motion). A gesture whose first move is mostly sideways
  is the deck's: a two-finger swipe or shift and the wheel (a wheel listener that
  cancels only those events, so the browser's back/forward swipe does not fire), or a
  finger (`touch-action: pan-y`, pointer events). The deck follows it, up to one
  slide, then goes on to the next slide once it has moved 48 px (`SWIPE_PX`), or
  back. The browser can still scroll it to show a focused link or a find-in-page match.
- Height: the deck is as tall as the slide showing, and between two it blends their
  heights in step with the slide (`heightAt`; from a tab, straight from the start's
  height to the target's), so what follows moves with the slide instead of jumping.
  The view itself keeps the tallest slide's height and is cut below the slide
  showing (`clip-path`, `--deck-cut`), with what follows pulled up by as much: the
  browser can then show a find-in-page match anywhere in any slide by scrolling the
  page. Before the code runs, the panels not marked `data-current` take no height, so
  the first paint is the same. After a swipe, if the deck's top is out of sight above,
  the page brings it into view; a tab or an address that names a slide does the same,
  and also when the deck starts low on the screen.
- The tab bar marks the slide showing, and the hash follows it with `replaceState`
  (no history entries). `/#work-twinteraction` opens with that slide showing and the deck in view.
- Every panel stays in the page (never hidden or inert): Tab walks from one slide
  into the next and the browser scrolls the deck to the focused link; find-in-page
  scrolls it to a match; a screen reader reads every slide.
- Nothing in a panel may be wider than the panel: `pnpm verify` checks every panel at
  768, 1024, 1280, 1440, 1920 and 2560 px wide (720 and 900 high) for a scrollWidth over its
  clientWidth, an element past its right edge, and a page that scrolls sideways.
- To check it in a browser: `pnpm verify` (step 6, and the per-slide screenshots).

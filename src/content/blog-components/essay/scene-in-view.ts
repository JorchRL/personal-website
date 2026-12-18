/**
 * On a narrow screen the pinned panel covers half of what is being read. It
 * steps aside (essay.css) while a figure of the text's own is in the middle.
 */
export function stepAsideForFigures() {
  const panel = document.querySelector(".essay-panel");
  if (panel?.hasAttribute("data-drawer")) return panel.removeAttribute("data-aside"); // a drawer needs no stepping aside
  const line = window.innerHeight * 0.6;
  const reading = [...document.querySelectorAll(".essay-widget")].some((figure) => {
    const { top, bottom } = figure.getBoundingClientRect();
    return top < line && bottom > line;
  });
  panel?.toggleAttribute("data-aside", reading);
}

/** Draws the eye to the panel: something in the text just changed it. */
export function pointAtPanel() {
  document.querySelector(".essay-panel[data-drawer]")?.setAttribute("data-open", "");
  document
    .querySelector(".essay-tank-plate")
    ?.animate([{ boxShadow: "0 0 0 4px var(--accent)" }, { boxShadow: "0 0 0 4px transparent" }], {
      duration: 1200,
      easing: "ease-in",
    });
}

// Which section of an essay is being read: the last scene marker
// ([data-essay-scene]) above 45% of the window's height.
export function sceneInView(): string | null {
  const line = window.innerHeight * 0.45;
  let name: string | null = null;
  for (const marker of document.querySelectorAll<HTMLElement>("[data-essay-scene]")) {
    if (marker.getBoundingClientRect().top < line) name = marker.dataset.essayScene ?? name;
    else break;
  }
  return name;
}

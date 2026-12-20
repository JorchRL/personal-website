// The home document as the server renders it: the showcase's items in order,
// each row an in-page link with its figure and links in the HTML, then Contact.

import { createElement } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import { showcase } from "@content/showcase";
import { Grid } from "@/widgets/Grid";
import { resolveShowcase } from "@/widgets/showcase/items";

/** The home document as the server renders it (the HTML a visitor without JavaScript reads). */
async function homeHtml(): Promise<string> {
  const { prelude } = await prerender(createElement(Grid));
  return new Response(prelude).text();
}

describe("the home document's HTML", () => {
  it("has the showcase's items, in order, each with its row and its links, then Contact", async () => {
    const html = await homeHtml();
    const slides = resolveShowcase(showcase);
    let at = html.indexOf('id="showcase"');
    expect(at).toBeGreaterThan(0);
    for (const slide of slides) {
      const item = html.indexOf(`id="${slide.id}"`);
      expect(item, slide.id).toBeGreaterThan(at);
      expect(html, slide.id).toContain(`href="#${slide.id}"`);
      expect(html).toContain(`id="h-${slide.id}"`);
      for (const link of slide.links) expect(html, slide.id).toContain(`href="${link.href}"`);
      at = item;
    }
    expect(html.indexOf('id="contact"')).toBeGreaterThan(at);
    // The first item shows until a row is chosen; the old home sections' addresses still land.
    expect(html.match(/data-current=""/g)?.length).toBe(1);
    for (const id of ["work", "experience"]) {
      expect(html.match(new RegExp(`id="${id}"`, "g"))?.length, id).toBe(1);
    }
  });

  it("keeps the marks and the first screen in the HTML", async () => {
    const html = await homeHtml();
    // Every TODO left on the page is marked.
    expect(html.match(/TODO\(jorge\)/g)?.length ?? 0).toBe(html.match(/<mark class="todo">TODO\(jorge\)/g)?.length ?? 0);
    expect(html.match(/data-first-screen/g)?.length).toBeGreaterThanOrEqual(5);
    expect(html.indexOf('class="hero"')).toBeLessThan(html.indexOf('id="showcase"'));
  });
});

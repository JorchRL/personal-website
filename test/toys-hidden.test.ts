// /toys is hidden on a Vercel production deploy until it is ready (src/ui/sections.ts,
// toysShown; docs/guides/toys.md): no link to it, no machine form names it,
// its routes are a 404, and the sheets after it move up a number. Everywhere else
// (pnpm dev, a local build, a preview) it is there, Sheet 03.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// The running head marks the section you are in; outside Next there is no path.
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));
import { plateNo } from "@/content/art";
import { getAllPosts } from "@/content/posts";
import { buildRss } from "@/seo/rss";
import { GET as llmsTxt } from "@/app/llms.txt/route";
import sitemap from "@/app/sitemap";
import ToysLayout from "@/app/toys/layout";
import { buildLlmsTxt } from "@/seo/llms";
import { publicToys, shownToys, toys } from "@/toys/registry";
import { Footer } from "@/ui/Footer";
import { Header } from "@/ui/Header";
import { released } from "@/toys/released";
// @ts-expect-error -- the copy Next matches with, which ships no types
import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { hiddenToyFiles } from "../next.config";
import { sections, sheetLabel, shownSections, toysShown } from "@/ui/sections";

const head = () => renderToStaticMarkup(createElement(Header)) + renderToStaticMarkup(createElement(Footer));
const layout = () => ToysLayout({ children: createElement("p", null, "toys") });
const notFoundDigest = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as { digest?: string }).digest;
  }
  return undefined;
};

afterEach(() => vi.unstubAllEnvs());

describe("a toy's files in public/toys/", () => {
  const hidden = (file: string, env: string, shown: string[]) =>
    hiddenToyFiles({ VERCEL_ENV: env }, shown).some(({ source }) => pathToRegexp(source).test(`/toys/${file}`));

  it("are a 404 on production until the toy is released, and only there", () => {
    for (const file of ["cloth-tall.webp", "paint-with-waves.png", "constellations/sky.json"]) {
      expect(hidden(file, "production", []), file).toBe(true);
      expect(hidden(file, "production", ["orbits"]), file).toBe(true);
      expect(hidden(file, "preview", []), file).toBe(false);
    }
    for (const file of ["cloth", "cloth-tall.webp", "cloth.png", "cloth@2x.png", "cloth/data.json"]) {
      expect(hidden(file, "production", ["orbits", "cloth"]), file).toBe(false);
    }
    expect(hidden("clothes.png", "production", ["cloth"])).toBe(true);
  });
});

// While no toy is released (src/toys/released.ts). Once one is, the block at the end checks that state.
const anyReleased = released.length > 0;

describe.skipIf(anyReleased)("on a production deploy with no toy released, /toys", () => {
  it("is hidden", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(toysShown()).toBe(false);
  });

  it("is in neither the running head nor the footer, and the sheets after it move up", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(shownSections().map((s) => `${s.no} ${s.label}`)).toEqual(["01 Work", "02 Blog", "03 Apps", "04 Art", "05 About"]);
    expect(head()).not.toContain('href="/toys');
    expect(head()).toContain('<sup aria-hidden="true">04</sup>Art');
    expect(["/art", "/about", "/cv"].map((href) => sheetLabel(href))).toEqual([
      "Sheet 04 — Art",
      "Sheet 05 — About",
      "Sheet 06 — CV",
    ]);
    expect(plateNo(0)).toBe("4.1");
  });

  it("is in no sitemap, llms.txt or feed", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(JSON.stringify(sitemap())).not.toContain("/toys");
    expect(await llmsTxt().text()).not.toContain("/toys");
    expect(buildRss(getAllPosts())).not.toContain("/toys");
  });

  it("and every page under it, is a 404", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(notFoundDigest(layout)).toBe("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});

describe("locally and on a preview, /toys", () => {
  it.each([undefined, "preview"])("is shown (VERCEL_ENV %s)", (env) => {
    vi.stubEnv("VERCEL_ENV", env);
    expect(toysShown()).toBe(true);
    expect(shownSections()).toEqual(sections.map((s, i) => ({ ...s, no: String(i + 1).padStart(2, "0") })));
    expect(head()).toContain('href="/toys"');
    expect(head()).toContain('<sup aria-hidden="true">05</sup>Art');
    expect(["/toys", "/art", "/about", "/cv"].map((href) => sheetLabel(href))).toEqual([
      "Sheet 04 — Toys",
      "Sheet 05 — Art",
      "Sheet 06 — About",
      "Sheet 07 — CV",
    ]);
    expect(plateNo(0)).toBe("5.1");
    expect(notFoundDigest(layout)).toBeUndefined();
  });
});

describe("released toys", () => {
  const slugs = (lines: { toy: { manifest: { slug: string } } }[]) => lines.map((line) => line.toy.manifest.slug);
  const production = { VERCEL_ENV: "production" };

  it("name registered toys, never a dev-only one", () => {
    for (const slug of released) {
      const line = toys.find((l) => l.toy.manifest.slug === slug);
      expect(line, slug).toBeDefined();
      expect(line?.devOnly, slug).toBeUndefined();
    }
  });

  it("are the only toys a production deploy shows and the machine forms list", () => {
    expect(slugs(shownToys(production, []))).toEqual([]);
    expect(slugs(publicToys([]))).toEqual([]);
    expect(slugs(shownToys(production, ["paint-with-waves"]))).toEqual(["paint-with-waves"]);
    expect(slugs(publicToys(["paint-with-waves"]))).toEqual(["paint-with-waves"]);
    expect(slugs(shownToys(production, ["dot"]))).toEqual([]);
    expect(toysShown(production, [])).toBe(false);
    expect(toysShown(production, ["paint-with-waves"])).toBe(true);
  });

  it("do not matter off production: every toy is shown", () => {
    expect(slugs(shownToys({}, []))).toEqual(slugs(toys));
    expect(slugs(shownToys({ VERCEL_ENV: "preview" }, []))).toEqual(slugs(toys));
    expect(toysShown({ VERCEL_ENV: "preview" }, [])).toBe(true);
  });

  it("each get a line in llms.txt, under Toys", () => {
    const text = buildLlmsTxt([], [], [], publicToys(["paint-with-waves"]).map(({ toy }) => toy.manifest));
    expect(text).toContain("## Toys");
    expect(text).toContain("- [Paint with waves](https://jrlgs.dev/toys/paint-with-waves): ");
    expect(buildLlmsTxt([], [], [])).not.toContain("## Toys");
  });
});

describe.runIf(anyReleased)("on a production deploy with a toy released, /toys", () => {
  it("is shown, Sheet 03, and its pages render", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(toysShown()).toBe(true);
    expect(head()).toContain('href="/toys"');
    expect(sheetLabel("/toys")).toBe("Sheet 03 — Toys");
    expect(notFoundDigest(layout)).toBeUndefined();
  });

  it("is in the sitemap and llms.txt with each released toy, and no other", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const map = JSON.stringify(sitemap());
    const txt = await llmsTxt().text();
    for (const { toy } of toys) {
      const url = `https://jrlgs.dev/toys/${toy.manifest.slug}"`;
      const listed = released.includes(toy.manifest.slug);
      expect(map.includes(url), toy.manifest.slug).toBe(listed);
      expect(txt.includes(`https://jrlgs.dev/toys/${toy.manifest.slug})`), toy.manifest.slug).toBe(listed);
    }
  });
});

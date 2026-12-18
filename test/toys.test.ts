// The toys section: src/toys/<slug>/, one line each in src/toys/registry.ts,
// a page each at /toys/<slug>.

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getAllPosts, getPagePosts } from "@/content/posts";
import ToysIndex from "@/app/toys/page";
import ToyPage, { generateMetadata } from "@/app/toys/[slug]/page";
import { shownToys, toys } from "@/toys/registry";
import { released } from "@/toys/released";
import { ToyPost } from "@/toys/ToyPost";

const TOYS_DIR = path.join(process.cwd(), "src/toys");

describe("toys registry", () => {
  it("lists exactly the toy folders, each under its own folder name", () => {
    const folders = readdirSync(TOYS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(path.join(TOYS_DIR, d.name, "index.tsx")))
      .map((d) => d.name)
      .sort();
    expect(toys.map((line) => line.toy.manifest.slug).sort()).toEqual(folders);
  });
});

describe("toys shown", () => {
  const slugs = (env: Record<string, string | undefined>) => shownToys(env).map((line) => line.toy.manifest.slug);

  it("on a production deploy, are the released ones only, never the throwaway dot", () => {
    expect(slugs({ VERCEL_ENV: "production" })).not.toContain("dot");
    expect(slugs({ VERCEL_ENV: "production" }).sort()).toEqual([...released].sort());
  });

  it("locally and on a preview, are all of them", () => {
    expect(slugs({}).sort()).toEqual(toys.map((line) => line.toy.manifest.slug).sort());
    expect(slugs({ VERCEL_ENV: "preview" })).toContain("dot");
  });
});

describe("a toy's page", () => {
  const page = async (slug: string) => renderToStaticMarkup(await ToyPage({ params: Promise.resolve({ slug }) }));

  it("and its row on /toys carry its description, in the HTML", async () => {
    const index = renderToStaticMarkup(ToysIndex());
    for (const { toy } of shownToys()) {
      expect(await page(toy.manifest.slug), toy.manifest.slug).toContain(toy.manifest.description);
      expect(index).toContain(toy.manifest.description);
    }
  });

  it("says Paint with waves was built with Claude Code", async () => {
    expect(await page("paint-with-waves")).toContain("Built with Claude Code.");
  });

  it("links to its post, a draft only where drafts are built", async () => {
    const draft = getPagePosts().find((p) => p.draft);
    if (draft) {
      expect(renderToStaticMarkup(ToyPost({ slug: draft.slug }))).toContain(`href="/blog/${draft.slug}"`);
      vi.stubEnv("VERCEL_ENV", "production");
      expect(ToyPost({ slug: draft.slug })).toBeNull();
      vi.unstubAllEnvs();
    }
    const post = getAllPosts()[0];
    expect(renderToStaticMarkup(ToyPost({ slug: post.slug }))).toContain(`href="/blog/${post.slug}"`);
    expect(ToyPost({ slug: "no-such-post" })).toBeNull();
    for (const line of toys.filter((l) => !l.post)) {
      expect(await page(line.toy.manifest.slug)).not.toContain("toy-post");
    }
  });
});

describe("an unreleased toy, off production", () => {
  it("is marked Not released on /toys and on its page, and its page is not indexed", async () => {
    const line = toys.find((l) => !released.includes(l.toy.manifest.slug) && !l.devOnly);
    if (!line) return;
    const { slug } = line.toy.manifest;
    const index = renderToStaticMarkup(ToysIndex());
    expect(index).toContain("Not released");
    const page = renderToStaticMarkup(await ToyPage({ params: Promise.resolve({ slug }) }));
    expect(page).toContain("Not released");
    const meta = await generateMetadata({ params: Promise.resolve({ slug }) });
    expect(meta?.robots).toEqual({ index: false, follow: false });
  });
});

describe("a toy's live part", () => {
  it("starts from a Run button over its still: every face uses RunSlot, none LiveSlot", async () => {
    const { readFileSync } = await import("node:fs");
    for (const { toy } of toys.filter((l) => !l.devOnly)) {
      const text = readFileSync(path.join(TOYS_DIR, toy.manifest.slug, "index.tsx"), "utf8");
      expect(text, toy.manifest.slug).toContain("<RunSlot");
      expect(text, toy.manifest.slug).not.toContain("LiveSlot");
    }
  });
});

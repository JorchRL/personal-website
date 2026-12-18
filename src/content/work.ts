// Work pages: content/work/<slug>.md, listed by their `order` field.

import path from "node:path";
import { postPath, workPath } from "@/seo/urls";
import { draftsBuilt, isAiDraft } from "./drafts";
import { getAllPosts } from "./posts";
import { markdownFiles, readContentFile, workFrontmatter, type Work } from "./schema";

export type { Work, WorkMeta } from "./schema";

const WORK_DIR = path.join(process.cwd(), "content/work");

/** Reads every work page in `dir`, by `order`. Throws on invalid frontmatter. */
export function readWork(dir: string): Work[] {
  return markdownFiles(dir)
    .map((file) => {
      const { slug, data, body } = readContentFile(file, workFrontmatter);
      // As for a post, the AI draft line makes it a draft whatever its frontmatter says.
      return { slug, ...data, draft: data.draft === true || isAiDraft(body), body };
    })
    .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
}

/** Every entry. One whose page is an essay is a draft for as long as the essay is. */
function entries(): Work[] {
  const published = new Set(getAllPosts().map((post) => post.slug));
  return readWork(WORK_DIR).map((w) => (w.essay && !published.has(w.essay) ? { ...w, draft: true } : w));
}

/** The published work: what the machine forms, the CV and the home page read. */
export function getAllWork(): Work[] {
  return entries().filter((w) => !w.draft);
}

/** The rows on /work: the published work, plus the drafts where drafts are built. */
export function getWorkRows(): Work[] {
  const built = draftsBuilt();
  return entries().filter((w) => !w.draft || built);
}

/** The rows with a page of their own at /work/<slug>: all but those whose page is an essay. */
export function getPageWork(): Work[] {
  return getWorkRows().filter((w) => !w.essay);
}

/** Where a project is read: its own page, or its essay. */
export const workHref = (work: Pick<Work, "slug" | "essay">) => (work.essay ? postPath(work.essay) : workPath(work.slug));

export function getWork(slug: string): Work | undefined {
  return getAllWork().find((w) => w.slug === slug);
}

/** The first sentence of a description: the one-line "what it is" in tables. */
export function firstSentence(text: string): string {
  const match = text.match(/^.*?[.!?](?=\s|$)/);
  return match ? match[0] : text;
}

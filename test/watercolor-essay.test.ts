import { describe, expect, it } from "vitest";
import { PANEL_IS_UP } from "@/content/blog-components/watercolor-on-the-gpu/panel";
import { getPagePosts } from "@/content/posts";
import { postMarkdown } from "@/seo/twins";

const SLUG = "watercolor-on-the-gpu";
const post = () => getPagePosts().find((p) => p.slug === SLUG)!;

describe("the watercolor essay", () => {
  it("is not published before the simulator it runs is up at its address", () => {
    if (!post().draft) expect(PANEL_IS_UP).toBe(true);
  });

  it("keeps what was turned down in its markdown, and no line for what only acts on the page", () => {
    const text = postMarkdown(post());
    expect(text.match(/^Turned down: /gm)).toHaveLength(post().body.match(/turnedDown=/g)!.length);
    expect(text).not.toContain("Interactive figure —");
  });
});

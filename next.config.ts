import type { NextConfig } from "next";
import { mdxPostSlugs } from "./src/content/posts";
import { released } from "./src/toys/released";

const OLD_BLOG = { type: "host" as const, value: "blog.jrlgs.dev" };

/**
 * On production, the files in public/toys/ of a toy not released yet answer
 * 404, as its page does: only those named after a released toy are served.
 */
export function hiddenToyFiles(env: Record<string, string | undefined> = process.env, shown = released) {
  if (env.VERCEL_ENV !== "production") return [];
  const named = shown.length > 0 ? `(?!(?:${shown.join("|")})(?:[-@./]|$))` : "";
  return [{ source: `/toys/:file(${named}.+)`, destination: "/not-released" }];
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // A route named route.dev.ts exists under `pnpm dev` only: the in-place
  // editor's and the notes' (src/app/dev/), which write files.
  pageExtensions: [...(process.env.NODE_ENV === "development" ? ["dev.ts"] : []), "tsx", "ts", "jsx", "js"],
  // AVIF first (about 40% smaller than WebP for the paintings), WebP for browsers without it.
  images: { formats: ["image/avif", "image/webp"] },
  // The old site's project pages, still linked from CVs and LinkedIn.
  async redirects() {
    return [
      { source: "/projects", destination: "/work", permanent: true },
      { source: "/projects/edtech-platform", destination: "/work/whiz-study", permanent: true },
      { source: "/projects/spatial-collaboration", destination: "/work/twinteraction", permanent: true },
      { source: "/projects/metroidvania-game", destination: "/work", permanent: true },
      { source: "/projects/racing-simulator", destination: "/work", permanent: true },
      // /work-with-me was folded into /about.
      { source: "/work-with-me", destination: "/about", permanent: true },
      { source: "/work-with-me.md", destination: "/about.md", permanent: true },
      // The old blog's host, for the day its DNS points here, in one hop each
      // (the first match wins, so the order matters): its sitemap, robots.txt
      // and feed go to the main host's; every post moves to /blog/<slug>; any
      // deeper path (the old /series/…, /tag/…, /page/… pages) goes to /blog.
      ...["/sitemap.xml", "/robots.txt", "/rss.xml"].map((file) => ({
        source: file,
        has: [OLD_BLOG],
        destination: `https://jrlgs.dev${file}`,
        statusCode: 301 as const,
      })),
      { source: "/", has: [OLD_BLOG], destination: "https://jrlgs.dev/blog", statusCode: 301 },
      { source: "/:slug", has: [OLD_BLOG], destination: "https://jrlgs.dev/blog/:slug", statusCode: 301 },
      { source: "/:slug/:rest+", has: [OLD_BLOG], destination: "https://jrlgs.dev/blog", statusCode: 301 },
    ];
  },
  // The markdown twins: /blog/<slug>.md, /work/<slug>.md and /art/<slug>.md are served by the
  // route handlers under src/app/md/. An .mdx post's page is rendered by
  // src/app/mdx/blog/[slug], so its components' code stays off markdown posts.
  async rewrites() {
    return {
      beforeFiles: hiddenToyFiles(),
      afterFiles: [
        // The watercolor simulator, a static build in public/apps/watercolor/ (scripts/watercolor-app.sh).
        { source: "/apps/watercolor", destination: "/apps/watercolor/index.html" },
        { source: "/apps/watercolor/play", destination: "/apps/watercolor/play.html" },
        // Paper Boat, a static build in public/apps/paper-boat/ (scripts/paper-boat-app.sh).
        { source: "/apps/paper-boat", destination: "/apps/paper-boat/index.html" },
        // Paper Drift, a static build in public/apps/paper-drift/ (scripts/paper-drift-app.sh).
        { source: "/apps/paper-drift", destination: "/apps/paper-drift/index.html" },
        // Paper Lantern, a static build in public/apps/paper-lantern/ (scripts/paper-lantern-app.sh).
        { source: "/apps/paper-lantern", destination: "/apps/paper-lantern/index.html" },
        { source: "/blog/:slug.md", destination: "/md/blog/:slug" },
        { source: "/work/:slug.md", destination: "/md/work/:slug" },
        { source: "/art/:slug.md", destination: "/md/art/:slug" },
        ...mdxPostSlugs().map((slug) => ({ source: `/blog/${slug}`, destination: `/mdx/blog/${slug}` })),
      ],
      fallback: [],
    };
  },
};

export default nextConfig;

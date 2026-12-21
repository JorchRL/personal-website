import type { MetadataRoute } from "next";
import { getAllArt } from "@/content/art";
import { getAllPosts } from "@/content/posts";
import { getAllWork } from "@/content/work";
import { absoluteUrl, ART_PATH, artPath, postPath, TOYS_PATH, toyPath, workPath } from "@/seo/urls";
import { publicToys } from "@/toys/registry";

// Only real URLs. lastmod only where it is known (a post's date, and the blog
// index's latest post); no priority or changefreq, which search engines ignore.
// A painting's page lists its picture (an image sitemap entry).
// The toys only once released (src/toys/released.ts).
export default function sitemap(): MetadataRoute.Sitemap {
  const posts = getAllPosts();
  const toys = publicToys();
  return [
    { url: absoluteUrl("/") },
    { url: absoluteUrl("/work") },
    ...getAllWork().filter((work) => !work.essay).map((work) => ({ url: absoluteUrl(workPath(work.slug)) })),
    ...(toys.length ? [{ url: absoluteUrl(TOYS_PATH) }] : []),
    ...toys.map(({ toy }) => ({ url: absoluteUrl(toyPath(toy.manifest.slug)) })),
    { url: absoluteUrl(ART_PATH) },
    ...getAllArt().map((painting) => ({ url: absoluteUrl(artPath(painting.slug)), images: [absoluteUrl(painting.image)] })),
    { url: absoluteUrl("/apps") },
    // The watercolor simulator, a static app in public/apps/watercolor/.
    { url: absoluteUrl("/apps/watercolor") },
    { url: absoluteUrl("/about") },
    { url: absoluteUrl("/cv") },
    { url: absoluteUrl("/blog"), ...(posts[0] ? { lastModified: posts[0].date } : {}) },
    ...posts.map((post) => ({ url: absoluteUrl(postPath(post.slug)), lastModified: post.date })),
  ];
}

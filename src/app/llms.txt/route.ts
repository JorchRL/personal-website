import { getAllArt } from "@/content/art";
import { getAllPosts } from "@/content/posts";
import { getAllWork } from "@/content/work";
import { buildLlmsTxt } from "@/seo/llms";
import { publicToys } from "@/toys/registry";

export const dynamic = "force-static";

export function GET() {
  return new Response(buildLlmsTxt(getAllPosts(), getAllWork().filter((work) => !work.essay), getAllArt(), publicToys().map(({ toy }) => toy.manifest)), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

// The link from a toy's page to its post, the write-up of how it works
// (`post` on its line in src/toys/registry.ts). A draft is linked only where
// drafts are built (never on production); a missing slug leaves no empty row.

import Link from "next/link";
import { getPagePost } from "@/content/posts";
import { postPath } from "@/seo/urls";

export function ToyPost({ slug }: { slug: string }) {
  const post = getPagePost(slug);
  if (!post) return null;
  return (
    <aside className="toy-post grid" aria-label="The write-up">
      <p className="label">The write-up</p>
      <p className="t">
        <Link href={postPath(post.slug)}>{post.title}</Link>
      </p>
    </aside>
  );
}

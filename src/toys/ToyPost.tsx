// The link from a toy's page to its post, the write-up of how it works
// (`post` on its line in src/toys/registry.ts). Nothing until that post is
// published, so a draft or a missing slug leaves no empty row.

import Link from "next/link";
import { getPost } from "@/content/posts";
import { postPath } from "@/seo/urls";

export function ToyPost({ slug }: { slug: string }) {
  const post = getPost(slug);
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

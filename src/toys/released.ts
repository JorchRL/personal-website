// The toys released on the public site, by slug: the one list that decides
// what a production deploy (VERCEL_ENV=production) shows. A toy not named here
// has no page there, no row on /toys and no line in the sitemap or llms.txt;
// with none named, /toys and its place in the running head are gone too
// (toysShown in src/ui/sections.ts). pnpm dev, a local build and a preview
// deploy show every toy, marking the unreleased ones.
//
// It lives apart from the registry because the running head, the footer and
// the TODO gate (a plain Node script) need it without loading any toy's code.
//
// To release a toy: write the /toys intro (content/toys.ts) before the first
// one, add the toy's slug here, run pnpm check, commit, deploy.

export const released: readonly string[] = [];

export function isReleased(slug: string, list: readonly string[] = released): boolean {
  return list.includes(slug);
}

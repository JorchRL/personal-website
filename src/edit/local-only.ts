// The guard on the dev server's routes that write files (src/app/dev/): they
// answer only requests made to localhost, from the site's own pages.

export const reply = (body: object, status = 200) => Response.json(body, { status });

/** The answer to a request that may not go on, or null. */
export function refused(request: Request): Response | null {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return reply({ error: "localhost only" }, 403);
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== host)) {
    return reply({ error: "this site's pages only" }, 403);
  }
  // A form on another site can't send JSON without the browser asking first.
  if (request.method === "POST" && !request.headers.get("content-type")?.startsWith("application/json")) {
    return reply({ error: "JSON only" }, 415);
  }
  return null;
}

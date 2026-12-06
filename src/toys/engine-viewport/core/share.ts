// A scene in a link: the scene file, compressed (deflate-raw, where the
// browser has CompressionStream) and base64url-encoded into the address's
// hash, "#scene=z…" (or "#scene=j…" uncompressed). Links stay short enough
// to paste: a scene whose link would pass MAX_LINK characters is refused.

export const MAX_LINK = 8000;

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** The hash for a scene's JSON, or null when it would be too long. */
export async function encodeHash(json: string): Promise<string | null> {
  const raw = new TextEncoder().encode(JSON.stringify(JSON.parse(json)));
  let hash: string;
  if (typeof CompressionStream !== "undefined") {
    hash = `scene=z${toBase64Url(await pipe(raw, new CompressionStream("deflate-raw")))}`;
  } else hash = `scene=j${toBase64Url(raw)}`;
  return hash.length <= MAX_LINK ? hash : null;
}

/** The JSON text in a hash, or null when the hash holds no scene. Throws on a damaged link. */
export async function decodeHash(hash: string): Promise<string | null> {
  const m = /(?:^#?|&)scene=([zj])([A-Za-z0-9_-]+)/.exec(hash);
  if (!m) return null;
  const bytes = fromBase64Url(m[2]);
  const raw = m[1] === "z" ? await pipe(bytes, new DecompressionStream("deflate-raw")) : bytes;
  return new TextDecoder().decode(raw);
}

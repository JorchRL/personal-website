// Puts the in-place editor on a page, for the content file it shows. Under
// `pnpm dev` only: in a build this is nothing, and the editor's code, behind
// an import in a branch the build removes, is in no bundle.

import { readFileSync } from "node:fs";
import path from "node:path";

export function Editable({ file }: { file: string }) {
  return process.env.NODE_ENV === "development" ? <Editor file={file} /> : null;
}

async function Editor({ file }: { file: string }) {
  if (process.env.NODE_ENV !== "development") return null;
  const { EditText } = await import("./EditText");
  const { versionOf } = await import("./text-file");
  return <EditText file={file} version={versionOf(readFileSync(path.join(process.cwd(), file), "utf8"))} />;
}

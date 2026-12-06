// The toy's own source, read at build time: each plugin's size in lines, so
// the plugin buttons' numbers are the files' numbers. Server only (node:fs);
// the page is static.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const PLUGINS = path.join(process.cwd(), "src/toys/data-dungeon/plugins");

const lineCount = (text: string) => text.replace(/\n$/, "").split("\n").length;

/** Each plugin's size in lines, by its id (the file's name). */
export function pluginSizes(): Record<string, number> {
  return Object.fromEntries(
    readdirSync(PLUGINS)
      .sort()
      .map((file) => [path.basename(file, ".ts"), lineCount(readFileSync(path.join(PLUGINS, file), "utf8"))]),
  );
}

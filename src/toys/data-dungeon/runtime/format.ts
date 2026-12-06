// The level format as text: one legend entry, one map row and one thing a
// line, so the map reads as a picture and a change is one line of a diff.
// Every level file in levels/ is exactly this function's output (a test
// checks it).

const inline = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(inline).join(", ")}]`;
  if (v && typeof v === "object")
    return `{ ${Object.entries(v)
      .map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`)
      .join(", ")} }`;
  return JSON.stringify(v);
};

export function formatLevel(level: Record<string, unknown>): string {
  const lines: string[] = ["{"];
  const keys = Object.keys(level);
  keys.forEach((key, i) => {
    const v = level[key];
    const comma = i < keys.length - 1 ? "," : "";
    const k = JSON.stringify(key);
    if (key === "legend" && v && typeof v === "object" && !Array.isArray(v)) {
      const entries = Object.entries(v);
      lines.push(`  ${k}: {`);
      entries.forEach(([c, e], j) => lines.push(`    ${JSON.stringify(c)}: ${inline(e)}${j < entries.length - 1 ? "," : ""}`));
      lines.push(`  }${comma}`);
    } else if ((key === "map" || key === "things") && Array.isArray(v)) {
      lines.push(`  ${k}: [`);
      v.forEach((row, j) => lines.push(`    ${inline(row)}${j < v.length - 1 ? "," : ""}`));
      lines.push(`  ]${comma}`);
    } else lines.push(`  ${k}: ${inline(v)}${comma}`);
  });
  lines.push("}");
  return lines.join("\n") + "\n";
}

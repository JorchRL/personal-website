// A small JSON parser that remembers where every value starts and ends, so
// the level schema can point at the line and column of a bad value, and the
// editor can patch one character of the text instead of rewriting it.
// Strict JSON (RFC 8259): no comments, no trailing commas.

export type Loc = {
  /** Offset of the value's first character. */
  start: number;
  /** Offset just past its last character. */
  end: number;
  /** 1-based line and column of `start`. */
  line: number;
  col: number;
};

export type JsonNode =
  | { kind: "object"; loc: Loc; entries: { key: string; keyLoc: Loc; value: JsonNode }[] }
  | { kind: "array"; loc: Loc; items: JsonNode[] }
  | { kind: "string"; loc: Loc; value: string; raw: boolean }
  | { kind: "number"; loc: Loc; value: number }
  | { kind: "boolean"; loc: Loc; value: boolean }
  | { kind: "null"; loc: Loc };

export class JsonError extends Error {
  constructor(
    message: string,
    readonly line: number,
    readonly col: number,
  ) {
    super(message);
  }
}

export function parseJson(text: string): JsonNode {
  let i = 0;
  let line = 1;
  let lineStart = 0;

  const fail = (message: string, at = i): never => {
    // Recount up to `at`, which may be behind the cursor.
    let l = 1;
    let s = 0;
    for (let k = 0; k < at && k < text.length; k++) {
      if (text.charCodeAt(k) === 10) {
        l++;
        s = k + 1;
      }
    }
    throw new JsonError(message, l, at - s + 1);
  };
  const here = () => ({ start: i, line, col: i - lineStart + 1 });
  const close = (s: { start: number; line: number; col: number }): Loc => ({ ...s, end: i });

  const space = () => {
    while (i < text.length) {
      const c = text.charCodeAt(i);
      if (c === 10) {
        line++;
        lineStart = ++i;
      } else if (c === 32 || c === 9 || c === 13) i++;
      else break;
    }
  };

  const describe = (c: string | undefined) => (c === undefined ? "the end of the text" : `"${c}"`);

  const string = (): { value: string; raw: boolean } => {
    // At the opening quote.
    i++;
    let out = "";
    let raw = true;
    while (true) {
      if (i >= text.length) fail("This string is never closed: a quote (\") is missing.");
      const c = text[i];
      if (c === '"') {
        i++;
        return { value: out, raw };
      }
      if (c === "\n") fail("A string cannot run over the end of a line: a quote (\") is missing.");
      if (c === "\\") {
        raw = false;
        const e = text[i + 1];
        const simple: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
        if (e in simple) {
          out += simple[e];
          i += 2;
        } else if (e === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
          out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
          i += 6;
        } else fail(`"\\${e ?? ""}" is not an escape JSON knows.`);
        continue;
      }
      if (c.charCodeAt(0) < 32) fail("A control character inside a string.");
      out += c;
      i++;
    }
  };

  const value = (): JsonNode => {
    space();
    const s = here();
    const c = text[i];
    if (c === "{") {
      i++;
      const entries: { key: string; keyLoc: Loc; value: JsonNode }[] = [];
      space();
      if (text[i] === "}") {
        i++;
        return { kind: "object", loc: close(s), entries };
      }
      while (true) {
        space();
        if (text[i] !== '"') {
          if (text[i] === "}") fail("A comma before \"}\": JSON allows no trailing comma.", lastComma);
          fail(`Expected a key in quotes, found ${describe(text[i])}.`);
        }
        const ks = here();
        const key = string().value;
        const keyLoc = close(ks);
        if (entries.some((e) => e.key === key)) fail(`The key "${key}" appears twice in this object.`, ks.start);
        space();
        if (text[i] !== ":") fail(`Expected ":" after the key "${key}", found ${describe(text[i])}.`);
        i++;
        entries.push({ key, keyLoc, value: value() });
        space();
        if (text[i] === ",") {
          lastComma = i;
          i++;
          continue;
        }
        if (text[i] === "}") {
          i++;
          return { kind: "object", loc: close(s), entries };
        }
        fail(`Expected "," or "}" after a value, found ${describe(text[i])}.`);
      }
    }
    if (c === "[") {
      i++;
      const items: JsonNode[] = [];
      space();
      if (text[i] === "]") {
        i++;
        return { kind: "array", loc: close(s), items };
      }
      while (true) {
        space();
        if (text[i] === "]") fail("A comma before \"]\": JSON allows no trailing comma.", lastComma);
        items.push(value());
        space();
        if (text[i] === ",") {
          lastComma = i;
          i++;
          continue;
        }
        if (text[i] === "]") {
          i++;
          return { kind: "array", loc: close(s), items };
        }
        fail(`Expected "," or "]" after a value, found ${describe(text[i])}.`);
      }
    }
    if (c === '"') {
      const { value: v, raw } = string();
      return { kind: "string", loc: close(s), value: v, raw };
    }
    const number = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i, i + 40));
    if (number && (c === "-" || (c >= "0" && c <= "9"))) {
      i += number[0].length;
      return { kind: "number", loc: close(s), value: Number(number[0]) };
    }
    for (const [word, node] of [
      ["true", { kind: "boolean", value: true }],
      ["false", { kind: "boolean", value: false }],
      ["null", { kind: "null" }],
    ] as const) {
      if (text.startsWith(word, i)) {
        i += word.length;
        return { ...node, loc: close(s) } as JsonNode;
      }
    }
    if (c === "'") fail("JSON strings take double quotes (\"), not single ones.");
    return fail(`Expected a value, found ${describe(c)}.`);
  };

  let lastComma = 0;
  const root = value();
  space();
  if (i < text.length) fail(`Unexpected ${describe(text[i])} after the end of the level.`);
  return root;
}

/** The node as a plain JavaScript value. */
export function plain(node: JsonNode): unknown {
  switch (node.kind) {
    case "object":
      return Object.fromEntries(node.entries.map((e) => [e.key, plain(e.value)]));
    case "array":
      return node.items.map(plain);
    case "null":
      return null;
    default:
      return node.value;
  }
}

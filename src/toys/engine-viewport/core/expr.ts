// Small expressions that animate a node's numbers over time, such as
// "sin(t * 0.8) * 2" for a light that swings. A recursive-descent parser
// turns the text into a tree of closures once; evaluating it each frame is a
// few function calls. No eval, no access to anything but t, pi and the
// functions listed here.

export type Expr = (t: number) => number;

export class ExprError extends Error {
  constructor(
    message: string,
    public at: number,
  ) {
    super(message);
  }
}

const FUNCS: Record<string, { n: number; f: (...a: number[]) => number }> = {
  sin: { n: 1, f: Math.sin },
  cos: { n: 1, f: Math.cos },
  tan: { n: 1, f: Math.tan },
  abs: { n: 1, f: Math.abs },
  sqrt: { n: 1, f: (x) => Math.sqrt(Math.max(x, 0)) },
  exp: { n: 1, f: Math.exp },
  floor: { n: 1, f: Math.floor },
  fract: { n: 1, f: (x) => x - Math.floor(x) },
  sign: { n: 1, f: Math.sign },
  min: { n: 2, f: Math.min },
  max: { n: 2, f: Math.max },
  pow: { n: 2, f: (a, b) => Math.pow(Math.abs(a), b) },
  mod: { n: 2, f: (a, b) => (b ? a - b * Math.floor(a / b) : 0) },
  step: { n: 2, f: (e, x) => (x < e ? 0 : 1) },
  clamp: { n: 3, f: (x, a, b) => Math.min(b, Math.max(a, x)) },
  mix: { n: 3, f: (a, b, t) => a + (b - a) * t },
  smoothstep: {
    n: 3,
    f: (a, b, x) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1)));
      return t * t * (3 - 2 * t);
    },
  },
};

export const EXPR_FUNCTIONS = Object.keys(FUNCS);

type Token = { kind: "num" | "id" | "op"; text: string; at: number };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (num) {
      out.push({ kind: "num", text: num[0], at: i });
      i += num[0].length;
      continue;
    }
    const id = /^[a-z_][a-z0-9_]*/i.exec(src.slice(i));
    if (id) {
      out.push({ kind: "id", text: id[0], at: i });
      i += id[0].length;
      continue;
    }
    if ("+-*/%^(),".includes(c)) {
      out.push({ kind: "op", text: c, at: i });
      i++;
      continue;
    }
    throw new ExprError(`Unexpected "${c}"`, i);
  }
  return out;
}

/** Parses an expression in t; throws ExprError with the position of the mistake. */
export function parseExpr(src: string): Expr {
  if (src.length > 200) throw new ExprError("Expression too long (200 characters at most)", 200);
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const at = () => tokens[pos]?.at ?? src.length;
  const take = (text?: string) => {
    const t = tokens[pos];
    if (!t || (text && t.text !== text)) throw new ExprError(text ? `Expected "${text}"` : "Unexpected end", at());
    pos++;
    return t;
  };

  // sum := product (("+" | "-") product)*
  const sum = (): Expr => {
    let left = product();
    while (peek()?.text === "+" || peek()?.text === "-") {
      const op = take().text;
      const l = left;
      const r = product();
      left = op === "+" ? (t) => l(t) + r(t) : (t) => l(t) - r(t);
    }
    return left;
  };
  // product := unary (("*" | "/" | "%") unary)*
  const product = (): Expr => {
    let left = unary();
    while (peek()?.text === "*" || peek()?.text === "/" || peek()?.text === "%") {
      const op = take().text;
      const l = left;
      const r = unary();
      left =
        op === "*"
          ? (t) => l(t) * r(t)
          : op === "/"
            ? (t) => {
                const d = r(t);
                return d ? l(t) / d : 0;
              }
            : (t) => {
                const d = r(t);
                return d ? l(t) - d * Math.floor(l(t) / d) : 0;
              };
    }
    return left;
  };
  // unary := "-" unary | power
  const unary = (): Expr => {
    if (peek()?.text === "-") {
      take();
      const u = unary();
      return (t) => -u(t);
    }
    if (peek()?.text === "+") {
      take();
      return unary();
    }
    return power();
  };
  // power := atom ("^" unary)?
  const power = (): Expr => {
    const base = atom();
    if (peek()?.text === "^") {
      take();
      const e = unary();
      return (t) => Math.pow(Math.abs(base(t)), e(t));
    }
    return base;
  };
  const atom = (): Expr => {
    const tok = peek();
    if (!tok) throw new ExprError("Unexpected end", src.length);
    if (tok.kind === "num") {
      take();
      const v = Number(tok.text);
      return () => v;
    }
    if (tok.text === "(") {
      take();
      const inner = sum();
      take(")");
      return inner;
    }
    if (tok.kind === "id") {
      take();
      if (tok.text === "t") return (t) => t;
      if (tok.text === "pi") return () => Math.PI;
      const fn = FUNCS[tok.text];
      if (!fn) throw new ExprError(`Unknown name "${tok.text}"`, tok.at);
      take("(");
      const args: Expr[] = [sum()];
      while (peek()?.text === ",") {
        take();
        args.push(sum());
      }
      take(")");
      if (args.length !== fn.n)
        throw new ExprError(`${tok.text} takes ${fn.n} argument${fn.n > 1 ? "s" : ""}`, tok.at);
      const f = fn.f;
      if (args.length === 1) {
        const [a] = args;
        return (t) => f(a(t));
      }
      return (t) => f(...args.map((a) => a(t)));
    }
    throw new ExprError(`Unexpected "${tok.text}"`, tok.at);
  };

  if (!tokens.length) throw new ExprError("Empty expression", 0);
  const e = sum();
  if (pos < tokens.length) throw new ExprError(`Unexpected "${tokens[pos].text}"`, tokens[pos].at);
  return (t) => {
    const v = e(t);
    return Number.isFinite(v) ? v : 0;
  };
}

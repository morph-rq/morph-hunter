// A small, safe expression language for genome quantities and cash-flow lines.
// Models write expressions; this code evaluates them. Nothing here can run arbitrary code.

export type Ast =
  | { t: "num"; v: number }
  | { t: "id"; name: string }
  | { t: "un"; op: "-" | "!"; a: Ast }
  | { t: "bin"; op: string; a: Ast; b: Ast }
  | { t: "call"; fn: string; args: Ast[] };

export class ExprError extends Error {}

const FUNCTIONS: Record<string, { arity: [number, number]; fn: (...a: number[]) => number }> = {
  min: { arity: [1, 16], fn: (...a) => Math.min(...a) },
  max: { arity: [1, 16], fn: (...a) => Math.max(...a) },
  abs: { arity: [1, 1], fn: Math.abs },
  exp: { arity: [1, 1], fn: Math.exp },
  ln: { arity: [1, 1], fn: Math.log },
  log10: { arity: [1, 1], fn: Math.log10 },
  sqrt: { arity: [1, 1], fn: Math.sqrt },
  pow: { arity: [2, 2], fn: Math.pow },
  floor: { arity: [1, 1], fn: Math.floor },
  ceil: { arity: [1, 1], fn: Math.ceil },
  round: { arity: [1, 1], fn: Math.round },
  clamp: { arity: [3, 3], fn: (x, lo, hi) => Math.min(Math.max(x, lo), hi) },
  if: { arity: [3, 3], fn: (c, a, b) => (c !== 0 ? a : b) },
  /** 0 before `start`, rising linearly to 1 over `months` months. */
  ramp: { arity: [3, 3], fn: (t, start, months) => Math.min(Math.max((t - start + 1) / Math.max(months, 1), 0), 1) },
  /** 1 from month `start` on, 0 before. */
  step: { arity: [2, 2], fn: (t, start) => (t >= start ? 1 : 0) },
  /** Compound growth from month `start` at `rate` per month. */
  growth: { arity: [3, 3], fn: (t, start, rate) => Math.pow(1 + rate, Math.max(0, t - start)) },
  /** Compound decay from month `start` at `rate` per month. */
  decay: { arity: [3, 3], fn: (t, start, rate) => Math.pow(1 - rate, Math.max(0, t - start)) },
};

type Token = { k: "num" | "id" | "op" | "end"; v: string; at: number };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { i++; continue; }
    if ((ch >= "0" && ch <= "9") || (ch === "." && src[i + 1] >= "0" && src[i + 1] <= "9")) {
      const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
      if (!m) throw new ExprError(`bad number at ${i}`);
      out.push({ k: "num", v: m[0], at: i });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i))!;
      out.push({ k: "id", v: m[0], at: i });
      i += m[0].length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "==", "!=", "&&", "||"].includes(two)) { out.push({ k: "op", v: two, at: i }); i += 2; continue; }
    if ("+-*/^(),<>!".includes(ch)) { out.push({ k: "op", v: ch, at: i }); i++; continue; }
    throw new ExprError(`unexpected character "${ch}" at ${i}`);
  }
  out.push({ k: "end", v: "", at: src.length });
  return out;
}

const cache = new Map<string, Ast>();

export function parse(src: string): Ast {
  const hit = cache.get(src);
  if (hit) return hit;
  if (typeof src !== "string" || src.length > 2000) throw new ExprError("expression must be a string of at most 2000 characters");
  const toks = tokenize(src);
  let p = 0;
  const peek = (): Token => toks[p];
  const take = (v?: string): Token => {
    const tok = toks[p];
    if (v !== undefined && tok.v !== v) throw new ExprError(`expected "${v}" at ${tok.at} in "${src}"`);
    p++;
    return tok;
  };
  const isOp = (v: string): boolean => peek().k === "op" && peek().v === v;
  const isWord = (v: string): boolean => peek().k === "id" && peek().v === v;

  const primary = (): Ast => {
    const tok = peek();
    if (tok.k === "num") { take(); return { t: "num", v: Number(tok.v) }; }
    if (tok.k === "id") {
      take();
      if (isOp("(")) {
        take("(");
        const args: Ast[] = [];
        if (!isOp(")")) {
          args.push(or());
          while (isOp(",")) { take(","); args.push(or()); }
        }
        take(")");
        const def = FUNCTIONS[tok.v];
        if (!def) throw new ExprError(`unknown function "${tok.v}"`);
        if (args.length < def.arity[0] || args.length > def.arity[1]) throw new ExprError(`"${tok.v}" takes ${def.arity[0]} to ${def.arity[1]} arguments`);
        return { t: "call", fn: tok.v, args };
      }
      return { t: "id", name: tok.v };
    }
    if (isOp("(")) { take("("); const e = or(); take(")"); return e; }
    throw new ExprError(`unexpected "${tok.v || "end"}" at ${tok.at} in "${src}"`);
  };
  const power = (): Ast => {
    const base = primary();
    if (isOp("^")) { take(); return { t: "bin", op: "^", a: base, b: unary() }; }
    return base;
  };
  const unary = (): Ast => {
    if (isOp("-")) { take(); return { t: "un", op: "-", a: unary() }; }
    if (isOp("!") || isWord("not")) { take(); return { t: "un", op: "!", a: unary() }; }
    return power();
  };
  const mul = (): Ast => {
    let left = unary();
    while (isOp("*") || isOp("/")) { const op = take().v; left = { t: "bin", op, a: left, b: unary() }; }
    return left;
  };
  const add = (): Ast => {
    let left = mul();
    while (isOp("+") || isOp("-")) { const op = take().v; left = { t: "bin", op, a: left, b: mul() }; }
    return left;
  };
  const cmp = (): Ast => {
    let left = add();
    while (peek().k === "op" && ["<", ">", "<=", ">=", "==", "!="].includes(peek().v)) {
      const op = take().v;
      left = { t: "bin", op, a: left, b: add() };
    }
    return left;
  };
  const and = (): Ast => {
    let left = cmp();
    while (isOp("&&") || isWord("and")) { take(); left = { t: "bin", op: "&&", a: left, b: cmp() }; }
    return left;
  };
  function or(): Ast {
    let left = and();
    while (isOp("||") || isWord("or")) { take(); left = { t: "bin", op: "||", a: left, b: and() }; }
    return left;
  }
  const ast = or();
  if (peek().k !== "end") throw new ExprError(`unexpected "${peek().v}" at ${peek().at} in "${src}"`);
  cache.set(src, ast);
  return ast;
}

/** Names an expression reads, without function names and the keywords. */
export function dependencies(src: string): string[] {
  const out = new Set<string>();
  const walk = (a: Ast): void => {
    if (a.t === "id") out.add(a.name);
    else if (a.t === "un") walk(a.a);
    else if (a.t === "bin") { walk(a.a); walk(a.b); }
    else if (a.t === "call") a.args.forEach(walk);
  };
  walk(parse(src));
  return [...out];
}

export type Evaluator = (i: number, t: number) => number;

/**
 * Compile an expression into a function of (draw index, month). `resolve` supplies each name as such a function,
 * so quantities can be columns of draws and `t` the month.
 */
export function compile(src: string, resolve: (name: string) => Evaluator): Evaluator {
  const build = (a: Ast): Evaluator => {
    switch (a.t) {
      case "num": { const v = a.v; return () => v; }
      case "id": return a.name === "t" ? (_i, t) => t : resolve(a.name);
      case "un": {
        const f = build(a.a);
        return a.op === "-" ? (i, t) => -f(i, t) : (i, t) => (f(i, t) === 0 ? 1 : 0);
      }
      case "bin": {
        const f = build(a.a), g = build(a.b);
        switch (a.op) {
          case "+": return (i, t) => f(i, t) + g(i, t);
          case "-": return (i, t) => f(i, t) - g(i, t);
          case "*": return (i, t) => f(i, t) * g(i, t);
          case "/": return (i, t) => f(i, t) / g(i, t);
          case "^": return (i, t) => Math.pow(f(i, t), g(i, t));
          case "<": return (i, t) => (f(i, t) < g(i, t) ? 1 : 0);
          case ">": return (i, t) => (f(i, t) > g(i, t) ? 1 : 0);
          case "<=": return (i, t) => (f(i, t) <= g(i, t) ? 1 : 0);
          case ">=": return (i, t) => (f(i, t) >= g(i, t) ? 1 : 0);
          case "==": return (i, t) => (f(i, t) === g(i, t) ? 1 : 0);
          case "!=": return (i, t) => (f(i, t) !== g(i, t) ? 1 : 0);
          case "&&": return (i, t) => (f(i, t) !== 0 && g(i, t) !== 0 ? 1 : 0);
          case "||": return (i, t) => (f(i, t) !== 0 || g(i, t) !== 0 ? 1 : 0);
          default: throw new ExprError(`unknown operator ${a.op}`);
        }
      }
      case "call": {
        const def = FUNCTIONS[a.fn];
        const args = a.args.map(build);
        if (args.length === 1) { const x = args[0]; return (i, t) => def.fn(x(i, t)); }
        if (args.length === 2) { const x = args[0], y = args[1]; return (i, t) => def.fn(x(i, t), y(i, t)); }
        if (args.length === 3) { const x = args[0], y = args[1], z = args[2]; return (i, t) => def.fn(x(i, t), y(i, t), z(i, t)); }
        return (i, t) => def.fn(...args.map((f) => f(i, t)));
      }
    }
  };
  return build(parse(src));
}

/** Evaluate once with plain numbers. */
export function evaluate(src: string, values: Record<string, number>, t = 0): number {
  // `t` always means the month. A value given under that name would be passed over without a word.
  if (Object.hasOwn(values, "t")) throw new ExprError(`"t" is the month and cannot be given as a value; use another name`);
  const fn = compile(src, (name) => {
    // Own names only: `toString` or `constructor` are not values somebody gave.
    if (!Object.hasOwn(values, name)) throw new ExprError(`unknown name "${name}" in "${src}"`);
    const v = values[name];
    return () => v;
  });
  return fn(0, t);
}

export function usesTime(src: string): boolean {
  return dependencies(src).includes("t");
}

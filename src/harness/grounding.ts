// A model must not be the source of a figure. Before a model's words reach the person, every number in them is
// traced to something the model was actually given: the person's own messages, or what a tool returned. A number
// that cannot be traced is not shown.

export type Figure = { raw: string; value: number; marked: boolean };

const NUMBER = /(?<![\w.])([£$€₸₽¥]|(?:USD|GBP|EUR|KZT|RUB|JPY|CAD|AUD|CHF)\s?)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(\s?(?:k|m|bn|thousand|million|billion)\b)?(\s?%|\s?percent\b)?/gi;
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };

/** Every number in a text. `marked` is true for money, percentages, decimals and scaled numbers. */
export function figures(text: string): Figure[] {
  const out: Figure[] = [];
  for (const m of text.matchAll(NUMBER)) {
    const base = Number(m[2].replace(/,/g, ""));
    if (!Number.isFinite(base)) continue;
    const scale = m[3] ? SCALE[m[3].trim().toLowerCase()] ?? 1 : 1;
    out.push({ raw: m[0].trim(), value: base * scale, marked: Boolean(m[1] || m[3] || m[4]) || m[2].includes(".") });
  }
  return out;
}

const sig = (x: number, n: number): number => (x === 0 ? 0 : Number(x.toPrecision(n)));
const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Is `v` one of the given values, possibly rounded, or the same share written as a percentage? */
function traced(v: number, given: number[], exact: boolean): boolean {
  for (const g of given) {
    for (const x of [g, g * 100, g / 100]) {
      if (close(v, x)) return true;
      // In words to the person a model may round a figure it was given. It may not sharpen one.
      if (!exact) for (const n of [1, 2, 3]) if (close(v, sig(x, n))) return true;
    }
  }
  return false;
}

/**
 * The figures in `reply` that appear nowhere in `given`. Small whole numbers written bare (a count of ideas, a
 * list number) and years pass: they are not estimates.
 */
export function untraced(reply: string, given: string[]): Figure[] {
  const have = given.flatMap((t) => figures(t).map((f) => f.value));
  return figures(reply).filter((f) => {
    if (!f.marked && Number.isInteger(f.value) && (f.value <= 12 || (f.value >= 1900 && f.value <= 2100))) return false;
    return !traced(f.value, have, false);
  });
}

/**
 * Is this number, exactly, in what was given? This is the rule for what goes into a calculation: rounding 35 to
 * 40 is harmless in a sentence and wrong as an input.
 */
export function givenExactly(value: number, given: string[]): boolean {
  return traced(value, given.flatMap((t) => figures(t).map((f) => f.value)), true);
}

/** `reply` without the sentences that hold an untraced figure, and how many figures went with them. */
export function withoutUntraced(reply: string, given: string[]): { text: string; removed: number } {
  const bad = untraced(reply, given);
  if (bad.length === 0) return { text: reply, removed: 0 };
  const parts = reply.split(/(?<=[.!?])\s+|\n+/);
  const kept = parts.filter((p) => !bad.some((f) => p.includes(f.raw)));
  return { text: kept.join(" ").trim(), removed: bad.length };
}

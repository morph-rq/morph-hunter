// A model must not be the source of a figure. Before a model's words reach the person, every number in them is
// traced to something the model was actually given: the person's own messages, or what a tool returned. A number
// that cannot be traced is not shown.
//
// Traced means more than "the digits appear somewhere". A figure has a kind (money, a percentage, a length of
// time, a bare number) and a sign, and both have to agree with the figure it is traced to: an amount is not traced
// to a percentage, hours are not traced to money, and a loss is not traced to a sentence that calls it a gain.

export type Unit = "money" | "percent" | "time" | "date" | "plain";
export type Figure = {
  raw: string;
  /** The size of the number, without its sign. For a date, the day of the month. */
  value: number;
  /** True for money, percentages, decimals and scaled numbers: a figure that is plainly an estimate, not a count. */
  marked: boolean;
  unit: Unit;
  /** The currency, as a code, when one was written. "$" stands for any dollar. */
  currency?: string;
  /** Written with a minus sign. */
  negative: boolean;
  /** Where it starts in the text. */
  at: number;
  /** Why it was refused, on a figure that `untraced` returns. */
  why?: "not-given" | "sign";
};

const CODES = "USD|GBP|EUR|KZT|RUB|JPY|CAD|AUD|CHF";
const MONEY_WORDS = "pounds?|quid|dollars?|euros?|tenge|roubles?|rubles?|yen";
const TIME_WORDS = "hours?|hrs?|minutes?|mins?|days?|weeks?|months?|years?";
const NUMBER = new RegExp(
  String.raw`(?<![\w.])([-−])?([£$€₸₽¥]|(?:${CODES})\s?)?([-−])?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(\s?(?:k|m|bn|thousand|million|billion)\b)?(\s?%|\s?percent\b|\s?per cent\b)?(?:\s?(${CODES}|${MONEY_WORDS})\b)?(?:\s?(${TIME_WORDS})\b)?`,
  "gi",
);
const DATE = /(?<![\w.-])\d{4}-(\d{2})-(\d{2})(?![\w-])/g;
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };
const SYMBOL: Record<string, string> = { "£": "GBP", "$": "$", "€": "EUR", "₸": "KZT", "₽": "RUB", "¥": "JPY" };

function currencyOf(written: string | undefined): string | undefined {
  const w = written?.trim().toLowerCase();
  if (!w) return undefined;
  if (SYMBOL[w]) return SYMBOL[w];
  if (/^pounds?$|^quid$/.test(w)) return "GBP";
  if (/^dollars?$/.test(w)) return "$";
  if (/^euros?$/.test(w)) return "EUR";
  if (w === "tenge") return "KZT";
  if (/^roubles?$|^rubles?$/.test(w)) return "RUB";
  if (w === "yen") return "JPY";
  return w.toUpperCase();
}

const DOLLARS = new Set(["$", "USD", "CAD", "AUD"]);
const sameCurrency = (a?: string, b?: string): boolean => !a || !b || a === b || ((a === "$" || b === "$") && DOLLARS.has(a) && DOLLARS.has(b));

// Numbers written as words. Fractions and multiples in words ("half", "a third", "double") are not read.
const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BIG: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9 };
const WORD = `(?:${[...Object.keys(ONES), ...Object.keys(TENS), "hundred", ...Object.keys(BIG)].join("|")})`;
const WORDS = new RegExp(
  String.raw`(?<![\w-])(?:an?\s+(?=hundred\b|thousand\b|million\b|billion\b))?${WORD}(?:(?:\s+and\s+|[\s-]+)${WORD})*(?![\w-])(\s?(?:percent|per cent)\b)?(?:\s?(${MONEY_WORDS})\b)?(?:\s?(${TIME_WORDS})\b)?`,
  "gi",
);

/** The numbers a run of number words spells. "Fifty-fifty" is two numbers, "two hundred and five" is one. */
function spelled(tokens: string[]): number[] {
  const out: number[] = [];
  let total = 0, current = 0, last: "none" | "ones" | "tens" | "hundred" | "big" = "none", open = false;
  const flush = (): void => { if (open) out.push(total + current); total = 0; current = 0; last = "none"; open = false; };
  for (const t of tokens) {
    if (t in ONES) {
      const v = ONES[t];
      if (!(last === "none" || last === "hundred" || last === "big" || (last === "tens" && v >= 1 && v <= 9))) flush();
      current += v; last = "ones";
    } else if (t in TENS) {
      if (!(last === "none" || last === "hundred" || last === "big")) flush();
      current += TENS[t]; last = "tens";
    } else if (t === "hundred") {
      if (last === "hundred" || last === "big") flush();
      current = (current || 1) * 100; last = "hundred";
    } else if (t in BIG) {
      total += (current || 1) * BIG[t]; current = 0; last = "big";
    } else continue;
    open = true;
  }
  flush();
  return out;
}

/** Every number in a text, in digits or in words, in the order written. */
export function figures(text: string): Figure[] {
  const out: Figure[] = [];
  const digits: [number, number][] = [], dates: [number, number][] = [];
  // A date is not three numbers. It is kept as one thing, so that "2026-10-30" does not let "£30" through.
  for (const m of text.matchAll(DATE)) {
    dates.push([m.index, m.index + m[0].length]);
    out.push({ raw: m[0], value: Number(m[2]), marked: false, unit: "date", negative: false, at: m.index });
  }
  for (const m of text.matchAll(NUMBER)) {
    const base = Number(m[4].replace(/,/g, ""));
    if (!Number.isFinite(base)) continue;
    if (dates.some(([from, to]) => m.index < to && m.index + m[0].length > from)) continue;
    digits.push([m.index, m.index + m[0].length]);
    const scale = m[5] ? SCALE[m[5].trim().toLowerCase()] ?? 1 : 1;
    const currency = currencyOf(m[2] ?? m[7]);
    // A minus sign is a sign only where a number can begin: "10-20" is a range and ")-3" a subtraction.
    const lead = m[1] ? text[m.index - 1] : undefined;
    const negative = Boolean(m[3]) || (Boolean(m[1]) && (lead === undefined || /[\s([{:=,;*|>"'“‘]/.test(lead)));
    const unit: Unit = currency ? "money" : m[6] ? "percent" : m[8] ? "time" : "plain";
    const start = m.index + (m[1] && !negative ? 1 : 0);
    out.push({
      raw: text.slice(start, m.index + m[0].length).trim(), value: base * scale,
      marked: Boolean(currency || m[5] || m[6]) || m[4].includes("."),
      unit, ...(currency ? { currency } : {}), negative, at: start,
    });
  }
  for (const m of text.matchAll(WORDS)) {
    // "2 million" is one number, read above.
    if (digits.some(([from, to]) => m.index < to && m.index + m[0].length > from)) continue;
    const tokens = m[0].toLowerCase().split(/[\s-]+/);
    const values = spelled(tokens);
    const currency = currencyOf(m[2]);
    const unit: Unit = currency ? "money" : m[1] ? "percent" : m[3] ? "time" : "plain";
    for (const value of values) out.push({ raw: m[0].trim(), value, marked: unit === "money" || unit === "percent", unit, ...(currency ? { currency } : {}), negative: false, at: m.index });
  }
  return out.sort((a, b) => a.at - b.at);
}

const sig = (x: number, n: number): number => (x === 0 ? 0 : Number(x.toPrecision(n)));
const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const fraction = (g: Figure): boolean => g.value > 0 && g.value < 1;

/**
 * The values a figure of this kind may be traced to in `g`: the number itself where the kinds agree, and a share
 * written the other way (0.31 for 31%). Money is traced to money in the same currency or to a bare number, never
 * to a percentage, a length of time or a date; a percentage to a percentage or a decimal share; a length of time
 * to a length of time or a bare number.
 */
function reachable(f: Figure, g: Figure): number[] {
  switch (f.unit) {
    case "money": return (g.unit === "money" && sameCurrency(f.currency, g.currency)) || g.unit === "plain" ? [g.value] : [];
    case "percent": return g.unit === "percent" ? [g.value] : g.unit === "plain" && fraction(g) ? [g.value * 100] : [];
    case "time": return g.unit === "time" || g.unit === "plain" ? [g.value] : [];
    // A date written out ("30 October") is traced to the day of a date that was given.
    case "plain": return g.unit === "percent" ? [g.value, g.value / 100] : g.unit === "plain" && fraction(g) ? [g.value, g.value * 100] : g.unit === "date" && f.marked ? [] : [g.value];
    case "date": return [];
  }
}

/** How a reply may round. Two figures or more always; one only where the sentence says it is rounding. */
function sameValue(v: number, x: number, mode: "exact" | "said" | "said-roughly"): boolean {
  if (close(v, x)) return true;
  if (mode === "exact") return false;
  // In words to the person a model may round a figure it was given. It may not sharpen one.
  for (let n = mode === "said-roughly" ? 1 : 2; n <= 6; n++) if (close(v, sig(x, n))) return true;
  return false;
}

/** A bare whole number that reads as a year. It is traced to only as itself: 2026 does not round to £2,000. */
const yearish = (g: Figure): boolean => !g.marked && g.unit === "plain" && Number.isInteger(g.value) && g.value >= 1900 && g.value <= 2100;

const SENTENCE_END = /(?<=[.!?])\s+|\n+/g;

/**
 * The words that belong to each figure: from the figure before it (or the start of its sentence) up to it, and
 * from it to the figure after (or the end of its sentence). "It loses £240 at worst and earns £1,500 at best"
 * says "loses" of the first figure only.
 */
function around(text: string, figs: Figure[]): { before: string; after: string; joined: boolean }[] {
  const ends: number[] = [];
  for (const m of text.matchAll(SENTENCE_END)) ends.push(m.index, m.index + m[0].length);
  return figs.map((f, k) => {
    let start = 0, end = text.length;
    for (let e = 0; e < ends.length; e += 2) {
      if (ends[e + 1] <= f.at) start = ends[e + 1];
      else if (ends[e] >= f.at) { end = ends[e]; break; }
    }
    const prev = figs[k - 1], next = figs[k + 1];
    const from = prev && prev.at + prev.raw.length > start && prev.at < f.at ? prev.at + prev.raw.length : start;
    const to = next && next.at < end && next.at > f.at ? next.at : end;
    const before = text.slice(from, f.at), after = text.slice(Math.min(f.at + f.raw.length, to), to);
    // "a loss of £210 to £360": the second figure is the other end of the first one's range.
    return { before, after, joined: from !== start && /^\s*(?:to|and|or|[-–—])\s*$/i.test(before) };
  });
}

const lastWords = (s: string, n: number): string => s.trim().split(/\s+/).slice(-n).join(" ");
const firstWords = (s: string, n: number): string => s.trim().split(/\s+/).slice(0, n).join(" ");

const ROUGHLY = /\b(?:about|around|roughly|approximately|approx|nearly|almost|some|circa|close to|just under|just over)\b|[~≈]/i;
const ROUGHLY_AFTER = /\b(?:or so|or thereabouts|give or take|roughly|approximately)\b/i;
const LOSS = /\b(?:lose|loses|losing|lost|loss|losses|negative|minus|deficit|shortfall|behind|down|short|worse off|out of pocket|in the red|cost|costs|costing|below zero)\b/i;
const LOSS_AFTER = /\b(?:loss|behind|down|short|worse off|out of pocket|in the red|negative|deficit|shortfall|below zero)\b/i;

/** For each figure of a text: does its sentence say it is rounded, and does it say it is a loss? */
function readings(text: string, figs: Figure[]): { rough: boolean; loss: boolean; ownLoss: boolean }[] {
  const ctx = around(text, figs);
  const out: { rough: boolean; loss: boolean; ownLoss: boolean }[] = [];
  figs.forEach((f, k) => {
    const c = ctx[k];
    const rough = ROUGHLY.test(lastWords(c.before, 4)) || ROUGHLY_AFTER.test(firstWords(c.after, 3)) || (c.joined && out[k - 1].rough);
    const ownLoss = f.negative || LOSS.test(lastWords(c.before, 6)) || LOSS_AFTER.test(firstWords(c.after, 3));
    out.push({ rough, ownLoss, loss: ownLoss || (c.joined && out[k - 1].loss) });
  });
  return out;
}

/**
 * A text with a minus sign put on every figure its own sentence calls a loss. An earlier reply is given to the
 * next one in this form, so that "£420 behind" in one reply does not become "£420" for the next to call a gain.
 */
export function withSigns(text: string): string {
  let out = text;
  const figs = figures(text), read = readings(text, figs);
  // Only a figure that has the word for itself: the far end of a range is left as written.
  for (let k = figs.length - 1; k >= 0; k--) {
    const f = figs[k];
    if (!f.negative && f.unit !== "date" && read[k].ownLoss) out = `${out.slice(0, f.at)}−${out.slice(f.at)}`;
  }
  return out;
}

/**
 * The figures in `reply` that cannot be traced to `given`, each with the reason. Small whole numbers written bare
 * (a count of ideas, a list number) and years pass: they are not estimates.
 *
 * A figure given only with a minus sign has to be said as a loss: with a minus sign, or with a word for losing
 * next to it. A figure the reply writes with a minus sign has to have been given with one.
 */
export function untraced(reply: string, given: string[]): Figure[] {
  const have = given.flatMap((t) => figures(t));
  const out: Figure[] = [];
  const said = figures(reply), read = readings(reply, said);
  for (const [k, f] of said.entries()) {
    if (f.unit === "date") continue; // dates are not checked
    if (!f.marked && !f.negative && f.unit !== "time" && Number.isInteger(f.value) && (f.value <= 12 || (f.value >= 1900 && f.value <= 2100))) continue;
    if (!f.marked && !f.negative && f.unit === "time" && Number.isInteger(f.value) && f.value <= 12 && !have.some((g) => g.unit === "time")) continue;
    const mode = read[k].rough ? "said-roughly" : "said";
    const matches = have.filter((g) => reachable(f, g).some((x) => sameValue(f.value, x, yearish(g) ? "exact" : mode)));
    if (matches.length === 0) { out.push({ ...f, why: "not-given" }); continue; }
    if (!matches.some((g) => (g.negative ? read[k].loss : !f.negative))) out.push({ ...f, why: "sign" });
  }
  return out;
}

/**
 * Is this number, exactly, in what was given? This is the rule for what goes into a calculation: rounding 35 to
 * 40 is harmless in a sentence and wrong as an input. A share may be put in either way, as 0.31 or as 31.
 */
export function givenExactly(value: number, given: string[]): boolean {
  const f: Figure = { raw: String(value), value: Math.abs(value), marked: false, unit: "plain", negative: value < 0, at: 0 };
  return given.some((t) => figures(t).some((g) => reachable(f, g).some((x) => sameValue(f.value, x, "exact"))));
}

/** `reply` without the sentences that hold an untraced figure, and how many figures went with them. */
export function withoutUntraced(reply: string, given: string[]): { text: string; removed: number } {
  const bad = untraced(reply, given);
  if (bad.length === 0) return { text: reply, removed: 0 };
  const kept: string[] = [];
  let start = 0;
  const take = (end: number): void => {
    const part = reply.slice(start, end);
    if (part.trim() && !bad.some((f) => f.at >= start && f.at < end)) kept.push(part.trim());
  };
  for (const m of reply.matchAll(SENTENCE_END)) { take(m.index); start = m.index + m[0].length; }
  take(reply.length);
  return { text: kept.join(" ").trim(), removed: bad.length };
}

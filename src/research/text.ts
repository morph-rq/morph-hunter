// Text handling shared by retrieval, extraction and the citation check.

/** Characters that draw nothing and can hide instructions or change what a reader sees. Built from code points. */
const INVISIBLE = new RegExp(
  "[" + [[0x200b, 0x200f], [0x202a, 0x202e], [0x2060, 0x2064], [0x2066, 0x2069], [0xfeff, 0xfeff], [0x00ad, 0x00ad]]
    .map(([a, b]) => `\\u{${a.toString(16)}}-\\u{${b.toString(16)}}`).join("") + "\\u{E0000}-\\u{E007F}]", "gu");

/** Text as a person would see it: invisible characters removed, whitespace collapsed. */
export function plain(text: string): string {
  return text.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
}

export function hasHiddenCharacters(text: string): boolean {
  INVISIBLE.lastIndex = 0;
  return INVISIBLE.test(text);
}

const STOP = new Set("a an the of to in on for and or is are was were be by with at as it its this that from what how do does which per your you my i we they their them not no yes can will would should could".split(" "));

export function stem(word: string): string {
  let w = word.toLowerCase();
  if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
  else if (w.length > 4 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  // "price", "priced" and "prices" are one word to a reader.
  if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? []).filter((w) => !STOP.has(w)).map(stem).filter((w) => w.length > 1 && !STOP.has(w));
}

/** Share of a phrase's words that appear in a set of words. */
export function coverage(phrase: string, words: Set<string>): number {
  const t = tokens(phrase);
  if (t.length === 0) return 0;
  return t.filter((w) => words.has(w)).length / t.length;
}

export function shingles(text: string, size = 5): Set<string> {
  const t = tokens(text);
  const out = new Set<string>();
  for (let i = 0; i + size <= t.length; i++) out.add(t.slice(i, i + size).join(" "));
  return out;
}

/** How much of the smaller text's wording appears in the larger one. Copies with a new headline score near 1. */
export function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let n = 0;
  for (const s of small) if (large.has(s)) n++;
  return n / small.size;
}

/** Okapi BM25 over a fixed set of documents. */
export class Bm25<T> {
  private readonly docs: { item: T; tf: Map<string, number>; length: number }[] = [];
  private readonly df = new Map<string, number>();
  private avg = 0;

  constructor(items: T[], text: (item: T) => string) {
    for (const item of items) {
      const tf = new Map<string, number>();
      const t = tokens(text(item));
      for (const w of t) tf.set(w, (tf.get(w) ?? 0) + 1);
      for (const w of tf.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1);
      this.docs.push({ item, tf, length: t.length });
    }
    this.avg = this.docs.reduce((s, d) => s + d.length, 0) / Math.max(1, this.docs.length);
  }

  search(query: string, limit: number, keep: (item: T) => boolean = () => true): { item: T; score: number }[] {
    const q = [...new Set(tokens(query))];
    const N = this.docs.length, k1 = 1.4, b = 0.75;
    const scored: { item: T; score: number }[] = [];
    for (const d of this.docs) {
      if (!keep(d.item)) continue;
      let score = 0;
      for (const w of q) {
        const f = d.tf.get(w);
        if (!f) continue;
        const n = this.df.get(w)!;
        score += Math.log(1 + (N - n + 0.5) / (n + 0.5)) * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / this.avg)));
      }
      if (score > 0) scored.push({ item: d.item, score });
    }
    return scored.sort((x, y) => y.score - x.score).slice(0, limit);
  }
}

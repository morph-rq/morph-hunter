// Finding the answer to a research question in a document, without a model, and checking any citation, whoever
// produced it, against the document itself.

import type { ResearchQuestion } from "../genome/types.ts";
import { findMoney, parseNumber, sentences } from "../profile/extract.ts";
import { coverage, plain, tokens } from "./text.ts";

export type Answer = {
  value?: number;
  stance: "supports" | "refutes";
  /** The sentence the answer was read from, exactly as it stands in the document. */
  quote: string;
  /** Every number the value was computed from; each must be visible in the quote. */
  numbers: number[];
};
export type Miss = { reason: "no-relevant-sentence" | "no-number" | "other-currency" };

const RANGE = /\b(?:to|and|or)\b|[-–—]/;

function numbersOf(sentence: string, unit: ResearchQuestion["unit"], currency: string): { values: number[]; otherCurrency: boolean } {
  if (unit.startsWith("money")) {
    const all = findMoney(sentence);
    const mine = all.filter((m) => m.currency === currency);
    if (unit === "money-per-hour" && !/\b(hour|hr|hourly)\b|\/ ?h\b/i.test(sentence)) return { values: [], otherCurrency: false };
    if (unit === "money-per-month" && !/\b(month|monthly|mo)\b/i.test(sentence)) return { values: [], otherCurrency: false };
    return { values: mine.map((m) => m.value), otherCurrency: mine.length === 0 && all.length > 0 };
  }
  if (unit === "percent") {
    const out: number[] = [];
    for (const m of sentence.matchAll(/(\d+(?:[.,]\d+)?)\s?(?:%|percent\b|per cent\b)/gi)) out.push(parseNumber(m[1]) / 100);
    for (const m of sentence.matchAll(/\b(?:one|1) in (\d{1,4})\b/gi)) out.push(1 / Number(m[1]));
    return { values: out.filter((v) => v >= 0 && v <= 1), otherCurrency: false };
  }
  const word = unit === "hours" ? "(?:hours?|hrs?)" : unit === "months" ? "months?" : null;
  const out: number[] = [];
  if (word) {
    for (const m of sentence.matchAll(new RegExp(`(\\d[\\d,.]*)\\s?${word}\\b`, "gi"))) out.push(parseNumber(m[1]));
  } else {
    // A count: a bare number that is not money, a percentage, a year or a date.
    for (const m of sentence.matchAll(/(?<![$€£₸₽₹¥\d.,])(\d[\d,.]*\d|\d)\s?(k|m|thousand|million)?\b(?!\s?(?:%|percent|per cent|usd|eur|gbp|kzt|dollars?|euros?))/gi)) {
      const v = parseNumber(m[1], m[2]);
      if (!m[2] && /^(19|20)\d\d$/.test(m[1])) continue;
      out.push(v);
    }
  }
  return { values: out, otherCurrency: false };
}

const DENIED = /\b(?:not|no longer|never|isn't|aren't|won't|wasn't|denied|false|untrue|rumou?rs?)\b/i;

/**
 * Read the answer to a question from a document. The first of the question's terms names the subject; it must
 * be in the sentence or the title, and the sentence must also carry another of the terms and a number in the
 * right unit. A range is read as its midpoint.
 */
export function extractAnswer(doc: { title: string; text: string }, question: ResearchQuestion, currency: string): Answer | Miss {
  const text = plain(doc.text);
  const title = new Set(tokens(doc.title));
  const [subject, ...rest] = question.terms;
  let best: { score: number; answer: Answer } | null = null;
  let sawRelevant = false, sawOther = false;
  for (const s of sentences(text)) {
    const words = new Set(tokens(s));
    const subjectHere = coverage(subject, words), subjectTitle = coverage(subject, title);
    if (Math.max(subjectHere, subjectTitle) < 0.5) continue;
    const others = rest.map((t) => coverage(t, words)).filter((c) => c >= 0.99).length;
    // "Yes" words beside the subject support a yes/no claim unless the sentence denies them; "no" words refute it.
    const no = question.unit === "boolean" && (question.against ?? []).some((t) => coverage(t, words) >= 0.99);
    if (rest.length > 0 && others === 0 && !no) continue;
    sawRelevant = true;
    let answer: Answer;
    if (question.unit === "boolean") {
      answer = { stance: no || DENIED.test(s) ? "refutes" : "supports", quote: s, numbers: [] };
    } else {
      const { values, otherCurrency } = numbersOf(s, question.unit, currency);
      if (otherCurrency) sawOther = true;
      if (values.length === 0) continue;
      const range = values.length === 2 && RANGE.test(s) && values[0] !== values[1] && Math.max(...values) / Math.max(1e-12, Math.min(...values)) < 5;
      const numbers = range ? values : [values[0]];
      answer = { value: range ? (values[0] + values[1]) / 2 : values[0], stance: "supports", quote: s, numbers };
    }
    const score = subjectHere * 2 + subjectTitle * 0.5 + others;
    if (!best || score > best.score) best = { score, answer };
  }
  if (best) return best.answer;
  return { reason: sawOther ? "other-currency" : sawRelevant ? "no-number" : "no-relevant-sentence" };
}

/**
 * The check every piece of evidence must pass, whether a heuristic or a model produced it: the quote is in the
 * document word for word, and every number it is said to carry is visible in the quote.
 */
export function verifyCitation(docText: string, quote: string, numbers: number[] = []): { ok: true } | { ok: false; why: string } {
  const text = plain(docText), q = plain(quote);
  if (q.length < 8) return { ok: false, why: "the quote is too short to check" };
  if (!text.includes(q)) return { ok: false, why: "the quote is not in the document" };
  const seen: number[] = [];
  for (const m of q.matchAll(/(\d[\d,.]*\d|\d)\s?(k|m|thousand|million|grand)?\b/gi)) seen.push(parseNumber(m[1], m[2]));
  for (const n of numbers) {
    const found = seen.some((v) => close(v, n) || close(v / 100, n) || (n !== 0 && close(1 / v, n)));
    if (!found) return { ok: false, why: `the number ${n} is not in the quote` };
  }
  return { ok: true };
}
const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

const SCAM = [
  /\bguaranteed\s+(?:returns?|profits?|income|earnings)\b/i, /\brisk[- ]free\b/i, /\bno (?:work|effort|experience|risk)\s+(?:needed|required|at all)\b/i,
  /\b(?:limited|only \d+)\s+(?:spots|seats|places)\b/i, /\b(?:dm|message|whatsapp|telegram)\s+me\b/i, /\bdouble your (?:money|investment)\b/i,
  /\b(?:earn|make)\s+[$€£]?\d[\d,]*\s?(?:k|usd|dollars)?\s+(?:a|per)\s+(?:day|week)\s+(?:from home|with no|without)\b/i, /\bsecret (?:method|system|formula)\b/i,
  /\b(?:act|join|sign up)\s+now\b/i, /\bpassive income\b.*\b(?:guaranteed|no work|autopilot)\b/i,
];
/** Phrases typical of offers that want the reader's money. They do not prove fraud; they lower trust. */
export function scamMarkers(text: string): string[] {
  const out: string[] = [];
  for (const re of SCAM) { const m = re.exec(text); if (m) out.push(m[0].toLowerCase()); }
  return out;
}

// Finding the answer to a research question in a document, without a model, and checking any citation, whoever
// produced it, against the document itself.

import type { ResearchQuestion } from "../genome/types.ts";
import { findMoney, parseNumber, sentences } from "../profile/extract.ts";
import { coverage, plain, stem, tokens } from "./text.ts";

export type Answer = {
  value?: number;
  stance: "supports" | "refutes";
  /** The sentence the answer was read from, exactly as it stands in the document. */
  quote: string;
  /** Every number the value was computed from; each must be visible in the quote. */
  numbers: number[];
};
export type Miss = { reason: "no-relevant-sentence" | "no-number" | "other-currency" | "several-numbers" | "not-stated" };

/** Two numbers with nothing between them but a joining word: "£110 to £130", "between 5 and 8", "20–30%". */
const RANGE = /\d\s?(?:k|m|%|percent|per cent)?\s*(?:(?:up\s+)?to|and|or|[-–—])\s*[$€£₸₽₹¥]?\s?\d/i;
/** A word that says a figure moved. With "from A to B" beside it, B is where the figure stands now. */
const MOVED = /\b(?:fell|falls?|fallen|drop(?:s|ped)?|rose|rises?|risen|increas(?:ed|es)|decreas(?:ed|es)|went|gone|grew|grown|cut|raised|lowered|reduced|climb(?:ed|s)|declin(?:ed|es)|chang(?:ed|es)|mov(?:ed|es)|jump(?:ed|s)|slid|(?:up|down)\s+from)\b/i;
const AFTER = (word: string): RegExp => new RegExp(`\\b${word}\\s+(?:(?:about|around|roughly|just|only|under|over|nearly|almost|an?|the)\\s+)?[$€£₸₽₹¥]?\\s?(\\d[\\d,.]*\\d|\\d)\\s?(k|m|thousand|million)?`, "gi");
/**
 * Of two figures in a sentence that says one became the other ("fell from $0.50 to $0.35", "rose to 40% from
 * 30%"), the one it stands at now. Null when the sentence does not say that of exactly these two.
 */
function movedTo(sentence: string, a: number, b: number): number | null {
  if (!MOVED.test(sentence)) return null;
  const after = (word: string): number[] => [...sentence.matchAll(AFTER(word))].map((m) => parseNumber(m[1], m[2]));
  const from = after("from"), to = after("to");
  const has = (list: number[], v: number): boolean => list.some((x) => close(x, v) || close(x / 100, v));
  if (has(from, a) && has(to, b)) return b;
  if (has(from, b) && has(to, a)) return a;
  return null;
}
/** The first number of "2 to 4 months", "5 or 6 hours", "2–4%", and of "between 2 and 4 months". It carries no unit of its own. */
const LEAD = "(?:(?<=\\bbetween\\s)(\\d[\\d,.]*)\\s?and\\s?|(\\d[\\d,.]*)\\s?(?:to|or|[-–—])\\s?)?";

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
    for (const m of sentence.matchAll(new RegExp(`${LEAD}(\\d+(?:[.,]\\d+)?)\\s?(?:%|percent\\b|per cent\\b)`, "gi"))) {
      const lead = m[1] ?? m[2];
      if (lead !== undefined) out.push(parseNumber(lead) / 100);
      out.push(parseNumber(m[3]) / 100);
    }
    for (const m of sentence.matchAll(/\b(?:one|1) in (\d{1,4})\b/gi)) out.push(1 / Number(m[1]));
    return { values: out.filter((v) => v >= 0 && v <= 1), otherCurrency: false };
  }
  const word = unit === "hours" ? "(?:hours?|hrs?)" : unit === "months" ? "months?" : null;
  const out: number[] = [];
  if (word) {
    for (const m of sentence.matchAll(new RegExp(`${LEAD}(\\d[\\d,.]*)\\s?${word}\\b`, "gi"))) {
      const lead = m[1] ?? m[2];
      if (lead !== undefined) out.push(parseNumber(lead));
      out.push(parseNumber(m[3]));
    }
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

// Reading a yes-or-no answer. A sentence counts only when it states the thing plainly. A question, a condition, a
// plan, a wish, a rumour or a possibility states nothing, and neither does a sentence whose words for yes and for no
// are both there. "Not" turns a statement round only when it stands just before the word it denies, in the same part
// of the sentence. Anything else is left unread: a missed sentence costs a little evidence, a misread one puts a
// false statement on the record with a real quote under it.

/** Where one statement in a sentence ends and another begins. */
// "yet" joins two statements only after a comma: in "not yet mandatory" it belongs to the denial.
const CLAUSE_BREAK = /[;:]|,?\s+(?:but|although|though|whereas|while|however)\s+|,\s+(?:and|so|which|who|as|because|since|yet)\s+/gi;
/** Before the word: it is asked, wished, planned, feared, reported at second hand or merely possible. */
const UNSURE_BEFORE = /\b(?:if|whether|unless|should|would|could|might|can|perhaps|possibly|maybe|reportedly|allegedly|supposedly|rumou?rs?|rumou?red|expect(?:s|ed|ing)?|plans?|planned|planning|propos(?:e|es|ed|al|als|ing)|consider(?:s|ed|ing)?|debat\w+|discuss\w*|call(?:s|ed|ing)?\s+for|want(?:s|ed|ing)?|urg(?:e|es|ed|ing)|ask(?:s|ed|ing)?|hop(?:e|es|ed|ing)|fear(?:s|ed|ing)?|likely|unlikely|assum(?:e|es|ed|ing)|suppos\w+|draft|wonder\w*|speculat\w+|claim(?:s|ed|ing)?|demand\w*|lobb(?:y|ies|ied|ying)|push(?:es|ed|ing)?\s+(?:for|to)|campaign\w*|petition\w*|threat\w+|aim(?:s|ed|ing)?|intend(?:s|ed|ing)?|seek(?:s|ing)?|sought|try(?:ing)?|tries|tried|attempt\w*|vot(?:e|es|ing)\s+on|ever)\b/i;
/** "may" the verb, not May the month. */
const MAY = /\bmay\b(?!\s+\d)/;
/** After the word: it holds only on a condition. */
const UNSURE_AFTER = /\b(?:if|unless|provided|subject\s+to|pending|only\s+once|depending)\b/i;
/** The sentence asks. */
const ASKS_IT = /\?\s*["'”’)]*$|^(?:will|would|could|should|is|are|was|were|does|do|did|has|have|can|might|may)\b/i;
/** A denial. It has to stand within a few words before what it denies. */
const DENIAL = /\b(?:not|never|no|nor|neither|cannot|without|denied|denies|deny|denying|ruled\s+out|rules\s+out|rule\s+out|ruling\s+out|refus(?:e|es|ed|ing)|reject(?:s|ed|ing)?|false|untrue|hardly|barely)\b|n['’]t\b/gi;
const NEAR = 5;
const IRREGULAR: Record<string, string> = { took: "take", taken: "take", came: "come", went: "go", gone: "go", became: "become", built: "build", made: "make", began: "begin", begun: "begin" };

type Word = { stem: string; at: number; end: number };
const wordsOf = (text: string): Word[] => [...text.toLowerCase().matchAll(/[a-z0-9][a-z0-9'’-]*/g)].map((m) => ({ stem: stem(IRREGULAR[m[0]] ?? m[0]), at: m.index, end: m.index + m[0].length }));

/** Every place a phrase stands in a sentence, word for word, allowing for endings ("takes effect", "took effect"). */
function placesOf(phrase: string, words: Word[]): { at: number; end: number }[] {
  const want = wordsOf(phrase).map((w) => w.stem);
  const out: { at: number; end: number }[] = [];
  if (want.length === 0) return out;
  for (let i = 0; i + want.length <= words.length; i++) {
    if (want.every((w, k) => words[i + k].stem === w)) out.push({ at: words[i].at, end: words[i + want.length - 1].end });
  }
  return out;
}

/**
 * What a sentence states about a yes-or-no claim: "supports", "refutes", or null when it states nothing plainly.
 * `yes` are the words that say it is so, `no` the words that say it is not.
 */
export function stanceOf(sentence: string, yes: string[], no: string[]): Answer["stance"] | null {
  if (ASKS_IT.test(sentence.trim())) return null;
  const words = wordsOf(sentence);
  const breaks = [0, ...[...sentence.matchAll(CLAUSE_BREAK)].flatMap((m) => [m.index, m.index + m[0].length]), sentence.length];
  const said = new Set<Answer["stance"]>();
  let unread = false;
  const read = (phrase: string, saysYes: boolean): void => {
    for (const place of placesOf(phrase, words)) {
      // The part of the sentence the phrase stands in.
      let from = 0, to = sentence.length;
      for (let i = 0; i + 1 < breaks.length; i += 2) if (breaks[i] <= place.at && place.end <= breaks[i + 1]) { from = breaks[i]; to = breaks[i + 1]; }
      const lead = sentence.slice(from, place.at), tail = sentence.slice(place.end, to);
      if (UNSURE_BEFORE.test(lead) || MAY.test(lead) || UNSURE_AFTER.test(tail) || ASKS_IT.test(sentence.slice(from, to).trim())) { unread = true; continue; }
      const denials = [...lead.matchAll(DENIAL)];
      if (denials.length === 0) { said.add(saysYes ? "supports" : "refutes"); continue; }
      const last = denials[denials.length - 1];
      const between = wordsOf(lead.slice(last.index + last[0].length)).length;
      // One denial just before the word turns it round. Two, or one a long way off, and nothing can be said.
      if (denials.length > 1 || between > NEAR) { unread = true; continue; }
      // "Not delayed" says it is not delayed. It does not say that it is in force.
      if (saysYes) said.add("refutes");
      else unread = true;
    }
  };
  for (const t of yes) read(t, true);
  for (const t of no) read(t, false);
  return said.size === 1 ? [...said][0] : null;
}

/**
 * Read the answer to a question from a document. The first of the question's terms names the subject; it must
 * be in the sentence or the title, and the sentence must also carry another of the terms (one that says what
 * the number is, not merely its unit) and a number in the right unit. A range is read as its midpoint.
 */
export function extractAnswer(doc: { title: string; text: string }, question: ResearchQuestion, currency: string): Answer | Miss {
  // Line by line: a line break ends a sentence, so a heading or a table row is never read into the next one.
  const text = doc.text.split(/\n+/).map(plain).filter(Boolean).join("\n");
  const title = new Set(tokens(doc.title));
  const [subject, ...rest] = question.terms;
  const meaning = rest.filter((t) => !/^per\s/i.test(t)), unitHints = rest.filter((t) => /^per\s/i.test(t));
  let best: { score: number; answer: Answer } | null = null;
  let sawRelevant = false, sawOther = false, sawSeveral = false, sawUnstated = false;
  for (const s of sentences(text)) {
    const words = new Set(tokens(s));
    const subjectHere = coverage(subject, words), subjectTitle = coverage(subject, title);
    if (Math.max(subjectHere, subjectTitle) < 0.5) continue;
    if ((question.must ?? []).some((m) => Math.max(coverage(m, words), coverage(m, title)) < 0.99)) continue;
    // "per hour" says what the number is measured in, not what it is a number of: it never makes a sentence relevant.
    const others = meaning.map((t) => coverage(t, words)).filter((c) => c >= 0.99).length;
    const units = unitHints.map((t) => coverage(t, words)).filter((c) => c >= 0.99).length;
    // "Yes" words beside the subject support a yes/no claim unless the sentence denies them; "no" words refute it.
    const no = question.unit === "boolean" && (question.against ?? []).some((t) => coverage(t, words) >= 0.99);
    if (meaning.length > 0 && others === 0 && !no) continue;
    if (question.unit === "boolean" && question.anyOf?.length && !question.anyOf.some((t) => Math.max(coverage(t, words), coverage(t, title)) >= 0.99)) continue;
    sawRelevant = true;
    let answer: Answer;
    if (question.unit === "boolean") {
      // The subject has to be in the sentence itself: a title cannot say which sentence under it is about the subject.
      const stance = subjectHere >= 0.5 ? stanceOf(s, meaning, question.against ?? []) : null;
      if (stance === null) { sawUnstated = true; continue; }
      answer = { stance, quote: s, numbers: [] };
    } else {
      const { values, otherCurrency } = numbersOf(s, question.unit, currency);
      if (otherCurrency) sawOther = true;
      if (values.length === 0) continue;
      const distinct = [...new Set(values)];
      // "fell from $0.50 to $0.35": not a range. The figure after "to" is where it stands now.
      const moved = distinct.length === 2 && values.length === 2 ? movedTo(s, distinct[0], distinct[1]) : null;
      const range = moved === null && distinct.length === 2 && RANGE.test(s) && Math.max(...distinct) / Math.max(1e-12, Math.min(...distinct)) < 5;
      // Two different figures in one sentence that are not a range: nothing here says which one answers the question.
      if (distinct.length > 1 && !range && moved === null) { sawSeveral = true; continue; }
      answer = moved !== null
        ? { value: moved, stance: "supports", quote: s, numbers: [moved] }
        : { value: range ? (distinct[0] + distinct[1]) / 2 : distinct[0], stance: "supports", quote: s, numbers: distinct };
    }
    const score = subjectHere * 2 + subjectTitle * 0.5 + others + units * 0.5;
    if (!best || score > best.score) best = { score, answer };
  }
  if (best) return best.answer;
  return { reason: sawOther ? "other-currency" : sawSeveral ? "several-numbers" : sawUnstated ? "not-stated" : sawRelevant ? "no-number" : "no-relevant-sentence" };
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

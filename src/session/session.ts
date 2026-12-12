// One person's conversation with the system, with no model in it. A message may tell us about the person, answer a
// question we asked, ask to see what we hold, ask us to forget something, or ask about one opportunity. Whatever it
// is, the reply is built from the kernel's own results. A language model, when one is configured, sits in front of
// this and chooses among the same operations (see src/harness); it never gets to write a figure.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { EventLog, systemClock, type Clock } from "../store/log.ts";
import { ProfileStore, decisionInputs, SPARE_HOUR } from "../profile/profile.ts";
import { extract, findMoney, parseNumber, sentences, type Found } from "../profile/extract.ts";
import type { Resource } from "../profile/types.ts";
import { World } from "../world/world.ts";
import type { SearchSource } from "../research/types.ts";
import type { SimOptions } from "../econ/simulate.ts";
import { Answers, answerKey } from "../pipeline/answers.ts";
import { Results } from "../pipeline/results.ts";
import { ENOUGH_TRIALS, withResults, type TestResult } from "../genome/tested.ts";
import type { Experiment } from "../genome/types.ts";
import { hunt, type Assessed, type HuntResult, type Question, type Step } from "../pipeline/hunt.ts";
import { Forecasts } from "../learn/forecasts.ts";
import { LEARNING, lessonWords, lessonsFrom, observationsOf, type Lesson, type Observation } from "../learn/experience.ts";
import { buildReport, profileBlock, toMarkdown } from "../report/report.ts";
import type { Block } from "../report/blocks.ts";
import { capital, count, list, money, pct, plain, showRange, showValue, unitOf } from "../report/format.ts";

export type SessionOptions = {
  /** Folder that holds this workspace's event log. Null keeps everything in memory. */
  dir: string | null;
  sources: SearchSource[];
  clock?: Clock;
  /** Said at the top of every report when the sources are not real ones. */
  caution?: string;
  sim?: Pick<SimOptions, "n" | "seed">;
  maxQuestions?: number;
  /** Set when messages reach this workspace through something other than the person typing, such as "mcp". Kept with each. */
  via?: string;
  /** False leaves every usual range as written, whatever earlier results say. */
  learn?: boolean;
};

export type TurnKind = "welcome" | "hunt" | "profile" | "forgot" | "detail" | "help" | "noted" | "forecasts" | "chat";

/** One earlier message. An assistant message brings back the blocks it showed, when they are still on disk. */
export type Said = { role: "user" | "assistant"; text: string; at: string; kind?: TurnKind; blocks: Block[] };

export type Turn = {
  kind: TurnKind;
  /** The reply, in a few lines. Everything with a figure in it is in the blocks. */
  text: string;
  blocks: Block[];
  /** The whole turn as Markdown, for a terminal or a file. */
  markdown: string;
  /** What this message added to or changed in what we know about the person. */
  learned: Resource[];
  /** Answers taken from the message, as sentences the person can check. */
  took: string[];
  questions: Question[];
};

export type SayHooks = {
  /** More about the person from the same message, beyond what the fixed rules found. */
  read?: (text: string, found: Resource[]) => Promise<Found[]>;
  /** Called with a message the fixed reading can do nothing with. Its turn is the reply; null falls back. */
  otherwise?: (text: string) => Promise<Turn | null>;
  /** Called when the person says "undo". Its turn says what was put back; null when there was nothing to put back. */
  undo?: () => Promise<Turn | null>;
};

export type Reading = { value: number; percent: boolean; money: boolean; at: number; /** "hour" in "4 an hour". */ per?: string };

const HELP = [
  "Tell me what you have to work with: money you could put to work, hours a week, skills, equipment, where you are, what you will not do. I look for ways it could earn, check each against sources, try to knock each one down, and tell you what survives, including when nothing does.",
  "",
  "You can also say:",
  "- \"what do you know about me\" to see what I hold, and what I only assumed",
  "- \"forget the camera\" to remove something",
  "- \"more about 2\" or \"why not the camera\" to see one idea in full",
  "- \"look again\" to run the search again",
  "- \"skip\" to leave a question unanswered",
  "- \"test result: 4 of 30\" when you have run a test I suggested, or \"test result: £38\" for a figure you read off",
  "- \"forget the test on 2\" to take a result back",
  "- \"undo\" to put back the last thing I changed or removed myself",
  "- \"what did you predict\" to see the forecasts I wrote down and how they turned out",
  "- \"what have you learned\" to see what your results have moved in how I start out",
].join("\n");

const WELCOME = "Tell me what you have to work with: money you could put to work, hours a week, skills, equipment, where you are, and anything you will not do. A few sentences are enough. I will ask only for what would change the answer.";

const PER = /^\s*(?:a|an|per|each|every|\/)\s*(hour|hr|h|day|week|wk|month|mo|year|yr|job|unit|client|customer|sale|order)\b/i;
const PER_NAME: Record<string, string> = { hr: "hour", h: "hour", wk: "week", mo: "month", yr: "year" };
const perOf = (after: string): string | undefined => { const m = PER.exec(after); return m ? PER_NAME[m[1].toLowerCase()] ?? m[1].toLowerCase() : undefined; };

/** Numbers in a message, with what kind each looks like. Dates and list markers are left out. */
export function readNumbers(message: string): Reading[] {
  // The digits in a web or mail address are not figures about anything. Blanked in place, so positions hold.
  const text = message.replace(/\bhttps?:\/\/\S+|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi, (m) => " ".repeat(m.length));
  const out: Reading[] = [];
  const taken: [number, number][] = [];
  for (const m of findMoney(text)) {
    const end = m.index + m.text.length;
    out.push({ value: m.value, percent: false, money: true, at: m.index, per: perOf(text.slice(end, end + 16)) });
    taken.push([m.index, end]);
  }
  const re = /(?<![\w.,/-])(\d[\d,]*(?:\.\d+)?)(?:\s?(k|m|thousand|million)\b)?\s?(%|percent\b|per cent\b)?/gi;
  for (const m of text.matchAll(re)) {
    const at = m.index, end = at + m[0].length;
    if (taken.some(([a, b]) => at >= a && at < b)) continue;
    const after = text.slice(end, end + 16);
    if (/^[.):]\s/.test(after) && /^\d$/.test(m[1]) && (at === 0 || /[\n;]\s*$/.test(text.slice(0, at)))) continue; // "1. " list marker
    if (/^[-/]\d/.test(after)) continue; // a date or a range written with a slash
    const value = parseNumber(m[1], m[2]);
    const hours = /^\s*(hours?|hrs?)\b/i.test(after);
    if (Number.isFinite(value)) out.push({ value, percent: m[3] !== undefined, money: false, at, per: perOf(hours ? after.replace(/^\s*(hours?|hrs?)/i, "") : after) });
  }
  return out.sort((a, b) => a.at - b.at);
}

const SMALL: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE_WORD: Record<string, number> = { hundred: 100, thousand: 1000, grand: 1000, million: 1e6 };

/**
 * Numbers written as words ("thirty-five", "two thousand five hundred", "a hundred"). Used only where something
 * else has already said the phrase is an answer: read loosely, "one" and "a hundred" turn up in ordinary talk.
 */
export function spokenNumbers(text: string): Reading[] {
  const toks = [...text.matchAll(/[a-z]+/gi)].map((m) => ({ w: m[0].toLowerCase(), at: m.index, end: m.index + m[0].length }));
  const isNum = (w: string | undefined): boolean => w !== undefined && (w in SMALL || w in SCALE_WORD);
  const out: Reading[] = [];
  for (let i = 0; i < toks.length; i++) {
    const article = (toks[i].w === "a" || toks[i].w === "an") && toks[i + 1] !== undefined && toks[i + 1].w in SCALE_WORD;
    if (!(toks[i].w in SMALL) && !article) continue;
    let total = 0, current = article ? 1 : 0, j = article ? i + 1 : i, money = false;
    for (; j < toks.length; j++) {
      const w = toks[j].w;
      if (w in SMALL) current += SMALL[w];
      else if (w === "hundred") current = (current || 1) * 100;
      else if (w in SCALE_WORD) { total += (current || 1) * SCALE_WORD[w]; current = 0; if (w === "grand") money = true; }
      else if (w === "and" && isNum(toks[j + 1]?.w)) continue;
      else break;
    }
    const end = toks[j - 1].end;
    const after = text.slice(end, end + 24);
    const coin = /^\s*(pounds?|quid|dollars?|bucks?|euros?|tenge|roubles?|rubles?)\b/i.exec(after);
    const rest = coin ? after.slice(coin[0].length) : after;
    const hours = /^\s*(hours?|hrs?)\b/i.exec(rest);
    out.push({ value: total + current, percent: /^\s*(percent|per cent)\b/i.test(after), money: money || coin !== null, at: toks[i].at, per: perOf(hours ? rest.slice(hours[0].length) : rest) });
    i = j - 1;
  }
  return out;
}

/** A sentence in which the person is plainly describing themselves, so its figures are about them. */
const SELF = /\b(i (have|own|charge|earn|make|bill|can|could|saved?|got)|i['’]ve (got|saved)|my (savings|rate|salary|income|budget)|i['’]m paid|i am paid)\b/i;

const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) ?? [];
/** A message that asks something is not also an answer, whatever numbers are in it. */
const ASKS = /^(why|what|how|when|where|who|which|can|could|do|does|did|is|are|should|would|tell|show|more|explain|open)\b|\?\s*$/i;

/** What the person reports of a test: a count of tries and successes, or one figure read off. */
export type TestReport = { successes: number; trials: number } | { reading: number };

const TEST_SAID = /^(?:(?:the|my|that)\s+)?(?:test|trial)(?:\s+results?)?(?:\s+(?:on|for|of)\s+(?:idea\s+|number\s+|#)?(\d{1,2}))?\s*(?:[:,–-]|\b(?:came|gave|found|showed|got)\b(?:\s+(?:back|in|out|me))?(?:\s+(?:at|as|with|to))?:?)\s*(.+)$/i;
const TEST_RAN = /^(?:i(?:['’]ve|\s+have)?\s+)?(?:ran|run|did|done|finished|tried)\s+(?:the|that|my)\s+test(?:\s+(?:on|for)\s+(?:idea\s+|number\s+|#)?(\d{1,2}))?\s*[:,.–-]?\s*(.+)$/i;
const COUNT_SAID = /(?<![\d.,£$€])(\d{1,6})\s*(?:of|out of|in|\/)\s*(?:the\s+)?(\d{1,6})(?![\d.,%])/i;

/**
 * A message that reports what a test came to, or null. Read narrowly: it has to open by naming the test ("test
 * result: 4 of 30", "the test came back 4 out of 30", "I ran the test: £38"), because a count or a figure in
 * ordinary talk is not a result. `which` is the idea's number when the person gave one.
 */
export function readTestReport(message: string): { which: number | null; report: TestReport } | null {
  const text = message.trim().replace(/\s+/g, " ");
  if (/\?\s*$/.test(text)) return null;
  const m = TEST_SAID.exec(text) ?? TEST_RAN.exec(text);
  if (!m) return null;
  const report = reportIn(m[2]);
  return report ? { which: m[1] ? Number(m[1]) : null, report } : null;
}

/** The result in a few words that are already known to be about a test: a count ("4 of 30"), or one figure and little else. */
export function reportIn(words: string): TestReport | null {
  const c = COUNT_SAID.exec(words);
  if (c) {
    const successes = Number(c[1]), trials = Number(c[2]);
    return trials >= 1 && successes <= trials ? { successes, trials } : null;
  }
  // One figure and little else: "£38", "about £38 a day", "38 a day on average".
  const read = readNumbers(words);
  if (read.length !== 1 || !(read[0].value > 0)) return null;
  const others = words.replace(/[£$€]?\d[\d,]*(?:\.\d+)?%?/g, " ").split(/\s+/).filter((w) => /[a-z]/i.test(w));
  return others.length <= 5 ? { reading: read[0].percent ? read[0].value / 100 : read[0].value } : null;
}

/** "undo", "undo that", "put it back": the whole message and nothing else. */
export function asksToUndo(message: string): boolean {
  return /^(?:please\s+)?(?:undo(?:\s+(?:that|it|this|the\s+last\s+(?:change|one|thing)|your\s+last\s+change|what\s+you\s+(?:just\s+)?did))?|put\s+(?:it|that|them)\s+back)(?:\s+please)?\s*[.!]?$/i.test(message.trim());
}

/** "forget the test on 2", "take back the test result". The idea's number, or null when none was given. */
export function asksToWithdrawTest(message: string): { which: number | null } | null {
  const m = /^(?:forget|remove|drop|delete|undo|take back|withdraw)\s+(?:the|my|that)\s+(?:test|trial)(?:\s+results?)?(?:\s+(?:on|for|of)\s+(?:idea\s+|number\s+|#)?(\d{1,2}))?\s*\.?$/i.exec(message.trim());
  return m ? { which: m[1] ? Number(m[1]) : null } : null;
}
const STOP = new Set(["the", "your", "you", "can", "tell", "what", "how", "many", "much", "per", "for", "and", "that", "are", "with", "could", "this", "give", "worth", "about", "more", "not", "why", "did", "reject", "rejected", "idea", "show", "full", "out", "rent"]);

/**
 * Does this message ask for something to be taken out of the profile, and what? Removing is the one thing a
 * sentence can do here that the next sentence cannot undo by itself, so only a whole short message that says so
 * counts: "forget the camera", "remove my van from my profile", "I no longer have the van", "I sold my car last
 * year". A question, a sentence with more to it, or talk about an idea ("drop the savings idea") is not a removal,
 * and is read like any other message.
 */
export function asksToForget(message: string): string | null {
  const t = message.trim();
  if (t.includes("?")) return null;
  const fromProfile = /\s+from\s+(?:my\s+profile|(?:the\s+)?list|what\s+you\s+(?:know|hold|have)(?:\s+(?:about|on)\s+me)?)$/i;
  const when = /\s+(?:any\s?more|any\s+longer|now|yesterday|today|recently|already|(?:last|this)\s+(?:week|month|year|summer|winter|spring|autumn)|(?:a\s+(?:while|week|month|year)|ages|(?:\d+|two|three|a\s+few)\s+(?:days|weeks|months|years))\s+ago|in\s+(?:19|20)\d\d)$/i;
  const short = (what: string, most: number): string | null => {
    let w = what.trim().replace(/[.!]+$/, "").replace(fromProfile, "");
    for (let again = true; again; ) { const next = w.replace(when, ""); again = next !== w; w = next; }
    if (w === "" || /[,;:]/.test(w) || w.split(/\s+/).length > most) return null;
    return w;
  };
  const command = /^(?:please\s+)?(?:forget|remove|delete)\s+(?:about\s+|that\s+(?:i|we)\s+(?:have|own|had)\s+)?(.+)$/i.exec(t);
  if (command) {
    // "forget the camera idea" and "forget it, what about the van" are talk about what was proposed, not about what the person has.
    if (/\b(?:ideas?|plans?|options?|suggestions?|opportunit(?:y|ies)|it|that|this|one|ones|them|those)\b/i.test(command[1])) return null;
    return short(command[1], 5);
  }
  const drop = /^(?:please\s+)?(?:drop|take)\s+(.+)$/i.exec(t);
  if (drop && fromProfile.test(drop[1].replace(/[.!]+$/, ""))) return short(drop[1].replace(/\s+(?:out|off)$/i, ""), 5);
  const none = /^(?:actually,?\s+)?(?:i|we)\s+(?:no\s+longer|don['’]t|do\s+not)\s+(?:have|own)\s+(?:(?:a|an|my|our|the|any|that)\s+)?(.+)$/i.exec(t)
    ?? /^(?:actually,?\s+)?(?:i|we)(?:['’]ve|\s+have)?\s+(?:just\s+|already\s+)?(?:sold|lost|scrapped|given\s+away|gave\s+away|got\s+rid\s+of)\s+(?:my|our|the|that)\s+(.+)$/i.exec(t);
  // "I don't have much experience…", "I don't have time for that" say something else.
  if (none && !/\b(?:much|many|enough|experience|time|idea|clue|problem|issue|preference|plans?)\b/i.test(none[1])) return short(none[1], 3);
  return null;
}

/** How a figure the person gave about themselves is written down, in words they would use. */
export function saidAs(tag: string, value: number, cur: string): string | null {
  if (tag === "income.hourly") return `${money(value, cur)} an hour`;
  if (tag === SPARE_HOUR) return `a spare hour is worth ${money(value, cur)}`;
  if (tag === "time.weekly") return `${plain(value)} hours a week`;
  if (tag === "capital.liquid") return `${money(value, cur)} to deploy`;
  if (tag === "risk.affordable-loss") return `can afford to lose ${money(value, cur)}`;
  return null;
}

export class Session {
  readonly log: EventLog | null;
  readonly store: ProfileStore;
  readonly world: World;
  readonly answers: Answers;
  readonly results: Results;
  readonly forecasts: Forecasts;
  last: HuntResult | null = null;
  private pending: Question[] = [];
  private declined: string[] = [];
  private muted = 0;
  /** Who is acting now: the person, unless a tool is run for a model. The log says who removed what. */
  private by = "user";
  private readonly options: SessionOptions;
  private readonly clock: Clock;

  constructor(options: SessionOptions) {
    this.options = options;
    this.clock = options.clock ?? systemClock;
    this.log = options.dir === null ? null : new EventLog(path.join(options.dir, "events.jsonl"), this.clock);
    this.store = new ProfileStore(this.log);
    this.world = new World(this.log);
    this.answers = new Answers(this.log);
    this.results = new Results(this.log);
    this.forecasts = new Forecasts(this.log);
    // What was asked and what was declined survive a restart; the rest is recomputed.
    for (const e of this.log?.replay({ prefix: "session." }) ?? []) {
      const d = e.data as { questions?: Question[]; id?: string };
      if (e.type === "session.asked") this.pending = d.questions ?? [];
      else if (e.type === "session.declined" && d.id) this.declined.push(d.id);
      else if (e.type === "session.asked_again" && d.id) this.declined = this.declined.filter((id) => id !== d.id);
    }
  }

  close(): void { this.log?.close(); }

  /** The folder this workspace lives in, or null when it is kept in memory only. */
  get dir(): string | null { return this.options.dir; }

  /**
   * Run operations without their replies being recorded as messages. The harness uses it when a model calls
   * several operations in one turn and one reply, composed at the end, is what the person is shown.
   */
  async quietly<T>(fn: () => Promise<T> | T): Promise<T> {
    this.muted++;
    try { return await fn(); } finally { this.muted--; }
  }

  /** Run operations for someone other than the person, such as "agent", so that the log names who removed what. */
  async as<T>(actor: string, fn: () => Promise<T> | T): Promise<T> {
    const was = this.by;
    this.by = actor;
    try { return await fn(); } finally { this.by = was; }
  }

  /** The questions that are not asked again because they were skipped. */
  get skipped(): string[] { return [...this.declined]; }

  /** Ask skipped questions again. Returns how many of them had been skipped. */
  askAgain(ids: string[], actor = "user"): number {
    const back = ids.filter((id) => this.declined.includes(id));
    for (const id of back) this.record("session.asked_again", { id }, actor);
    this.declined = this.declined.filter((id) => !back.includes(id));
    return back.length;
  }

  /** Earlier messages, oldest first, for a client that opens the conversation again. */
  history(): Said[] {
    return (this.log?.replay({ types: ["session.message"] }) ?? []).map((e) => {
      const d = e.data as { role: "user" | "assistant"; text: string; kind?: TurnKind; blocks?: string };
      return { role: d.role, text: d.text, at: e.at, ...(d.kind ? { kind: d.kind } : {}), blocks: d.blocks ? this.kept(d.blocks) : [] };
    });
  }

  /** The questions that are open, in the order they were asked. */
  get questions(): Question[] { return this.pending; }

  private record(type: string, data: unknown, actor: string): void { this.log?.append(type, data, actor); }

  /**
   * What a reply showed is kept beside the log, under the hash of its content, and the log holds the hash. So the
   * log stays small, and what was shown on a given day can be read again and cannot be changed unnoticed.
   */
  private keep(blocks: Block[]): string | undefined {
    if (this.options.dir === null || blocks.length === 0) return undefined;
    const body = JSON.stringify(blocks);
    const hash = createHash("sha256").update(body).digest("hex");
    const dir = path.join(this.options.dir, "turns");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${hash}.json`);
    if (!fs.existsSync(file)) fs.writeFileSync(file, body);
    return hash;
  }

  private kept(hash: string): Block[] {
    if (this.options.dir === null || !/^[0-9a-f]{64}$/.test(hash)) return [];
    try {
      const body = fs.readFileSync(path.join(this.options.dir, "turns", `${hash}.json`), "utf8");
      return createHash("sha256").update(body).digest("hex") === hash ? JSON.parse(body) as Block[] : [];
    } catch { return []; }
  }

  private said(t: Turn): Turn {
    if (this.muted) return t;
    const blocks = this.keep(t.blocks);
    this.record("session.message", { role: "assistant", text: t.text, kind: t.kind, ...(blocks ? { blocks } : {}) }, "system");
    return t;
  }

  /** A reply, recorded. The harness uses it for replies it composes itself. */
  reply(kind: TurnKind, text: string, blocks: Block[] = [], extra: Partial<Turn> = {}): Turn {
    const body = blocks.length ? toMarkdown(blocks, { now: this.last?.now ?? this.clock() }) : "";
    return this.said({ kind, text, blocks, markdown: [text, body].filter(Boolean).join("\n\n").trim() + "\n", learned: [], took: [], questions: this.pending, ...extra });
  }

  private turn(kind: TurnKind, text: string, blocks: Block[] = [], extra: Partial<Turn> = {}): Turn { return this.reply(kind, text, blocks, extra); }

  /** Read one message from the person and answer it. */
  async say(message: string, onStep?: (step: Step) => void, hooks: SayHooks = {}): Promise<Turn> {
    const otherwise = hooks.otherwise;
    const text = message.trim();
    this.record("session.message", { role: "user", text, ...(this.options.via ? { via: this.options.via } : {}) }, "user");
    const lowered = text.toLowerCase();

    if (text === "" || /^(help|\?|what can you do\??|how does this work\??)$/i.test(text)) return this.turn("help", HELP);
    if (/\bwhat (do|did) you (know|have|hold|assume)\b.*\b(me|my)\b|^(show )?(me )?(my )?profile$/i.test(text)) return this.showProfile();
    if (/\bwhat (have|did) you learn(ed|t)?\b|^(show|list) (me )?(the |your )?lessons\b/i.test(text)) return this.showLessons();
    if (/\b(forecasts?|predict(ed|ions?)?)\b/i.test(text) && /\b(what|show|list|how)\b/i.test(text)) return this.showForecasts();

    // A test's result, or taking one back, before anything else reads the figures in it.
    const back = asksToWithdrawTest(text), report = back ? null : readTestReport(text);
    // After a restart the ideas are worked out again first, so that "the test" has something to point at.
    if ((back || report) && !this.last && this.store.profile.resources.length > 0) await this.quietly(() => this.hunt());
    if (back && this.last) return this.untested(back.which, onStep);
    if (report && this.last) return this.tested(report.which, report.report, onStep);

    if (asksToUndo(text)) return (await hooks.undo?.()) ?? this.turn("noted", "There is nothing to undo. To take back something you told me, say \"forget\" and its name.");

    const gone = asksToForget(text);
    if (gone !== null) return this.forget(gone, onStep);

    const detail = /^(?:tell me )?more (?:about|on) (.+)$/i.exec(text) ?? /^why (?:not|did you (?:reject|drop|rule out)|is|isn['’]t)\b(.*)$/i.exec(text) ?? /^(?:show|open|explain) (?:me )?(.+?)(?: in full)?$/i.exec(text);
    if (detail && this.last) {
      const found = this.find(detail[1]);
      if (found) return this.detail(found);
      if (this.last.assessments.length) {
        return this.turn("noted", ["I could not tell which idea you mean. They are:", ...this.last.assessments.map((a, i) => `${i + 1}. ${a.genome.title}`), "Say \"more about 2\", for instance."].join("\n"));
      }
    }

    // Skipping a question is an answer too: it is not asked again.
    if (this.pending.length > 0 && /^(skip|pass|no idea|not sure|i don['’]t know|don['’]t know|dunno|next)\b/i.test(lowered)) return this.skip(onStep);

    // Figures that answer an open question are taken first, so that "£0.11 an hour" in reply to a question about a
    // running cost is not read as what the person earns.
    const { took, rest } = ASKS.test(text) ? { took: [], rest: text } : this.readAnswers(text);
    const learned = rest.trim() ? this.store.ingest(rest) : [];
    // A second reader, when there is one, for what the fixed rules cannot read. It adds; it never replaces.
    if (hooks.read && rest.trim()) {
      for (const found of await hooks.read(rest, learned)) {
        const r = this.store.put(found, "model");
        if (r) learned.push(r);
      }
    }
    this.pending = this.pending.filter((q) => !(q.target.kind === "profile" && learned.some((r) => r.tag === (q.target as { tag: string }).tag)));
    const again = /^(look again|again|rerun|re-run|run it again|search again|hunt|go|start|what (?:should|can) i do\??|find (?:me )?(?:something|opportunities).*)$/i.test(text);

    if (this.store.profile.resources.length === 0) {
      const other = otherwise && text !== "" && !/^(hi|hello|hey)\b/i.test(text) ? await otherwise(text) : null;
      return other ?? this.turn("welcome", WELCOME);
    }
    if (learned.length === 0 && took.length === 0 && !again && (this.last || otherwise)) {
      // Nothing here that the fixed reading understands. With a model connected, it gets the message.
      const other = otherwise ? await otherwise(text) : null;
      if (other) return other;
      if (!this.last) return this.hunt(onStep);
      return this.turn("noted", "I did not find anything in that to change the picture. Tell me what has changed, answer a question above, ask for \"more about\" one of the ideas, or say \"look again\".");
    }
    return this.hunt(onStep, { learned, took });
  }

  /** Run the whole search again with what is known now. */
  async hunt(onStep?: (step: Step) => void, extra: { learned?: Resource[]; took?: string[] } = {}): Promise<Turn> {
    const now = this.clock();
    const result = await hunt(
      { profile: this.store.profile, world: this.world, sources: this.options.sources, log: this.log, answers: this.answers, results: this.results, forecasts: this.forecasts, experience: this.options.learn === false ? [] : this.experience(now), onStep },
      { now, sim: this.options.sim, maxQuestions: this.options.maxQuestions, declined: this.declined },
    );
    this.last = result;
    this.pending = result.questions;
    this.record("session.asked", { questions: result.questions }, "system");
    // A search that could not be made is not a search that found nothing, and the person is told which it was.
    const trouble = result.research.problems.length
      ? `Not everything could be looked up, so less was checked than could have been (${result.research.problems.map((p) => `${p.part}: ${p.problem}`).join("; ")}).`
      : "";
    const caution = this.options.sources.length === 0
      ? "No sources are connected, so nothing here could be checked against the world. Every figure is a typical value or an assumption."
      : [trouble, this.options.caution].filter(Boolean).join(" ") || undefined;
    const report = buildReport(result, { world: this.world, profile: this.store.profile, ...(caution ? { caution } : {}) });

    const learned = extra.learned ?? [], took = extra.took ?? [];
    const lines: string[] = [];
    if (learned.length) lines.push(`New from what you said: ${list(learned.map((r) => `${r.label}${r.status === "inferred" ? " (my inference)" : ""}`))}.`);
    lines.push(...took);
    lines.push(report.headline);
    if (result.questions.length) {
      lines.push(result.questions.length === 1 ? "One thing only you can tell me:" : `${capital(result.questions.length === 2 ? "two" : String(result.questions.length))} things only you can tell me:`);
      result.questions.forEach((q, i) => lines.push(`${i + 1}. ${q.text}${q.unit ? ` (${q.unit.replace("/", " per ")})` : ""}`));
    }
    const text = lines.join("\n");
    const head = [learned.length ? lines[0] : "", ...took].filter(Boolean).join("\n");
    return this.said({ kind: "hunt", text, blocks: report.blocks, markdown: [head, report.markdown].filter(Boolean).join("\n\n"), learned, took, questions: result.questions });
  }

  showProfile(): Turn {
    const p = this.store.profile;
    if (p.resources.length === 0) return this.turn("profile", "Nothing yet. " + WELCOME);
    const block = profileBlock(p, decisionInputs(p));
    const inferred = p.resources.filter((r) => r.status === "inferred");
    const text = [
      `This is everything I hold about you: ${list(p.resources.map((r) => r.label))}.`,
      inferred.length ? `Inferred, not confirmed: ${list(inferred.map((r) => `${r.label} (${r.source.reason ?? "from what you said"})`))}. Say "forget ${inferred[0].label}" if it is wrong.` : "",
      "Anything marked assumed below is my assumption, not something you said.",
    ].filter(Boolean).join("\n");
    return this.turn("profile", text, [block]);
  }

  /** What the outcomes of forecasts and the person's own tests have taught, as it stood at `now`. Worked out from those records each time; nothing is kept. */
  experience(now: string = this.clock()): Observation[] {
    return observationsOf(this.forecasts.history(), this.results.all(), now);
  }

  lessons(now: string = this.clock()): Lesson[] {
    return lessonsFrom(this.experience(now));
  }

  showLessons(): Turn {
    const all = this.lessons();
    if (all.length === 0) return this.turn("forecasts", `Nothing yet. I learn from how my forecasts turn out and from your own tests: once ${LEARNING.minResults} results about the same figure are in, I start the next forecast from where your results have been, not from what is usual. Tell me an outcome with "resolve", or a test result, and it counts.`);
    const off = this.options.learn === false ? " Learning is switched off in this workspace, so none of this is applied." : "";
    const lines = all.map((l) => `- ${lessonWords(l)}`);
    return this.turn("forecasts", [`What your results have taught me so far. A lesson moves only the range I start from for that figure; what you tell me and what the sources say still count as before, and nothing here changes what I may do without asking.${off}`, ...lines].join("\n"));
  }

  showForecasts(): Turn {
    const all = this.forecasts.all();
    if (all.length === 0) return this.turn("forecasts", "I have not written down any forecast yet. I do that when something is worth starting.");
    const score = this.forecasts.score();
    const cur = decisionInputs(this.store.profile).currency;
    const lines = all.map((f) => {
      const unit = f.unit === cur ? "money" : f.unit ?? "";
      const said = f.kind === "binary" ? `${pct(f.p ?? 0)} likely` : `${showRange(f.lo ?? 0, f.hi ?? 0, unit, cur)}, ${count(Math.round((f.level ?? 0.8) * 5))} times in five`;
      const came = f.resolution ? ` Outcome: ${typeof f.resolution.outcome === "boolean" ? (f.resolution.outcome ? "yes" : "no") : plain(f.resolution.outcome)}.` : f.due ? ` Known by ${f.due}.` : "";
      const was = f.earlier?.length ? ` Revised ${f.earlier.length === 1 ? "once" : `${f.earlier.length} times`}; first ${f.kind === "binary" ? `${pct(f.earlier[0].p ?? 0)} likely` : showRange(f.earlier[0].lo ?? 0, f.earlier[0].hi ?? 0, unit, cur)}, on ${f.earlier[0].madeAt.slice(0, 10)}.` : "";
      return `- [${f.id}] ${f.subject}. ${f.question}: ${said}.${was}${came}`;
    });
    const scored = score.binary.n + score.interval.n;
    const summary = scored === 0
      ? "None has an outcome yet, so there is no track record to report."
      : `${scored} resolved.${score.binary.brier !== null ? ` Brier score ${score.binary.brier.toFixed(3)} against ${score.binary.baseline!.toFixed(3)} for always saying the base rate.` : ""}${score.interval.coverage !== null ? ` Ranges held ${Math.round(score.interval.coverage * 100)}% of the time against a stated ${Math.round(score.interval.nominal! * 100)}%.` : ""}`;
    return this.turn("forecasts", [summary, ...lines].join("\n"));
  }

  async forget(what: string, onStep?: (step: Step) => void): Promise<Turn> {
    const wanted = words(what).filter((w) => !STOP.has(w) && w !== "my" && w !== "any" && w !== "longer");
    const hit = this.store.profile.resources.filter((r) => {
      const hay = new Set([...words(r.label), ...r.tag.toLowerCase().split(/[.\-]/)]);
      return wanted.some((w) => hay.has(w) || hay.has(w.replace(/s$/, "")));
    });
    if (hit.length === 0) {
      return this.turn("forgot", `I hold nothing that matches "${what.trim()}". What I hold: ${list(this.store.profile.resources.map((r) => r.label)) || "nothing"}.`);
    }
    for (const r of hit) this.store.retract(r.tag, this.by);
    const took = [`Removed: ${list(hit.map((r) => r.label))}. I will not bring ${hit.length === 1 ? "it" : "them"} back from what you said earlier.`];
    if (this.store.profile.resources.length === 0) return this.turn("forgot", `${took[0]} That leaves me nothing to work with. ${WELCOME}`);
    return this.hunt(onStep, { took });
  }

  /** The candidate a phrase points at: its number in the last report, or the title sharing the most words. */
  find(phrase: string): string | null {
    const r = this.last!;
    const n = /^\s*#?(\d{1,2})\b/.exec(phrase);
    if (n && r.assessments[Number(n[1]) - 1]) return r.assessments[Number(n[1]) - 1].candidate;
    const wanted = words(phrase).filter((w) => !STOP.has(w));
    let best: string | null = null, top = 0;
    for (const a of r.assessments) {
      const hay = new Set(words(`${a.genome.title} ${a.genome.summary}`));
      const score = wanted.filter((w) => hay.has(w) || hay.has(w.replace(/s$/, ""))).length;
      if (score > top) { top = score; best = a.candidate; }
    }
    return best;
  }

  detail(candidate: string): Turn {
    const r = this.last!;
    const a = r.assessments.find((x) => x.candidate === candidate)!;
    const report = buildReport(r, { world: this.world, profile: this.store.profile, expand: [candidate] });
    const blocks = report.blocks.filter((b) => "id" in b && b.id === candidate && !(b.type === "opportunity" && b.compact));
    return this.turn("detail", `"${a.genome.title}": ${a.reasons[0] ?? ""}`, blocks);
  }

  /**
   * Take figures in the message as answers to the questions that are open, and hand back the rest of the message.
   * A figure in a sentence where the person is plainly describing themselves ("I have £2,000 more") is left alone.
   */
  private readAnswers(text: string): { took: string[]; rest: string } {
    if (this.pending.length === 0) return { took: [], rest: text };
    const parts = sentences(text);
    const free: (Reading & { part: number })[] = [];
    parts.forEach((s, i) => {
      const claimed = SELF.test(s) ? new Set(extract(s).filter((f) => f.value !== undefined).map((f) => f.value)) : new Set<number | undefined>();
      const hourly = this.pending.some((q) => q.target.kind === "profile" && q.target.tag === SPARE_HOUR);
      for (const n of readNumbers(s)) if (!claimed.has(n.value) || (hourly && n.per === "hour")) free.push({ ...n, part: i });
    });
    if (free.length === 0) return { took: [], rest: text };

    const want = (q: Question): { money: boolean; percent: boolean; per?: string } => {
      if (q.target.kind === "profile") return { money: q.target.tag !== "time.weekly", percent: false, per: q.target.tag === SPARE_HOUR ? "hour" : q.target.tag === "time.weekly" ? "week" : undefined };
      const m = /^([A-Z]{3})(?:\/(\w+))?$/.exec(q.unit);
      return { money: m !== null, percent: /percent|share/i.test(q.unit), per: m?.[2] ?? /\/(\w+)$/.exec(q.unit)?.[1] };
    };
    const fit = (q: Question, n: Reading): number => {
      const w = want(q);
      let score = 0;
      if (w.per && n.per) score += w.per === n.per ? 2 : -2;
      if (n.money) score += w.money ? 1 : -2;
      if (n.percent) score += w.percent ? 1 : -2;
      return score;
    };
    const said = new Set(words(text));
    const about = (q: Question): number => words(`${q.text} ${q.bearsOn.join(" ")}`).filter((w) => !STOP.has(w) && said.has(w)).length;
    const pairs = this.pending.flatMap((q, qi) => free.map((n, ni) => ({ q, n, qi, ni, score: fit(q, n) }))).filter((p) => p.score >= 0);
    // Best match first; between equals, the question's own words in the message, then the order things were said in.
    pairs.sort((a, b) => b.score - a.score || about(b.q) - about(a.q) || Math.abs(a.qi - a.ni) - Math.abs(b.qi - b.ni) || a.qi - b.qi);
    const took: string[] = [], doneQ = new Set<string>(), doneN = new Set<number>(), usedParts = new Set<number>();
    const unsure = this.pending.length > 1 && free.length === 1 && pairs.length > 1 && pairs[0].score === pairs[1].score && about(pairs[0].q) === about(pairs[1].q);
    for (const p of pairs) {
      if (doneQ.has(p.q.id) || doneN.has(p.ni)) continue;
      doneQ.add(p.q.id); doneN.add(p.ni); usedParts.add(p.n.part);
      took.push(this.take(p.q, p.n, text));
    }
    if (unsure && took.length) took.push("I took that as the answer to the first question. If it was for the other one, say so.");
    this.pending = this.pending.filter((q) => !doneQ.has(q.id));
    return { took, rest: parts.filter((_, i) => !usedParts.has(i)).join(" ") };
  }

  /** Record one figure as the answer to one open question, and say so in a sentence the person can check. */
  private take(q: Question, n: { value: number; percent: boolean }, quote: string): string {
    const cur = decisionInputs(this.store.profile).currency;
    const share = /percent|share/i.test(q.unit);
    const value = share && (n.percent || n.value > 1) ? n.value / 100 : n.value;
    if (q.target.kind === "input") {
      this.answers.set(q.target.key, value, `you said so on ${this.clock().slice(0, 10)}`);
      const label = q.text.replace(/^Can you tell me /, "").replace(/\?$/, "");
      const unit = /^([A-Z]{3})(?:\/(\w+))?$/.exec(q.unit);
      const shown = share ? `${plain(value * 100)}%` : unit ? `${money(value, cur)}${unit[2] ? ` per ${unit[2]}` : ""}` : `${plain(value)}${q.unit ? ` ${q.unit.replace("/", " a ")}` : ""}`;
      return `I took ${shown} as ${label}.`;
    }
    const tag = q.target.tag;
    const label = saidAs(tag, value, cur) ?? `${plain(value)} (${q.text})`;
    this.store.put({ kind: q.target.resource, tag, label, value, unit: tag === "time.weekly" ? "hours/week" : cur, status: "confirmed", source: { kind: "message", quote } }, "user");
    return `Noted: ${label}.`;
  }

  /** Answer one open question by its id or its number in the list, then look again. For a form or a tool. */
  async answer(which: string | number, value: number, onStep?: (step: Step) => void): Promise<Turn> {
    const q = typeof which === "number" ? this.pending[which - 1] : this.pending.find((x) => x.id === which);
    if (!q) return this.turn("noted", "That question is not open any more.");
    if (!Number.isFinite(value) || value < 0) return this.turn("noted", "I need a number that is zero or more for that.");
    if (!this.muted) this.record("session.message", { role: "user", text: `${q.text} ${value}` }, "user");
    const took = [this.take(q, { value, percent: false }, `${q.text} ${value}`)];
    this.pending = this.pending.filter((x) => x.id !== q.id);
    return this.hunt(onStep, { took });
  }

  /** An idea by its number in the last report, by its id (as the page's blocks carry it), or by words from its title. */
  private ideaOf(which: string | number): Assessed | undefined {
    const r = this.last;
    if (!r) return undefined;
    if (typeof which === "number") return r.assessments[which - 1];
    const id = r.assessments.some((x) => x.candidate === which) ? which : this.find(which);
    return r.assessments.find((x) => x.candidate === id);
  }

  /**
   * Which idea and which of its tests a report is about. With no idea named it is the one idea a test was asked
   * of; with several, the person is asked rather than guessed at. The test is the one named for the idea when it
   * is of the kind reported (a count, or a figure read off), else the idea's only test of that kind.
   */
  private testOf(which: string | number | null, kind: Experiment["kind"], experiment?: string): { a: Assessed; e: Experiment } | string {
    const r = this.last;
    if (!r || r.assessments.length === 0) return "Nothing has been looked at yet, so there is no test to report on.";
    const offers = (a: Assessed): Experiment[] => a.genome.experiments.filter((e) => e.kind === kind && a.genome.quantities[e.measures] !== undefined);
    const numbered = (list: Assessed[]): string => list.map((a) => `${r.assessments.indexOf(a) + 1}. ${a.genome.title}`).join("\n");
    let a: Assessed | undefined;
    if (which === null || which === "") {
      const asked = r.assessments.filter((x) => x.verdict === "test-first" && x.test && offers(x).some((e) => e.id === x.test!.id));
      const any = asked.length > 0 ? asked : r.assessments.filter((x) => x.verdict === "test-first" && offers(x).length > 0);
      if (any.length === 0) return `No test of that kind is open. ${kind === "binomial" ? "A count like \"4 of 30\" reports a test of how many people say yes" : "A single figure reports a test that reads a price or a rate"}; say which idea it was for, as in \"test on 2: ${kind === "binomial" ? "4 of 30" : "38"}\".`;
      if (any.length > 1) return `Which idea was the test for?\n${numbered(any)}\nSay, for instance, \"test on ${r.assessments.indexOf(any[0]) + 1}: ${kind === "binomial" ? "4 of 30" : "38"}\".`;
      a = any[0];
    } else {
      a = this.ideaOf(which);
      if (!a) return `I could not tell which idea you mean. They are:\n${numbered(r.assessments)}`;
    }
    const of = offers(a);
    const e = experiment !== undefined ? a.genome.experiments.find((x) => x.id === experiment)
      : of.find((x) => x.id === a!.test?.id) ?? (of.length === 1 ? of[0] : undefined);
    if (experiment !== undefined && !e) return `"${a.genome.title}" has no test called "${experiment}". Its tests: ${list(a.genome.experiments.map((x) => `${x.id} (${x.name})`)) || "none"}.`;
    if (e && e.kind !== kind) return `"${e.name}" gives ${e.kind === "binomial" ? "a count, such as 4 of 30" : "a single figure"}, not ${kind === "binomial" ? "a count" : "a single figure"}.`;
    if (!e) return of.length === 0
      ? `"${a.genome.title}" has no test that gives ${kind === "binomial" ? "a count of how many said yes" : "a single figure"}. Its tests: ${list(a.genome.experiments.map((x) => x.name)) || "none"}.`
      : `"${a.genome.title}" has more than one such test: ${list(of.map((x) => `${x.id} (${x.name})`))}. Say which.`;
    return { a, e };
  }

  /**
   * Record what a test of the person's own came to, then look again. `which` is the idea: its number in the last
   * report, words from its title, or null for the one idea a test was asked of. The belief about the input the
   * test measures is updated by Bayes' rule on the result; nothing else changes.
   */
  async tested(which: string | number | null, report: TestReport, onStep?: (step: Step) => void, experiment?: string): Promise<Turn> {
    const kind: Experiment["kind"] = "reading" in report ? "noisy" : "binomial";
    const found = this.testOf(which, kind, experiment);
    if (typeof found === "string") return this.turn("noted", found);
    const { a, e } = found, q = a.genome.quantities[e.measures], cur = a.genome.currency;
    const result: TestResult = "reading" in report ? { kind: "noisy", reading: report.reading, relSd: e.relSd ?? 0.2 } : { kind: "binomial", trials: report.trials, successes: report.successes };
    // Tried on what is believed now, before anything is kept: a result that cannot be used is said, not stored.
    let trial: ReturnType<typeof withResults>;
    try { trial = withResults(a.genome, [{ quantity: e.measures, result }]); }
    catch (error) { return this.turn("noted", `I could not take that as a result: ${(error as Error).message}.`); }
    if (trial.tested.length === 0) return this.turn("noted", `I could not use that as a result for "${q.label}": ${trial.skipped[0]?.why ?? "it changes nothing"}.`);
    const show = (v: number): string => showValue(v, unitOf(q, cur), cur, true);
    const said = "reading" in report ? show(report.reading) : `${report.successes} of ${report.trials}`;
    if (!this.muted) this.record("session.message", { role: "user", text: `Test result for "${a.genome.title}", ${e.name}: ${said}.` }, "user");
    this.results.add(answerKey(a.genome, e.measures), result, `you reported it on ${this.clock().slice(0, 10)}`, e.id);
    const moved = trial.tested[0];
    // Shown figures are rounded, so a small move can read as none; say that it stayed rather than "from 27% to 27%".
    const shift = moved.before === null
      ? `My estimate of ${q.label} is now about ${show(moved.after)}: it is the first figure I have for it that does not come from someone selling.`
      : show(moved.before) === show(moved.after)
        ? `My estimate of ${q.label} stays at about ${show(moved.after)}: what was known before outweighs a result of this size.`
        : `My estimate of ${q.label} moves from ${show(moved.before)} to ${show(moved.after)}.`;
    const took = [`Recorded your test of "${a.genome.title}" (${e.name}): ${said}. ${shift}`];
    // Counts add up over rounds of the same test: eight asked, then twenty-two more, is the thirty the plan asks for.
    const sofar = (q.tested?.trials ?? 0) + ("trials" in report ? report.trials : 0), wanted = moved.plannedTrials ?? ENOUGH_TRIALS;
    const counts = moved.enough || q.basis === "tested" || ("trials" in report && sofar >= wanted);
    if (!counts) took.push(`That is ${sofar} of the ${wanted} the test asks for, so it moves the estimate but does not yet count as a measurement.`);
    return this.hunt(onStep, { took });
  }

  /** Take back the results reported for one idea's tests, for a figure that was given wrongly, and look again. */
  async untested(which: string | number | null, onStep?: (step: Step) => void): Promise<Turn> {
    const r = this.last;
    if (!r) return this.turn("noted", "Nothing has been looked at yet.");
    const withResult = r.assessments.filter((a) => a.tested.length > 0);
    const a = which === null || which === ""
      ? (withResult.length === 1 ? withResult[0] : undefined)
      : this.ideaOf(which);
    if (!a) return this.turn("noted", withResult.length === 0 ? "No test result is held." : `Which idea's test result?\n${withResult.map((x) => `${r.assessments.indexOf(x) + 1}. ${x.genome.title}`).join("\n")}`);
    let gone = 0;
    for (const t of a.tested) gone += this.results.withdraw(answerKey(a.genome, t.quantity), this.by);
    if (gone === 0) return this.turn("noted", `No test result is held for "${a.genome.title}".`);
    if (!this.muted) this.record("session.message", { role: "user", text: `Forget the test on "${a.genome.title}".` }, "user");
    return this.hunt(onStep, { took: [`Took back ${gone === 1 ? "the test result" : `${gone} test results`} for "${a.genome.title}". The estimate is as it was before.`] });
  }

  /** The person confirms one thing that was inferred, from a button, and the ideas are looked at again. */
  async confirm(tag: string, onStep?: (step: Step) => void): Promise<Turn> {
    const r = this.store.profile.resources.find((x) => x.tag === tag);
    if (!r) return this.turn("noted", "I do not hold that any more.");
    if (r.status === "confirmed") return this.turn("noted", `"${r.label}" was already confirmed.`);
    if (!this.muted) this.record("session.message", { role: "user", text: `Yes: ${r.label}.` }, "user");
    this.store.confirm(tag);
    return this.hunt(onStep, { took: [`Confirmed: ${r.label}.`] });
  }

  /** The person removes one thing by name, from a button. It is not brought back from what they said earlier. */
  async remove(tag: string, onStep?: (step: Step) => void): Promise<Turn> {
    const r = this.store.profile.resources.find((x) => x.tag === tag);
    if (!r) return this.turn("noted", "I do not hold that any more.");
    if (!this.muted) this.record("session.message", { role: "user", text: `Forget ${r.label}.` }, "user");
    this.store.retract(tag, this.by);
    const took = [`Removed: ${r.label}. I will not bring it back from what you said earlier.`];
    if (this.store.profile.resources.length === 0) return this.turn("forgot", `${took[0]} That leaves me nothing to work with. ${WELCOME}`);
    return this.hunt(onStep, { took });
  }

  /** Leave the open questions unanswered. They are not asked again. */
  async skip(onStep?: (step: Step) => void): Promise<Turn> {
    for (const q of this.pending) { this.declined.push(q.id); this.record("session.declined", { id: q.id }, this.by); }
    const n = this.pending.length;
    this.pending = [];
    return this.hunt(onStep, { took: n === 0 ? [] : [n === 1 ? "I will not ask that again." : "I will not ask those again."] });
  }
}

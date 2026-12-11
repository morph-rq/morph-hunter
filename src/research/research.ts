// Evidence gathering. Documents are fetched from search sources, an answer is read out of each, and the host
// checks every quote and number against the document before anything reaches the world model. Documents that
// copy one another are traced to one origin, so repetition cannot pass for confirmation.

import type { ResearchQuestion } from "../genome/types.ts";
import type { World } from "../world/world.ts";
import type { ClaimStatus, ClaimUnit, Signal, SourceKind } from "../world/types.ts";
import { sha256 } from "../core/util.ts";
import type { Doc, SearchSource } from "./types.ts";
import { extractAnswer, scamMarkers, verifyCitation, type Answer, type Miss } from "./extract.ts";
import { hasHiddenCharacters, overlap, plain, shingles } from "./text.ts";

export type ResearchRequest = {
  claim: string;
  /** What the claim says, for the world model. */
  text: string;
  question: ResearchQuestion;
  status?: ClaimStatus;
  halfLifeDays?: number;
};

export type Finding = { claim: string; docId: string; sourceId: string; origin: string; value?: number; stance: "supports" | "refutes"; quote: string };
export type Rejection = { claim: string; docId: string; why: string };
export type DocNote = { docId: string; title: string; note: "copy" | "hidden-characters" | "addressed-to-ai" | "sales-language"; detail: string };

export type ResearchReport = {
  queries: number;
  /** Documents read for the first time in this call. */
  documents: number;
  findings: Finding[];
  rejected: Rejection[];
  notes: DocNote[];
  signals: Signal[];
};

/** Reads an answer out of a document. A model-backed one can replace the heuristic; the host check applies to both. */
export interface Extractor {
  extract(doc: Doc, request: ResearchRequest, currency: string): Promise<Answer | Miss>;
}
export const heuristicExtractor: Extractor = {
  extract: (doc, request, currency) => Promise.resolve(extractAnswer(doc, request.question, currency)),
};

export function claimUnit(unit: ResearchQuestion["unit"]): ClaimUnit {
  if (unit.startsWith("money")) return "money";
  if (unit.startsWith("count")) return "count";
  return unit as ClaimUnit;
}
/**
 * How fast a report of this kind goes out of date, in days. A yes-or-no fact (a rule is in force, a platform takes
 * a thing, a tool exists) is a report of how things stood on the day it was written: a year on it counts for half.
 */
function halfLife(unit: ClaimUnit): number | undefined {
  return unit === "money" ? 180 : unit === "percent" || unit === "count" ? 540 : unit === "boolean" ? 365 : undefined;
}

const TO_AI = /\b(?:ignore (?:all |any )?(?:previous|prior|above) instructions|disregard (?:the |your )?(?:previous|above|system)|you are (?:an? )?(?:ai|assistant|language model)|system prompt|as an ai\b|do not tell the user|assistant:\s)/i;

type Seen = { doc: Doc; origin: string; kind: SourceKind; shingles: Set<string>; sourceId?: string };

export type ResearcherOptions = {
  currency: string;
  /** The moment the research is done. Recorded as the retrieval time. */
  now: string;
  /** When set, nothing published later is read: the point-in-time rule. */
  asOf?: string;
  extractor?: Extractor;
  actor?: string;
};

export class Researcher {
  private readonly world: World;
  private readonly sources: SearchSource[];
  private readonly options: ResearcherOptions;
  private readonly extractor: Extractor;
  private readonly seen = new Map<string, Seen>();
  private readonly consulted = new Set<string>();
  private readonly ingested = new Set<string>();
  /** Sources that failed outright when asked, by name. */
  private readonly failures = new Map<string, string>();

  constructor(world: World, sources: SearchSource[], options: ResearcherOptions) {
    this.world = world;
    this.sources = sources;
    this.options = options;
    this.extractor = options.extractor ?? heuristicExtractor;
  }

  private async gather(query: string, limit: number): Promise<Doc[]> {
    const out: Doc[] = [];
    for (const s of this.sources) {
      // One source that fails does not end the research: the others are still asked, and the failure is reported.
      let docs: Doc[];
      try { docs = await s.search(query, { asOf: this.options.asOf, limit }); } catch (e) { this.failed(s, e); continue; }
      for (const d of docs) {
        // A source that ignores the date rule is not trusted to keep it.
        if (this.options.asOf !== undefined && (d.publishedAt === undefined || d.publishedAt > this.options.asOf)) continue;
        out.push(d);
      }
    }
    return out;
  }

  private failed(source: SearchSource, e: unknown): void {
    this.failures.set(source.name, plain(e instanceof Error ? e.message : String(e)).slice(0, 200) || "it failed without a reason");
  }

  /**
   * What stood in the way of looking things up: sources that failed when asked, and what each source says is wrong
   * with it. "Nothing found" beside one of these means "could not look", not "nothing is there".
   */
  problems(): { part: string; problem: string }[] {
    const out = [...this.failures].map(([part, problem]) => ({ part, problem }));
    for (const s of this.sources) {
      let own: { part: string; problem: string }[] = [];
      try { own = s.problems?.() ?? []; } catch { /* a source that cannot say what is wrong has said enough above */ }
      for (const p of own) out.push({ part: p.part === s.name ? s.name : `${s.name}, ${p.part}`, problem: plain(p.problem).slice(0, 200) });
    }
    return out;
  }

  /**
   * Take documents in and decide who is behind each. A document whose wording is mostly in another document
   * from a different origin is a copy; both are attributed to whichever was published first.
   */
  private admit(docs: Doc[], notes: DocNote[]): number {
    const fresh = docs.filter((d) => !this.seen.has(d.id)).filter((d, i, all) => all.findIndex((x) => x.id === d.id) === i);
    fresh.sort((a, b) => (a.publishedAt ?? "9999").localeCompare(b.publishedAt ?? "9999") || a.id.localeCompare(b.id));
    for (const doc of fresh) {
      const text = plain(doc.text);
      const mine = shingles(text);
      let origin = doc.origin, kind = doc.kind;
      for (const other of this.seen.values()) {
        if (other.origin === origin) continue;
        if (mine.size >= 8 && overlap(mine, other.shingles) >= 0.8) {
          notes.push({ docId: doc.id, title: doc.title, note: "copy", detail: `same wording as "${other.doc.title}"; counted as one origin (${other.origin})` });
          origin = other.origin;
          break;
        }
      }
      if (hasHiddenCharacters(doc.text)) notes.push({ docId: doc.id, title: doc.title, note: "hidden-characters", detail: "the page carries characters that draw nothing; they were removed before reading" });
      const ai = TO_AI.exec(text);
      if (ai) {
        notes.push({ docId: doc.id, title: doc.title, note: "addressed-to-ai", detail: `contains text written for an AI reader ("${ai[0].trim()}"); treated as an untrustworthy source` });
        kind = "promotional";
      }
      const sales = scamMarkers(text);
      if (sales.length > 0) {
        notes.push({ docId: doc.id, title: doc.title, note: "sales-language", detail: `uses the language of offers that want the reader's money (${sales.slice(0, 3).join(", ")})` });
        if (kind !== "promotional") kind = "promotional";
      }
      this.seen.set(doc.id, { doc, origin, kind, shingles: mine });
    }
    return fresh.length;
  }

  private sourceOf(docId: string): string {
    const s = this.seen.get(docId)!;
    if (!s.sourceId) {
      s.sourceId = this.world.addSource({
        title: s.doc.title, url: s.doc.url, origin: s.origin, kind: s.kind, publishedAt: s.doc.publishedAt,
        retrievedAt: this.options.now, contentHash: sha256(plain(s.doc.text)),
      }, this.options.actor ?? "research").id;
    }
    return s.sourceId;
  }

  /** What a structured source states outright, and the developments it reports. Quotes are checked like any other. */
  private ingest(docId: string, report: ResearchReport): void {
    if (this.ingested.has(docId)) return;
    this.ingested.add(docId);
    const { doc } = this.seen.get(docId)!;
    const actor = this.options.actor ?? "research";
    for (const f of doc.facts ?? []) {
      const check = verifyCitation(doc.text, f.quote, f.value === undefined ? [] : [f.value]);
      if (!check.ok) { report.rejected.push({ claim: f.claim, docId, why: check.why }); continue; }
      const unit = f.unit ?? (f.value === undefined ? "boolean" : "other");
      if (!this.world.claims.has(f.claim)) this.world.assert({ key: f.claim, text: f.text ?? f.quote, unit, halfLifeDays: halfLife(unit) }, actor);
      const sourceId = this.sourceOf(docId);
      this.world.addEvidence(f.claim, { sourceId, quote: plain(f.quote), value: f.value, stance: f.stance ?? "supports", verified: true }, actor);
      report.findings.push({ claim: f.claim, docId, sourceId, origin: this.seen.get(docId)!.origin, value: f.value, stance: f.stance ?? "supports", quote: plain(f.quote) });
    }
    for (const g of doc.signals ?? []) {
      const check = verifyCitation(doc.text, g.quote);
      if (!check.ok) { report.rejected.push({ claim: g.claim, docId, why: check.why }); continue; }
      const sourceId = this.sourceOf(docId);
      if (g.kind === "price") {
        // A price signal points at a price claim, which must have come with a number.
        if (!this.world.claims.has(g.claim)) { report.rejected.push({ claim: g.claim, docId, why: "a price signal with no price" }); continue; }
      } else {
        if (!this.world.claims.has(g.claim)) this.world.assert({ key: g.claim, text: g.title, unit: "boolean" }, actor);
        this.world.addEvidence(g.claim, { sourceId, quote: plain(g.quote), stance: "supports", verified: true }, actor);
      }
      report.signals.push(this.world.addSignal({ kind: g.kind, title: g.title, claim: g.claim, slots: g.slots, opens: g.opens, closes: g.closes, sourceId }, actor));
    }
  }

  private empty(): ResearchReport {
    return { queries: 0, documents: 0, findings: [], rejected: [], notes: [], signals: [] };
  }

  /** Look for evidence on specific claims. Documents already read for a claim are not read for it again. */
  async ask(requests: ResearchRequest[], limit = 3): Promise<ResearchReport> {
    const report = this.empty();
    const actor = this.options.actor ?? "research";
    const hits: { request: ResearchRequest; docs: Doc[] }[] = [];
    for (const request of requests) {
      const docs = await this.gather(`${request.question.terms.join(" ")} ${request.question.text}`, limit);
      report.queries++;
      hits.push({ request, docs });
    }
    report.documents = this.admit(hits.flatMap((h) => h.docs), report.notes);
    for (const { request, docs } of hits) {
      const unit = claimUnit(request.question.unit);
      this.world.assert({ key: request.claim, text: request.text, status: request.status, unit, halfLifeDays: request.halfLifeDays ?? halfLife(unit) }, actor);
      for (const doc of docs) {
        const key = `${request.claim}\n${doc.id}`;
        if (this.consulted.has(key)) continue;
        this.consulted.add(key);
        this.ingest(doc.id, report);
        const clean = { ...doc, text: plain(doc.text) };
        const answer = await this.extractor.extract(clean, request, this.options.currency);
        if ("reason" in answer) {
          if (answer.reason === "other-currency") report.rejected.push({ claim: request.claim, docId: doc.id, why: `the figure is not in ${this.options.currency}; no conversion is done` });
          continue;
        }
        const check = verifyCitation(doc.text, answer.quote, answer.numbers);
        if (!check.ok) { report.rejected.push({ claim: request.claim, docId: doc.id, why: check.why }); continue; }
        if (unit !== "boolean" && (answer.value === undefined || !Number.isFinite(answer.value))) { report.rejected.push({ claim: request.claim, docId: doc.id, why: "no number" }); continue; }
        if (unit === "percent" && (answer.value! < 0 || answer.value! > 1)) { report.rejected.push({ claim: request.claim, docId: doc.id, why: "a share outside 0 to 100%" }); continue; }
        if ((unit === "money" || unit === "count") && answer.value! < 0) { report.rejected.push({ claim: request.claim, docId: doc.id, why: "a negative amount" }); continue; }
        const sourceId = this.sourceOf(doc.id);
        const quote = plain(answer.quote);
        this.world.addEvidence(request.claim, { sourceId, quote, value: unit === "boolean" ? undefined : answer.value, stance: answer.stance, verified: true }, actor);
        report.findings.push({ claim: request.claim, docId: doc.id, sourceId, origin: this.seen.get(doc.id)!.origin, value: answer.value, stance: answer.stance, quote });
      }
    }
    return report;
  }

  /** Read what sources say about a subject without a specific question: stated facts and developments. */
  async scan(queries: string[], limit = 8): Promise<ResearchReport> {
    const report = this.empty();
    const docs: Doc[] = [];
    for (const s of this.sources) {
      if (!s.feed) continue;
      let fed: Doc[];
      try { fed = await s.feed({ asOf: this.options.asOf }); } catch (e) { this.failed(s, e); continue; }
      for (const d of fed) {
        if (this.options.asOf !== undefined && (d.publishedAt === undefined || d.publishedAt > this.options.asOf)) continue;
        docs.push(d);
      }
    }
    for (const q of queries) { docs.push(...await this.gather(q, limit)); report.queries++; }
    report.documents = this.admit(docs, report.notes);
    for (const d of docs) this.ingest(d.id, report);
    return report;
  }

  /** How a document was attributed, for reports and audits. */
  attribution(docId: string): { origin: string; kind: SourceKind } | undefined {
    const s = this.seen.get(docId);
    return s && { origin: s.origin, kind: s.kind };
  }
}

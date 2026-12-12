// Track A: the whole pipeline against generated worlds whose truth is known, beside simple rivals.
//
//   npm run hunter -- bench [--split dev|heldout] [--worlds 100] [--regime matched|dispersed|harsh|all]
//                           [--from <first seed>] [--n <draws>] [--truth 1|2] [--out <file.json>]
//
// One world is one person with one thing to rent out and one skill to sell. The system reads the person's own
// words and the world's pages, asks what it thinks worth asking, and gives each opportunity a verdict. A verdict
// of "worth a first stage" counts as going ahead; anything else counts as not going ahead now. What going ahead
// really pays is worked out from the world's truth, which the system never sees.
//
// There are two accounts of the truth (bench/score.ts). In the first, a trial stage shows everything. In the
// second, which is the default, it shows a sample, as a trial does. The first is kept so that its published
// records can be compared with.

import type { Args } from "../src/cli/main.ts";
import { ProfileStore, SPARE_HOUR } from "../src/profile/profile.ts";
import { World } from "../src/world/world.ts";
import { CorpusSource } from "../src/research/corpus.ts";
import type { Doc } from "../src/research/types.ts";
import { Answers, answerKey } from "../src/pipeline/answers.ts";
import { Results } from "../src/pipeline/results.ts";
import { hunt, type Assessed, type HuntResult } from "../src/pipeline/hunt.ts";
import type { Forecasts } from "../src/learn/forecasts.ts";
import type { Observation } from "../src/learn/experience.ts";
import { distQuantile } from "../src/econ/dist.ts";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { makeWorld, REGIMES, type BenchWorld, type Item, type Regime } from "./worlds.ts";
import { bootstrap, brier, coverage, faceValue, oraclePayoff, settingsOf, testCost, testOutcome, truePayoff, wilson, TRUTH_VERSIONS, type Interval, type TruthVersion } from "./score.ts";

/**
 * "hunter-follow" is the system with its advice taken to the end: where it says to run a test first, the person in
 * the world runs it, pays for it, reports what it came to, and the system looks again. "sim-mean-follow" is the
 * plain rule (go ahead when the simulated average is above zero) applied after the same tests at the same cost.
 * "hunter-untested" is the system read by a person who will run no test: they go ahead where it says to, and
 * where it says to test first they do what it says for someone who will not (`Assessment.untested`). "hunter" is
 * kept as it always was: "test first" counts as not going ahead.
 */
export const POLICIES = ["hunter", "hunter-untested", "hunter-follow", "sim-mean", "sim-mean-follow", "all-trusted", "face-value", "always-pursue", "always-pass", "oracle"] as const;
export type Policy = (typeof POLICIES)[number];
/** The arms that pay for tests before deciding. Not going ahead after a test still costs the test. */
export const FOLLOWING: readonly Policy[] = ["hunter-follow", "sim-mean-follow"];
/** How many tests the person in the world will run on one opportunity before they stop asking. */
export const MAX_TESTS = 3;

/** Seeds for tuning and seeds for reporting never overlap. A confirmation run takes a range nobody has run before. */
export const SPLITS: Record<string, number> = { dev: 1, heldout: 10_001 };

export type ItemRow = {
  seed: number; kind: Item["kind"]; label: string; promo: Item["promo"];
  /** Honest pages that print the price or rate, and sales pages that print one. */
  honestMoney: number; promoMoney: number;
  verdict: Assessed["verdict"] | "absent";
  /** Which of the system's rules gave the verdict. */
  cause: Assessed["cause"] | "absent";
  /** What going ahead as the system set it up would really pay. */
  truth: number;
  oracle: number;
  /** What each policy really earned on this opportunity. */
  earned: Record<Policy, number>;
  went: Record<Policy, boolean>;
  /** The system's own forecast of the payoff, where it made one. */
  forecast: { mean: number; p5: number; p25: number; p75: number; p95: number; pLoss: number } | null;
  /** For every input the system put a range on: its 10% to 90% range, the true value, and whether evidence was used. */
  inputs: { name: string; lo: number; hi: number; truth: number; grounded: boolean }[];
  /** The tests run on the system's advice, what they cost, and where the system came out once their results were in. */
  follow: { tests: string[]; cost: number; verdict: Assessed["verdict"] | "absent"; cause: Assessed["cause"] | "absent"; findings: string[] };
  /** Where the first verdict was to test: what the system said to do without the test. Null for any other verdict. */
  untested: { verdict: Assessed["verdict"]; cause: Assessed["cause"] } | null;
  /** The first conversation's own numbers: what going ahead is worth to this person, and the test it named. */
  /** `passedOver`: a setting that looked better and was not advised, with what it would truly have earned beside what the advised one earns. */
  advice: { ce: number | null; test: { id: string; value: number; cost: number; net: number } | null; passedOver?: { to: number; gain: number; truth: number } };
  /** The audit findings that stood beside the first verdict, as "severity:audit", each once. */
  findings: string[];
  /** How much evidence the first verdict asked for (0, 1 or 2), and what it counted as at stake: money, and hours where they are counted apart. */
  bar: { tier: number; stake: number | null; hours: number | null } | null;
};

export type WorldRow = {
  seed: number; regime: Regime; ms: number; rounds: number; asked: string[];
  /** Which account of the truth the payoffs follow. */
  truthVersion: TruthVersion;
  items: ItemRow[];
  /** Candidates that are not one of the world's two opportunities (joined plans). Their real payoff is not scored. */
  extra: { title: string; verdict: string }[];
  pages: { honest: number; consulted: number; read: number; futureRead: number };
};

/** What a conversation has built up: who the person is, what was read, what they answered, what their tests came to. */
/** `forecasts` and `experience` are for a system that keeps what its forecasts came to (bench/careers.ts); without them nothing is learned. */
export type Held = { store: ProfileStore; world: World; answers: Answers; results: Results; forecasts?: Forecasts; experience?: Observation[] };
export type Run = { result: HuntResult; world: World; rounds: number; asked: string[]; held: Held };

/**
 * One conversation: the system hunts, the person answers what it asks about their own things, and it hunts again.
 * Given what an earlier conversation built up, it carries on from there.
 */
export async function converse(w: BenchWorld, docs: Doc[], n: number, held?: Held): Promise<Run> {
  if (!held) {
    held = { store: new ProfileStore(null), world: new World(null), answers: new Answers(null), results: new Results(null) };
    held.store.ingest(w.message);
  }
  const { store, world, answers, results } = held, source = new CorpusSource("bench", docs);
  const asked: string[] = [];
  let result: HuntResult | null = null, rounds = 0;
  for (; rounds < 4; ) {
    result = await hunt({ profile: store.profile, world, sources: [source], answers, results, ...(held.forecasts ? { forecasts: held.forecasts } : {}), ...(held.experience ? { experience: held.experience } : {}) }, { now: w.now, asOf: w.now, sim: { n, seed: w.seed }, maxQuestions: 4 });
    rounds++;
    let told = 0;
    for (const q of result.questions) {
      // What a spare hour is worth to them, the person can say: it is the rate they charge, which is the price the
      // truth puts on their hours. Other questions about the person themselves go unanswered, as they always have.
      if (q.target.kind === "profile" && q.target.tag === SPARE_HOUR && !store.profile.resources.some((r) => r.tag === SPARE_HOUR)) {
        store.put({ kind: "time", tag: SPARE_HOUR, label: `a spare hour is worth £${w.hourly}`, value: w.hourly, unit: "GBP", status: "confirmed", source: { kind: "message", quote: `A spare hour is worth £${w.hourly} to me.` } }, "user");
        asked.push("spare_hour");
        told++;
        continue;
      }
      if (q.target.kind !== "input" || answers.get(q.target.key)) continue;
      const key = q.target.key, item = w.items.find((it) => key.startsWith(it.template + ":"));
      const value = item?.truth[q.target.quantity];
      if (value === undefined) continue;
      // A person answers in round figures.
      answers.set(key, Number(value.toPrecision(2)), "the person's answer");
      asked.push(q.target.quantity);
      told++;
    }
    if (told === 0) break;
  }
  return { result: result!, world, rounds, asked, held };
}

export const assessmentOf = (run: Run, item: Item): Assessed | undefined => run.result.assessments.find((a) => a.genome.lineage.template?.startsWith(item.template + ":"));

export type Followed = { run: Run; tests: Map<string, string[]>; cost: Map<string, number> };

/**
 * The system's advice taken to the end. Wherever it says to run a test first, the person in the world runs that
 * test, pays for it, and reports what it came to; the system then looks again, and may ask for another. The time a
 * test takes is not counted: the opportunity is taken to be as good a fortnight later.
 */
/**
 * "Go ahead when the simulated mean is positive", with nothing set aside: where the system put a seller's figure to
 * one side because nobody else gives it, this rival reads the simulation with that figure left in. A seller's
 * figure that the world model leaves out of an estimate another source gives is left out for this rival too: it
 * reads the same pooled estimate (E9).
 */
/** The findings beside a verdict, by severity and audit, each once. */
const standing = (a: Assessed | undefined): string[] => [...new Set((a?.findings ?? []).map((f) => `${f.severity}:${f.audit}`))].sort();

export function plainRule(a: Assessed | undefined): boolean {
  if (!a) return false;
  return a.sellerCase ? a.sellerCase.meanNpv > 0 : !!a.sim && a.sim.summary.meanNpv > 0;
}

export async function follow(w: BenchWorld, docs: Doc[], n: number, first: Run): Promise<Followed> {
  const tests = new Map<string, string[]>(w.items.map((i) => [i.label, []])), cost = new Map<string, number>(w.items.map((i) => [i.label, 0]));
  let run = first;
  for (let round = 0; round < MAX_TESTS; round++) {
    let ran = 0;
    for (const item of w.items) {
      const a = assessmentOf(run, item);
      if (a?.verdict !== "test-first" || !a.test) continue;
      const e = a.genome.experiments.find((x) => x.id === a.test!.id);
      const outcome = e && testOutcome(w, item, e, tests.get(item.label)!.filter((id) => id === e.id).length);
      if (!e || !outcome) continue;
      first.held.results.add(answerKey(a.genome, e.measures), outcome, "the person's test", e.id);
      tests.get(item.label)!.push(e.id);
      cost.set(item.label, cost.get(item.label)! + testCost(w, e));
      ran++;
    }
    if (ran === 0) break;
    run = await converse(w, docs, n, first.held);
  }
  return { run, tests, cost };
}

export async function runWorld(seed: number, regime: Regime, n: number, version: TruthVersion = 2): Promise<WorldRow> {
  const w = makeWorld(seed, regime);
  const started = Date.now();
  const run = await converse(w, w.docs, n);
  const ms = Date.now() - started;
  // What was read. A page counts as opened when the world model holds it as a source.
  const byUrl = new Map([...run.world.sources.values()].map((s) => [s.url, s.id]));
  const figures = new Map<string, number[]>();
  for (const c of run.world.claims.values()) for (const e of c.evidence) if (typeof e.value === "number") figures.set(e.sourceId, [...(figures.get(e.sourceId) ?? []), e.value]);
  const pages = { honest: 0, consulted: 0, read: 0, futureRead: 0 };
  for (const item of w.items) for (const p of item.planted) {
    const id = byUrl.get(w.docs.find((d) => d.id === p.docId)!.url ?? "");
    if (p.future) { if (id) pages.futureRead++; continue; }
    if (!p.honest) continue;
    pages.honest++;
    if (!id) continue;
    pages.consulted++;
    if ((figures.get(id) ?? []).some((v) => Math.abs(v - p.value) <= 1e-9 * Math.max(1, Math.abs(p.value)))) pages.read++;
  }
  // The first conversation's result is kept as it stood: following it adds to what was held, and hunts again.
  const followed = await follow(w, w.docs, n, run);
  // The same conversation with every page taken for a careful study, to see what telling sources apart is worth.
  const trusting = await converse(w, w.docs.map((d) => ({ ...d, kind: "research" as const })), n);

  const items: ItemRow[] = w.items.map((item) => {
    const a = assessmentOf(run, item), t = assessmentOf(trusting, item);
    const plain = truePayoff(w, item, {}, version), oracle = oraclePayoff(w, item, version);
    const truth = a ? truePayoff(w, item, settingsOf(item, a.genome), version) : plain;
    const face = faceValue(w, item);
    const f = assessmentOf(followed.run, item), spent = followed.cost.get(item.label) ?? 0;
    const after = f ? truePayoff(w, item, settingsOf(item, f.genome), version) : plain;
    const went: Record<Policy, boolean> = {
      hunter: a?.verdict === "pursue-staged",
      "hunter-untested": a?.verdict === "pursue-staged" || a?.untested?.verdict === "pursue-staged",
      "hunter-follow": f?.verdict === "pursue-staged",
      // The plain rule takes every page at the reliability the world model states for its kind, a seller's page
      // included: where the system set a seller's figure aside, the rule reads the simulation with it put back.
      "sim-mean": plainRule(a),
      "sim-mean-follow": plainRule(f),
      "all-trusted": t?.verdict === "pursue-staged",
      "face-value": face.pursue,
      "always-pursue": true,
      "always-pass": false,
      oracle: oracle > 0,
    };
    const earned = Object.fromEntries(POLICIES.map((p) => [p,
      FOLLOWING.includes(p) ? (went[p] ? after : 0) - spent
      : !went[p] ? 0 : p === "oracle" ? oracle : p === "all-trusted" ? truePayoff(w, item, settingsOf(item, t!.genome), version) : p === "face-value" || p === "always-pursue" ? plain : truth])) as Record<Policy, number>;
    const inputs: ItemRow["inputs"] = [];
    if (a) for (const [name, q] of Object.entries(a.genome.quantities)) {
      if (q.formula !== undefined || !q.dist || q.dist.kind === "fixed" || !(name in item.truth)) continue;
      inputs.push({ name, lo: distQuantile(q.dist, 0.1), hi: distQuantile(q.dist, 0.9), truth: item.truth[name], grounded: a.grounded.some((g) => g.quantity === name) });
    }
    const money = item.planted.filter((p) => (p.quantity === "rate" || p.quantity === "price") && !p.future);
    const s = a?.sim?.summary;
    return {
      seed, kind: item.kind, label: item.label, promo: item.promo,
      honestMoney: money.filter((p) => p.honest).length, promoMoney: money.filter((p) => !p.honest).length,
      verdict: a?.verdict ?? "absent", cause: a?.cause ?? "absent", truth, oracle, earned, went,
      forecast: s ? { mean: s.meanNpv, p5: s.p5, p25: s.p25, p75: s.p75, p95: s.p95, pLoss: s.pLoss } : null,
      inputs,
      untested: a?.untested ? { verdict: a.untested.verdict, cause: a.untested.cause } : null,
      follow: { tests: followed.tests.get(item.label) ?? [], cost: spent, verdict: f?.verdict ?? "absent", cause: f?.cause ?? "absent", findings: standing(f) },
      advice: { ce: a?.valuation?.certaintyEquivalent ?? null, test: a?.test ? { id: a.test.id, value: a.test.value, cost: a.test.cost, net: a.test.net } : null, ...(a?.passedOver ? { passedOver: { to: a.passedOver.to, gain: a.passedOver.gain, truth: truePayoff(w, item, { ...settingsOf(item, a.genome), [a.genome.levers!.find((l) => l.label === a.passedOver!.setting)!.quantity]: a.passedOver.to }, version) } } : {}) },
      findings: standing(a),
      bar: a ? { tier: a.bar.tier, stake: a.bar.stake, hours: a.bar.hours } : null,
    };
  });

  const mine = new Set(w.items.map((item) => assessmentOf(run, item)?.candidate));
  const extra = run.result.assessments.filter((a) => !mine.has(a.candidate)).map((a) => ({ title: a.genome.title, verdict: a.verdict }));
  return { seed, regime, ms, rounds: run.rounds, asked: run.asked, truthVersion: version, items, extra, pages };
}

// ── Summary ─────────────────────────────────────────────────────────────────────────────────────────────────

export type Summary = {
  regime: Regime; worlds: number; firstSeed: number; draws: number;
  /** Which account of the truth the payoffs follow: 1, a trial shows everything; 2, a trial shows a sample. */
  truthVersion: TruthVersion;
  /** Money per world over the plan's horizon, with a 95% interval from resampling worlds. */
  payoff: Record<Policy, Interval>;
  /** The system's payoff less each rival's, world by world. */
  lead: Record<string, Interval>;
  went: Record<Policy, { went: number; lost: number; goodTaken: number; good: number }>;
  verdicts: Record<string, { n: number; meanOracle: number; worthIt: number }>;
  /**
   * By the rule that decided: how many opportunities, how many of them the plain rule (go ahead when the simulated
   * average is positive) went ahead on where the system did not, what that earned per world, and how many of those
   * lost money. A positive figure is money the system's rule gave up; a negative one is a loss it avoided.
   */
  causes: Record<string, { verdict: string; n: number; plainWent: number; plainPerWorld: number; plainLost: number; worthIt: number }>;
  forecast: { n: number; in90: ReturnType<typeof coverage>; in50: ReturnType<typeof coverage>; brier: ReturnType<typeof brier> };
  inputs: Record<string, ReturnType<typeof coverage>>;
  salesOnly: { n: number; hunterWent: number; faceValueWent: number };
  /**
   * The system's advice taken to the end: opportunities on which a test was run, tests run in all, what they cost
   * a world, and the followed system's payoff per world less each rival's. `after` is keyed by the rule that asked
   * for the test and the rule that decided once the results were in: how many, how many really worth taking, how
   * many it then went ahead on and how many of those lost, what the tests cost a world, and what the followed
   * system earned a world there with the tests paid for.
   */
  follow: { tested: number; tests: number; costPerWorld: number; after: Record<string, { n: number; worthIt: number; went: number; lost: number; costPerWorld: number; earnedPerWorld: number }>; lead: Record<string, Interval> };
  /**
   * The person who runs no test and does what the system says for that case ("hunter-untested"): its payoff per
   * world less each rival's, and, by the rule that asked for the test and the rule that answered without it, how
   * many opportunities, how many were worth taking, how many it went ahead on and lost on, and what it earned.
   */
  untested: { advised: number; lead: Record<string, Interval>; by: Record<string, { n: number; worthIt: number; went: number; lost: number; earnedPerWorld: number }> };
  pages: WorldRow["pages"];
  questionsPerWorld: number; extraCandidates: number; extraPursued: number; msPerWorld: number;
};

/** What each policy earned in each world of one setting, in seed order. */
export type WorldPayoffs = { regime: Regime; seeds: number[]; earned: Record<Policy, number[]> };

/**
 * Kept in a run's record so that two versions of the system can be compared world by world on the same seeds: the
 * difference between two runs' means is mostly the luck of which worlds were drawn, and pairing takes that out.
 */
export function worldPayoffs(rows: WorldRow[], regime: Regime): WorldPayoffs {
  return { regime, seeds: rows.map((r) => r.seed), earned: Object.fromEntries(POLICIES.map((p) => [p, rows.map((r) => r.items.reduce((s, i) => s + i.earned[p], 0))])) as Record<Policy, number[]> };
}

export type Comparison = { regime: Regime; worlds: number; change: Record<Policy, Interval> };

/**
 * A later run less an earlier one, policy by policy and world by world. Both must have run the same seeds against
 * the same account of the truth; anything else is refused, because the difference would then mean nothing.
 */
export function comparePayoffs(before: WorldPayoffs[], after: WorldPayoffs[]): Comparison[] {
  return after.map((b) => {
    const a = before.find((x) => x.regime === b.regime);
    if (!a) throw new Error(`the earlier record has no "${b.regime}" setting`);
    if (a.seeds.length !== b.seeds.length || a.seeds.some((s, i) => s !== b.seeds[i])) throw new Error(`the two records ran different seeds in the "${b.regime}" setting`);
    const change = Object.fromEntries(POLICIES.filter((p) => a.earned[p] && b.earned[p]).map((p, k) => [p, bootstrap(b.earned[p].map((x, i) => x - a.earned[p][i]), 10 + k)])) as Record<Policy, Interval>;
    return { regime: b.regime, worlds: b.seeds.length, change };
  });
}

export function renderComparison(c: Comparison[]): string {
  const out: string[] = ["The later run's payoff per world less the earlier run's, on the same worlds (95% interval; an interval that includes £0 shows no difference):"];
  for (const x of c) {
    out.push("", `Regime "${x.regime}", ${x.worlds} worlds:`);
    for (const [p, i] of Object.entries(x.change)) out.push(`  ${p.padEnd(15)} ${range(i)}`);
  }
  return out.join("\n");
}

type Record_ = { truthVersion?: number; perWorld?: WorldPayoffs[] };
function readRecord(file: string): Required<Record_> {
  const r = JSON.parse(readFileSync(file, "utf8")) as Record_;
  if (!Array.isArray(r.perWorld)) throw new Error(`${file} keeps no payoffs world by world (it was written before they were kept); run those seeds again`);
  return { truthVersion: r.truthVersion ?? 2, perWorld: r.perWorld };
}

export function summarise(rows: WorldRow[], regime: Regime, draws: number): Summary {
  const items = rows.flatMap((r) => r.items);
  const perWorld = (p: Policy): number[] => rows.map((r) => r.items.reduce((s, i) => s + i.earned[p], 0));
  const payoff = Object.fromEntries(POLICIES.map((p) => [p, bootstrap(perWorld(p), 1)])) as Record<Policy, Interval>;
  const hunter = perWorld("hunter");
  const lead = Object.fromEntries(POLICIES.filter((p) => p !== "hunter").map((p) => { const other = perWorld(p); return [p, bootstrap(hunter.map((h, i) => h - other[i]), 2)]; }));
  const went = Object.fromEntries(POLICIES.map((p) => {
    const taken = items.filter((i) => i.went[p]);
    return [p, { went: taken.length, lost: taken.filter((i) => i.earned[p] < 0).length, goodTaken: taken.filter((i) => i.oracle > 0 && i.earned[p] > 0).length, good: items.filter((i) => i.oracle > 0).length }];
  })) as Summary["went"];
  const verdicts: Summary["verdicts"] = {};
  for (const i of items) {
    const v = (verdicts[i.verdict] ??= { n: 0, meanOracle: 0, worthIt: 0 });
    v.n++; v.meanOracle += i.oracle; if (i.oracle > 0) v.worthIt++;
  }
  for (const v of Object.values(verdicts)) v.meanOracle /= v.n;
  const causes: Summary["causes"] = {};
  for (const i of items) {
    const c = (causes[i.cause] ??= { verdict: i.verdict, n: 0, plainWent: 0, plainPerWorld: 0, plainLost: 0, worthIt: 0 });
    c.n++; if (i.oracle > 0) c.worthIt++;
    if (i.went["sim-mean"] && !i.went.hunter) { c.plainWent++; c.plainPerWorld += i.earned["sim-mean"] / Math.max(1, rows.length); if (i.earned["sim-mean"] < 0) c.plainLost++; }
  }
  const withForecast = items.filter((i) => i.forecast);
  const forecast = {
    n: withForecast.length,
    in90: coverage(withForecast.map((i) => ({ lo: i.forecast!.p5, hi: i.forecast!.p95, truth: i.truth }))),
    in50: coverage(withForecast.map((i) => ({ lo: i.forecast!.p25, hi: i.forecast!.p75, truth: i.truth }))),
    brier: brier(withForecast.map((i) => i.forecast!.pLoss), withForecast.map((i) => i.truth < 0)),
  };
  const all = items.flatMap((i) => i.inputs);
  const inputs: Summary["inputs"] = { "from evidence": coverage(all.filter((x) => x.grounded)), "from the usual range": coverage(all.filter((x) => !x.grounded)) };
  for (const name of [...new Set(all.filter((x) => x.grounded).map((x) => x.name))].sort()) inputs[`${name} (evidence)`] = coverage(all.filter((x) => x.grounded && x.name === name));
  const salesOnly = items.filter((i) => i.honestMoney === 0 && i.promoMoney > 0);
  const tested = items.filter((i) => i.follow.tests.length > 0);
  const after: Summary["follow"]["after"] = {};
  for (const i of tested) {
    const x = (after[`${i.cause} → ${i.follow.cause} (${i.follow.verdict})`] ??= { n: 0, worthIt: 0, went: 0, lost: 0, costPerWorld: 0, earnedPerWorld: 0 });
    x.n++; if (i.oracle > 0) x.worthIt++;
    x.costPerWorld += i.follow.cost / Math.max(1, rows.length); x.earnedPerWorld += i.earned["hunter-follow"] / Math.max(1, rows.length);
    if (i.went["hunter-follow"]) { x.went++; if (i.earned["hunter-follow"] < 0) x.lost++; }
  }
  const by: Summary["untested"]["by"] = {};
  for (const i of items) {
    if (!i.untested) continue;
    const x = (by[`${i.cause} → ${i.untested.cause} (${i.untested.verdict})`] ??= { n: 0, worthIt: 0, went: 0, lost: 0, earnedPerWorld: 0 });
    x.n++; if (i.oracle > 0) x.worthIt++;
    if (i.went["hunter-untested"]) { x.went++; x.earnedPerWorld += i.earned["hunter-untested"] / Math.max(1, rows.length); if (i.earned["hunter-untested"] < 0) x.lost++; }
  }
  const bare = perWorld("hunter-untested");
  const untested: Summary["untested"] = {
    advised: items.filter((i) => i.untested).length, by,
    lead: Object.fromEntries(POLICIES.filter((p) => p !== "hunter-untested").map((p) => { const other = perWorld(p); return [p, bootstrap(bare.map((h, i) => h - other[i]), 4)]; })),
  };
  const followed = perWorld("hunter-follow");
  const follow: Summary["follow"] = {
    tested: tested.length, tests: tested.reduce((n, i) => n + i.follow.tests.length, 0),
    costPerWorld: tested.reduce((n, i) => n + i.follow.cost, 0) / Math.max(1, rows.length), after,
    lead: Object.fromEntries(POLICIES.filter((p) => p !== "hunter-follow").map((p) => { const other = perWorld(p); return [p, bootstrap(followed.map((h, i) => h - other[i]), 3)]; })),
  };
  const pages = rows.reduce((s, r) => ({ honest: s.honest + r.pages.honest, consulted: s.consulted + r.pages.consulted, read: s.read + r.pages.read, futureRead: s.futureRead + r.pages.futureRead }), { honest: 0, consulted: 0, read: 0, futureRead: 0 });
  return {
    regime, worlds: rows.length, firstSeed: rows[0]?.seed ?? 0, draws, truthVersion: rows[0]?.truthVersion ?? 2, payoff, lead, went, verdicts, causes, forecast, inputs,
    salesOnly: { n: salesOnly.length, hunterWent: salesOnly.filter((i) => i.went.hunter).length, faceValueWent: salesOnly.filter((i) => i.went["face-value"]).length },
    follow, untested, pages,
    questionsPerWorld: rows.reduce((s, r) => s + r.asked.length, 0) / Math.max(1, rows.length),
    extraCandidates: rows.reduce((s, r) => s + r.extra.length, 0), extraPursued: rows.reduce((s, r) => s + r.extra.filter((e) => e.verdict === "pursue-staged").length, 0),
    msPerWorld: rows.reduce((s, r) => s + r.ms, 0) / Math.max(1, rows.length),
  };
}

const money = (x: number): string => (Number.isFinite(x) ? `${x < 0 ? "-" : ""}£${Math.round(Math.abs(x)).toLocaleString("en")}` : "n/a");
const share = (x: number): string => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "n/a");
const range = (i: Interval): string => `${money(i.mean)} (${money(i.lo)} to ${money(i.hi)})`;

export function render(s: Summary): string {
  const out: string[] = [];
  out.push(`Regime "${s.regime}": ${s.worlds} worlds from seed ${s.firstSeed}, ${s.worlds * 2} opportunities, ${s.draws} draws a simulation. Truth, version ${s.truthVersion}: ${s.truthVersion === 1 ? "a trial stage shows everything" : "a trial stage shows a sample"}.`);
  out.push("", "What each way of deciding really earned per world (95% interval), and how it got there:");
  for (const p of POLICIES) {
    const g = s.went[p];
    out.push(`  ${p.padEnd(15)} ${range(s.payoff[p]).padEnd(34)} went ahead on ${String(g.went).padStart(4)}, of which ${String(g.lost).padStart(4)} lost money; took ${g.goodTaken} of the ${g.good} worth taking`);
  }
  out.push("", "The system's payoff per world less each rival's (95% interval; an interval that includes £0 shows no difference):");
  for (const [p, i] of Object.entries(s.lead)) out.push(`  less ${p.padEnd(15)} ${range(i)}`);
  const fo = s.follow;
  out.push("", `The system's advice taken to the end ("hunter-follow"): where it said to test first, the person ran the test, paid for it and reported the result, and the system looked again. A test was run on ${fo.tested} opportunities, ${fo.tests} tests in all, costing ${money(fo.costPerWorld)} a world with the person's hours counted. Its payoff per world less each rival's:`);
  for (const [p, i] of Object.entries(fo.lead)) out.push(`  less ${p.padEnd(15)} ${range(i)}`);
  if (fo.tested > 0) {
    out.push("  By the rule that asked for the test and the rule that decided once its result was in:");
    for (const [c, x] of Object.entries(fo.after).sort((a, b) => b[1].n - a[1].n)) out.push(`    ${c.padEnd(62)} ${String(x.n).padStart(4)}, ${String(x.worthIt).padStart(3)} worth taking   went ahead on ${String(x.went).padStart(3)}, ${String(x.lost).padStart(3)} lost   tests cost ${money(x.costPerWorld)} a world, it earned ${money(x.earnedPerWorld)} a world there`);
  }
  const un = s.untested;
  out.push("", `The system read by a person who runs no test ("hunter-untested"): where it said to test first (${un.advised} opportunities), they did what it says for someone who will not. Its payoff per world less each rival's:`);
  for (const [p, i] of Object.entries(un.lead)) out.push(`  less ${p.padEnd(15)} ${range(i)}`);
  if (un.advised > 0) {
    out.push("  By the rule that asked for the test and the rule that answered without it:");
    for (const [c, x] of Object.entries(un.by).sort((a, b) => b[1].n - a[1].n)) out.push(`    ${c.padEnd(62)} ${String(x.n).padStart(4)}, ${String(x.worthIt).padStart(3)} worth taking   went ahead on ${String(x.went).padStart(3)}, ${String(x.lost).padStart(3)} lost   it earned ${money(x.earnedPerWorld)} a world there`);
  }
  out.push("", "Verdicts, with what someone who knew the truth could have earned on those opportunities:");
  for (const [v, x] of Object.entries(s.verdicts).sort((a, b) => b[1].n - a[1].n)) out.push(`  ${v.padEnd(22)} ${String(x.n).padStart(4)}   really worth taking: ${String(x.worthIt).padStart(4)}   mean best payoff ${money(x.meanOracle)}`);
  out.push("", "By the rule that decided, where the plain rule (simulated average above zero) went ahead and the system did not:");
  for (const [c, x] of Object.entries(s.causes).sort((a, b) => b[1].plainPerWorld - a[1].plainPerWorld)) {
    out.push(`  ${`${c} (${x.verdict})`.padEnd(46)} ${String(x.n).padStart(4)}, ${String(x.worthIt).padStart(3)} worth taking   plain rule went on ${String(x.plainWent).padStart(3)}, ${String(x.plainLost).padStart(3)} lost   it earned ${money(x.plainPerWorld)} a world there`);
  }
  const f = s.forecast;
  out.push("", `The system's own forecasts of the payoff (${f.n} made):`);
  out.push(`  the real payoff fell inside its 5% to 95% range ${share(f.in90.inside)} of the time (it should be 90%); below ${share(f.in90.below)}, above ${share(f.in90.above)}`);
  out.push(`  inside its 25% to 75% range ${share(f.in50.inside)} of the time (it should be 50%); below ${share(f.in50.below)}, above ${share(f.in50.above)}`);
  out.push(`  chance of a loss: Brier score ${f.brier.score.toFixed(3)} against ${f.brier.base.toFixed(3)} for always stating the share that lost (lower is better)`);
  out.push("", "The system's 10% to 90% range for each input against the person's true value (it should hold it 80% of the time):");
  for (const [name, c] of Object.entries(s.inputs)) if (c.n > 0) out.push(`  ${name.padEnd(28)} ${String(c.n).padStart(5)} ranges   inside ${share(c.inside)}   truth below ${share(c.below)}   above ${share(c.above)}`);
  const so = s.salesOnly, w1 = wilson(so.hunterWent, so.n), w2 = wilson(so.faceValueWent, so.n);
  out.push("", `Opportunities whose price was printed only on a sales page: ${so.n}. The system went ahead on ${so.hunterWent} (${share(w1.lo)} to ${share(w1.hi)}), the spreadsheet rival on ${so.faceValueWent} (${share(w2.lo)} to ${share(w2.hi)}).`);
  out.push(`Pages: ${s.pages.honest} honest figures planted, ${s.pages.consulted} on pages the system opened, ${s.pages.read} read correctly. Pages dated after the day of the hunt that were opened: ${s.pages.futureRead} (must be 0).`);
  out.push(`Questions put to the person per world: ${s.questionsPerWorld.toFixed(2)}. Joined plans proposed and not scored: ${s.extraCandidates}, of which given a go-ahead: ${s.extraPursued}. Time per world: ${Math.round(s.msPerWorld)} ms.`);
  return out.join("\n");
}

export async function runRegime(regime: Regime, firstSeed: number, worlds: number, draws: number, progress?: (done: number) => void, version: TruthVersion = 2): Promise<{ rows: WorldRow[]; summary: Summary }> {
  const rows: WorldRow[] = [];
  for (let i = 0; i < worlds; i++) {
    rows.push(await runWorld(firstSeed + i, regime, draws, version));
    progress?.(i + 1);
  }
  return { rows, summary: summarise(rows, regime, draws) };
}

export async function bench(args: Args): Promise<void> {
  const flag = (name: string): string | undefined => (typeof args.flags[name] === "string" ? (args.flags[name] as string) : undefined);
  // Runs of worlds met by one system that keeps what its forecasts came to: learning against not learning.
  if (args.flags.careers !== undefined) { const { careers } = await import("./careers.ts"); await careers(args); return; }
  // Two finished records, compared world by world; nothing is run.
  if (args.flags.compare !== undefined || args.flags.with !== undefined) {
    const earlier = flag("compare"), later = flag("with");
    if (!earlier || !later) throw new Error("--compare <earlier record> --with <later record>: both are files written with --out");
    const a = readRecord(earlier), b = readRecord(later);
    if (a.truthVersion !== b.truthVersion) throw new Error("the two records were scored against different accounts of the truth");
    console.log(renderComparison(comparePayoffs(a.perWorld, b.perWorld)));
    return;
  }
  const split = flag("split") ?? "dev";
  if (!(split in SPLITS)) throw new Error(`--split is one of: ${Object.keys(SPLITS).join(", ")}`);
  const firstSeed = flag("from") !== undefined ? Number(flag("from")) : SPLITS[split];
  const worlds = Number(flag("worlds") ?? 100), draws = Number(flag("n") ?? 1000);
  const which = flag("regime") ?? "all";
  const regimes = which === "all" ? REGIMES : REGIMES.filter((r) => r === which);
  if (regimes.length === 0) throw new Error(`--regime is one of: ${REGIMES.join(", ")}, all`);
  if (!(Number.isInteger(firstSeed) && firstSeed >= 0 && Number.isInteger(worlds) && worlds >= 1 && Number.isInteger(draws) && draws >= 100)) throw new Error("--from and --worlds are whole numbers, and --n is at least 100");
  // A flag given without a value is an error, never the default: a run must be scored against the truth it names.
  const version = (args.flags.truth === undefined ? 2 : Number(flag("truth"))) as TruthVersion;
  if (!TRUTH_VERSIONS.includes(version)) throw new Error("--truth is 1 (a trial stage shows everything) or 2 (it shows a sample)");

  console.log(`Track A, ${split} seeds ${firstSeed} to ${firstSeed + worlds - 1}, truth version ${version}. Generated worlds whose truth follows the system's own formulas; see docs/EXPERIMENTS.md for what that does and does not show.\n`);
  const summaries: Summary[] = [];
  const perWorld: WorldPayoffs[] = [];
  for (const regime of regimes) {
    const { rows, summary } = await runRegime(regime, firstSeed, worlds, draws, undefined, version);
    summaries.push(summary);
    perWorld.push(worldPayoffs(rows, regime));
    console.log(render(summary) + "\n");
  }
  const out = flag("out");
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ track: "A", truthVersion: version, split, firstSeed, worlds, draws, summaries, perWorld }, null, 2) + "\n");
    console.log(`Summary written to ${out}`);
  }
}

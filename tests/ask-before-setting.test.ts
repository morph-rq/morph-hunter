// A setting of a plan is not changed on a figure the person knows and was never asked for. The question comes
// first; the setting is decided on their answer. (docs/EXPERIMENTS.md, E14 result and E15.)
//
// The worlds used here are benchmark worlds that have already been spent: development seed 124, and seeds 40,121
// and 40,131 from the range E14 was measured on. They are cases the change was written against, not evidence for it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, type BenchWorld, type Item } from "../bench/worlds.ts";
import { settingsOf, testOutcome } from "../bench/score.ts";
import { assessmentOf, converse, follow, type Run } from "../bench/run.ts";
import { hunt, type Assessed, type HuntOptions, type HuntResult } from "../src/pipeline/hunt.ts";
import { CorpusSource } from "../src/research/corpus.ts";
import { answerKey } from "../src/pipeline/answers.ts";
import { buildReport, heldBackWords, toMarkdown } from "../src/report/report.ts";

const DRAWS = 1000;

/** One look, with nothing answered that was not answered already. */
async function look(w: BenchWorld, run: Run, options: Partial<HuntOptions> = {}): Promise<HuntResult> {
  const h = run.held;
  return hunt({ profile: h.store.profile, world: h.world, sources: [new CorpusSource("bench", w.docs)], answers: h.answers, results: h.results }, { now: w.now, asOf: w.now, sim: { n: DRAWS, seed: w.seed }, maxQuestions: 4, ...options });
}

/**
 * The person runs every test they are told to run, as the benchmark's follower does, and answers nothing new
 * afterwards: the state in which the system used to change the setting without a word.
 */
const written = (run: Run, result: HuntResult): string => toMarkdown(buildReport(result, { world: run.world, profile: run.held.store.profile }).blocks, result);

async function testedNotAsked(seed: number, regime: "matched" | "dispersed" | "harsh"): Promise<{ w: BenchWorld; item: Item; run: Run; result: HuntResult; a: Assessed }> {
  const w = makeWorld(seed, regime);
  const run = await converse(w, w.docs, DRAWS);
  const item = w.items.find((i) => i.kind === "service")!;
  const find = (r: HuntResult): Assessed => r.assessments.find((x) => x.genome.lineage.template?.startsWith(item.template + ":"))!;
  let result = run.result;
  const ran: string[] = [];
  for (let round = 0; round < 3; round++) {
    const a = find(result);
    if (a.verdict !== "test-first" || !a.test) break;
    const e = a.genome.experiments.find((x) => x.id === a.test!.id)!;
    const outcome = testOutcome(w, item, e, ran.filter((id) => id === e.id).length)!;
    run.held.results.add(answerKey(a.genome, e.measures), outcome, "the person's test", e.id);
    ran.push(e.id);
    result = await look(w, run);
  }
  return { w, item, run, result, a: find(result) };
}

test("a setting is not cut on an assumed figure the person knows; the cut is held and the figure asked for first (development world 124, dispersed)", async () => {
  // Thirty contacts brought seven buyers. At the ten hours a job the system assumed, those buyers do not fit in this
  // person's hours, so contacting 20 a month instead of 60 looked better and was taken. Their jobs take under six
  // hours: the cut threw away £15,766 (E14). Hours per job is theirs to say and had not been asked.
  const { run, result, a } = await testedNotAsked(124, "dispersed");
  assert.equal(a.verdict, "pursue-staged");
  assert.equal(a.genome.quantities.hours_per_job.basis, "assumption", "the figure has not been given");
  assert.deepEqual(a.genome.quantities.outreach.dist, { kind: "fixed", value: 60 }, "the setting is left where it was");
  assert.equal(a.improved, undefined);
  const h = a.heldBack!;
  assert.ok(h, "the setting that was not taken is recorded");
  assert.equal(h.setting, "contacts a month");
  assert.equal(h.to, 20);
  assert.ok(h.gain > 0, "what it looked worth at the assumed figure");
  assert.deepEqual(h.asks.map((x) => x.quantity), ["hours_per_job"]);
  assert.ok(h.asks[0].about > 8 && h.asks[0].about < 16, "about what was assumed");
  assert.ok(h.asks[0].worth > 0);

  // The question is put, among the needed ones, and says what waits on it.
  const key = answerKey(a.genome, "hours_per_job");
  const q = result.questions.find((x) => x.id === `input:${key}`)!;
  assert.ok(q, "the question is asked");
  assert.match(q.text, /hours/i);
  assert.match(q.why, /contacts a month/);
  assert.match(q.why, /left .* as it is|left as it is/);
  assert.ok(q.bearsOn.includes(a.genome.title));

  // And the report says so beside the opportunity, in plain words.
  const words = written(run, result);
  assert.ok(words.includes(heldBackWords(h, "GBP")), "the report carries the sentence");
  assert.match(heldBackWords(h, "GBP"), /^Changing "contacts a month" to 20 would look worth about GBP [\d,]+ more/);
});

test("once the person says how long a job takes, the setting is decided on their figure: here it stays, and the loss is not made (development world 124, dispersed)", async () => {
  const w = makeWorld(124, "dispersed");
  const first = await converse(w, w.docs, DRAWS);
  const f = await follow(w, w.docs, DRAWS, first);
  const item = w.items.find((i) => i.kind === "service")!;
  const g = assessmentOf(f.run, item)!;
  assert.ok(f.run.asked.includes("hours_per_job"), "the person was asked and answered");
  assert.equal(g.genome.quantities.hours_per_job.basis, "user");
  assert.equal(g.heldBack, undefined, "nothing waits any longer");
  assert.equal(settingsOf(item, g.genome).outreach, 60, "at under six hours a job there is room for the buyers");
  assert.equal(g.verdict, "pursue-staged");
});

test("where the cut is right on the person's own figure, it is still made, after the answer (world 40,121, matched)", async () => {
  const w = makeWorld(40_121, "matched");
  const first = await converse(w, w.docs, DRAWS);
  const f = await follow(w, w.docs, DRAWS, first);
  const item = w.items.find((i) => i.kind === "service")!;
  const g = assessmentOf(f.run, item)!;
  assert.equal(g.heldBack, undefined);
  assert.equal(settingsOf(item, g.genome).outreach, 20);
  assert.equal(g.improved?.setting, "contacts a month");
  assert.equal(g.genome.quantities.hours_per_job.basis, "user", "it was decided on what they said");
});

test("a person who would rather not say is not kept waiting: the setting is changed on the assumption, and the report says what it rests on", async () => {
  const { w, run, a } = await testedNotAsked(124, "dispersed");
  const key = answerKey(a.genome, "hours_per_job");
  const result = await look(w, run, { declined: [`input:${key}`] });
  const b = result.assessments.find((x) => x.candidate === a.candidate)!;
  assert.equal(b.heldBack, undefined);
  assert.deepEqual(b.genome.quantities.outreach.dist, { kind: "fixed", value: 20 });
  assert.equal(b.improved?.to, 20);
  assert.deepEqual(b.improved?.assumes?.map((x) => x.quantity), ["hours_per_job"]);
  assert.ok(!result.questions.some((q) => q.id === `input:${key}`), "a declined question is not asked again");
  const words = written(run, result);
  assert.match(words, /Changing "contacts a month" to 20 makes it worth about GBP [\d,]+ more; the figures here use that\. It rests on a figure of yours I had to assume \(your hours per job, about \d+\)\./);
});

test("the words for a held setting name the setting, the figure it waits on and what was assumed, once each", () => {
  const one = heldBackWords({ setting: "contacts a month", to: 20, gain: 1412.7, asks: [{ key: "k", quantity: "hours_per_job", label: "your hours per job", unit: "hours", about: 12.3, worth: 300 }] }, "GBP");
  assert.equal(one, 'Changing "contacts a month" to 20 would look worth about GBP 1,400 more at the figure I assumed for your hours per job (about 12). Whether it is better turns on that figure, which you know and I do not, so I have left the setting as it is until you tell me.');
  const two = heldBackWords({ setting: "units a month", to: 30, gain: 90, asks: [
    { key: "k", quantity: "a", label: "your hours per job", unit: "hours", about: 12.3, worth: 300 },
    { key: "l", quantity: "b", label: "what a unit costs you to make", unit: "GBP", about: 4.2, worth: 100 },
  ] }, "GBP");
  assert.match(two, /at the figures I assumed for your hours per job \(about 12\) and what a unit costs you to make \(about 4\.2\)\. Whether it is better turns on those figures, which you know and I do not/);
  assert.ok(!/about about/.test(one + two));
});

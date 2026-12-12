import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { EventLog, fixedClock } from "../src/store/log.ts";
import { ProfileStore } from "../src/profile/profile.ts";
import { World } from "../src/world/world.ts";
import { CorpusSource, loadCorpus } from "../src/research/corpus.ts";
import { Answers, answerKey } from "../src/pipeline/answers.ts";
import { Results } from "../src/pipeline/results.ts";
import { Forecasts } from "../src/learn/forecasts.ts";
import type { Observation } from "../src/learn/experience.ts";
import { distMean } from "../src/econ/dist.ts";
import { hunt, questionsFor, requestsFor, type Assessed, type HuntResult } from "../src/pipeline/hunt.ts";
import { stressOverrides } from "../src/verify/assess.ts";
import { instantiate } from "../src/genome/templates.ts";
import { adapt, recombine } from "../src/genome/ops.ts";
import { close } from "./helpers.ts";

// The corpus shipped for the demonstration: every document in it is synthetic.
const DOCS = loadCorpus(fileURLToPath(new URL("../demo/corpus", import.meta.url)));
const NOW = "2026-12-11T09:00:00.000Z";
const SIM = { n: 1500, seed: 11 };
const BOOKKEEPER = "I'm a freelance bookkeeper in Leeds. I have about £6,000 in savings and 10 hours a week spare. I own a cinema camera kit I barely use and an RTX 4090. I charge £35 an hour.";

type Setup = { message?: string; answers?: Record<string, number>; asOf?: string; forecasts?: Forecasts; log?: EventLog | null; docs?: typeof DOCS; maxQuestions?: number; experience?: Observation[]; results?: Results };
async function run(s: Setup = {}): Promise<HuntResult> {
  const store = new ProfileStore(null);
  store.ingest(s.message ?? BOOKKEEPER);
  const answers = new Answers(null);
  for (const [key, value] of Object.entries(s.answers ?? {})) answers.set(key, value, "said in the test");
  return hunt(
    { profile: store.profile, world: new World(null), sources: [new CorpusSource("demo", s.docs ?? DOCS)], answers, forecasts: s.forecasts, log: s.log, experience: s.experience, results: s.results },
    { now: s.asOf ?? NOW, asOf: s.asOf, sim: SIM, maxQuestions: s.maxQuestions },
  );
}
const titled = (r: HuntResult, part: string): Assessed => {
  const a = r.assessments.find((x) => x.genome.title.includes(part));
  assert.ok(a, `an assessment about "${part}"`);
  return a;
};
const key = (r: HuntResult, part: string, quantity: string): string => answerKey(titled(r, part).genome, quantity);

test("a hunt goes from a person's own words to verdicts with reasons, and says what it did on the way", async () => {
  const r = await run();
  assert.deepEqual(r.steps.map((s) => s.id).slice(0, 5), ["person", "scan", "discover", "fit", "evidence"]);
  assert.ok(r.steps.every((s) => s.title && s.detail));
  assert.ok(r.byStrategy.resources >= 3 && r.byStrategy.signals >= 1 && r.byStrategy["price-gaps"] >= 1, "candidates come from what the person has, from developments and from price gaps");
  assert.ok(r.dropped.some((d) => d.title.includes("refurbished monitor")), "a gap inside what fees take is set aside, with the reason");
  assert.ok(r.assessments.length >= 5);
  for (const a of r.assessments) assert.ok(a.reasons.length > 0, `${a.genome.title} has a reason`);

  // Nobody has said what running the kit costs, so nothing is invented and the person is asked.
  for (const part of ["RTX 4090", "camera"]) {
    const a = titled(r, part);
    assert.equal(a.verdict, "insufficient-evidence");
    assert.deepEqual(a.open, ["running_cost"]);
    assert.equal(a.sim, null);
  }
  assert.ok(r.questions.length > 0 && r.questions.length <= 2, "at most two questions at a time");
  assert.ok(r.questions.every((q) => q.target.kind === "input" && q.text.endsWith("?") && q.why.length > 0));
  assert.equal(r.chosen.length, 0);
});

test("the same person, sources and seed give the same answer", async () => {
  const [a, b] = [await run(), await run()];
  assert.deepEqual(a.assessments.map((x) => [x.genome.id, x.verdict, x.valuation?.certaintyEquivalent ?? null]), b.assessments.map((x) => [x.genome.id, x.verdict, x.valuation?.certaintyEquivalent ?? null]));
  assert.deepEqual(a.questions, b.questions);
});

test("what the person answers is used, never asked again, and changes what is worth doing", async () => {
  const before = await run();
  const answers = { [key(before, "RTX 4090", "running_cost")]: 0.11, [key(before, "camera", "running_cost")]: 4 };
  const r = await run({ answers });

  const camera = titled(r, "camera"), gpu = titled(r, "RTX 4090");
  assert.deepEqual(camera.answered, ["running_cost"]);
  assert.equal(camera.genome.quantities.running_cost.basis, "user");
  assert.ok(!camera.grounded.some((g) => g.quantity === "running_cost"), "a figure the person gave is not replaced by what a page says");
  assert.equal(camera.verdict, "pursue-staged");
  assert.ok(camera.valuation!.certaintyEquivalent > 0);
  assert.deepEqual(r.chosen, [camera.candidate], "chosen names the candidate as it was proposed, whatever was filled in since");
  assert.equal(r.assessments[0].candidate, camera.candidate, "what was chosen is listed first");
  assert.ok(r.portfolio && r.portfolio.weeklyHours <= 10);

  // About a quarter of a pound an hour, a third of the time: it cannot pay for the hours of looking after it.
  assert.equal(gpu.verdict, "reject");
  assert.ok(gpu.sim!.summary.meanNpv < 0);
  assert.ok(!r.questions.some((q) => q.id.includes("running_cost")));
  assert.equal(r.nothing, false);
});

test("a question about an assumed figure is asked when its answer could change the plan, and the answer does change it", async () => {
  // Someone whose hour is worth a little less, so that fixed-price work is a closer call than at 35 an hour.
  // They say what a spare hour is worth to them, so the rate they charge is not left standing in for it.
  const message = `${BOOKKEEPER.replace("£35", "£28")} A spare hour is worth £28 to me.`;
  const before = await run({ message });
  const costs = { [key(before, "RTX 4090", "running_cost")]: 0.11, [key(before, "camera", "running_cost")]: 4 };
  const r = await run({ message, answers: costs });
  // On the market's price the fixed fee does not beat the hourly rate. The person's own price may lie away from
  // the market's, though, and asking a few buyers is cheap, so the advice is to test before anything else.
  const fixed = titled(r, "bookkeeping");
  assert.equal(fixed.verdict, "test-first");
  assert.ok(Math.abs(fixed.sim!.summary.meanNpv) < 4 * fixed.sim!.summary.stderr + 150, "a close call, not a clear yes or no");
  assert.ok(fixed.grounded.find((x) => x.quantity === "price")!.allowsForOwn);
  const hours = r.questions.find((q) => q.target.kind === "input" && q.target.quantity === "hours_per_job");
  assert.ok(hours && hours.worth! > 0, "how long a job takes decides whether fixed-price work beats the hourly rate");
  assert.deepEqual(hours.bearsOn, [titled(r, "bookkeeping").genome.title]);

  const hoursKey = key(r, "bookkeeping", "hours_per_job");
  const quick = await run({ message, answers: { ...costs, [hoursKey]: 4 } });
  // Four hours a job makes it worth doing. What it rests on now is how many of the contacts buy, and nobody has
  // measured that for this person, so the advice is the cheap test of it and not yet a first stage.
  assert.deepEqual([titled(quick, "bookkeeping").verdict, titled(quick, "bookkeeping").cause], ["test-first", "bar:test"]);
  assert.ok(titled(quick, "bookkeeping").valuation!.certaintyEquivalent > 0);
  assert.ok(!quick.questions.some((q) => q.id.includes("hours_per_job")), "and it is not asked twice");
  const slow = await run({ message, answers: { ...costs, [hoursKey]: 12 } });
  assert.equal(titled(slow, "bookkeeping").verdict, "reject", "twelve hours a job does not");
});

test("a share nobody measured is not the person's word: someone taken to have clients is told to test how many buy, and their result is what lets it go ahead", async () => {
  // "I'm a freelance bookkeeper" is all that was said about clients. That they have some is inferred, and the
  // share of them who buy is what is usual for people who do. Before 12 December 2026 that share was marked as
  // the person's own figure, shown as "you told me", left out of the bar of evidence and of the unfavourable
  // case, and this was a go-ahead (docs/adr/0014-only-what-was-said-is-shown-as-said.md).
  const message = `${BOOKKEEPER} A spare hour is worth £10 to me.`;
  const first = await run({ message });
  const costs = { [key(first, "RTX 4090", "running_cost")]: 0.11, [key(first, "camera", "running_cost")]: 4 };
  const r = await run({ message, answers: costs });
  const a = titled(r, "bookkeeping");
  assert.equal(a.fit.owned.find((o) => o.requirement === "clients")!.status, "inferred");
  const share = a.genome.quantities.conversion;
  assert.deepEqual([share.basis, share.cohort, share.dist], ["reference-class", "clients", { kind: "beta", a: 4, b: 40 }]);
  const lookedUp = (g: typeof a.genome): string[] => requestsFor(g).map((q) => q.claim);
  const { cohort: _, ...strangers } = share;
  assert.ok(!a.grounded.some((g) => g.quantity === "conversion") && !lookedUp(a.genome).includes(share.claim!), "pages about cold contacts are not read for it");
  assert.ok(lookedUp({ ...a.genome, quantities: { ...a.genome.quantities, conversion: strangers } }).includes(share.claim!), "for someone with no clients they are");
  assert.deepEqual([a.verdict, a.cause, a.test?.id], ["test-first", "bar:test", "thirty-contacts"]);
  assert.deepEqual(a.bar.gaps, ['"share of contacts who buy" is only what is typical when you start with people who already buy from you or know your work; with this much at stake it needs a test of your own']);
  assert.ok(a.findings.some((f) => f.audit === "unmeasured" && f.text === '"share of contacts who buy" is what is typical when you start with people who already buy from you or know your work. Nobody has measured yours.'));
  assert.ok("conversion" in stressOverrides(a.genome, a.swings), "the unfavourable case takes it at a bad value, as it does any figure nobody measured");
  assert.equal(a.genome.quantities.outreach.basis, "choice");

  // Three of thirty said yes. The figure is now theirs, measured, and the plan goes ahead in stages.
  const results = new Results(null);
  results.add(answerKey(a.genome, "conversion"), { kind: "binomial", trials: 30, successes: 3 }, "you reported it", "thirty-contacts");
  const after = titled(await run({ message, answers: costs, results }), "bookkeeping");
  assert.deepEqual([after.verdict, after.genome.quantities.conversion.basis, after.bar.gaps], ["pursue-staged", "tested", []]);
  assert.deepEqual(after.genome.quantities.conversion.dist, { kind: "beta", a: 7, b: 67 });
});

test("a no that rests on the rate the person charges waits for them: what a spare hour is worth is asked, and the answer decides", async () => {
  const first = await run();
  const costs = { [key(first, "RTX 4090", "running_cost")]: 0.11, [key(first, "camera", "running_cost")]: 4 };
  // "I charge £35 an hour" is what a client pays. At that price fixed-price bookkeeping does not pay, and at a
  // lower one it does. Before 12 December 2026 the rate was taken for what any hour of theirs is worth, and this
  // was a flat no (docs/CRITIQUE.md, fault 9).
  const r = await run({ answers: costs });
  const fixed = titled(r, "bookkeeping");
  assert.deepEqual([fixed.verdict, fixed.cause], ["insufficient-evidence", "person-unknown"]);
  assert.ok(fixed.valuation!.certaintyEquivalent < 0, "at the rate charged it does not pay");
  assert.ok(fixed.turnsOnHour!.under > 5 && fixed.turnsOnHour!.under < 35);
  assert.match(fixed.reasons[0], /^It takes about \d+ hours of your time over 12 months\. With an hour charged at GBP 35 it does not pay; it does if a spare hour is worth less than about GBP \d+ to you\./);
  const q = r.questions.find((x) => x.id === "profile:time.spare-value");
  assert.ok(q && q.target.kind === "profile" && q.target.tag === "time.spare-value" && q.worth === null);
  assert.equal(q.text, "What is an hour of your spare time worth to you?");
  assert.deepEqual(q.bearsOn, [fixed.genome.title]);
  assert.match(q.why, /^So far an hour of yours is priced at GBP 35, the rate you charge, which is what a client pays\. An hour you would not have sold may be worth less to you\./);
  // A no that would be a no at any price for the hour waits on nobody.
  assert.deepEqual([titled(r, "RTX 4090").verdict, titled(r, "RTX 4090").turnsOnHour], ["reject", null]);

  // The answer decides, either way, and is not asked for again.
  const cheap = await run({ message: `${BOOKKEEPER} A spare hour is worth £10 to me.`, answers: costs });
  // At £10 it pays. It is still not a go-ahead: see the next test for what stands in the way and what clears it.
  assert.deepEqual([titled(cheap, "bookkeeping").verdict, titled(cheap, "bookkeeping").cause], ["test-first", "bar:test"]);
  assert.ok(titled(cheap, "bookkeeping").valuation!.certaintyEquivalent > 0);
  const dear = await run({ message: `${BOOKKEEPER} A spare hour is worth £35 to me.`, answers: costs });
  assert.deepEqual([titled(dear, "bookkeeping").verdict, titled(dear, "bookkeeping").cause], ["reject", "not-worth-it"]);
  for (const x of [cheap, dear]) assert.ok(!x.questions.some((y) => y.id === "profile:time.spare-value"));
  // The more an hour is worth, the sooner a plan that is going badly is stopped, so fewer hours go into it.
  assert.ok(titled(cheap, "bookkeeping").sim!.summary.meanHours > titled(dear, "bookkeeping").sim!.summary.meanHours);
});

test("where an opportunity does not fit a figure about the person that was only assumed, the verdict waits and the question is asked", async () => {
  // Nothing is said about hours, so ten a week are assumed. Serving three thousand traders takes more than that.
  const silent = BOOKKEEPER.replace(" and 10 hours a week spare", "");
  const first = await run({ message: silent });
  const given = { [key(first, "RTX 4090", "running_cost")]: 0.11, [key(first, "camera", "running_cost")]: 4, [key(first, "Quarterly", "affected")]: 3000, [key(first, "bookkeeping", "hours_per_job")]: 3 };
  const r = await run({ message: silent, answers: given, maxQuestions: 6 });
  const returns = titled(r, "Quarterly");
  assert.deepEqual(returns.findings.filter((f) => f.severity === "warn").map((f) => f.audit), ["capacity"]);
  assert.deepEqual([returns.verdict, returns.cause], ["insufficient-evidence", "person-unknown"]);
  assert.match(returns.reasons.join(" "), /It needs about \d+ hours a week on average; you have an assumed 10\. That is yours to say/);
  const asked = r.questions.find((q) => q.id === "profile:time.weekly");
  assert.ok(asked, "a verdict that waits on the person is never left without its question");
  assert.equal(asked.worth, null, "it is needed, not weighed against other questions");
  assert.deepEqual(asked.bearsOn, [returns.genome.title]);
  assert.match(asked.why, /Something here needs more than that\./);

  // Said outright, the same hours settle it one way or the other and nothing waits.
  for (const hours of [10, 25]) {
    const told = await run({ message: `${silent.replace("I charge", `I have ${hours} hours a week spare. I charge`)} A spare hour is worth £35 to me.`, answers: given, maxQuestions: 6 });
    assert.notEqual(titled(told, "Quarterly").cause, "person-unknown", `${hours} hours`);
    assert.ok(!told.questions.some((q) => q.id === "profile:time.weekly" && q.worth === null), `${hours} hours`);
    assert.equal(titled(told, "Quarterly").findings.some((f) => f.audit === "capacity" && f.severity === "block"), hours === 10);
  }

  // The same for what they could afford to lose, shown on an assessment made to carry that warning.
  const camera = titled(r, "camera");
  const loss: Assessed = { ...camera, verdict: "insufficient-evidence", cause: "person-unknown", findings: [...camera.findings, { audit: "affordable-loss", severity: "warn", text: "In the worst tenth of outcomes it loses more than you are assumed to be able to lose." }] };
  const questions = questionsFor([loss], r.inputs, SIM, 6);
  const afford = questions.find((q) => q.id === "profile:risk.affordable-loss");
  assert.ok(afford && afford.target.kind === "profile" && afford.target.tag === "risk.affordable-loss" && afford.target.resource === "risk");
  assert.deepEqual(afford.bearsOn, [camera.genome.title]);
  assert.ok(!questionsFor([camera], r.inputs, SIM, 6).some((q) => q.id === "profile:risk.affordable-loss"), "and it is not asked of an opportunity nothing waits on");
});

test("a page that sells is not taken at its word", async () => {
  const before = await run();
  const r = await run({ answers: { [key(before, "RTX 4090", "running_cost")]: 0.11 } });
  assert.ok(r.research.notes.some((n) => n.note === "sales-language"));
  const rate = titled(r, "RTX 4090").grounded.find((g) => g.quantity === "rate")!;
  assert.ok(rate.median > 0.2 && rate.median < 0.35, `the going rate stays near what two marketplaces report, not the £2.50 a seller promises (got ${rate.median})`);
  assert.equal(rate.origins, 2);
});

test("it can conclude that nothing is worth doing", async () => {
  const first = await run({ message: "I own an RTX 4090. I charge £60 an hour and have 5 hours a week. I have £3,000 saved." });
  const r = await run({ message: "I own an RTX 4090. I charge £60 an hour and have 5 hours a week. I have £3,000 saved.", answers: { [key(first, "RTX 4090", "running_cost")]: 0.11 } });
  assert.equal(r.nothing, true);
  assert.deepEqual(r.chosen, []);
  assert.deepEqual(r.tests, []);
  assert.equal(r.portfolio, null);
  assert.ok(r.assessments.every((a) => a.verdict === "reject" || a.verdict === "insufficient-evidence" || a.verdict === "monitor"));
  assert.ok(r.steps.some((s) => s.id === "choose" && /nothing/i.test(s.detail)));
});

test("with no sources there is nothing to stand on, and it says so instead of guessing", async () => {
  const r = await run({ docs: [] });
  assert.equal(r.research.documents, 0);
  assert.deepEqual(r.chosen, []);
  assert.equal(r.portfolio, null);
  // Nothing is valued and nothing is recommended. The most it does is name the cheapest way to get a first figure
  // where one figure is all that is missing, with no worth claimed for the result.
  for (const a of r.assessments) assert.ok(a.verdict === "insufficient-evidence" || a.verdict === "reject" || a.cause === "open-input:test", `${a.genome.title}: ${a.verdict}`);
  const named = r.assessments.filter((a) => a.verdict === "test-first");
  assert.equal(named.length, r.tests.length);
  for (const a of named) {
    assert.deepEqual([a.cause, a.sim, a.valuation, a.test!.unvalued, a.test!.value], ["open-input:test", null, null, true, 0], a.genome.title);
    assert.match(a.reasons[0], /No figure was invented/);
  }
  assert.equal(r.nothing, named.length === 0);
  const said = r.steps.find((s) => s.id === "choose")!.detail;
  assert.ok(!/worth running/.test(said), `no test is called worth running when its worth was never worked out: ${said}`);
  assert.ok(!r.assessments.some((a) => a.genome.title.includes("Quarterly")), "no development was read, so none is acted on");
});

test("a hunt dated in the past sees only what had been published by then", async () => {
  const r = await run({ asOf: "2026-10-15T00:00:00.000Z" });
  const gpu = titled(r, "RTX 4090");
  assert.ok(gpu.open.includes("rate"), "the November price pages did not exist yet");
  assert.ok(r.assessments.some((a) => a.genome.title.includes("Quarterly")), "the October notice did");
  assert.ok(r.research.documents < (await run()).research.documents);
});

test("what it expects is written down once and can be scored when the outcome is known", async () => {
  const before = await run();
  const answers = { [key(before, "camera", "running_cost")]: 4 };
  const log = new EventLog(null, fixedClock(NOW, 1000));
  const forecasts = new Forecasts(log);
  const r = await run({ answers, forecasts, log });
  assert.ok(r.forecasts.length >= 2);
  const stage = r.forecasts.find((f) => f.kind === "binary")!;
  assert.ok(stage.p! > 0 && stage.p! < 1 && stage.due! > NOW.slice(0, 10));
  const count = forecasts.all().length;
  await run({ answers, forecasts, log });
  assert.equal(forecasts.all().length, count, "running the same hunt again the same day adds no second copy");
  forecasts.resolve(stage.id, true);
  close(forecasts.score().binary.brier!, (1 - stage.p!) ** 2, 1e-9);
  assert.ok(log.replay({ types: ["hunt.step"] }).length >= r.steps.length, "every step is in the record");
  assert.equal(log.verify().ok, true);
});

test("a forecast of an input keeps what it rested on, and results from other ventures of the kind move where the next one starts", async () => {
  const before = await run();
  const answers = { [key(before, "camera", "running_cost")]: 4 };
  const forecasts = new Forecasts(null);
  const plain = await run({ answers, forecasts });
  const said = plain.forecasts.find((f) => f.quantity === "utilisation")!;
  assert.equal(said.input, key(plain, "camera", "utilisation"));
  assert.ok(said.footing, "what the forecast rested on is kept with it");
  assert.equal(said.footing.scale, "logit");
  assert.ok(said.footing.usualWeight > 0 && said.footing.usualWeight < 0.5, "sources carried most of this one, and the footing says so");
  assert.ok(said.footing.sd > 0 && said.footing.usualSd > 0);
  assert.equal(said.footing.moved, 0);
  assert.equal(said.footing.goes, 12, "the first stage counts rented days out of the twelve on offer, and the forecast says so");
  assert.equal(plain.forecasts.find((f) => f.quantity === "rate")!.footing, undefined, "nothing is usual for this price, so there is no usual range to learn about");
  assert.ok(plain.assessments.every((a) => a.learned.length === 0));

  // Four other things this person rented out were taken up far less than is usual for rentals.
  const low: Observation[] = [1, 2, 3, 4].map((n) => ({
    id: `e_${n}`, template: "capacity-rental", quantity: "utilisation", input: `capacity-rental:something-else-${n}:utilisation`, label: "share of offered time that gets rented",
    footing: { scale: "logit", centre: 0, sd: 0.9, usualSd: 0.9, usualWeight: 1, moved: 0 }, value: -2, readingSd: 0, from: "outcome", at: "2026-10-01T00:00:00.000Z",
  }));
  const taught = await run({ answers, forecasts: new Forecasts(null), experience: low });
  for (const part of ["camera", "RTX 4090"]) {
    const was = titled(plain, part), is = titled(taught, part);
    assert.deepEqual(is.learned.map((l) => [l.quantity, l.results]), [["utilisation", 4]]);
    assert.ok(is.learned[0].shift < 0 && is.learned[0].to < is.learned[0].from);
    assert.ok(distMean(is.genome.quantities.utilisation.dist!) < distMean(was.genome.quantities.utilisation.dist!), `${part}: it now expects less of its time to be rented`);
    assert.ok(is.grounded.some((g) => g.quantity === "utilisation"), "and the sources are still weighed in");
  }
  assert.ok(titled(taught, "camera").valuation!.certaintyEquivalent < titled(plain, "camera").valuation!.certaintyEquivalent);
  assert.deepEqual(titled(taught, "fixed-price").learned, [], "another kind of venture is taught nothing by rentals");
  const again = taught.forecasts.find((f) => f.quantity === "utilisation")!;
  assert.ok(again.footing!.moved < 0, "a forecast made from a moved range says how far it had been moved");
  assert.ok(again.hi! <= said.hi! && again.lo! < said.lo!);

  // One of those four results was this camera's own: three others still teach it, and the card is taught by all four.
  const own = low.map((o, i) => (i === 0 ? { ...o, input: key(plain, "camera", "utilisation") } : o));
  const mixed = await run({ answers, experience: own });
  assert.equal(titled(mixed, "camera").learned[0].results, 3);
  assert.equal(titled(mixed, "RTX 4090").learned[0].results, 4);
  // With only two others, the camera is not taught, and it is assessed exactly as with nothing on record.
  const few = await run({ answers, experience: own.slice(0, 3) });
  assert.deepEqual(titled(few, "camera").learned, []);
  assert.equal(titled(few, "camera").genome.id, titled(plain, "camera").genome.id);
  assert.equal(titled(few, "camera").valuation!.certaintyEquivalent, titled(plain, "camera").valuation!.certaintyEquivalent);
});

test("answers are kept across restarts and found again when two plans are joined", () => {
  const log = new EventLog(null, fixedClock(NOW, 1000));
  const store = new ProfileStore(null);
  store.ingest("I'm a designer with 20 hours a week. I charge $40 an hour.");
  const first = adapt(instantiate("cost-collapse-service", { job: "product photos", buyer: "small online shops", technology: "image generation", tag: "skill.design" }, "USD", "test"), store.profile).genome;
  const second = adapt(instantiate("skill-service", { skill: "design", tag: "skill.design", buyer: "local shops" }, "USD", "test"), store.profile).genome;
  const joined = recombine(first, second, 3)!;
  assert.equal(answerKey(joined, "b.hours_per_job"), answerKey(second, "hours_per_job"), "one answer serves the plan alone and inside a joined plan");
  assert.equal(answerKey(joined, "a.hours_per_job"), answerKey(first, "hours_per_job"));
  assert.notEqual(answerKey(first, "hours_per_job"), answerKey(second, "hours_per_job"));

  const answers = new Answers(log);
  answers.set(answerKey(second, "hours_per_job"), 5, "said in the test");
  assert.throws(() => answers.set("x", Number.NaN, ""), /number/);
  const back = new Answers(log);
  assert.equal(back.get(answerKey(second, "hours_per_job"))?.value, 5);
  const applied = back.apply(joined);
  assert.deepEqual(applied.applied, ["b.hours_per_job"]);
  assert.deepEqual(applied.genome.quantities["b.hours_per_job"].dist, { kind: "fixed", value: 5 });
  assert.equal(applied.genome.quantities["b.hours_per_job"].basis, "user");
  assert.equal(back.apply(first).applied.length, 0);
});

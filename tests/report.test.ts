import { test } from "node:test";
import assert from "node:assert/strict";
import { ProfileStore } from "../src/profile/profile.ts";
import { World } from "../src/world/world.ts";
import { CorpusSource, loadCorpus } from "../src/research/corpus.ts";
import { hunt } from "../src/pipeline/hunt.ts";
import { Answers } from "../src/pipeline/answers.ts";
import type { Observation } from "../src/learn/experience.ts";
import { buildReport, stakeWords } from "../src/report/report.ts";
import { BLOCK_TYPES, type Block, type EvidenceBlock, type OpportunityBlock } from "../src/report/blocks.ts";
import { est, pct, showDist, showRange, showValue, sig } from "../src/report/format.ts";

const NOW = "2026-12-11T09:00:00.000Z";
const SIM = { n: 1500, seed: 11 };
const BOOKKEEPER = "I'm a freelance bookkeeper in Leeds. I have about £6,000 in savings and 10 hours a week spare. I own a cinema camera kit I barely use and an RTX 4090. I charge £35 an hour.";
const DOCS = loadCorpus(new URL("../demo/corpus", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

async function run(message: string, answers: Record<string, number> = {}, sources = [new CorpusSource("demo", DOCS)], experience: Observation[] = []) {
  const store = new ProfileStore(null);
  store.ingest(message);
  const world = new World(null);
  const told = new Answers(null);
  for (const [k, v] of Object.entries(answers)) told.set(k, v, "said in the test");
  const result = await hunt({ profile: store.profile, world, sources, answers: told, experience }, { now: NOW, sim: SIM });
  return { result, world, store, report: buildReport(result, { world, profile: store.profile, caution: "Demo sources." }) };
}

const CAMERA = "capacity-rental:camera-asset-camera-day-12-1:running_cost";
const GPU = "capacity-rental:rtx-4090-compute-gpu-rtx-4090-hour-400-1:running_cost";

test("figures are rounded to what an estimate supports, and a range says its unit once", () => {
  assert.equal(sig(771.4), 770);
  assert.equal(sig(-0.2914), -0.29);
  assert.equal(sig(0), 0);
  assert.equal(est(771.4, "GBP"), "GBP 770");
  assert.equal(est(-26.4, "EUR"), "−EUR 26");
  assert.equal(pct(0.004), "under 1%");
  assert.equal(pct(0.17), "17%");
  assert.equal(showValue(0.268, "GBP/hour", "GBP"), "GBP 0.27 per hour");
  assert.equal(showRange(102, 136, "GBP/day", "GBP"), "GBP 100 to GBP 140 per day");
  assert.equal(showRange(3.4, 8.2, "hours", "GBP"), "3.4 to 8.2 hours");
  assert.equal(showValue(4, "GBP/day", "GBP", true), "GBP 4 per day");
  assert.deepEqual(showDist({ kind: "fixed", value: 12 }, "hours", "GBP", true), { value: "12 hours" });
  assert.equal(showDist({ kind: "beta", a: 2, b: 6 }, "", "GBP", false).value.endsWith("%"), true);
});

test("a report with something worth starting shows it first, with its step, its range and what it rests on", async () => {
  const { report, result } = await run(BOOKKEEPER, { [CAMERA]: 4, [GPU]: 0.11 });
  assert.equal(result.chosen.length, 1);
  assert.equal(report.blocks[0].type, "verdict");
  assert.match(report.headline, /^One thing is worth starting now: "Rent out your camera"\.$/);
  const types = report.blocks.map((b) => b.type);
  for (const t of types) assert.ok((BLOCK_TYPES as readonly string[]).includes(t), `unknown block type ${t}`);
  const lead = report.blocks[1] as OpportunityBlock;
  assert.equal(lead.type, "opportunity");
  assert.equal(lead.compact, false);
  assert.equal(lead.verdict, "pursue-staged");
  assert.ok(lead.figures.some((f) => f.label === "Worth to you" && /^GBP \d/.test(f.value)));
  assert.ok(lead.figures.some((f) => f.label === "Chance of ending behind" && /%$/.test(f.value)));
  const after = types.slice(2, types.indexOf("question") === -1 ? undefined : types.indexOf("question"));
  for (const needed of ["experiment", "distribution", "evidence", "sensitivity", "fit"]) assert.ok(after.includes(needed as Block["type"]), `the lead has no ${needed} block`);
  // Rejected candidates are short, and say why.
  const rejected = report.blocks.filter((b): b is OpportunityBlock => b.type === "opportunity" && b.verdict === "reject");
  assert.ok(rejected.length >= 2);
  for (const b of rejected) { assert.equal(b.compact, true); assert.ok(b.reasons[0].length > 20); }
  assert.ok(types.includes("forecasts") && types.includes("profile") && types[types.length - 1] === "activity");
  assert.match(report.markdown, /^# What I found \(2026-12-11\)/);
  assert.match(report.markdown, /> Demo sources\./);
  assert.match(report.markdown, /## Looked at and rejected/);
  assert.match(report.markdown, /You told me/);
});

test("a figure is shown as the person's own only when they gave it", async () => {
  const { report } = await run(`${BOOKKEEPER} A spare hour is worth £10 to me.`, { [CAMERA]: 4, [GPU]: 0.11 });
  const blocks = report.blocks.filter((b): b is EvidenceBlock => b.type === "evidence");
  // Of the figures shown, one was given by the person: what a rented day of the camera costs to run.
  const said = blocks.flatMap((b) => b.inputs.filter((i) => i.basis === "user").map((i) => `${b.title}: ${i.name}`));
  assert.deepEqual(said, ["Rent out your camera: running_cost"]);
  const service = blocks.find((b) => b.title.includes("bookkeeping"))!;
  const by = (name: string) => service.inputs.find((i) => i.name === name)!;
  // The person never said how many of their contacts buy, nor that they have clients at all: the report names what
  // it takes them to start with and says the share is not theirs. Sixty contacts a month is the plan's own number.
  assert.deepEqual([by("conversion").basis, by("conversion").basisLabel], ["reference-class", "typical when you start with people who already buy from you or know your work; yours has not been measured"]);
  assert.deepEqual([by("outreach").basis, by("outreach").basisLabel, by("outreach").range], ["choice", "the plan's choice, yours to change", undefined]);
  assert.match(report.markdown, /\*\*Share of contacts who buy:\*\* 8% \(4% to 15%\)\. Typical when you start with people who already buy from you or know your work; yours has not been measured\./);
  assert.match(report.markdown, /\*\*People you contact a month:\*\* 60 contacts a month\. The plan's choice, yours to change\./);
  assert.equal(report.markdown.split("You told me.").length - 1, 1, "nothing else in the report is put in the person's mouth");
});

test("nothing in a report is undefined, not a number, or more exact than the estimate", async () => {
  const { report } = await run(BOOKKEEPER, { [CAMERA]: 4, [GPU]: 0.11 });
  const json = JSON.stringify(report.blocks);
  assert.doesNotMatch(report.markdown, /undefined|NaN|Infinity|\[object/);
  assert.doesNotMatch(json, /NaN|Infinity|\[object/);
  assert.deepEqual(JSON.parse(json), JSON.parse(JSON.stringify(JSON.parse(json))), "blocks are plain data");
  // No estimate in the text carries more than three significant figures (amounts the person gave are exact).
  const amounts = [...report.markdown.matchAll(/GBP ([\d,]+(?:\.\d+)?)/g)].map((m) => m[1].replace(/,/g, ""));
  assert.ok(amounts.length > 20);
  for (const a of amounts) {
    const digits = a.replace(".", "").replace(/^0+/, "").replace(/0+$/, "");
    assert.ok(digits.length <= 3, `GBP ${a} claims more precision than any input has`);
  }
});

test("every quote shown as evidence is in a document that was read, word for word", async () => {
  const { report } = await run(BOOKKEEPER, { [CAMERA]: 4 });
  const blocks = report.blocks.filter((b): b is EvidenceBlock => b.type === "evidence");
  assert.ok(blocks.length >= 2);
  let quotes = 0;
  for (const b of blocks) {
    for (const input of b.inputs) {
      if (input.basis !== "evidence") assert.equal(input.sources.length, 0, `${input.name} shows sources without resting on evidence`);
      for (const s of input.sources) {
        quotes++;
        assert.ok(DOCS.some((d) => d.text.includes(s.quote) && d.title === s.title), `"${s.quote}" is not in "${s.title}"`);
      }
    }
  }
  assert.ok(quotes >= 6);
  // The sales page was read, and none of its words is shown as evidence.
  assert.doesNotMatch(JSON.stringify(blocks), /guaranteed|2\.50/);
  const activity = report.blocks[report.blocks.length - 1];
  assert.ok(activity.type === "activity" && activity.cautions.some((c) => /guaranteed passive income/.test(c)));
});

test("a figure from sources says it is the market's, and one far from what is usual names both figures and how they were weighed", async () => {
  const plain = await run(BOOKKEEPER, { [CAMERA]: 4 });
  const inputsOf = (r: typeof plain) => r.report.blocks.filter((b): b is EvidenceBlock => b.type === "evidence").flatMap((b) => b.inputs);
  const rate = inputsOf(plain).find((i) => i.label === "rental price per day")!;
  assert.match(rate.basisLabel!, /^Two independent sources on the market; the range allows for your own figure lying away from the market's$/i);
  assert.ok(inputsOf(plain).every((i) => i.conflict === undefined), "nothing in the demonstration is far from what is usual");
  assert.doesNotMatch(plain.report.markdown, /cannot both be right/);

  // The two pages on how often a kit is booked are replaced by one forum post that says nearly always.
  const survey = DOCS.find((d) => d.id === "camera-owners-survey")!;
  const docs = DOCS.filter((d) => d.id !== "camera-owners-survey" && d.id !== "camera-lenslend-occupancy")
    .concat([{ ...survey, text: "We asked a few owners. On average their camera kits were booked on 85% of the days they listed them." }]);
  const odd = await run(BOOKKEEPER, { [CAMERA]: 4 }, [new CorpusSource("demo", docs)]);
  const share = inputsOf(odd).find((i) => i.label === "share of offered time that gets rented" && i.conflict !== undefined)!;
  assert.ok(share, "the camera's share of time rented is marked as a conflict");
  assert.match(share.conflict!, /^The sources put this at about 85%, and what is usual for this kind of venture is about \d+%\. They cannot both be right\. Going by what kind of sources these are and how many agree, they were given a \d+% chance of being the ones that are right, and the range allows for either\.$/);
  assert.equal(share.conflictsWithPrior, true);
  assert.ok(odd.report.markdown.includes(share.conflict!), "the written report says the same sentence");
  assert.doesNotMatch(share.value, /^8\d%/, "one forum post against the usual share is not taken as the estimate");
  const camera = odd.result.assessments.find((a) => a.genome.title.includes("camera"))!;
  assert.ok(camera.findings.some((f) => f.audit === "base-rate" && /the two cannot both be right\. The estimate weighs which is the likelier to be wrong, and its range allows for either\.$/.test(f.text)));
});

test("a figure with one source and nothing usual says what chance its range allows that the source is wrong (E12)", async () => {
  const plain = await run(BOOKKEEPER, { [CAMERA]: 4 });
  const inputsOf = (r: typeof plain) => r.report.blocks.filter((b): b is EvidenceBlock => b.type === "evidence").flatMap((b) => b.inputs);
  const both = inputsOf(plain).find((i) => i.label === "rental price per day")!;
  assert.equal(both.sources.length, 2);
  assert.doesNotMatch(both.basisLabel!, /wrong/, "two sources that agree leave too small a chance to mention");
  // The same report with only the first of the two pages that give the price.
  const dropped = DOCS.find((d) => d.title === both.sources[1].title)!;
  const one = await run(BOOKKEEPER, { [CAMERA]: 4 }, [new CorpusSource("demo", DOCS.filter((d) => d !== dropped))]);
  const rate = inputsOf(one).find((i) => i.label === "rental price per day")!;
  assert.match(rate.basisLabel!, /^One independent source on the market; the range allows for your own figure lying away from the market's; the range also allows a \d\d% chance that this one source is wrong$/i);
  assert.ok(one.report.markdown.includes("chance that this one source is wrong"), "the written report says it too");

  // One report is not a measurement: the unfavourable case takes that price at a bad value, and the line says so.
  const badCase = (r: typeof plain) => r.report.blocks.filter((b): b is OpportunityBlock => b.type === "opportunity").find((b) => /camera/i.test(b.title))!
    .figures.find((f) => f.label === "If the unmeasured inputs come out badly")!;
  assert.equal(badCase(one).note, 'counting "rental price per day", which rests on one report');
  assert.equal(badCase(plain).note, undefined, "with two independent sources the price is not among the figures taken badly");
  assert.ok(one.report.markdown.includes('counting "rental price per day", which rests on one report'), "and the written report carries it");
  const camera = (r: typeof plain) => r.result.assessments.find((a) => a.genome.title.includes("camera"))!;
  assert.deepEqual(camera(one).stressedDespiteEvidence, [{ quantity: "rate", why: "one-report" }]);
  assert.deepEqual(camera(plain).stressedDespiteEvidence, []);
});

test("an open figure is shown as not known, and the question for it is in the report", async () => {
  const { report, result } = await run(BOOKKEEPER);
  assert.equal(result.nothing, true);
  // Three have a figure missing that only the person has. The fourth is "no" with an hour priced at the rate they
  // charge and "yes" if a spare hour is worth less to them, which is also theirs to say.
  assert.match(report.headline, /^Nothing I looked at can be recommended yet\. Four of them hinge on something only you can tell me\.$/);
  const verdict = report.blocks[0];
  assert.ok(verdict.type === "verdict" && verdict.nothing && verdict.counts.pursue === 0 && verdict.counts.unknown === 4);
  const open = report.blocks.filter((b): b is EvidenceBlock => b.type === "evidence").flatMap((b) => b.inputs.filter((i) => i.basis === "open"));
  assert.equal(open.length, 3);
  for (const i of open) { assert.equal(i.value, "not known"); assert.equal(i.range, undefined); }
  const questions = report.blocks.filter((b) => b.type === "question");
  assert.equal(questions.length, 2);
  assert.match(report.markdown, /## What I need from you/);
  assert.match(report.markdown, /not known\. Nothing was assumed in its place\./);
  assert.doesNotMatch(report.markdown, /## What I expect/);
});

test("a figure nobody gives: the report names the cheapest way to get it and the figure it has to beat, and calls nothing worth running", async () => {
  const { report, result } = await run(BOOKKEEPER, {}, []);
  const service = result.assessments.find((a) => a.genome.title.includes("bookkeeping"))!;
  assert.deepEqual([service.verdict, service.cause, service.test!.id], ["test-first", "open-input:test", "ask-price"]);
  assert.equal(report.headline, `Nothing can be recommended yet. For "Offer bookkeeping as a fixed-price service" one figure is missing, and there is a cheap way to find it out.`);
  assert.doesNotMatch(report.markdown, /worth running|worth a small test/);
  assert.match(report.markdown, /It is expected to beat doing nothing only if "price per job" comes to more than about GBP \d[\d,]*\./);
  assert.match(report.markdown, /Ask five buyers what they pay now/);
  assert.doesNotMatch(report.markdown, /Expected to be worth/);
});

test("money at stake and hours are shown apart, with what the work pays for each hour of it", async () => {
  const { report, result } = await run(BOOKKEEPER, { [CAMERA]: 4, [GPU]: 0.11 });
  const block = (part: string): OpportunityBlock => report.blocks.find((b): b is OpportunityBlock => b.type === "opportunity" && b.title.includes(part))!;
  const figure = (b: OpportunityBlock, label: string) => b.figures.find((f) => f.label === label);
  // A kit the person already owns: hours go in, and no money. Before 12 December 2026 the hours were priced and
  // shown as money at stake (docs/CRITIQUE.md, fault 9).
  const camera = block("camera");
  assert.equal(figure(camera, "Money at stake before the first exit")!.value, "none");
  assert.match(figure(camera, "Your time before the first exit")!.value, /^about \d+ hours$/);
  assert.match(figure(camera, "Your time before the first exit")!.note!, /^\d+% of a year of your spare hours$/);
  const a = result.assessments.find((x) => x.genome.title.includes("camera"))!;
  const perHour = a.sim!.summary.meanCashNpv / (a.sim!.summary.meanHours * (1 - result.inputs.taxRate.value));
  assert.deepEqual(figure(camera, "What it pays for each hour"), { label: "What it pays for each hour", value: `about ${est(perHour, "GBP")}`, note: "on average, before tax; against GBP 35 put on an hour of yours" });
  const bars = report.blocks.filter((b): b is EvidenceBlock => b.type === "evidence").map((b) => b.bar.atStake);
  assert.ok(bars.some((s) => s !== null && /^no money of yours at stake and about \d+ hours of your time \(\d+% of a year of your spare hours\)$/.test(s)));
  assert.match(report.markdown, /With no money of yours at stake and about \d+ hours of your time \(\d+% of a year of your spare hours\) before the first exit, the evidence is enough\./);
  assert.ok(!/GBP 0 (of your money )?at stake/.test(report.markdown));

  // Stock bought to sell again is money that can be lost, and it is said as money. Five hours in all is too
  // little for a figure per hour to mean anything.
  const chair = block("chair");
  assert.match(figure(chair, "Money at stake before the first exit")!.value, /^GBP \d/);
  assert.match(figure(chair, "Money at stake before the first exit")!.note!, /^\d+% of your capital$/);
  assert.equal(figure(chair, "What it pays for each hour"), undefined);

  // A no that turns on what a spare hour is worth says so, shows what the work pays an hour, and asks.
  const fixed = block("bookkeeping");
  assert.equal(fixed.verdict, "insufficient-evidence");
  assert.match(fixed.reasons[0], /With an hour charged at GBP 35 it does not pay; it does if a spare hour is worth less than about GBP \d+ to you\./);
  assert.match(figure(fixed, "What it pays for each hour")!.value, /^about GBP \d+$/);
  assert.ok(report.blocks.some((b) => b.type === "question" && b.text === "What is an hour of your spare time worth to you?"));

  // The phrase itself, on cases worked by hand.
  assert.equal(stakeWords({ stake: 412, atRiskShare: 0.07, hours: 1, timeShare: null }, "GBP"), "GBP 410 of your money at stake (7% of your capital) and about 1 hour of your time");
  assert.equal(stakeWords({ stake: 0, atRiskShare: 0, hours: 0.4, timeShare: 0.001 }, "GBP"), "no money of yours at stake");
  assert.equal(stakeWords({ stake: 0, atRiskShare: null, hours: 30, timeShare: 0.07 }, "GBP"), "no money of yours at stake and about 30 hours of your time (7% of a year of your spare hours)");
  assert.equal(stakeWords({ stake: null, atRiskShare: null, hours: null, timeShare: null }, "GBP"), null);
});

test("with nothing to go on, the report says so plainly and recommends nothing", async () => {
  const { report, result } = await run("Hello. I am not sure what I am looking for.", {}, []);
  assert.equal(result.assessments.length, 0);
  assert.equal(report.headline, "I found nothing to propose from what I know about you and the sources I could read.");
  assert.deepEqual(report.blocks.map((b) => b.type), ["verdict", "profile", "activity"]);
  assert.doesNotMatch(report.markdown, /worth starting/);
});

test("the same hunt gives the same report, byte for byte", async () => {
  const a = await run(BOOKKEEPER, { [CAMERA]: 4 });
  const b = await run(BOOKKEEPER, { [CAMERA]: 4 });
  assert.equal(a.report.markdown, b.report.markdown);
  assert.equal(JSON.stringify(a.report.blocks), JSON.stringify(b.report.blocks));
});

test("an input whose starting point was moved by earlier results says so beside its figure", async () => {
  const low: Observation[] = [1, 2, 3].map((n) => ({
    id: `e_${n}`, template: "capacity-rental", quantity: "utilisation", input: `capacity-rental:something-else-${n}:utilisation`, label: "share of offered time that gets rented",
    footing: { scale: "logit", centre: 0, sd: 0.9, usualSd: 0.9, usualWeight: 1, moved: 0 }, value: -2, readingSd: 0, from: "outcome", at: "2026-10-01T00:00:00.000Z",
  }));
  const plain = await run(BOOKKEEPER, { [CAMERA]: 4 });
  const taught = await run(BOOKKEEPER, { [CAMERA]: 4 }, undefined, low);
  const note = /what is typical was set lower after 3 earlier results of your own/;
  assert.ok(!note.test(JSON.stringify(plain.report.blocks)));
  const evidence = taught.report.blocks.filter((b): b is EvidenceBlock => b.type === "evidence");
  const rows = evidence.flatMap((b) => JSON.stringify(b).split('"label":').filter((row) => note.test(row)));
  assert.ok(rows.length >= 1);
  assert.ok(rows.every((row) => row.startsWith('"share of offered time that gets rented"')), "and only that input");
});

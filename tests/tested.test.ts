import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { distMean, distQuantile, type Dist } from "../src/econ/dist.ts";
import { ENOUGH_TRIALS, fromNothing, invalidResult, posterior, withResults, type TestResult } from "../src/genome/tested.ts";
import { EventLog, fixedClock } from "../src/store/log.ts";
import { Results } from "../src/pipeline/results.ts";
import { answerKey } from "../src/pipeline/answers.ts";
import { World } from "../src/world/world.ts";
import type { SourceKind } from "../src/world/types.ts";
import { instantiate } from "../src/genome/templates.ts";
import { adapt, ground, recombine } from "../src/genome/ops.ts";
import { ProfileStore, decisionInputs } from "../src/profile/profile.ts";
import { assess, stressOverrides } from "../src/verify/assess.ts";
import type { Assessment } from "../src/verify/types.ts";
import type { Genome } from "../src/genome/types.ts";
import { close, miniGenome } from "./helpers.ts";

const NOW = "2026-06-01T00:00:00.000Z";
const SIM = { n: 2000, seed: 7 };
const count = (successes: number, trials: number): TestResult => ({ kind: "binomial", successes, trials });
const reading = (value: number, relSd: number): TestResult => ({ kind: "noisy", reading: value, relSd });

test("a count of yeses updates a rate exactly, and a reading updates a positive figure exactly", () => {
  // Six yeses and three noes believed in beforehand; four yeses in thirty asked.
  assert.deepEqual(posterior({ kind: "beta", a: 6, b: 3 }, count(4, 30)), { dist: { kind: "beta", a: 10, b: 29 }, impossible: false });

  // A price thought to lie between 100 and 400, and a reading of 150 that is good to 10%.
  const prior: Dist = { kind: "lognormal", p10: 100, p90: 400 };
  const after = posterior(prior, reading(150, 0.1)).dist;
  assert.equal(after.kind, "lognormal");
  const z = 1.2815515655446004, s0 = Math.log(4) / (2 * z), w0 = 1 / s0 ** 2, w1 = 1 / 0.1 ** 2;
  const mu = (Math.log(200) * w0 + Math.log(150) * w1) / (w0 + w1);
  close(distQuantile(after, 0.5), Math.exp(mu), 1e-9, "the middle is the two weighed by how exact each is");
  assert.ok(distQuantile(after, 0.5) > 150 && distQuantile(after, 0.5) < 155, "an exact reading outweighs a wide belief");
  close(Math.log(distQuantile(after, 0.9) / distQuantile(after, 0.1)) / (2 * z), Math.sqrt(1 / (w0 + w1)), 1e-9, "and the belief is narrower than either");
});

test("where no exact rule applies the update is done on a grid, and agrees with the exact answer", () => {
  // A flat belief about a rate is beta(1,1): after 4 of 30 the exact answer is beta(5,27).
  const exact: Dist = { kind: "beta", a: 5, b: 27 };
  const grid = posterior({ kind: "uniform", min: 0, max: 1 }, count(4, 30)).dist;
  assert.equal(grid.kind, "discrete");
  close(distMean(grid), distMean(exact), 0.002, "mean");
  close(distQuantile(grid, 0.1), distQuantile(exact, 0.1), 0.006, "10th percentile");
  close(distQuantile(grid, 0.9), distQuantile(exact, 0.9), 0.006, "90th percentile");

  // A second result on a belief already held as points reuses those points.
  const again = posterior(grid, count(2, 30)).dist;
  close(distMean(again), 7 / 62, 0.003, "two rounds on the grid come to the same as one round of both");

  // A reading on a belief that is not lognormal: the middle moves toward the reading and the spread narrows.
  const price: Dist = { kind: "triangular", min: 20, mode: 40, max: 90 };
  const read = posterior(price, reading(30, 0.1)).dist;
  assert.ok(distQuantile(read, 0.5) > 28 && distQuantile(read, 0.5) < 34);
  assert.ok(distQuantile(read, 0.9) - distQuantile(read, 0.1) < distQuantile(price, 0.9) - distQuantile(price, 0.1));
});

test("a fixed figure stays fixed, an impossible result changes nothing and says so, and a malformed one is refused", () => {
  assert.deepEqual(posterior({ kind: "fixed", value: 7 }, count(1, 2)), { dist: { kind: "fixed", value: 7 }, impossible: false });
  // A belief that only holds "never" cannot take in a success.
  const never: Dist = { kind: "discrete", values: [0], weights: [1] };
  assert.deepEqual(posterior(never, count(1, 4)), { dist: never, impossible: true });
  assert.match(invalidResult(count(5, 4))!, /more successes than tries/);
  assert.match(invalidResult(count(0, 0))!, /one or more/);
  assert.match(invalidResult(reading(0, 0.1))!, /above zero/);
  assert.match(invalidResult(reading(10, 0))!, /above zero/);
  assert.equal(invalidResult(count(0, 12)), null);
  assert.throws(() => posterior({ kind: "beta", a: 1, b: 1 }, count(3, 2)), /more successes/);
});

/** A plan with one rate and one price that tests are offered for. */
function tryable(): Genome {
  const g = miniGenome();
  return {
    ...g,
    quantities: {
      ...g.quantities,
      contacts: { dist: { kind: "fixed", value: 100 }, label: "People contacted a month", basis: "assumption" },
      conversion: { dist: { kind: "beta", a: 2, b: 18 }, label: "Share who buy", basis: "reference-class" },
      price: { dist: { kind: "lognormal", p10: 60, p90: 160 }, label: "Price", basis: "assumption" },
      units: { formula: "contacts * conversion", label: "Units a month", basis: "assumption" },
    },
    experiments: [
      { id: "thirty", name: "Offer it to thirty people", description: "Thirty direct offers.", measures: "conversion", kind: "binomial", n: 30, cost: 0, days: 10, hours: 4 },
      { id: "ask", name: "Ask five buyers what they pay", description: "Five conversations.", measures: "price", kind: "noisy", relSd: 0.25, cost: 0, days: 5, hours: 3 },
    ],
  };
}

test("a test done as far as the plan asks makes the input a measurement; a smaller one moves it and no more", () => {
  const g = tryable();
  const full = withResults(g, [{ quantity: "conversion", result: count(6, 30) }]);
  assert.equal(full.genome.quantities.conversion.basis, "tested");
  assert.deepEqual(full.genome.quantities.conversion.dist, { kind: "beta", a: 8, b: 42 });
  assert.deepEqual(full.tested.map((t) => [t.quantity, t.enough, t.trials, t.successes, t.plannedTrials]), [["conversion", true, 30, 6, 30]]);
  assert.ok(full.tested[0].after > full.tested[0].before!, "six in thirty is better than the two in twenty believed before");
  assert.notEqual(full.genome.id, g.id, "a plan whose figures changed is a different plan to the cache");
  assert.equal(g.quantities.conversion.basis, "reference-class", "the plan passed in is not touched");

  // Eight asked is a first look: the estimate moves, the standing does not.
  const partial = withResults(g, [{ quantity: "conversion", result: count(0, 8) }]);
  assert.equal(partial.genome.quantities.conversion.basis, "reference-class");
  assert.equal(partial.tested[0].enough, false);
  assert.deepEqual(partial.genome.quantities.conversion.dist, { kind: "beta", a: 2, b: 26 });

  // Rounds of the same test add up: eight, then twenty-two more, is the thirty the plan asks for.
  const rounds = withResults(g, [{ quantity: "conversion", result: count(0, 8) }, { quantity: "conversion", result: count(5, 22) }]);
  assert.equal(rounds.genome.quantities.conversion.basis, "tested");
  assert.deepEqual([rounds.tested[0].results, rounds.tested[0].trials, rounds.tested[0].successes], [2, 30, 5]);
  assert.deepEqual(rounds.genome.quantities.conversion.dist, { kind: "beta", a: 7, b: 43 });

  // A reading as close as the plan's own test counts; a rougher one does not until two of them together are.
  assert.equal(withResults(g, [{ quantity: "price", result: reading(90, 0.25) }]).genome.quantities.price.basis, "tested");
  assert.equal(withResults(g, [{ quantity: "price", result: reading(90, 0.3) }]).genome.quantities.price.basis, "assumption");
  const two = withResults(g, [{ quantity: "price", result: reading(90, 0.3) }, { quantity: "price", result: reading(110, 0.3) }]);
  assert.equal(two.genome.quantities.price.basis, "tested");
  close(two.tested[0].relSd!, 0.3 / Math.SQRT2, 1e-12);

  // With no test in the plan to compare with, the declared size decides.
  const bare = { ...g, experiments: [] };
  assert.equal(withResults(bare, [{ quantity: "conversion", result: count(3, ENOUGH_TRIALS - 1) }]).tested[0].enough, false);
  assert.equal(withResults(bare, [{ quantity: "conversion", result: count(3, ENOUGH_TRIALS) }]).tested[0].enough, true);
});

test("a result that cannot apply is set aside with the reason, and the plan is returned as it was", () => {
  const g = tryable();
  const out = withResults(g, [
    { quantity: "units", result: count(1, 30) },
    { quantity: "contacts", result: count(1, 30) },
    { quantity: "price", result: count(4, 30) },
    { quantity: "nowhere", result: reading(5, 0.1) },
  ]);
  assert.equal(out.genome, g);
  assert.deepEqual(out.tested, []);
  const why = Object.fromEntries(out.skipped.map((s) => [s.quantity, s.why]));
  assert.match(why.units, /not an input/);
  assert.match(why.contacts, /fixed figure/);
  assert.match(why.price, /rate between 0 and 1/);
  assert.match(why.nowhere, /not an input/);
  // A figure the person gave is theirs: a test result does not overrule it behind their back.
  const said = { ...g, quantities: { ...g.quantities, price: { dist: { kind: "fixed" as const, value: 80 }, label: "Price", basis: "user" as const } } };
  assert.match(withResults(said, [{ quantity: "price", result: reading(60, 0.1) }]).skipped[0].why, /you gave this figure yourself/);
  assert.equal(withResults(g, []).genome, g);
});

test("results are kept in the log, come back after a restart, add up, and can be taken back", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hunter-results-"));
  const open = (): EventLog => new EventLog(path.join(dir, "events.jsonl"), fixedClock("2026-12-12T08:00:00.000Z"));
  const g = { ...tryable(), lineage: { operator: "template" as const, strategy: "test", template: "offer:thirty", parents: [] } };
  const key = answerKey(g, "conversion");
  const first = new Results(open());
  first.add(key, count(0, 8), "you reported it", "thirty");
  first.add(key, count(5, 22), "you reported it", "thirty");
  assert.throws(() => first.add(key, count(9, 3), "wrong"), /more successes/);
  assert.equal(first.all().length, 2);

  const second = new Results(open());
  assert.deepEqual(second.get(key).map((r) => [r.id, r.result, r.experiment]), [["t_1", count(0, 8), "thirty"], ["t_2", count(5, 22), "thirty"]]);
  const applied = second.apply(g);
  assert.equal(applied.genome.quantities.conversion.basis, "tested");
  assert.equal(applied.tested[0].trials, 30);
  assert.equal(second.withdraw(key), 2);
  assert.equal(second.withdraw(key), 0);
  assert.equal(second.apply(g).genome, g);

  const third = new Results(open());
  assert.deepEqual(third.all(), [], "what was taken back stays taken back");
  third.add(key, count(1, 30), "you reported it");
  assert.equal(new Results(open()).get(key).length, 1, "and a later result is kept");
  assert.deepEqual(new Results(null).apply(g).tested, []);
});

test("a result for one plan reaches a plan it is joined into, under the part it came from", () => {
  const store = new ProfileStore(null);
  store.ingest("I'm a designer with 20 hours a week. I charge $40 an hour.");
  const first = adapt(instantiate("cost-collapse-service", { job: "product photos", buyer: "small online shops", technology: "image generation", tag: "skill.design" }, "USD", "test"), store.profile).genome;
  const second = adapt(instantiate("skill-service", { skill: "design", tag: "skill.design", buyer: "local shops" }, "USD", "test"), store.profile).genome;
  const joined = recombine(first, second, 3)!;
  const results = new Results(null);
  results.add(answerKey(second, "conversion"), count(6, 30), "you reported it");
  assert.equal(answerKey(joined, "b.conversion"), answerKey(second, "conversion"));
  const applied = results.apply(joined);
  assert.deepEqual(applied.tested.map((t) => t.quantity), ["b.conversion"]);
  assert.equal(applied.genome.quantities["b.conversion"].basis, "tested");
  assert.equal(applied.genome.quantities["a.conversion"].basis, joined.quantities["a.conversion"].basis, "the other plan's rate is its own");
  assert.deepEqual(results.apply(second).tested.map((t) => t.quantity), ["conversion"]);
});

// ---- What a result does to the verdict ------------------------------------------------------------------------

function report(w: World, key: string, origin: string, kind: SourceKind, value: number): void {
  w.assert({ key, text: key, unit: "money" });
  const s = w.addSource({ title: `${origin} ${key}`, origin, kind, publishedAt: "2026-05-01", retrievedAt: NOW });
  w.addEvidence(key, { sourceId: s.id, quote: `value ${value}`, value, stance: "supports", verified: true });
}

/** Film cameras bought at estate sales and sold online, with one source for the selling price and two for the buying price. */
function resale(results: { quantity: string; result: TestResult }[]): { a: Assessment; genome: Genome } {
  const store = new ProfileStore(null);
  store.ingest("I have $8,000 in savings and I charge $25 an hour. I can spare 8 hours a week.");
  const w = new World(null);
  const g0 = instantiate("resale-arbitrage", { good: "film cameras", buyMarket: "estate sales", sellMarket: "the online marketplace" }, "USD", "test");
  const { genome, fit } = adapt(g0, store.profile);
  report(w, "price.film-cameras.estate-sales", "a.example", "market", 80);
  report(w, "price.film-cameras.estate-sales", "c.example", "community", 85);
  report(w, "price.film-cameras.the-online-marketplace", "b.example", "market", 190);
  const gr = ground(genome, w, NOW);
  const t = withResults(gr.genome, results);
  return { a: assess({ genome: t.genome, fit, grounded: gr.grounded, world: w, inputs: decisionInputs(store.profile), now: NOW, sim: SIM }), genome: t.genome };
}

test("a test that was asked for is followed through: a good result clears the way and a bad one ends it", () => {
  const before = resale([]).a;
  assert.equal(before.verdict, "test-first");
  assert.equal(before.test!.id, "sold-listings");
  assert.deepEqual(before.bar.gapQuantities, ["sell_price"]);
  assert.equal(before.test!.repeat, undefined);

  // Ten completed sales at about what the one listing said: the gap is closed by the person's own test.
  const good = resale([{ quantity: "sell_price", result: reading(185, 0.1) }]);
  assert.equal(good.genome.quantities.sell_price.basis, "tested");
  assert.ok(good.a.bar.met, good.a.bar.gaps.join("; "));
  assert.equal(good.a.verdict, "pursue-staged");
  assert.ok(!good.a.findings.some((f) => f.audit === "single-origin" && f.quantity === "sell_price"), "a figure the person tested no longer rests on one page");
  assert.ok(before.findings.some((f) => f.audit === "single-origin" && f.quantity === "sell_price"));

  // The completed sales went for half the asking price: it is no longer worth doing, and no further test is asked.
  const bad = resale([{ quantity: "sell_price", result: reading(95, 0.1) }]);
  assert.equal(bad.a.verdict, "reject");
  assert.ok(bad.a.sim!.summary.meanNpv < before.sim!.summary.meanNpv - 500);
  assert.equal(bad.a.test, null);
});

test("a token test does not buy a measurement's standing", () => {
  // One rough look at one listing: the estimate barely moves, the gap stays open, and the same test is named again as a further round.
  const rough = resale([{ quantity: "sell_price", result: reading(185, 0.6) }]);
  assert.equal(rough.genome.quantities.sell_price.basis, "evidence");
  assert.equal(rough.genome.quantities.sell_price.tested!.enough, false);
  assert.deepEqual(rough.a.bar.gapQuantities, ["sell_price"]);
  assert.equal(rough.a.verdict, "test-first");
  assert.equal(rough.a.test!.id, "sold-listings");
  assert.equal(rough.a.test!.repeat, true);

  // The stress case still bears on a figure that was only glanced at, and leaves a measured one alone.
  const g = tryable();
  const glance = withResults(g, [{ quantity: "conversion", result: count(2, 5) }]).genome;
  const measured = withResults(g, [{ quantity: "conversion", result: count(6, 30) }]).genome;
  const swings = [{ quantity: "conversion", rank: 0.6 }] as Parameters<typeof stressOverrides>[1];
  assert.ok("conversion" in stressOverrides(glance, swings));
  assert.ok(!("conversion" in stressOverrides(measured, swings)));
});

test("a first result for an input nothing was believed about becomes the belief; a count of yes and no cannot price anything", () => {
  const g = instantiate("capacity-rental", { asset: "cinema camera kit", tag: "asset.camera", unit: "day", capacity: 20 }, "USD", "test");
  assert.equal(g.quantities.rate.dist, undefined, "the template knows no usual rental price");

  // Ten listings read off at about 62 a day, good to 15%: that is the estimate, with the reading's own error.
  const z = 1.2815515655446004;
  const first = withResults(g, [{ quantity: "rate", result: reading(62, 0.15) }]);
  assert.deepEqual(first.skipped, []);
  assert.deepEqual(first.genome.quantities.rate.dist, { kind: "lognormal", p10: 62 * Math.exp(-z * 0.15), p90: 62 * Math.exp(z * 0.15) });
  assert.deepEqual(fromNothing(reading(62, 0.15), false), first.genome.quantities.rate.dist);
  assert.equal(first.tested[0].before, null, "nothing was believed before");
  close(first.tested[0].after, 62, 1e-9);
  assert.equal(first.genome.quantities.rate.basis, "tested", "a reading as exact as the plan asks is a measurement");
  assert.equal(g.quantities.rate.dist, undefined, "the plan passed in is not touched");

  // A second reading then updates the first in the ordinary way.
  const two = withResults(g, [{ quantity: "rate", result: reading(62, 0.15) }, { quantity: "rate", result: reading(70, 0.15) }]);
  close(two.tested[0].after, Math.sqrt(62 * 70), 1e-9, "two equally exact readings meet in the middle");
  assert.deepEqual(two.tested[0].readings, [62, 70]);

  // A rougher reading than planned gives a belief and is not yet a measurement.
  const rough = withResults(g, [{ quantity: "rate", result: reading(62, 0.4) }]);
  assert.equal(rough.genome.quantities.rate.basis, "assumption");
  assert.ok(rough.genome.quantities.rate.dist !== undefined && rough.tested[0].enough === false);

  // "Seven of ten" says nothing about a price.
  const count7 = withResults(g, [{ quantity: "rate", result: count(7, 10) }]);
  assert.deepEqual(count7.tested, []);
  assert.match(count7.skipped[0].why, /a count of yes and no cannot give a figure that is not a share/);
  assert.equal(count7.genome, g);
  assert.equal(fromNothing(count(7, 10), false), null);
  assert.deepEqual(fromNothing(count(7, 10), true), { kind: "beta", a: 8, b: 4 }, "on a share, with every value as likely as any other beforehand");
});

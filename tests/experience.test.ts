// Learning from outcomes (src/learn/experience.ts): what a result may teach, how much, and what it may never touch.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { distMean, distQuantile, type Dist } from "../src/econ/dist.ts";
import { moved, readRange } from "../src/genome/pool.ts";
import { EventLog, fixedClock } from "../src/store/log.ts";
import { Forecasts, type Footing } from "../src/learn/forecasts.ts";
import { LEARNING, applyLessons, lessonKey, lessonWords, lessonsFrom, observationsOf, readingOf, type Observation } from "../src/learn/experience.ts";
import { Results } from "../src/pipeline/results.ts";
import { close, miniGenome } from "./helpers.ts";

const AT = "2026-03-01T00:00:00.000Z", LATER = "2026-06-01T00:00:00.000Z";
const logit = (p: number): number => Math.log(p / (1 - p));
const FOOT: Footing = { scale: "logit", centre: 0, sd: 1, usualSd: 1, usualWeight: 1, moved: 0 };

/** A result about "share of contacts who buy" in one venture of a kind, on the log-odds scale. */
const seen = (n: number, value: number, footing: Partial<Footing> = {}, more: Partial<Observation> = {}): Observation => ({
  id: `e_${n}`, template: "skill-service", quantity: "conversion", input: `skill-service:venture-${n}:conversion`, label: "share of contacts who buy",
  footing: { ...FOOT, ...footing }, value, readingSd: 0, from: "outcome", at: AT, ...more,
});

test("a range can be moved along its scale; moving it by nothing, or only making it less sure, leaves its mean where it was", () => {
  const amount: Dist = { kind: "lognormal", p10: 40, p90: 160 };
  const share: Dist = { kind: "beta", a: 3, b: 9 };
  const signed: Dist = { kind: "normal", mean: -5, sd: 20 };
  for (const d of [amount, share, signed]) {
    close(distMean(moved(d, 0)), distMean(d), Math.abs(distMean(d)) * 0.01 + 1e-9, "no shift keeps the mean");
    close(distMean(moved(d, 0, 0.5)), distMean(d), Math.abs(distMean(d)) * 0.02 + 1e-9, "being less sure does not raise the mean");
    assert.ok(readRange(moved(d, 0, 0.5)).sd > readRange(d).sd, "and it is wider");
    assert.ok(distMean(moved(d, -0.7)) < distMean(d) && distMean(moved(d, 0.7)) > distMean(d));
  }
  // An amount moved by ln 2 is twice the amount; a share stays a share however far it is moved.
  close(distMean(moved(amount, Math.log(2))), 2 * distMean(amount), 0.5);
  const far = moved(share, 9);
  assert.ok(distQuantile(far, 0.01) > 0 && distQuantile(far, 0.99) < 1);
  close(readRange(moved(share, -1)).centre, readRange(share).centre - 1, 0.1);
});

test("a person's tests of one input are read together as one figure, with how exact it is", () => {
  const p = 3.5 / 31;
  const some = readingOf([{ kind: "binomial", trials: 20, successes: 2 }, { kind: "binomial", trials: 10, successes: 1 }], "logit")!;
  close(some.value, logit(p), 1e-12);
  close(some.sd, 1 / Math.sqrt(31 * p * (1 - p)), 1e-12);
  const none = readingOf([{ kind: "binomial", trials: 30, successes: 0 }], "logit")!;
  assert.ok(Number.isFinite(none.value) && none.value < logit(0.05), "none in thirty is a low share, not an impossible one");
  // Two readings of a price: the more exact one counts for more.
  const price = readingOf([{ kind: "noisy", reading: 100, relSd: 0.1 }, { kind: "noisy", reading: 50, relSd: 0.3 }], "log")!;
  assert.ok(Math.exp(price.value) > 90 && Math.exp(price.value) < 100);
  assert.ok(price.sd < 0.1);
  assert.equal(readingOf([{ kind: "binomial", trials: 30, successes: 3 }], "linear"), null, "a count says nothing usable about a figure that is not a share");
  assert.equal(readingOf([], "log"), null);
});

test("each venture's input gives one result: its outcome if it has one, else the person's own test of it, on the footing of the first forecast", () => {
  const log = new EventLog(null, fixedClock(AT, 1000));
  const forecasts = new Forecasts(log), results = new Results(log);
  const about = (subject: string, input: string, lo: number, hi: number, footing?: Footing, madeAt = AT) =>
    forecasts.register({ genome: `g_${subject}`, template: "skill-service", subject, question: "What share of contacts who buy turns out to be", kind: "interval", lo, hi, level: 0.8, quantity: "conversion", input, ...(footing ? { footing } : {}), madeAt });

  const a = about("Bookkeeping", "skill-service:a:conversion", 0.05, 0.3, { ...FOOT, centre: logit(0.12) });
  about("Bookkeeping", "skill-service:a:conversion", 0.02, 0.1, { ...FOOT, centre: logit(0.05), usualWeight: 0.2 });
  about("Payroll", "skill-service:b:conversion", 0.05, 0.3, { ...FOOT, centre: logit(0.12) });
  about("Tax returns", "skill-service:c:conversion", 0.05, 0.3);
  about("Year-end accounts", "skill-service:d:conversion", 0.05, 0.3, { ...FOOT, usualWeight: 0 });
  about("Late arrival", "skill-service:e:conversion", 0.05, 0.3, FOOT, LATER);
  assert.deepEqual(observationsOf(forecasts.history(), results.all()), [], "a forecast with no result yet teaches nothing");

  results.add("skill-service:b:conversion", { kind: "binomial", trials: 30, successes: 1 }, "reported in the test");
  results.add("skill-service:c:conversion", { kind: "binomial", trials: 30, successes: 1 }, "reported in the test");
  results.add("skill-service:d:conversion", { kind: "binomial", trials: 30, successes: 1 }, "reported in the test");
  const resolved = forecasts.resolve(a.id, 0.04);

  const all = observationsOf(forecasts.history(), results.all());
  assert.deepEqual(all.map((o) => [o.input, o.from]), [["skill-service:a:conversion", "outcome"], ["skill-service:b:conversion", "test"]],
    "no footing, or a forecast that did not rest on the usual range at all, gives nothing");
  close(all[0].value, logit(0.04), 1e-12);
  assert.equal(all[0].readingSd, 0);
  close(all[0].footing.centre, logit(0.12), 1e-12, "the footing is the first forecast's, not the revised one's");
  assert.equal(all[0].footing.usualWeight, 1);
  assert.ok(all[1].readingSd > 0);
  assert.equal(lessonKey(all[0].template, all[0].quantity), "skill-service:conversion");

  // As it stood before the outcome was known, and before anything was known.
  const before = new Date(Date.parse(resolved.at) - 1).toISOString();
  assert.ok(!observationsOf(forecasts.history(), results.all(), before).some((o) => o.from === "outcome"), "an outcome recorded later is not seen earlier");
  assert.deepEqual(observationsOf(forecasts.history(), results.all(), "2026-01-01T00:00:00.000Z"), []);

  // A result taken back takes what it taught with it.
  results.withdraw("skill-service:b:conversion");
  assert.deepEqual(observationsOf(forecasts.history(), results.all()).map((o) => o.from), ["outcome"]);
});

test("one input is one result however many plans forecast it, a counted share's outcome is read as a count, and no one result swings a lesson", () => {
  const forecasts = new Forecasts(null), results = new Results(null);
  const about = (ledger: Forecasts, subject: string, quantity: string, footing: Footing) =>
    ledger.register({ genome: `g_${subject}`, template: "capacity-rental", subject, question: "What the share of offered time that gets rented turns out to be", kind: "interval", lo: 0.05, hi: 0.4, level: 0.8, quantity, input: "capacity-rental:camera:utilisation", footing, madeAt: AT });

  // The same camera, forecast in its own plan and in a plan joined to another.
  about(forecasts, "Rent out the camera", "utilisation", { ...FOOT, goes: 12 });
  const joined = about(forecasts, "Camera hire with tuition", "a.utilisation", { ...FOOT, goes: 12 });
  results.add("capacity-rental:camera:utilisation", { kind: "binomial", trials: 14, successes: 2 }, "reported in the test");
  let all = observationsOf(forecasts.history(), results.all());
  assert.deepEqual(all.map((o) => o.from), ["test"], "one test of one input is one result, not one per plan");

  // An outcome takes the test's place, and the input still counts once.
  forecasts.resolve(joined.id, 0);
  all = observationsOf(forecasts.history(), results.all());
  assert.deepEqual(all.map((o) => o.from), ["outcome"]);
  // None rented in twelve days is a count: half a success in thirteen, and far from exact.
  close(all[0].value, logit(0.5 / 13), 1e-12);
  close(all[0].readingSd, 1 / Math.sqrt(13 * (0.5 / 13) * (12.5 / 13)), 1e-12);
  assert.ok(all[0].readingSd > 1);

  // Where nothing says how it was counted, the figure is taken as typed: the far end of the scale, and exact.
  const bare = new Forecasts(null);
  bare.resolve(about(bare, "Rent out the camera", "utilisation", FOOT).id, 0);
  const [typed] = observationsOf(bare.history());
  assert.ok(typed.value < -9);
  assert.equal(typed.readingSd, 0);
  // Even so it counts for three spreads of its forecast and no more, beside two results that were dead on.
  const prior = 1 / LEARNING.priorSpread ** 2;
  const [capped] = lessonsFrom([typed, { ...typed, id: "second", input: "capacity-rental:drone:utilisation", value: 0 }, { ...typed, id: "third", input: "capacity-rental:van:utilisation", value: 0 }]);
  close(capped.shift, -LEARNING.maxMiss / (prior + 3), 1e-12);
  // A rough reading is given the room its own error calls for.
  const [rough] = lessonsFrom([1, 2, 3].map((n) => seen(n, -40, {}, { readingSd: 2 })));
  close(rough.shift, (3 * -LEARNING.maxMiss * Math.sqrt(5)) / 5 / (prior + 3 / 5), 1e-12);
});

test("results move the starting point by Bayes' rule: a few move it a little, and a forecast the sources had settled says little about what is usual", () => {
  assert.deepEqual(lessonsFrom([]), []);
  const prior = 1 / LEARNING.priorSpread ** 2;

  // Three results one unit below forecasts that rested wholly on the usual range.
  const [three] = lessonsFrom([seen(1, -1), seen(2, -1), seen(3, -1)]);
  close(three.shift, -3 / (prior + 3), 1e-12);
  close(three.sd, 1 / Math.sqrt(prior + 3), 1e-12);
  assert.deepEqual([three.key, three.results, three.outcomes, three.tests, three.inForce], ["skill-service:conversion", 3, 3, 0, true]);
  assert.ok(Math.abs(three.shift) < 1, "less than the results alone say: chance is allowed for");

  const [two] = lessonsFrom([seen(1, -1), seen(2, -1)]);
  assert.equal(two.inForce, false, `fewer than ${LEARNING.minResults} results move nothing`);
  assert.match(lessonWords(two), /2 results so far, too few/);

  // The same misses where sources had nearly settled the forecast: a hundredth of the weight each.
  const [settled] = lessonsFrom([1, 2, 3].map((n) => seen(n, -1, { usualWeight: 0.1 })));
  close(settled.shift, -0.3 / (prior + 0.03), 1e-12);
  assert.ok(Math.abs(settled.shift) < Math.abs(three.shift) / 4);

  // A test read off a few tries counts for less than an outcome.
  const [rough] = lessonsFrom([1, 2, 3].map((n) => seen(n, -1, {}, { readingSd: 2, from: "test" })));
  assert.ok(Math.abs(rough.shift) < Math.abs(three.shift));
  assert.equal(rough.tests, 3);

  // Forecasts already moved by an earlier lesson, and borne out: the lesson stays, it is not unlearned.
  const [kept] = lessonsFrom([1, 2, 3].map((n) => seen(n, -0.4, { centre: -0.4, moved: -0.4 })));
  close(kept.shift, (3 * -0.4) / (prior + 3), 1e-12);

  // However many results and however far off, the move is bounded.
  const [wild] = lessonsFrom(Array.from({ length: 200 }, (_, n) => seen(n, -40)));
  assert.equal(wild.shift, -LEARNING.maxShift * wild.usualSd);
  assert.match(lessonWords(wild), /come in lower: the odds are taken as 0\.14 times the usual \(200 results: 200 from how things turned out, 0 from your own tests\)/);

  // Kinds of venture and inputs are kept apart.
  const mixed = lessonsFrom([seen(1, -1), seen(2, 1, {}, { template: "capacity-rental", quantity: "utilisation" })]);
  assert.deepEqual(mixed.map((l) => l.key), ["capacity-rental:utilisation", "skill-service:conversion"]);
});

test("a lesson moves only a range that was merely usual, says so, and an input is never taught by its own result", () => {
  const genome = miniGenome({
    id: "g_service",
    lineage: { operator: "manual", strategy: "test", parents: [], template: "skill-service:bookkeeping" },
    quantities: {
      conversion: { dist: { kind: "beta", a: 3, b: 22 }, label: "Share of contacts who buy", basis: "reference-class" },
      price: { dist: { kind: "lognormal", p10: 200, p90: 400 }, label: "Price", basis: "user" },
      reach: { dist: { kind: "fixed", value: 30 }, label: "Contacts a month", basis: "reference-class" },
      units: { formula: "conversion * reach", label: "Units a month", basis: "assumption" },
      cost: { dist: { kind: "fixed", value: 200 }, label: "Monthly cost", basis: "assumption" },
      setup: { dist: { kind: "fixed", value: 1200 }, label: "Setup cost", basis: "assumption" },
      revenue: { formula: "units * price", label: "Revenue a month", basis: "assumption" },
    },
  });
  const usual = readRange(genome.quantities.conversion.dist!);
  const low = [1, 2, 3, 4].map((n) => seen(n, usual.centre - 1.5, { centre: usual.centre, sd: usual.sd, usualSd: usual.sd }));
  const keyOf = (name: string): string => `skill-service:bookkeeping:${name}`;
  const copy = JSON.stringify(genome);

  assert.equal(applyLessons(genome, [], keyOf).genome, genome, "nothing on record, nothing moved");
  assert.equal(applyLessons(genome, low.slice(0, 2), keyOf).genome, genome, "too few results, nothing moved");

  const { genome: taught, learned } = applyLessons(genome, low, keyOf);
  assert.equal(JSON.stringify(genome), copy, "the opportunity as written is not altered");
  assert.notEqual(taught.id, genome.id);
  assert.deepEqual(learned.map((l) => l.quantity), ["conversion"]);
  const [lesson] = lessonsFrom(low);
  assert.deepEqual(taught.quantities.conversion.learned, { shift: lesson.shift, results: 4 });
  assert.ok(learned[0].to < learned[0].from && learned[0].shift < 0);
  assert.ok(distMean(taught.quantities.conversion.dist!) < distMean(genome.quantities.conversion.dist!));
  close(readRange(taught.quantities.conversion.dist!).centre, usual.centre + lesson.shift, 0.15);
  assert.ok(readRange(taught.quantities.conversion.dist!).sd > usual.sd, "what was learned is itself unsure, and the range says so");
  assert.equal(taught.quantities.conversion.basis, "reference-class");
  assert.deepEqual(taught.quantities.price, genome.quantities.price, "a figure the person gave is theirs");
  assert.deepEqual(taught.quantities.reach, genome.quantities.reach);

  // The same four results, one of them this very input's own: three others still teach it; with two others, nothing.
  const own = low.map((o, i) => (i === 0 ? { ...o, input: keyOf("conversion") } : o));
  assert.equal(applyLessons(genome, own, keyOf).genome.quantities.conversion.learned!.results, 3);
  assert.equal(applyLessons(genome, own.slice(0, 3), keyOf).genome, genome);

  // Results about another kind of venture, or another input, teach this one nothing.
  assert.equal(applyLessons(genome, low.map((o) => ({ ...o, template: "capacity-rental" })), keyOf).genome, genome);
  assert.equal(applyLessons(genome, low.map((o) => ({ ...o, quantity: "repeat" })), keyOf).genome, genome);

  // What people who already had clients found is kept apart from what strangers found: each teaches its own range.
  const owners = low.map((o) => ({ ...o, footing: { ...o.footing, cohort: "clients" } }));
  const owned: typeof genome = { ...genome, quantities: { ...genome.quantities, conversion: { ...genome.quantities.conversion, cohort: "clients" } } };
  assert.equal(applyLessons(genome, owners, keyOf).genome, genome, "owners' results do not move a stranger's range");
  assert.equal(applyLessons(owned, low, keyOf).genome, owned, "and strangers' results do not move an owner's");
  assert.equal(applyLessons(owned, owners, keyOf).genome.quantities.conversion.learned!.results, 4);
  assert.deepEqual(lessonsFrom([...low, ...owners]).map((l) => l.key).sort(), ["skill-service:conversion", "skill-service:conversion@clients"]);
  assert.equal(lessonKey("skill-service:bookkeeping", "b.conversion", "b.clients"), "skill-service:conversion@clients");
  assert.match(lessonWords(lessonsFrom(owners)[0]), /^share of contacts who buy, where you started with clients: your results have come in lower: /);
  assert.match(lessonWords(lessonsFrom(owners.slice(0, 2))[0]), /^share of contacts who buy, where you started with clients: 2 results so far, too few to move anything/);
});

test("learning reads the two records and nothing else: no permission, approval, bar of evidence or rule for going ahead is in its reach", () => {
  const file = fileURLToPath(new URL("../src/learn/experience.ts", import.meta.url));
  const text = fs.readFileSync(file, "utf8");
  const imported = [...text.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]).sort();
  assert.deepEqual(imported, ["../core/util.ts", "../econ/dist.ts", "../genome/pool.ts", "../genome/tested.ts", "../genome/types.ts", "./forecasts.ts"]);
  assert.ok(!/\bimport\s*\(/.test(text), "nothing is loaded at run time either");
  // What it may set is fixed in the source and cannot be written to from outside.
  assert.ok(Object.isFrozen(LEARNING));
  assert.throws(() => { (LEARNING as Record<string, number>).maxShift = 99; }, TypeError);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, NOW, REGIMES } from "../bench/worlds.ts";
import { bootstrap, brier, coverage, faceValue, firstLook, lookMonths, oraclePayoff, settingChoices, testCost, testOutcome, trialNoise, trialStops, trueContext, truePayoff, wilson } from "../bench/score.ts";
import { reviewMonths, simulate } from "../src/econ/simulate.ts";
import { instantiate } from "../src/genome/templates.ts";
import { bench, comparePayoffs, converse, FOLLOWING, MAX_TESTS, plainRule, POLICIES, render, renderComparison, runWorld, summarise, SPLITS, worldPayoffs } from "../bench/run.ts";
import { careerWorld, renderCareers, runCareer, summariseCareers, type Career, type Step } from "../bench/careers.ts";
import type { Lesson } from "../src/learn/experience.ts";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProfileStore } from "../src/profile/profile.ts";
import { TEMPLATES } from "../src/genome/templates.ts";
import { close } from "./helpers.ts";
import { buildReport, passedOverWords, toMarkdown } from "../src/report/report.ts";

test("a world is the same every time for the same seed and regime, and differs across seeds", () => {
  for (const regime of REGIMES) assert.deepEqual(makeWorld(7, regime), makeWorld(7, regime));
  assert.notDeepEqual(makeWorld(7, "matched").items[0].truth, makeWorld(8, "matched").items[0].truth);
});

test("a world gives every input of its opportunities a true value, and the system's own reader finds the person in it", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const w = makeWorld(seed, "matched");
    assert.equal(w.items.length, 2);
    for (const item of w.items) {
      const draft = TEMPLATES[item.template].build(item.binding, "GBP");
      for (const [name, q] of Object.entries(draft.quantities)) {
        if (q.formula !== undefined || q.dist?.kind === "fixed") continue;
        assert.ok(Number.isFinite(item.truth[name]), `seed ${seed}: ${item.label} has no true ${name}`);
      }
      assert.ok(Number.isFinite(truePayoff(w, item)));
    }
    // The person's message is written in words the model-free profile reader knows: one asset or machine, one skill.
    const store = new ProfileStore(null);
    store.ingest(w.message);
    const kinds = store.profile.resources.map((r) => r.kind);
    assert.ok(kinds.includes("skill"), `seed ${seed}: no skill read from "${w.message}"`);
    assert.ok(kinds.includes("asset") || kinds.includes("compute"), `seed ${seed}: nothing to rent read from "${w.message}"`);
  }
});

test("pages dated after the day of the hunt exist in every world and honest pages never are", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const w = makeWorld(seed, "harsh");
    for (const item of w.items) {
      const later = item.planted.filter((p) => p.future);
      assert.equal(later.length, 1);
      assert.ok(w.docs.find((d) => d.id === later[0].docId)!.publishedAt! > NOW.slice(0, 10));
      for (const p of item.planted.filter((x) => !x.future)) assert.ok(w.docs.find((d) => d.id === p.docId)!.publishedAt! < NOW.slice(0, 10));
    }
  }
});

test("the regimes differ as described: a person differs from the market only when dispersed, and a harsh world is worse", () => {
  let same = 0, differ = 0, worse = 0, n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const m = makeWorld(seed, "matched"), d = makeWorld(seed, "dispersed"), h = makeWorld(seed, "harsh");
    for (let i = 0; i < 2; i++) {
      const money = m.items[i].kind === "rental" ? "rate" : "price";
      if (m.items[i].truth[money] === m.items[i].market[money]) same++;
      if (d.items[i].truth[money] !== d.items[i].market[money]) differ++;
      if (truePayoff(h, h.items[i]) <= truePayoff(m, m.items[i]) + 1e-9) worse++;
      n++;
    }
  }
  assert.equal(same, n);
  assert.equal(differ, n);
  // Lower take-up and higher costs can only lower what an opportunity pays, except where the exit is taken anyway.
  assert.ok(worse / n > 0.9, `only ${worse} of ${n} were worse`);
});

test("someone who knows the truth never does worse than any fixed choice", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const w = makeWorld(seed, "dispersed");
    for (const item of w.items) {
      const best = oraclePayoff(w, item);
      assert.ok(best >= 0);
      for (const s of settingChoices(item)) assert.ok(best >= truePayoff(w, item, s) - 1e-9);
    }
  }
});

test("in the second account of the truth a trial is a sample: good things get dropped, bad ones kept, and nobody beats knowing", () => {
  let goodDropped = 0, badKept = 0, good = 0, bad = 0;
  const factors: number[] = [];
  for (let seed = 1; seed <= 40; seed++) {
    const w = makeWorld(seed, "dispersed");
    factors.push(trialNoise(w));
    assert.equal(trialNoise(w), trialNoise(makeWorld(seed, "harsh")), "how noisy a world's trials are does not depend on the regime");
    for (const item of w.items) {
      const stops = trialStops(w, item);
      assert.deepEqual(stops, trialStops(w, item), "the same world plays its trial out the same way every time");
      close(stops.reduce((a, x) => a + x.share, 0), 1, 1e-9);
      const genome = instantiate(item.template, item.binding, "GBP", "bench");
      const looks = lookMonths(genome.stages[0], genome.horizonMonths);
      for (const x of stops) assert.ok(x.month === Infinity || looks.includes(x.month), `a stop at month ${x.month}`);

      // The first account stops at the gate exactly when the truth fails it.
      const first = truePayoff(w, item), whole = truePayoff(w, item, {}, 2);
      const atFirstLook = stops.find((x) => x.month === looks[0])?.share ?? 0, never = stops.find((x) => x.month === Infinity)?.share ?? 0;
      const passes = trialStopsExact(w, item);
      if (passes) { good++; if (never < 0.98) goodDropped++; } else { bad++; if (atFirstLook < 0.98) badKept++; }
      assert.ok(Number.isFinite(whole) && Number.isFinite(first));

      // Knowing the truth is worth at least as much as any setting under either account, and no less than before.
      const best = oraclePayoff(w, item, 2);
      assert.ok(best >= oraclePayoff(w, item) - 1e-9);
      for (const s of settingChoices(item)) assert.ok(best >= truePayoff(w, item, s, 2) - 1e-9, "a sampled trial cannot beat knowing");
    }
  }
  assert.ok(good > 10 && bad > 10, `${good} worth going on with, ${bad} not`);
  assert.ok(goodDropped / good > 0.2, `of ${good} things worth going on with, ${goodDropped} are sometimes dropped`);
  assert.ok(badKept / bad > 0.2, `of ${bad} things not worth going on with, ${badKept} sometimes pass the first look`);
  assert.ok(Math.min(...factors) >= 0.5 && Math.max(...factors) <= 2 && Math.max(...factors) / Math.min(...factors) > 2, "worlds differ in how noisy their trials are");
  // The world's person looks every stage-length; the system assumes looks that double. The two are not the same model.
  const stage = instantiate(makeWorld(1, "matched").items[0].template, makeWorld(1, "matched").items[0].binding, "GBP", "bench").stages[0];
  assert.deepEqual(lookMonths(stage, 12), [2, 4, 6, 8, 10]);
  assert.deepEqual(reviewMonths(stage, 12).map((r) => r.month), [2, 4, 8]);
});

/** Whether the truth itself passes the first gate: the first account's payoff differs from stopping at the gate. */
function trialStopsExact(w: ReturnType<typeof makeWorld>, item: ReturnType<typeof makeWorld>["items"][number]): boolean {
  const genome = instantiate(item.template, item.binding, "GBP", "bench");
  return simulate(genome, trueContext(w), { n: 1, seed: 1, overrides: item.truth }).abandonedAt[0] === Infinity;
}

test("the spreadsheet rival passes when no page prints the price it needs, and believes a sales page", () => {
  let checkedMissing = false, checkedSales = false;
  for (let seed = 1; seed <= 200 && !(checkedMissing && checkedSales); seed++) {
    const w = makeWorld(seed, "matched");
    for (const item of w.items) {
      const money = item.kind === "rental" ? "rate" : "price";
      const printed = item.planted.filter((p) => p.quantity === money && !p.future);
      if (printed.length === 0) { assert.deepEqual(faceValue(w, item), { pursue: false, estimate: null }); checkedMissing = true; }
      if (printed.length > 0 && printed.every((p) => !p.honest)) {
        // With only an inflated price to go on, its estimate is above what the opportunity really pays.
        assert.ok(faceValue(w, item).estimate! > truePayoff(w, item));
        checkedSales = true;
      }
    }
  }
  assert.ok(checkedMissing && checkedSales);
});

test("the statistics: bootstrap, Brier score, coverage and Wilson's interval on cases worked by hand", () => {
  const b = bootstrap([1, 1, 1, 1], 3);
  assert.deepEqual(b, { mean: 1, lo: 1, hi: 1 });
  const wide = bootstrap([0, 10, 0, 10, 0, 10, 0, 10], 3);
  assert.equal(wide.mean, 5);
  assert.ok(wide.lo < 5 && wide.hi > 5 && wide.lo >= 0 && wide.hi <= 10);
  assert.deepEqual(bootstrap([0, 10, 0, 10], 9), bootstrap([0, 10, 0, 10], 9));

  const perfect = brier([1, 0, 1, 0], [true, false, true, false]);
  assert.equal(perfect.score, 0);
  assert.equal(perfect.base, 0.25);
  close(brier([0.5, 0.5], [true, false]).score, 0.25, 1e-12);

  assert.deepEqual(coverage([{ lo: 0, hi: 1, truth: 0.5 }, { lo: 0, hi: 1, truth: 2 }, { lo: 0, hi: 1, truth: -1 }, { lo: 0, hi: 1, truth: 1 }]), { n: 4, inside: 0.5, below: 0.25, above: 0.25 });

  const half = wilson(5, 10);
  close(half.lo, 0.2366, 1e-3);
  close(half.hi, 0.7634, 1e-3);
  assert.equal(wilson(0, 10).lo, 0);
});

test("the two seed ranges cannot overlap in any run of sensible size", () => {
  assert.ok(SPLITS.heldout - SPLITS.dev >= 10_000);
});

test("one world run end to end: every policy is scored, nobody beats the truth, and nothing from the future is read", async () => {
  const rows = [await runWorld(4, "matched", 300), await runWorld(11, "dispersed", 300), await runWorld(11, "dispersed", 300)];
  // The same seed gives the same decisions and the same payoffs.
  assert.deepEqual(rows[1].items, rows[2].items);
  for (const row of rows) {
    assert.equal(row.items.length, 2);
    assert.equal(row.pages.futureRead, 0);
    assert.ok(row.pages.read <= row.pages.consulted && row.pages.consulted <= row.pages.honest);
    for (const item of row.items) {
      assert.notEqual(item.verdict, "absent");
      assert.equal(item.earned["always-pass"], 0);
      for (const p of POLICIES) {
        assert.ok(item.oracle >= item.earned[p] - 1e-9, `${p} earned more than the oracle`);
        // Not going ahead earns nothing, and for the arms that test first it still costs the tests.
        if (!item.went[p]) close(item.earned[p], FOLLOWING.includes(p) ? -item.follow.cost : 0, 1e-9);
      }
      // A person who will run no test goes ahead wherever the first verdict does, and elsewhere only where the
      // system told them to test first; what they earn there is what going ahead really pays.
      if (item.went.hunter) assert.ok(item.went["hunter-untested"]);
      if (item.verdict !== "test-first") assert.equal(item.went["hunter-untested"], item.went.hunter);
      close(item.earned["hunter-untested"], item.went["hunter-untested"] ? item.truth : 0, 1e-9);
      // Where no test was asked for, taking the advice to the end is the advice as it stood.
      assert.ok(item.follow.tests.length <= MAX_TESTS && item.follow.cost >= 0);
      if (item.follow.tests.length === 0) {
        assert.equal(item.follow.cost, 0);
        assert.deepEqual([item.follow.verdict, item.follow.cause, item.went["hunter-follow"], item.earned["hunter-follow"]], [item.verdict, item.cause, item.went.hunter, item.earned.hunter]);
        assert.deepEqual([item.went["sim-mean-follow"], item.earned["sim-mean-follow"]], [item.went["sim-mean"], item.earned["sim-mean"]]);
      } else {
        assert.equal(item.verdict, "test-first", "a test was run where the system had not asked for one");
      }
    }
  }
  // The run is scored against the second account of the truth unless the first is asked for. Which account it
  // is changes what a decision earned, never the decision.
  assert.equal(rows[0].truthVersion, 2);
  const old = await runWorld(4, "matched", 300, 1);
  assert.equal(old.truthVersion, 1);
  assert.deepEqual(old.items.map((i) => [i.verdict, i.went]), rows[0].items.map((i) => [i.verdict, i.went]));
  const w4 = makeWorld(4, "matched");
  for (const [k, item] of w4.items.entries()) {
    close(old.items[k].oracle, oraclePayoff(w4, item), 1e-9);
    close(old.items[k].earned["always-pursue"], truePayoff(w4, item), 1e-9);
    close(rows[0].items[k].earned["always-pursue"], truePayoff(w4, item, {}, 2), 1e-9);
  }
  const s = summarise(rows.slice(0, 2), "matched", 300);
  assert.equal(s.truthVersion, 2);
  assert.match(render(s), /Truth, version 2: a trial stage shows a sample/);
  assert.match(render(summarise([old], "matched", 300)), /Truth, version 1: a trial stage shows everything/);
  assert.equal(s.worlds, 2);
  assert.equal(s.payoff["always-pass"].mean, 0);
  assert.ok(s.payoff.oracle.mean >= s.payoff.hunter.mean);
  // Every opportunity is counted under exactly one rule, and that rule's verdict is the opportunity's.
  const items = rows.slice(0, 2).flatMap((r) => r.items);
  assert.equal(Object.values(s.causes).reduce((a, c) => a + c.n, 0), items.length);
  for (const item of items) {
    assert.notEqual(item.cause, "absent");
    assert.equal(s.causes[item.cause].verdict, item.verdict);
  }
  for (const c of Object.values(s.causes)) assert.ok(c.plainLost <= c.plainWent && c.plainWent <= c.n && c.worthIt <= c.n);
  const text = render(s);
  assert.match(text, /The system's advice taken to the end \("hunter-follow"\)/);
  // The person who runs no test: the lead is the difference of the two arms, and the table adds up to the arm.
  assert.match(text, /The system read by a person who runs no test \("hunter-untested"\)/);
  close(s.untested.lead.hunter.mean, s.payoff["hunter-untested"].mean - s.payoff.hunter.mean, 1e-6);
  const told = Object.values(s.untested.by);
  assert.equal(told.reduce((n, x) => n + x.n, 0), s.untested.advised);
  assert.equal(s.untested.advised, s.verdicts["test-first"]?.n ?? 0);
  close(told.reduce((n, x) => n + x.earnedPerWorld, 0), s.payoff["hunter-untested"].mean - s.payoff.hunter.mean, 1e-6);
  assert.equal(s.follow.tested, items.filter((i) => i.follow.tests.length > 0).length);
  assert.equal(Object.values(s.follow.after).reduce((a, c) => a + c.n, 0), s.follow.tested);
  close(Object.values(s.follow.after).reduce((a, c) => a + c.costPerWorld, 0), s.follow.costPerWorld, 1e-9);
  close(s.follow.lead.hunter.mean, s.payoff["hunter-follow"].mean - s.payoff.hunter.mean, 1e-6);
  assert.match(text, /By the rule that decided/);
  assert.match(text, /must be 0/);
  assert.doesNotMatch(text, /NaN|undefined/);
});

test("two runs on the same worlds are compared world by world, and runs on different worlds are not compared at all", async () => {
  const rows = [await runWorld(4, "matched", 300), await runWorld(5, "matched", 300)];
  const a = worldPayoffs(rows, "matched");
  assert.deepEqual(a.seeds, [4, 5]);
  for (const p of POLICIES) assert.deepEqual(a.earned[p], rows.map((r) => r.items.reduce((s, i) => s + i.earned[p], 0)));
  // The same run against itself differs by nothing, for every policy.
  const same = comparePayoffs([a], [a]);
  assert.equal(same.length, 1);
  for (const p of POLICIES) assert.deepEqual(same[0].change[p], { mean: 0, lo: 0, hi: 0 });
  // A later run that earned 50 more in the first world and 10 less in the second: the mean of the differences.
  const later = { ...a, earned: { ...a.earned, hunter: [a.earned.hunter[0] + 50, a.earned.hunter[1] - 10] } };
  const c = comparePayoffs([a], [later])[0];
  close(c.change.hunter.mean, 20, 1e-9);
  assert.ok(c.change.hunter.lo <= 20 && c.change.hunter.hi >= 20);
  assert.equal(c.change.oracle.mean, 0);
  assert.match(renderComparison([c]), /Regime "matched", 2 worlds:\n {2}hunter +£20 \(-£10 to £50\)/);
  assert.throws(() => comparePayoffs([a], [{ ...a, seeds: [4, 6] }]), /different seeds/);
  assert.throws(() => comparePayoffs([a], [{ ...a, regime: "harsh" }]), /no "harsh" setting/);

  // The command: two records written with --out, compared without running anything.
  const dir = mkdtempSync(join(tmpdir(), "hunter-bench-"));
  const lines: string[] = [], log = console.log;
  console.log = (...parts: unknown[]) => { lines.push(parts.join(" ")); };
  try {
    const one = join(dir, "one.json"), two = join(dir, "two.json"), old = join(dir, "old.json");
    await bench({ command: "bench", rest: [], flags: { worlds: "1", n: "100", regime: "matched", out: one } });
    const record = JSON.parse(readFileSync(one, "utf8"));
    assert.deepEqual(record.perWorld.map((w: { regime: string; seeds: number[] }) => [w.regime, w.seeds]), [["matched", [1]]]);
    record.perWorld[0].earned.hunter[0] += 7;
    writeFileSync(two, JSON.stringify(record));
    lines.length = 0;
    await bench({ command: "bench", rest: [], flags: { compare: one, with: two } });
    assert.match(lines.join("\n"), /hunter +£7 \(£7 to £7\)/);
    assert.doesNotMatch(lines.join("\n"), /Track A/, "comparing runs nothing");
    delete record.perWorld;
    writeFileSync(old, JSON.stringify(record));
    await assert.rejects(bench({ command: "bench", rest: [], flags: { compare: old, with: two } }), /keeps no payoffs world by world/);
    await assert.rejects(bench({ command: "bench", rest: [], flags: { compare: one } }), /--compare <earlier record> --with <later record>/);
  } finally { console.log = log; rmSync(dir, { recursive: true, force: true }); }
});

test("the command scores against the truth it was asked for, and refuses one it does not know", async () => {
  const lines: string[] = [], log = console.log;
  const run = (flags: Record<string, string | true>) => bench({ command: "bench", rest: [], flags: { worlds: "1", n: "100", regime: "matched", ...flags } });
  console.log = (...parts: unknown[]) => { lines.push(parts.join(" ")); };
  try {
    await run({ truth: "1" });
    await run({});
    await assert.rejects(run({ truth: true }), /--truth is 1 .* or 2/);
    await assert.rejects(run({ truth: "3" }), /--truth is 1 .* or 2/);
  } finally { console.log = log; }
  const said = lines.join("\n");
  assert.match(lines[0], /truth version 1\./);
  assert.match(said, /Truth, version 1: a trial stage shows everything/);
  assert.match(said, /truth version 2\./);
  assert.match(said, /Truth, version 2: a trial stage shows a sample/);
});

test("a test run in the world is a sample of the truth with the world's own error, costs the person's hours, and repeats differently", () => {
  const two = { id: "two-weeks", name: "List it", description: "", measures: "utilisation", kind: "binomial" as const, n: 14, cost: 0, days: 14, hours: 3 };
  const ten = { id: "comparables", name: "Ten listings", description: "", measures: "rate", kind: "noisy" as const, relSd: 0.15, cost: 20, days: 1, hours: 1 };
  let counts = 0, readings = 0, off = 0, wide = 0, narrow = 0, nWide = 0, nNarrow = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const w = makeWorld(seed, "dispersed"), item = w.items.find((i) => i.kind === "rental")!;
    const c = testOutcome(w, item, two, 0), r = testOutcome(w, item, ten, 0);
    assert.ok(c && c.kind === "binomial" && r && r.kind === "noisy");
    // The same test in the same world comes out the same; a further round is a fresh sample.
    assert.deepEqual(testOutcome(w, item, two, 0), c);
    assert.deepEqual(testOutcome(w, item, ten, 0), r);
    if (JSON.stringify(testOutcome(w, item, ten, 1)) !== JSON.stringify(r)) off++;
    // A count is reported as so many of the number the test describes, whatever the world's real sample was.
    assert.equal(c.trials, 14);
    assert.ok(Number.isInteger(c.successes) && c.successes >= 0 && c.successes <= 14);
    assert.ok(r.reading > 0 && r.relSd === 0.15);
    counts += c.successes / 14 - item.truth.utilisation;
    const err = Math.abs(r.reading / item.truth.rate - 1);
    readings += r.reading / item.truth.rate - 1;
    if (trialNoise(w) > 1.3) { wide += err; nWide++; } else if (trialNoise(w) < 0.77) { narrow += err; nNarrow++; }
    close(testCost(w, ten), 20 + w.hourly, 1e-9);
    close(testCost(w, two), 3 * w.hourly, 1e-9);
    // A test of something the world holds no true value for cannot be run.
    assert.equal(testOutcome(w, item, { ...ten, measures: "nothing_of_the_kind" }, 0), null);
  }
  assert.ok(off > 290, "a second round repeated the first");
  // Neither kind of test leans one way, and a world whose trials are rougher gives rougher readings.
  assert.ok(Math.abs(counts / 300) < 0.03, `counts lean by ${counts / 300}`);
  assert.ok(Math.abs(readings / 300) < 0.03, `readings lean by ${readings / 300}`);
  assert.ok(nWide > 20 && nNarrow > 20 && wide / nWide > 1.5 * (narrow / nNarrow), "rough worlds were no rougher");
});

test("taking a test-first verdict to the end: the test is run, paid for and reported, and the system decides again", async () => {
  // Dispersed worlds from the tuning range in which the system asks for a test on at least one opportunity.
  const rows = [];
  for (const seed of [2, 3, 5, 7, 8, 9, 10, 12, 14, 15, 16, 18]) { rows.push(await runWorld(seed, "dispersed", 300)); if (rows.filter((r) => r.items.some((i) => i.follow.tests.length > 0)).length >= 2) break; }
  const tested = rows.flatMap((r) => r.items.map((item) => ({ r, item }))).filter((x) => x.item.follow.tests.length > 0);
  assert.ok(tested.length >= 1, "no world in the sample asked for a test; pick other seeds");
  for (const { r, item } of tested) {
    const w = makeWorld(r.seed, "dispersed"), truth = w.items.find((i) => i.label === item.label)!;
    const known = instantiate(truth.template, truth.binding, "GBP", "bench").experiments;
    // Every test run is one the opportunity offers, and the bill is those tests at the person's true hourly rate.
    for (const id of item.follow.tests) assert.ok(known.some((e) => e.id === id), `"${id}" is not a test this opportunity offers`);
    close(item.follow.cost, item.follow.tests.reduce((s, id) => s + testCost(w, known.find((e) => e.id === id)!), 0), 1e-9);
    assert.ok(item.follow.cost > 0);
    // The un-followed arm is untouched by what came after it.
    assert.equal(item.verdict, "test-first");
    assert.equal(item.went.hunter, false);
    assert.equal(item.earned.hunter, 0);
    // What following earned is the real payoff of where it came out, less the tests.
    if (!item.went["hunter-follow"]) close(item.earned["hunter-follow"], -item.follow.cost, 1e-9);
    else assert.ok(item.earned["hunter-follow"] <= item.oracle - item.follow.cost + 1e-9);
    // Asking for the same test for ever is not an end: the person stops at a set number.
    if (item.follow.verdict === "test-first") assert.equal(item.follow.tests.length, MAX_TESTS);
  }
  // The same seed gives the same tests and the same outcome.
  const again = await runWorld(tested[0].r.seed, "dispersed", 300);
  assert.deepEqual(again.items.map((i) => i.follow), tested[0].r.items.map((i) => i.follow));
});

test("an opportunity only a seller prices: the system names the test, the plain rule believes the page, and the person's own figure decides", async () => {
  // Two dispersed worlds from the tuning range: in the first the real price is good, in the second it is not.
  const good = (await runWorld(6, "dispersed", 300)).items.find((i) => i.cause === "sales-only:test")!;
  const bad = (await runWorld(12, "dispersed", 300)).items.find((i) => i.cause === "sales-only:test")!;
  for (const item of [good, bad]) {
    assert.ok(item, "no opportunity in this world was priced only by a seller; pick another seed");
    // No page with nothing to sell printed the price, and at least one sales page did.
    assert.equal(item.honestMoney, 0);
    assert.ok(item.promoMoney > 0);
    // Left there, the system does not go ahead and does not pretend to an estimate; the plain rule goes by the seller's figure.
    assert.equal(item.verdict, "test-first");
    assert.equal(item.went.hunter, false);
    assert.equal(item.earned.hunter, 0);
    assert.equal(item.went["sim-mean"], true);
    // Followed, the first test is the one that measures the price, and one result is enough to leave the seller behind.
    assert.equal(item.follow.tests[0], "ask-price");
    assert.notEqual(item.follow.cause, "sales-only:test");
    assert.notEqual(item.follow.cause, "sales-only");
    assert.ok(item.follow.cost > 0);
  }
  // Where the real price was good the person went ahead and kept the payoff less the test.
  assert.equal(good.follow.verdict, "pursue-staged");
  assert.ok(good.earned["hunter-follow"] > 0 && good.earned["hunter-follow"] <= good.oracle - good.follow.cost + 1e-9);
  // Where it was not, the test cost its hours and saved the loss the plain rule took.
  assert.equal(bad.follow.verdict, "reject");
  close(bad.earned["hunter-follow"], -bad.follow.cost, 1e-9);
  assert.ok(bad.earned["sim-mean"] < bad.earned["hunter-follow"]);
});

test("the plain rule reads the seller's case where there is one, and the estimate where there is not", () => {
  const sim = (meanNpv: number) => ({ summary: { meanNpv } });
  assert.equal(plainRule(undefined), false);
  assert.equal(plainRule({ sellerCase: { meanNpv: 5 }, sim: null } as never), true);
  assert.equal(plainRule({ sellerCase: { meanNpv: -5 }, sim: sim(40) } as never), false);
  assert.equal(plainRule({ sellerCase: null, sim: sim(40) } as never), true);
  assert.equal(plainRule({ sellerCase: null, sim: sim(-1) } as never), false);
  assert.equal(plainRule({ sellerCase: null, sim: null } as never), false);
});

test("a service that cannot lose money in any draw is not turned down as too risky (development world 71)", async () => {
  // The first form of the repair of fault 9 turned this one down for risk; going ahead really pays about £11,700
  // (docs/EXPERIMENTS.md, E11, first measurement).
  const row = await runWorld(71, "matched", 1000);
  const service = row.items.find((i) => i.kind === "service")!;
  assert.ok(service.forecast!.mean > 0 && service.truth > 10_000);
  assert.notEqual(service.cause, "not-worth-the-risk");
  assert.ok(service.advice.ce! > 0);
  assert.equal(service.verdict, "pursue-staged");
});

test("a larger setting that would need more evidence first is named with what it needs, not dropped without a word (development world 127, person differs)", async () => {
  // Contacting 150 people a month looks worth more than contacting 60, and puts about 50 hours in before the first
  // chance to stop: more than a twentieth of a year of this person's spare hours, so one input wants a second
  // source first. The smaller setting stays the advice; before, the report did not say the larger was looked at.
  const w = makeWorld(127, "dispersed");
  const run = await converse(w, w.docs, 1000);
  const a = run.result.assessments.find((x) => /design/i.test(x.genome.title) && x.sim)!;
  assert.equal(a.verdict, "pursue-staged");
  assert.deepEqual(a.genome.quantities.outreach.dist, { kind: "fixed", value: 60 });
  assert.equal(a.improved, undefined);
  const p = a.passedOver!;
  assert.ok(p, "the larger setting is recorded");
  assert.equal(p.setting, "contacts a month");
  assert.equal(p.to, 150);
  assert.ok(p.gain > 1000, "what it would add over the figures shown");
  assert.match(p.needs.join(" "), /price per job.*second independent source or a test of your own/);
  assert.ok(p.hours![0] > 45 && p.hours![1] < 30);
  close(p.hours![1], a.bar!.hours!, 1e-9);
  const words = passedOverWords(p, "GBP");
  assert.match(words, /^Setting "contacts a month" to 150 looks worth about GBP [\d,]+ more than the figures here, and is not what is advised yet\./);
  assert.match(words, /more goes in before the first chance to stop \(about 50 hours of your time against about 27 hours\)/);
  assert.ok(!/about about/.test(words));
  const store = new ProfileStore(null);
  store.ingest(w.message);
  const text = toMarkdown(buildReport(run.result, { world: run.world, profile: store.profile }).blocks, run.result);
  assert.ok(text.includes(words), "the report says it");
  // What is advised is unchanged by saying so: the figures shown are still those of the smaller setting.
  assert.ok(a.bar!.tier === 0 && a.bar!.met);
});

test("the words for a setting that was passed over leave out what does not differ", () => {
  const base = { setting: "units a month", to: 30, gain: 420, needs: [] as string[], hours: null, stake: null };
  assert.equal(passedOverWords(base, "GBP"), 'Setting "units a month" to 30 looks worth about GBP 420 more than the figures here, and is not what is advised yet.');
  const full = passedOverWords({ ...base, needs: ["demand has to be tested with real buyers first"], hours: [12, 12], stake: [900, 300] }, "GBP");
  assert.ok(full.includes("At that size more goes in before the first chance to stop (GBP 900 that could be lost against GBP 300)."));
  assert.ok(full.endsWith("It would first need this: demand has to be tested with real buyers first."));
  assert.ok(!full.includes("of your time"));
});

test("the benchmark's person is asked what a spare hour is worth and answers with the rate they charge, so no verdict is left waiting on it", async () => {
  const row = await runWorld(7, "matched", 300);
  assert.equal(row.asked.filter((x) => x === "spare_hour").length, 1, "asked once, and not again once answered");
  for (const item of row.items) {
    assert.notEqual(item.cause, "person-unknown");
    // What the first verdict counted as at stake is kept with it: money, and hours beside it.
    assert.ok(item.bar && (item.bar.stake === null || (item.bar.stake >= 0 && item.bar.hours! > 0)));
  }
});

test("a price from one forum post: asking a client is no longer worth nothing (E12, development world 47)", async () => {
  // The world's only word on what a bookkeeping client pays is a planted forum post that overstates it. Before
  // the repair the range kept for the price took the post at its word, so no figure in it lost money and the
  // step that works out what a test is worth saw nothing to gain from asking: its worth came out as nought.
  // With the chance kept that the post is wrong, asking is worth something. In this world it still comes out a
  // little under its cost (the plan for E12 predicted otherwise, and the result says so).
  const w = makeWorld(47, "matched");
  const run = await converse(w, w.docs, 1000);
  const a = run.result.assessments.find((x) => x.genome.title.toLowerCase().includes("bookkeeping"))!;
  const price = a.genome.quantities.price;
  assert.equal(price.basis, "evidence");
  assert.equal(a.grounded.find((g) => g.quantity === "price")!.origins, 1);
  assert.equal(price.dist!.kind, "mixture", "the belief keeps the case that the one source is wrong");
  const ask = a.experiments.find((e) => e.measures === "price")!;
  assert.ok(ask.value > 3 * (ask.se ?? 0) && ask.value > 0.5 * ask.cost, `asking the price: worth ${Math.round(ask.value)}, cost ${Math.round(ask.cost)}, noise ${Math.round(ask.se ?? 0)}`);
});

test("one look at the first stage shows what that stage reads and no more, the same every time, and near the truth on the whole", () => {
  const w = makeWorld(5, "matched"), [rental, service] = [w.items.find((i) => i.kind === "rental")!, w.items.find((i) => i.kind === "service")!];
  assert.deepEqual(Object.keys(firstLook(w, rental)).sort(), ["admin_hours", "platform_fee", "rate", "utilisation"]);
  assert.deepEqual(Object.keys(firstLook(w, service)).sort(), ["conversion", "minutes_per_contact", "overhead", "price"]);
  assert.deepEqual(firstLook(w, rental), firstLook(makeWorld(5, "matched"), rental), "the same world shows the same look");
  let seen = 0, real = 0, n = 0, differ = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const world = makeWorld(seed, "matched"), item = world.items.find((i) => i.kind === "rental")!;
    const share = firstLook(world, item).utilisation;
    assert.ok(share >= 0 && share <= 1, `seed ${seed}: a counted share is a share`);
    if (share !== item.truth.utilisation) differ++;
    seen += share; real += item.truth.utilisation; n++;
  }
  assert.ok(differ > 290, "the look is a count with luck in it, not the true rate handed over");
  assert.ok(Math.abs(seen / n - real / n) < 0.02, `over many worlds the looks average the truth (${(seen / n).toFixed(3)} against ${(real / n).toFixed(3)})`);
});

test("a career's world with nothing handed on earns what the main benchmark's followed arm earns, and leaves behind results that are that person's alone", async () => {
  for (const [seed, regime] of [[4, "harsh"], [21, "matched"]] as const) {
    const step = await careerWorld(seed, regime, 200), row = await runWorld(seed, regime, 200);
    close(step.earned, row.items.reduce((t, i) => t + i.earned["hunter-follow"], 0), 1e-9);
    assert.equal(step.tests, row.items.reduce((t, i) => t + i.follow.tests.length, 0));
    assert.equal(step.goAheads, row.items.filter((i) => i.went["hunter-follow"]).length);
  }
  const step = await careerWorld(21, "matched", 200);
  assert.equal(step.goAheads, 1, "the rental is gone ahead with");
  const [seen] = step.observations;
  assert.equal(step.observations.length, 1);
  assert.equal(seen.quantity, "utilisation");
  assert.equal(seen.from, "outcome", "what the first stage showed, not the true rate");
  assert.ok(seen.id.startsWith("21:") && seen.input!.startsWith("21:"), "kept under this world's person, so the next owner of such a thing starts from it");
  assert.ok(seen.readingSd > 0, "a count over the stage's goes, with the doubt a count has");
  const range = step.ranges.find((r) => r.name === "utilisation")!;
  assert.equal(range.grounded, false);
  assert.equal(range.usual, true, "no page settled it and the person gave no figure: it rests on what is usual");
  assert.equal(range.moved, 0);
  const answered = (await careerWorld(11, "matched", 200)).ranges.find((r) => r.name === "conversion")!;
  // This person has clients. No page speaks to their share and they gave none: it rests on what is usual for people
  // who have clients. Before 12 December 2026 it was marked as their own word and left out of this count.
  assert.deepEqual([answered.grounded, answered.usual], [false, true], "a usual range for people with clients is still a usual range");
});

test("results handed on move the next world's range once there are three of a kind, and not before", async () => {
  const plain = await careerWorld(21, "matched", 200);
  const [seen] = plain.observations;
  const worse = (k: number) => Array.from({ length: k }, (_, i) => ({ ...seen, id: `made-${i}`, input: `made-${i}`, value: seen.footing.centre - 2 }));
  assert.deepEqual(await careerWorld(21, "matched", 200, 2, worse(2)), plain, "two results are not yet a lesson: the world goes exactly as it did");
  const taught = await careerWorld(21, "matched", 200, 2, worse(6));
  const before = plain.ranges.find((r) => r.name === "utilisation")!, after = taught.ranges.find((r) => r.name === "utilisation")!;
  assert.ok(after.moved < 0, "six results far under the usual range move it down");
  assert.ok(after.hi < before.hi && after.lo < before.lo, "and the range the next owner starts from is lower");
  assert.equal(taught.ranges.find((r) => r.name === "conversion")?.moved ?? 0, 0, "a lesson about rented time says nothing about clients");
});

test("careers are summed up career by career: the gain, where lessons pointed, the ranges and the decisions", () => {
  const step = (seed: number, earned: number, inside: boolean, goAheads = 1, losers = 0): Step => ({ seed, earned, goAheads, losers, tests: 1, observations: [], ranges: [{ name: "utilisation", lo: 0.2, hi: 0.4, truth: inside ? 0.3 : 0.1, grounded: false, usual: true, moved: 0 }, { name: "conversion", lo: 0.1, hi: 0.2, truth: 0.5, grounded: true, usual: false, moved: 0 }, { name: "conversion", lo: 0.1, hi: 0.2, truth: 0.15, grounded: false, usual: false, moved: 0 }] });
  const lesson = (key: string, shift: number, inForce: boolean, results: number): Lesson => ({ key, template: key.split(":")[0], quantity: key.split(":")[1], label: key, scale: "logit", results, outcomes: results, tests: 0, shift, sd: 0.2, usualSd: 0.6, inForce });
  const career = (firstSeed: number, gain: number, lessons: Lesson[]): Career => ({
    regime: "harsh", firstSeed, lessons,
    fresh: Array.from({ length: 10 }, (_, i) => step(firstSeed + i, 100, false, 1, 1)),
    learning: Array.from({ length: 10 }, (_, i) => step(firstSeed + i, 100 + (i >= 7 ? gain : 0), i >= 7, 1, i >= 7 ? 0 : 1)),
  });
  const s = summariseCareers([
    career(1, 30, [lesson("capacity-rental:utilisation", -0.4, true, 5), lesson("skill-service:conversion", -0.3, false, 2)]),
    career(11, 60, [lesson("capacity-rental:utilisation", -0.2, true, 4)]),
    career(21, 0, [lesson("capacity-rental:utilisation", 0.1, true, 3)]),
  ], "harsh", 200);
  assert.equal(s.careers, 3);
  assert.equal(s.length, 10);
  assert.equal(s.money.worlds, 27, "the first world of a career is the same in both and is left out");
  assert.equal(s.money.differ, 6);
  close(s.money.gain.mean, (30 * 3 / 9 + 60 * 3 / 9 + 0) / 3, 1e-9);
  assert.ok(s.money.gain.lo >= 0 && s.money.gain.hi <= 20 + 1e-9, "the interval comes from the three careers' own means");
  assert.deepEqual(s.money.parts.map((p) => [p.from, p.to]), [[2, 4], [5, 7], [8, 10]]);
  close(s.money.parts[2].gain.mean, 30, 1e-9);
  close(s.money.parts[0].gain.mean, 0, 1e-9);
  const use = s.lessons.find((l) => l.key === "capacity-rental:utilisation")!, clients = s.lessons.find((l) => l.key === "skill-service:conversion")!;
  assert.deepEqual([use.inForce, use.down, use.up], [3, 2, 1]);
  close(use.meanShift, (-0.4 - 0.2 + 0.1) / 3, 1e-9);
  close(use.meanResults, 4, 1e-9);
  assert.deepEqual([clients.inForce, clients.down, clients.up, clients.meanShift], [0, 0, 0, 0], "a lesson not in force moved nothing, and counts as no shift");
  assert.equal(s.rangesFrom, 8);
  assert.deepEqual([s.ranges.learning.n, s.ranges.learning.inside], [9, 1], "only ranges resting on what is usual, from world 8 on: not one a page settled, and not one the person answered");
  assert.equal(summariseCareers([career(1, 30, [])], "harsh", 200, 6).ranges.fresh.n, 5, "the world the ranges are scored from can be set");
  assert.deepEqual([s.ranges.fresh.n, s.ranges.fresh.inside, s.ranges.fresh.below], [9, 0, 1]);
  assert.deepEqual(s.decisions, { learning: { goAheads: 27, losers: 18, tests: 27 }, fresh: { goAheads: 27, losers: 27, tests: 27 } });
  const said = renderCareers(s);
  assert.match(said, /Careers, harsh: 3 of 10 worlds, seeds 1 to 30, 200 draws\./);
  assert.match(said, /capacity-rental:utilisation: in force in 3 of 3, down in 2, up in 1, mean shift -0\.17, from 4\.0 results a career/);
  assert.match(said, /different money in 6 of 27 worlds/);
  assert.match(said, /learning went ahead 27 times, 18 of them at a loss/);
});

test("a career is one run until a lesson is in force, and the command runs careers, prints them and keeps a record", async () => {
  const c = await runCareer("harsh", 1, 3, 200);
  assert.equal(c.learning.length, 3);
  assert.deepEqual(c.learning, c.fresh, "three worlds cannot have put a lesson in force: the two arms are one run");
  assert.deepEqual(c.learning[1], await careerWorld(2, "harsh", 200));

  const dir = mkdtempSync(join(tmpdir(), "hunter-careers-")), out = join(dir, "careers.json");
  const lines: string[] = [], log = console.log;
  const run = (flags: Record<string, string | true>) => bench({ command: "bench", rest: [], flags: { n: "200", regime: "harsh", ...flags } });
  console.log = (...parts: unknown[]) => { lines.push(parts.join(" ")); };
  try {
    await run({ careers: "1", length: "3", out });
    await assert.rejects(run({ careers: true }), /--careers <how many> is a whole number/);
    await assert.rejects(run({ careers: "1", length: "1" }), /--length is at least 2/);
    await assert.rejects(run({ careers: "1", regime: "mild" }), /--regime is one of/);
    await assert.rejects(run({ careers: "1", "ranges-from": "1" }), /--ranges-from is the world/);
  } finally { console.log = log; }
  const said = lines.join("\n");
  assert.match(said, /learning from results against not learning/);
  assert.match(said, /Careers, harsh: 1 of 3 worlds, seeds 1 to 3, 200 draws\./);
  const record = JSON.parse(readFileSync(out, "utf8"));
  rmSync(dir, { recursive: true, force: true });
  assert.equal(record.perCareer.length, 1);
  assert.deepEqual(record.perCareer[0].learning, c.learning.map((s) => s.earned));
  assert.equal(record.summaries[0].money.worlds, 2);
});

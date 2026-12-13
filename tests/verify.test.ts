import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world/world.ts";
import type { SourceKind, ClaimUnit } from "../src/world/types.ts";
import { instantiate } from "../src/genome/templates.ts";
import { adapt, ground, setQuantity } from "../src/genome/ops.ts";
import type { Genome } from "../src/genome/types.ts";
import { ProfileStore, decisionInputs } from "../src/profile/profile.ts";
import { assess, decide, econContext, stake, stressOverrides, value, withoutTest } from "../src/verify/assess.ts";
import { WARNING } from "../src/verify/audit.ts";
import { withResults, type TestResult } from "../src/genome/tested.ts";
import type { Assessment } from "../src/verify/types.ts";
import { simulate } from "../src/econ/simulate.ts";
import { distQuantile } from "../src/econ/dist.ts";
import { certaintyEquivalent, expectedShortfall } from "../src/decision/utility.ts";
import { tornado } from "../src/econ/sensitivity.ts";
import { close, miniGenome } from "./helpers.ts";

const NOW = "2026-06-01T00:00:00.000Z";
const SIM = { n: 2000, seed: 7 };

function report(w: World, key: string, origin: string, kind: SourceKind, value: number | undefined, unit: ClaimUnit = "money", stance: "supports" | "refutes" = "supports"): void {
  w.assert({ key, text: key, unit });
  const s = w.addSource({ title: `${origin} ${key}`, origin, kind, publishedAt: "2026-05-01", retrievedAt: NOW });
  w.addEvidence(key, { sourceId: s.id, quote: `value ${value}`, value, stance, verified: true });
}
function person(message: string): ProfileStore {
  const store = new ProfileStore(null);
  store.ingest(message);
  return store;
}
const OWNER = "I have a cinema camera kit I rarely use. I have $8,000 in savings and I charge $25 an hour. I can spare 8 hours a week.";

type Reported = { quantity: string; result: TestResult }[];
function camera(w: World, message = OWNER): { run: (g?: (x: Genome) => Genome, results?: Reported) => Assessment; world: World } {
  const store = person(message);
  const g0 = instantiate("capacity-rental", { asset: "cinema camera kit", tag: "asset.camera", unit: "day", capacity: 20 }, "USD", "test");
  const { genome, fit } = adapt(g0, store.profile);
  return {
    world: w,
    // As the pipeline does it: what the sources say first, then the person's own results on top.
    run: (change = (x) => x, results = []) => {
      const gr = ground(change(genome), w, NOW);
      const t = withResults(gr.genome, results);
      return assess({ genome: t.genome, fit, grounded: gr.grounded, setAside: gr.setAside, world: w, inputs: decisionInputs(store.profile), now: NOW, sim: SIM });
    },
  };
}
const withCost = (g: Genome): Genome => setQuantity(g, "running_cost", 4, "the person said so");
const audits = (a: Assessment, severity?: string): string[] => a.findings.filter((f) => !severity || f.severity === severity).map((f) => f.audit);

test("with an input nobody has a value for, nothing is simulated and no figure is invented", () => {
  const a = camera(new World(null)).run();
  assert.equal(a.verdict, "insufficient-evidence");
  assert.equal(a.cause, "open-input");
  assert.equal(a.sim, null);
  assert.equal(a.valuation, null);
  assert.ok(a.open.includes("rate"));
  assert.match(a.reasons[0], /No figure was invented/);
});

test("a figure nobody gives is not the end of it: the cheapest test that would give one is named, with the figure it has to beat", () => {
  const a = camera(new World(null)).run(withCost);
  assert.deepEqual(a.open, ["rate"]);
  assert.equal(a.sim, null, "still nothing is simulated");
  assert.equal(a.valuation, null);
  assert.deepEqual([a.verdict, a.cause, a.test!.id], ["test-first", "open-input:test", "comparables"]);
  assert.equal(a.test!.unvalued, true);
  assert.equal(a.test!.value, 0, "no worth is made up for a result with nothing to weigh it against");
  assert.equal(a.test!.cost, 25, "an hour of the person's time");
  assert.match(a.reasons[0], /^No value could be found for "rental price per day", so nothing was simulated\. No figure was invented\.$/);
  assert.match(a.reasons.at(-2)!, /^The cheapest way to get one: Collect ten comparable listings\.$/);

  // The figure it has to beat is worked out, not guessed: at that price the opportunity is expected to do as well
  // as doing nothing, a little below it worse, a little above it better.
  const be = a.breakEven!;
  assert.equal(be.quantity, "rate");
  const at = (x: number): number => assess({ genome: setQuantity(a.genome, "rate", x, "what if"), fit: a.fit, grounded: a.grounded, world: new World(null), inputs: decisionInputs(person(OWNER).profile), now: NOW, sim: SIM }).sim!.summary.meanNpv;
  assert.ok(at(be.value * 0.9) < 0 && at(be.value * 1.1) > 0, `break-even ${be.value}: ${at(be.value * 0.9)} and ${at(be.value * 1.1)}`);
  assert.match(a.reasons[1], /^It is expected to beat doing nothing only if "rental price per day" comes to more than about USD \d[\d,.]*\.$/);

  // While the person may know one of the missing figures themselves, they are asked first: a question is free.
  const b = camera(new World(null)).run();
  assert.deepEqual(b.open.sort(), ["rate", "running_cost"]);
  assert.deepEqual([b.verdict, b.cause, b.test, b.breakEven], ["insufficient-evidence", "open-input", null, null]);

  // With no planned test that measures the missing figure, it says what is missing and stops there.
  const c = decide({ ...a, experiments: [], now: NOW });
  assert.deepEqual([c.verdict, c.cause, c.test], ["insufficient-evidence", "open-input", undefined]);
});

test("a small, reversible opportunity with two independent price sources is worth starting in stages", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  const a = camera(w).run(withCost);
  assert.equal(a.verdict, "pursue-staged");
  assert.equal(a.cause, "stressed-reversible", "it does not hold under the pessimist's inputs, and the first stage can be undone");
  assert.equal(a.bar.tier, 0);
  assert.ok(a.bar.met);
  // Listing a kit one already owns puts hours in and no money. Before 12 December 2026 the hours were priced and
  // called a stake; they are counted beside it now (docs/CRITIQUE.md, fault 9).
  assert.equal(a.bar.stake, 0, "nothing can be lost that was not spent");
  assert.ok(a.bar.hours! > 0 && a.bar.timeShare! > 0 && a.bar.timeShare! < 0.05);
  assert.ok(a.valuation!.certaintyEquivalent > 0);
  assert.ok(a.valuation!.certaintyEquivalent < a.sim!.summary.meanNpv, "risk is charged for");
  assert.deepEqual(audits(a, "block"), []);
});

test("the same inputs give the same assessment", () => {
  const build = (): Assessment => {
    const w = new World(null);
    report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
    report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
    return camera(w).run(withCost);
  };
  const a = build(), b = build();
  assert.equal(a.valuation!.certaintyEquivalent, b.valuation!.certaintyEquivalent);
  assert.equal(a.bar.stake, b.bar.stake);
  assert.deepEqual(a.reasons, b.reasons);
});

test("a figure only a seller vouches for is set aside: it is no part of the estimate, and the test that would measure it is named", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "rent-your-gear.example", "promotional", 300);
  const a = camera(w).run(withCost);
  assert.deepEqual(a.setAside.map((s) => [s.quantity, s.origins]), [["rate", 1]]);
  assert.equal(a.genome.quantities.rate.dist, undefined, "the seller's figure is not the estimate");
  assert.deepEqual(a.open, ["rate"]);
  assert.equal(a.sim, null, "and nothing is simulated on it");
  assert.ok(a.sellerCase!.meanNpv > 5000, "as the seller puts it, it looks excellent");
  // That is not the end of it: the person can get a figure of their own, and is told the cheapest way.
  assert.equal(a.verdict, "test-first");
  assert.equal(a.cause, "sales-only:test");
  assert.equal(a.test!.id, "comparables");
  assert.equal(a.test!.unvalued, true);
  assert.equal(a.test!.value, 0, "no worth is made up for a result with nothing to weigh it against");
  assert.equal(a.test!.cost, 25, "an hour of the person's time");
  assert.deepEqual(audits(a, "block"), []);
  assert.ok(audits(a, "note").includes("promotional-only"));
  assert.match(a.reasons[0], /^The only figure found for "rental price per day" comes from someone with something to sell\. It is not taken as an estimate\.$/);
  assert.match(a.reasons[1], /The cheapest way to get one: Collect ten comparable listings\.$/);
});

test("what the seller claims is the most the idea is said to be: when even that does not pay, it is dropped", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "rent-your-gear.example", "promotional", 5);
  const a = camera(w).run(withCost);
  assert.ok(a.sellerCase!.meanNpv <= 0);
  assert.equal(a.verdict, "reject");
  assert.equal(a.cause, "not-worth-it");
  assert.equal(a.test, null);
  assert.match(a.reasons[1], /^Even with the seller's own figure taken as it stands, it is not expected to beat doing nothing/);

  // A claim worth less than the hour it takes to check it is dropped the same way.
  const good = new World(null);
  report(good, "rental.cinema-camera-kit.rate", "rent-your-gear.example", "promotional", 300);
  const b = camera(good).run(withCost);
  const small = decide({ ...b, sellerCase: { ...b.sellerCase!, meanNpv: 20 }, now: NOW });
  assert.deepEqual([small.verdict, small.cause], ["reject", "not-worth-it"]);
  assert.match(small.reasons[1], /less than finding out the real figure would cost you \(USD 25, counting your time\)\.$/);

  // With no test planned that measures the input, it says what is missing and stops there.
  const untestable = decide({ ...b, experiments: [], now: NOW });
  assert.deepEqual([untestable.verdict, untestable.cause, untestable.test], ["insufficient-evidence", "sales-only", undefined]);
});

test("the person's own measurement replaces the seller's figure, and the verdict follows what they measured", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "rent-your-gear.example", "promotional", 300);
  const sold = camera(w).run(withCost);
  const a = camera(w).run(withCost, [{ quantity: "rate", result: { kind: "noisy", reading: 62, relSd: 0.15 } }]);
  assert.equal(a.genome.quantities.rate.basis, "tested");
  assert.deepEqual(a.setAside, [], "a figure the person measured needs no seller's figure beside it");
  assert.equal(a.sellerCase, null);
  assert.deepEqual(a.open, []);
  assert.ok(a.sim!.summary.meanNpv < sold.sellerCase!.meanNpv / 3, "62 a day is not 300 a day");
  assert.ok(!audits(a).includes("promotional-only"));
  assert.ok(!a.cause.startsWith("sales-only"));
});

test("one independent source beside a seller's page gives an estimate, and the seller's page barely moves it", () => {
  const alone = new World(null), both = new World(null);
  report(alone, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(both, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(both, "rental.cinema-camera-kit.rate", "rent-your-gear.example", "promotional", 300);
  const a = camera(alone).run(withCost), b = camera(both).run(withCost);
  assert.deepEqual(b.setAside, []);
  assert.ok(b.sim !== null);
  const middle = (x: Assessment): number => x.grounded.find((g) => g.quantity === "rate")!.median;
  assert.ok(middle(b) >= middle(a) && middle(b) < middle(a) * 1.15, `${middle(a)} and ${middle(b)}`);
});

test("a seller's figure for an input that has a usual range moves no number", () => {
  const plain = new World(null), sold = new World(null);
  for (const w of [plain, sold]) {
    report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
    report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  }
  report(sold, "rental.cinema-camera-kit.utilisation", "rent-your-gear.example", "promotional", 0.9, "percent");
  const a = camera(plain).run(withCost), b = camera(sold).run(withCost);
  assert.deepEqual(b.setAside.map((s) => s.quantity), ["utilisation"]);
  assert.deepEqual(b.genome.quantities.utilisation, a.genome.quantities.utilisation, "the usual range stands, untouched");
  assert.equal(b.valuation!.certaintyEquivalent, a.valuation!.certaintyEquivalent);
  assert.deepEqual([b.verdict, b.cause], [a.verdict, a.cause]);
  assert.ok(b.sellerCase!.meanNpv > 2 * b.sim!.summary.meanNpv, "booked nine days in ten, it would look far better");
  // It is said that a figure was found and not used, and that is all it does.
  assert.ok(audits(b, "note").includes("promotional-only") && !audits(a).includes("promotional-only"));
  assert.deepEqual(audits(b, "block"), []);
  assert.ok(!audits(b).includes("unmeasured") || audits(a).includes("unmeasured"));
});

test("a condition that ends the opportunity, confirmed by a credible source, rejects it", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  report(w, "rental.cinema-camera-kit.listing_banned", "platform.example", "official", undefined, "boolean");
  const a = camera(w).run(withCost);
  assert.equal(a.verdict, "reject");
  assert.equal(a.cause, "blocked");
  assert.match(a.reasons[0], /ends it appears to hold/);
});

test("someone without what it takes is told so", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  const a = camera(w, "I have $8,000 in savings and I charge $25 an hour.").run(withCost);
  assert.equal(a.verdict, "reject");
  assert.ok(audits(a, "block").includes("feasibility"));
});

function resale(message: string, second: boolean): Assessment {
  const store = person(message);
  const w = new World(null);
  const g0 = instantiate("resale-arbitrage", { good: "film cameras", buyMarket: "estate sales", sellMarket: "the online marketplace" }, "USD", "test");
  const { genome, fit } = adapt(g0, store.profile);
  report(w, "price.film-cameras.estate-sales", "a.example", "market", 80);
  report(w, "price.film-cameras.the-online-marketplace", "b.example", "market", 190);
  if (second) {
    report(w, "price.film-cameras.estate-sales", "c.example", "community", 85);
    report(w, "price.film-cameras.the-online-marketplace", "d.example", "market", 185);
  }
  const gr = ground(genome, w, NOW);
  return assess({ genome: gr.genome, fit, grounded: gr.grounded, world: w, inputs: decisionInputs(store.profile), now: NOW, sim: SIM });
}
const TRADER = "I have $8,000 in savings and I charge $25 an hour. I can spare 8 hours a week.";

test("with real money at stake, one source per price is not enough, and the cheapest test that settles it is named", () => {
  const a = resale(TRADER, false);
  assert.ok(a.sim!.summary.meanNpv > 0);
  assert.equal(a.bar.tier, 1);
  assert.ok(!a.bar.met);
  assert.equal(a.verdict, "test-first");
  assert.ok(a.cause === "test:bar" || a.cause === "bar:test", a.cause);
  assert.ok(a.test && a.bar.gapQuantities.includes(a.test.measures));
  assert.ok(a.test!.cost < a.bar.stake!);
});

test("a test whose worth cannot be told from the simulation's own noise is not called worth running", () => {
  const a = resale(TRADER, false);
  const best = a.experiments[0];
  assert.ok(a.experiments.every((e) => e.se !== undefined && e.se >= 0), "each test's worth comes with its standard error");
  // The same opportunity that does not pay as it stands: whether a test is named depends on its worth alone.
  const losing = { ...a, valuation: { ...a.valuation!, certaintyEquivalent: -50 }, now: NOW };
  const clear = decide({ ...losing, experiments: [{ ...best, value: best.cost + 60, net: 60, se: 20 }] });
  assert.deepEqual([clear.verdict, clear.test?.id], ["test-first", best.id]);
  const noise = decide({ ...losing, experiments: [{ ...best, value: best.cost + 60, net: 60, se: 90 }] });
  assert.equal(noise.verdict, "reject", "sixty ahead, give or take ninety, is no reason to spend the time");
  assert.equal(noise.test, undefined);
});

test("a second independent source for each price clears the bar", () => {
  const a = resale(TRADER, true);
  assert.ok(a.bar.met, a.bar.gaps.join("; "));
  assert.equal(a.verdict, "pursue-staged");
  assert.equal(a.cause, "clears");
});

test("stock that ties up more money than the person has is rejected", () => {
  const a = resale("I have $300 in savings and I charge $25 an hour. I can spare 8 hours a week.", true);
  assert.equal(a.verdict, "reject");
  assert.ok(audits(a, "block").includes("liquidity"));
});

function rule(price: number, confirmed: boolean, change: (g: Genome) => Genome = (g) => g, more: (w: World) => void = () => {}, also = ""): Assessment {
  const store = person(`I'm a bookkeeper and I charge $30 an hour. I have $20,000 saved. I can do 20 hours a week.${also}`);
  const w = new World(null);
  more(w);
  const g0 = instantiate("requirement-service", { rule: "the e-invoicing rule", who: "small traders", task: "e-invoicing setup", tag: "skill.bookkeeping", windowMonths: 9 }, "USD", "test");
  const adapted = adapt(change(g0), store.profile);
  // How many traders the person can reach is theirs to say; no source is asked.
  const genome = setQuantity(adapted.genome, "affected", 900, "the person said so"), fit = adapted.fit;
  for (const origin of ["a.example", "b.example"]) report(w, "regulation.the-e-invoicing-rule.price", origin, "market", price);
  if (confirmed) report(w, "regulation.the-e-invoicing-rule.in_force", "gov.example", "official", undefined, "boolean");
  const gr = ground(genome, w, NOW);
  return assess({ genome: gr.genome, fit, grounded: gr.grounded, world: w, inputs: decisionInputs(store.profile), now: NOW, sim: SIM });
}

test("an opportunity that rests on a rule nobody has confirmed is watched, not started", () => {
  const a = rule(900, false);
  assert.ok(a.valuation!.certaintyEquivalent > 0);
  assert.equal(a.verdict, "monitor");
  assert.equal(a.cause, "enabler-unconfirmed");
  assert.ok(audits(a, "warn").includes("enabler"));
  assert.notEqual(rule(900, true).verdict, "monitor");
});

test("work that pays less than the person's time is rejected whatever the rule does", () => {
  for (const confirmed of [false, true]) {
    const a = rule(150, confirmed, undefined, undefined, " A spare hour is worth $30 to me.");
    assert.ok(a.sim!.summary.meanNpv < 0);
    assert.equal(a.verdict, "reject");
    assert.equal(a.cause, "not-worth-it");
    assert.equal(a.turnsOnHour, null);
  }
});

test("a rate charged is what a client pays, not what a spare hour is worth: a no that turns on it waits for the person", () => {
  // Before 12 December 2026 this was a flat rejection: the hours were priced at the rate the person bills, as if
  // every spare evening could have been sold at it (docs/CRITIQUE.md, fault 9).
  const a = rule(150, true);
  const said = decisionInputs(person("I charge $30 an hour.").profile).hourlyValue;
  assert.deepEqual([said.value, said.status, said.range], [30, "inferred", { kind: "uniform", min: 0, max: 30 }]);
  assert.ok(a.sim!.summary.meanNpv < 0, "with an hour at the rate, it does not pay");
  assert.ok(a.sim!.summary.meanCashNpv > 0, "the money alone comes out ahead");
  assert.deepEqual([a.verdict, a.cause], ["insufficient-evidence", "person-unknown"]);
  assert.ok(a.turnsOnHour && a.turnsOnHour.under > 0 && a.turnsOnHour.under < 30);
  assert.match(a.reasons[0], /^It takes about \d+ hours of your time over \d+ months\. With an hour charged at USD 30 it does not pay; it does if a spare hour is worth less than about USD \d+ to you\. That price is the rate you charge \("I'm a bookkeeper and I charge \$30 an hour\."\), which is what a client pays for an hour\./);
  // The break-even it names is the real one: said just under it, the work is worth doing; said just over, it is
  // not, and neither answer leaves anything waiting on the person.
  const under = Math.floor(a.turnsOnHour.under) - 2, over = Math.ceil(a.turnsOnHour.under) + 2;
  const cheap = rule(150, true, undefined, undefined, " A spare hour is worth $" + under + " to me.");
  assert.equal(decisionInputs(person("I charge $30 an hour. A spare hour is worth $" + under + " to me.").profile).hourlyValue.status, "confirmed");
  assert.notEqual(cheap.verdict, "reject");
  assert.notEqual(cheap.cause, "person-unknown");
  assert.ok(cheap.valuation!.certaintyEquivalent > 0);
  const dear = rule(150, true, undefined, undefined, " A spare hour is worth $" + over + " to me.");
  assert.ok(dear.valuation!.certaintyEquivalent <= 0 && dear.verdict !== "pursue-staged" && dear.cause !== "person-unknown" && dear.turnsOnHour === null);
  // Work that loses money before a single hour is counted is not the person's to settle: it is dropped as before.
  const hopeless = rule(20, true);
  assert.ok(hopeless.sim!.summary.meanCashNpv <= 0 || hopeless.turnsOnHour === null);
  assert.equal(hopeless.verdict, "reject");
});

test("a closed window and a plan with no costs are blocked", () => {
  const store = person(TRADER);
  const inputs = decisionInputs(store.profile);
  const closed = miniGenome({ timing: { closes: "2026-03-01", note: "ended" }, effort: [{ name: "work", hoursPerMonth: "5", from: 0 }] });
  const fit = adapt(closed, store.profile).fit;
  const a = assess({ genome: closed, fit, grounded: [], world: new World(null), inputs, now: NOW, sim: SIM });
  assert.equal(a.verdict, "reject");
  assert.ok(audits(a, "block").includes("expiry"));

  const free = miniGenome({ cashflow: [{ name: "sales", kind: "inflow", category: "revenue", amount: "revenue", every: "month", from: 1 }] });
  const b = assess({ genome: free, fit: adapt(free, store.profile).fit, grounded: [], world: new World(null), inputs, now: NOW, sim: SIM });
  assert.equal(b.verdict, "reject");
  assert.ok(audits(b, "block").includes("missing-cost"));
});

test("the pessimist's version moves only inputs nobody has measured, each the way that hurts", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  const a = camera(w).run(withCost);
  const overrides = stressOverrides(a.genome, a.swings, a.grounded);
  assert.ok(!("rate" in overrides), "a measured input keeps its evidence");
  assert.ok(!("running_cost" in overrides), "what the person said is not second-guessed");
  assert.ok(Object.keys(overrides).length > 0);
  assert.ok(a.stress!.meanNpv < a.sim!.summary.meanNpv);
});

test("a figure that rests on one report is not a measured one: the pessimist's version takes it at its unfavourable end", () => {
  const one = new World(null);
  report(one, "rental.cinema-camera-kit.rate", "forum.example", "community", 60);
  const a = camera(one).run(withCost);
  assert.equal(a.grounded.find((g) => g.quantity === "rate")!.origins, 1);
  const lone = stressOverrides(a.genome, a.swings, a.grounded);
  assert.ok("rate" in lone, "one report is a lead, not a measurement");
  assert.ok((lone.rate as number) < distQuantile(a.genome.quantities.rate.dist!, 0.5), "a price is taken low, which is the way that hurts");
  assert.equal(lone.rate, distQuantile(a.genome.quantities.rate.dist!, 0.2));
  assert.match(a.findings.find((f) => f.audit === "single-origin")!.text, /The unfavourable case takes it at a bad value/);

  // The same post copied on a second site is still one report.
  const copied = new World(null);
  report(copied, "rental.cinema-camera-kit.rate", "forum.example", "community", 60);
  report(copied, "rental.cinema-camera-kit.rate", "forum.example", "community", 60);
  const c = camera(copied).run(withCost);
  assert.ok("rate" in stressOverrides(c.genome, c.swings, c.grounded));

  // A second independent source makes it a measured figure, which keeps its evidence.
  const two = new World(null);
  report(two, "rental.cinema-camera-kit.rate", "forum.example", "community", 60);
  report(two, "rental.cinema-camera-kit.rate", "listings.example", "market", 63);
  const b = camera(two).run(withCost);
  assert.ok(!("rate" in stressOverrides(b.genome, b.swings, b.grounded)));

  // The assessment's own pessimist's version uses the rule: it is lower than it would be with the report taken as measured.
  const asMeasured = simulate(a.genome, econContext(decisionInputs(person(OWNER).profile)), { ...SIM, overrides: stressOverrides(a.genome, a.swings) }).summary.meanNpv;
  assert.ok(a.stress!.meanNpv < asMeasured);
  assert.deepEqual(a.stressedDespiteEvidence, [{ quantity: "rate", why: "one-report" }]);
  assert.deepEqual(b.stressedDespiteEvidence, []);
});

test("two reports that contradict each other do not confirm each other: the pessimist's version takes that figure at its unfavourable end too", () => {
  // A listing at 60 a day and a forum post at 300: further apart than their own uncertainty explains.
  const split = new World(null);
  report(split, "rental.cinema-camera-kit.rate", "listings.example", "market", 60);
  report(split, "rental.cinema-camera-kit.rate", "forum.example", "community", 300);
  assert.equal(split.estimate("rental.cinema-camera-kit.rate")!.contradicted, true);
  const a = camera(split).run(withCost);
  const rate = a.grounded.find((g) => g.quantity === "rate")!;
  assert.equal(rate.origins, 2);
  assert.equal(rate.contradicted, true);
  const overrides = stressOverrides(a.genome, a.swings, a.grounded);
  assert.equal(overrides.rate, distQuantile(a.genome.quantities.rate.dist!, 0.2));
  assert.deepEqual(a.stressedDespiteEvidence, [{ quantity: "rate", why: "contradicted" }]);
  assert.match(a.findings.find((f) => f.audit === "contradiction")!.text, /^Sources disagree: .*\. The unfavourable case takes the figure at a bad value, and the verdict has to hold there too$/);

  // Two reports that agree are a measured figure, and nothing is said about a bad value.
  const agreed = new World(null);
  report(agreed, "rental.cinema-camera-kit.rate", "listings.example", "market", 60);
  report(agreed, "rental.cinema-camera-kit.rate", "forum.example", "community", 66);
  assert.equal(agreed.estimate("rental.cinema-camera-kit.rate")!.contradicted, false);
  const b = camera(agreed).run(withCost);
  assert.equal(b.grounded.find((g) => g.quantity === "rate")!.contradicted, undefined);
  assert.ok(!("rate" in stressOverrides(b.genome, b.swings, b.grounded)));
  assert.equal(b.findings.find((f) => f.audit === "contradiction"), undefined);
});

test("the stake is what can be lost before the first chance to stop", () => {
  const store = person(TRADER);
  const ctx = econContext(decisionInputs(store.profile));
  const g = miniGenome({
    effort: [{ name: "running it", hoursPerMonth: "6", from: 0 }],
    stages: [{ id: "try", name: "Try it", description: "A month.", from: 0, months: 1, passIf: "price > 50", resolves: ["price"], reversible: true }],
    quantities: { ...miniGenome().quantities, price: { dist: { kind: "normal", mean: 100, sd: 60 }, label: "Price", basis: "assumption" } },
  });
  const sim = simulate(g, ctx, SIM);
  const early = stake(g, ctx, sim, SIM);
  const committed = stake({ ...g, stages: [{ ...g.stages[0], reversible: false }] }, ctx, sim, SIM);
  assert.ok(early.cash >= 1200 - 1e-6, "the setup cost is spent before the gate");
  assert.ok(committed.cash >= early.cash);
  assert.ok(early.hours > 0 && committed.hours > early.hours, "hours are counted beside the money, not inside it");
  assert.ok(tornado(sim).length > 0);
});

test("hours cannot be lost the way savings can: an outcome that is poor only in hours is no ruin and breaks no limit on losses", () => {
  // Forty hours a month for a year, at the $50 the person puts on an hour, comes to far more than their savings.
  // Every draw still leaves them with more money than they began with. Before 12 December 2026 the hours were
  // taken off each draw first, so most draws counted as losing everything (docs/CRITIQUE.md, fault 9).
  const HOURS = "I have $6,000 in savings and I charge $50 an hour. I can spare 10 hours a week. I can afford to lose $300. A spare hour is worth $50 to me.";
  const hoursOnly = (setup: number): { a: Assessment; cash: Float64Array; npv: Float64Array; gamma: number } => {
    const store = person(HOURS);
    const inputs = decisionInputs(store.profile);
    const base = miniGenome().quantities;
    const { genome, fit } = adapt(miniGenome({
      quantities: { ...base, setup: { ...base.setup, dist: { kind: "fixed", value: setup } }, price: { ...base.price, dist: { kind: "normal", mean: 100, sd: 20 } } },
      effort: [{ name: "doing it", hoursPerMonth: "40", from: 0 }],
    }), store.profile);
    const sim = simulate(genome, econContext(inputs), SIM);
    return { a: assess({ genome, fit, grounded: [], world: new World(null), inputs, now: NOW, sim: SIM }), cash: sim.cashNpv, npv: sim.npv, gamma: inputs.riskAversion.value };
  };
  const { a, cash, npv, gamma } = hoursOnly(100);
  const v = a.valuation!;
  assert.ok(Math.min(...cash) > 0, "no draw loses money");
  assert.ok(expectedShortfall(npv, 0.1) < -6000, "with the hours priced in, the worst tenth is below all their savings");
  assert.equal(v.pRuin, 0);
  assert.ok(v.shortfall10 > 0, "the worst tenth is counted in money");
  close(v.timeCost, a.sim!.summary.meanCashNpv - a.sim!.summary.meanNpv, 1e-6);
  // No draw covers its hours and none loses money, so nothing is weighed against the savings: the worth is the
  // plain average after hours, and no allowance for risk is taken on hours.
  assert.ok(Math.max(...npv) < 0);
  close(v.certaintyEquivalent, a.sim!.summary.meanNpv, 1e-6);
  assert.ok(certaintyEquivalent(6000, npv, gamma).pRuin > 0.9, "the old rule counted nearly every draw as losing everything");
  // The hours are still charged in full: it is turned down because it does not pay, not because it is dangerous.
  assert.deepEqual([a.verdict, a.cause], ["reject", "not-worth-it"]);
  assert.ok(!audits(a).includes("affordable-loss") && !audits(a).includes("liquidity"));
  assert.deepEqual([a.bar.stake, a.bar.atRiskShare], [0, 0]);
  assert.ok(a.bar.hours! > 400 && a.bar.timeShare! > 0.2 && a.bar.tier === 2, "most of a year of spare hours is a lot to put in on thin evidence, and the bar says so");

  // Money that can be lost is still held against the limit the person gave.
  const dear = hoursOnly(9000).a;
  assert.ok(audits(dear, "block").includes("affordable-loss"));
  assert.match(dear.reasons.join(" "), /In the worst tenth of outcomes it loses about USD 4,\d{3}, more than the USD 300 you said you can afford to lose\./);
  assert.ok(dear.valuation!.pRuin > 0 && dear.bar.stake! > 4000);
});

test("work that covers its hours in every outcome is never worth less than nothing, and a better outcome never lowers the worth", () => {
  // A service that sells well takes many hours and brings in much money; one that sells nothing takes no hours and
  // brings in nothing. On 12 December 2026 the allowance for risk was first taken on the takings before the hours,
  // with the hours then charged at their average. Against small savings that made such work "not worth the risk"
  // although no outcome loses a pound or leaves an hour unpaid (docs/EXPERIMENTS.md, E11, first measurement).
  const inputs = decisionInputs(person("I have $3,000 in savings. A spare hour is worth $30 to me.").profile);
  const gamma = inputs.riskAversion.value, floor = 3000 * 0.02;
  assert.ok(gamma > 0);
  const cash = Float64Array.from([0, 0, 37_000, 37_000, 37_000, 37_000, 37_000, 37_000, 37_000, 37_000]);
  const npv = Float64Array.from(cash, (c) => (c > 0 ? 7_000 : 0)); // a thousand hours at $30 where it sells
  const v = value({ npv, cashNpv: cash }, inputs);
  assert.ok(!v.riskNeutral && v.pRuin === 0);
  assert.ok(v.certaintyEquivalent > 0 && v.certaintyEquivalent < 5_600, "between nothing and the average after hours");
  close(v.certaintyEquivalent, certaintyEquivalent(3000, npv, gamma).ce, 1e-9);
  assert.ok(certaintyEquivalent(3000, cash, gamma).ce - v.timeCost < 0, "the rule tried first put it below nothing");

  // The same three rules on outcomes drawn at random: money results from a loss of $6,000 to a gain of $14,000,
  // hours worth up to $8,000.
  let s = 20261212;
  const rnd = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const mean = (a: Float64Array): number => a.reduce((t, x) => t + x, 0) / a.length;
  const worth = (c: Float64Array, net: Float64Array) => value({ npv: net, cashNpv: c }, inputs);
  for (let k = 0; k < 200; k++) {
    const n = 40, c = new Float64Array(n), t = new Float64Array(n);
    for (let i = 0; i < n; i++) { c[i] = (rnd() - 0.3) * 20_000; t[i] = rnd() * 8_000; }
    const net = Float64Array.from(c, (x, i) => x - t[i]);
    const base = worth(c, net);
    // Only money gone is ruin, however many hours went with it.
    assert.equal(base.pRuin, c.filter((x) => 3000 + x <= floor).length / n);
    if (base.pRuin === 0) assert.ok(base.certaintyEquivalent <= mean(net) + 1e-6, "never above the plain average");
    // One outcome made better, first in money, then in hours: the worth does not fall.
    const j = Math.floor(rnd() * n), more = rnd() * 3000;
    const richer = Float64Array.from(c), richerNet = Float64Array.from(net);
    richer[j] += more; richerNet[j] += more;
    assert.ok(worth(richer, richerNet).certaintyEquivalent >= base.certaintyEquivalent - 1e-6);
    const quicker = Float64Array.from(net);
    quicker[j] += Math.min(more, t[j]);
    assert.ok(worth(c, quicker).certaintyEquivalent >= base.certaintyEquivalent - 1e-6);
    // Takings that cover the hours in every outcome: never below nothing.
    const covering = Float64Array.from(t, (x) => x + rnd() * 5000);
    assert.ok(worth(covering, Float64Array.from(covering, (x, i) => x - t[i])).certaintyEquivalent >= 0);
  }
  // With nothing known of the person's savings there is no allowance for risk: the plain average after hours.
  const unknown = decisionInputs(person("A spare hour is worth $30 to me.").profile);
  assert.deepEqual([value({ npv, cashNpv: cash }, unknown).riskNeutral, value({ npv, cashNpv: cash }, unknown).certaintyEquivalent], [true, 5_600]);
});

test("the evidence asked for follows the larger of two shares: of the person's money, and of a year of their spare hours", () => {
  const priced = (): World => {
    const w = new World(null);
    report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
    report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
    return w;
  };
  const some = camera(priced()).run(withCost);
  const few = camera(priced(), OWNER.replace("8 hours a week", "1 hour a week")).run(withCost);
  // The same listing: about ten hours before the first exit, and no money in it, either time.
  assert.deepEqual([few.bar.stake, some.bar.stake], [0, 0]);
  close(few.bar.hours!, some.bar.hours!, 1e-9);
  assert.equal(some.bar.tier, 0);
  // For someone with an hour a week to spare, those hours are a fifth of a year's worth, and that asks for more.
  close(few.bar.timeShare!, few.bar.hours! / 52, 1e-9);
  assert.ok(few.bar.timeShare! >= 0.05 && few.bar.timeShare! <= 0.2);
  assert.equal(few.bar.tier, 1);
  assert.ok(!few.bar.met);
  assert.notEqual(few.verdict, "pursue-staged");
  // What starting would cost, with the hours priced as a test's hours are, is what a test's cost is held against.
  close(some.bar.outlay!, some.bar.hours! * 25, 1e-6);
});

test("nothing is recommended on time counted as free, or on capital nobody stated", () => {
  // The same resale that is worth starting for someone whose time and capital are known.
  const noRate = resale("I have $8,000 in savings. I can spare 8 hours a week.", true);
  assert.ok(noRate.sim!.summary.meanHours >= 20);
  assert.equal(noRate.verdict, "insufficient-evidence");
  assert.match(noRate.reasons[0], /I do not know what an hour of your time is worth\. It beats doing nothing only if that is under about USD \d+\. The figures count your time as free\./);

  const noCapital = resale("I charge $25 an hour. I can spare 8 hours a week.", true);
  assert.ok(noCapital.sim!.summary.peakCapitalP90 > 0);
  assert.equal(noCapital.verdict, "insufficient-evidence");
  assert.match(noCapital.reasons.join(" "), /I do not know how much you could put to work/);
});

test("a warning never stands beside a go-ahead without condition, and a note moves nothing", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  const a = camera(w).run(withCost);
  assert.deepEqual(audits(a, "warn"), [], "a single source, an unmeasured input and the like are notes: the numbers already allow for them");
  // The same opportunity with the unfavourable case left out, so that nothing but the findings stands in its way.
  const base = { ...a, stress: null, now: NOW };
  const clear = decide(base);
  assert.equal(clear.cause, "clears");
  assert.match(clear.reasons[0], /survived the checks/);
  const firm = (g: Genome): Genome => ({ ...g, stages: g.stages.map((s, i) => (i === 0 ? { ...s, reversible: false } : s)) });
  const found = (audit: string, severity: "warn" | "note", change: (g: Genome) => Genome = (g) => g): ReturnType<typeof decide> =>
    decide({ ...base, genome: change(a.genome), findings: [...a.findings, { audit, severity, text: `finding: ${audit}` }] });
  const expected = { ask: ["insufficient-evidence", "person-unknown"], watch: ["monitor", "enabler-unconfirmed"], doubt: ["pursue-staged", "doubted-reversible"] };
  for (const [audit, effect] of Object.entries(WARNING)) {
    const d = found(audit, "warn");
    assert.deepEqual([d.verdict, d.cause], expected[effect], audit);
    assert.ok(d.reasons.includes(`finding: ${audit}`), `${audit}: the warning is given as a reason`);
    assert.ok(!d.reasons.some((r) => /survived the checks/.test(r)), `${audit}: nothing is said to have survived`);
    assert.deepEqual(found(audit, "note"), clear, `${audit}: as a note it moves nothing`);
    if (effect === "doubt") assert.deepEqual([found(audit, "warn", firm).verdict, found(audit, "warn", firm).cause], ["insufficient-evidence", "doubted"], `${audit}: a first step that cannot be undone is not advised under a doubt`);
  }
  // Where the unfavourable case already limits it to a first stage, the doubt is said with it.
  const both = decide({ ...a, now: NOW, findings: [...a.findings, { audit: "persistence", severity: "warn", text: "finding: persistence" }] });
  assert.equal(both.cause, "stressed-reversible");
  assert.ok(both.reasons.includes("finding: persistence"));
});

test("a test worth more than it costs comes first even where the opportunity clears as it stands (E12)", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  const a = camera(w).run(withCost);
  const base = { ...a, stress: null, now: NOW };
  const ask = { id: "ask-owners", name: "ask three owners what they charge", measures: "rate", value: 160, cost: 100, net: 60, se: 20, days: 2 };
  assert.equal(decide({ ...base, experiments: [] }).cause, "clears");
  const first = decide({ ...base, experiments: [ask] });
  assert.deepEqual([first.verdict, first.cause, first.test?.id], ["test-first", "test:worth", "ask-owners"]);
  assert.match(first.reasons[1], /expected to beat doing nothing as it stands, but the answer is expected to save or add more than the test costs/);
  // A worth that chance alone could explain moves nothing.
  assert.equal(decide({ ...base, experiments: [{ ...ask, se: 90 }] }).cause, "clears");
});

test("what the figures cannot settle holds the go-ahead: a licence nobody confirmed, a cost left out, a condition that may have ended it", () => {
  const plain = rule(900, true);
  assert.deepEqual(audits(plain, "warn"), []);

  // Whether the person is allowed is never assumed, so it is theirs to say before anything else.
  const licence = rule(900, true, (g) => ({ ...g, requirements: [...g.requirements, { id: "licence", tag: "eligibility.tax-agent", description: "a tax agent's licence", critical: true, eligibility: true }] }));
  assert.deepEqual([licence.verdict, licence.cause], ["insufficient-evidence", "person-unknown"]);
  assert.match(licence.reasons[0], /Whether you are allowed is not confirmed: a tax agent's licence\./);

  // With none of the person's time counted the figures look very good, and say less.
  const free = rule(900, true, (g) => ({ ...g, effort: [] }));
  assert.ok(free.valuation!.certaintyEquivalent > plain.valuation!.certaintyEquivalent);
  assert.deepEqual([free.verdict, free.cause], ["pursue-staged", "doubted-reversible"]);
  assert.match(free.reasons[0], /the checks left \d doubts that the figures cannot settle/);
  assert.ok(free.reasons.includes("None of your own time is counted."));
  assert.ok(free.reasons.some((r) => /more than three times everything put in/.test(r)));
  assert.match(free.reasons.at(-1)!, /can be undone\. Go that far and no further/);
  assert.ok(!free.reasons.some((r) => /survived the checks/.test(r)));

  // One forum post says the rule was withdrawn. That is not enough to reject it, and too much to start on.
  const maybe = rule(900, true, (g) => g, (w) => report(w, "regulation.the-e-invoicing-rule.delayed", "forum.example", "community", undefined, "boolean"));
  assert.ok(maybe.findings.some((f) => f.audit === "kill-condition" && f.severity === "warn"), JSON.stringify(maybe.findings.map((f) => [f.audit, f.severity])));
  assert.deepEqual([maybe.verdict, maybe.cause], ["monitor", "enabler-unconfirmed"]);
  assert.match(maybe.reasons[0], /would end it may hold/);
});

// ---- The answer without the test (docs/adr/0016-the-answer-without-the-test.md) -------------------------------

const LEAD = "If you would rather not run the test,";
const noTests = (g: Genome): Genome => ({ ...withCost(g), experiments: [] });

test("a verdict to test first also says what to do without the test: the same plan with no test on its list", () => {
  const nothing = new World(null);
  const sold = new World(null);
  report(sold, "rental.cinema-camera-kit.rate", "rent-your-gear.example", "promotional", 300);
  for (const [w, first, bare] of [[nothing, "open-input:test", "open-input"], [sold, "sales-only:test", "sales-only"]] as const) {
    const a = camera(w).run(withCost);
    assert.deepEqual([a.verdict, a.cause], ["test-first", first]);
    // The plan as it would be judged if no test existed for it. Nothing else about it differs.
    const b = camera(w).run(noTests);
    assert.notEqual(b.verdict, "test-first");
    assert.deepEqual([a.untested!.verdict, a.untested!.cause], [b.verdict, b.cause]);
    assert.deepEqual([a.untested!.verdict, a.untested!.cause], ["insufficient-evidence", bare]);
    assert.equal(a.untested!.advice, `${LEAD} there is nothing to decide on: with no figure to start from, no estimate can be made. Commit nothing to it.`);
    // A seller's figure is not acted on for want of a test either.
    assert.equal(b.untested, null, "only a verdict to test first carries one");
  }
});

test("without the test, an opportunity that clears as it stands is a go-ahead on its first stage, and one that does not is not", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  const a = camera(w).run(withCost);
  const base = { ...a, stress: null, now: NOW };
  const ask = { id: "ask-owners", name: "ask three owners what they charge", measures: "rate", value: 160, cost: 100, net: 60, se: 20, days: 2 };
  const stage = a.genome.stages[0];
  assert.ok(stage.reversible);
  const both = (d: Parameters<typeof decide>[0]): [string, string, string] => { const u = withoutTest(d); return [decide(d).cause, u.verdict, u.cause]; };

  // It clears, and a test is worth more than it costs: test first, and failing that, start.
  assert.deepEqual(both({ ...base, experiments: [ask] }), ["test:worth", "pursue-staged", "clears"]);
  assert.equal(withoutTest({ ...base, experiments: [ask] }).advice, `It clears as it stands. ${LEAD} start with the first stage only: ${stage.name}.`);

  // It turns negative in the unfavourable case. The first stage can be undone, so it is as far as to go.
  const bad = { ...base, stress: { ...a.sim!.summary, meanNpv: -100 }, experiments: [ask] };
  assert.deepEqual(both(bad), ["test:stress", "pursue-staged", "stressed-reversible"]);
  assert.equal(withoutTest(bad).advice, `${LEAD} go as far as the first stage ("${stage.name}"), which can be undone, and no further: it turns negative if the unmeasured inputs come out badly.`);
  // Where the first step cannot be undone, the unfavourable case is a reason to leave it.
  const fixed = { ...bad, genome: { ...a.genome, stages: [{ ...stage, reversible: false }, ...a.genome.stages.slice(1)] } };
  assert.deepEqual(both(fixed), ["test:stress", "reject", "stressed-irreversible"]);
  assert.match(withoutTest(fixed).advice, /^If you would rather not run the test, leave this one: it turns negative .* its first step cannot be undone\.$/);

  // It does not pay as it stands, and only the test's answer could change that.
  const losing = { ...base, valuation: { ...a.valuation!, certaintyEquivalent: -50, riskNeutral: true }, experiments: [ask] };
  assert.deepEqual(both(losing), ["test:value", "reject", "not-worth-it"]);
  assert.equal(withoutTest(losing).advice, `${LEAD} leave this one: as it stands it is not expected to beat doing nothing.`);
  // The same where the average is positive and the risk to the person's money is what sinks it.
  const risky = { ...losing, valuation: { ...losing.valuation, riskNeutral: false } };
  assert.ok(a.sim!.summary.meanNpv > 0);
  assert.deepEqual(both(risky), ["test:value", "reject", "not-worth-the-risk"]);
  assert.equal(withoutTest(risky).advice, `${LEAD} leave this one: the average is positive, but not by enough to be worth the risk to your money.`);

  // Too little evidence for what is at stake: the bar is not lowered because the person would rather not test.
  const thin = { ...base, bar: { ...a.bar, met: false, gaps: ["one source for the daily rate"], gapQuantities: ["rate"] }, experiments: [ask] };
  assert.deepEqual(both(thin), ["test:bar", "insufficient-evidence", "bar:no-test"]);
  assert.equal(withoutTest(thin).advice, `${LEAD} commit nothing yet: the evidence is not enough for what is at stake.`);

  // Worth a look only for what the test might add: without it, too small to act on.
  const small = { ...base, valuation: { ...a.valuation!, certaintyEquivalent: 500 }, material: 1000, experiments: [{ ...ask, value: 2100, net: 2000 }] };
  assert.deepEqual(both(small), ["test:worth", "reject", "too-small"]);
  assert.match(withoutTest(small).advice, /leave this one: as it stands it comes out ahead by too little/);

  // A doubt the figures cannot settle stays a doubt.
  const doubted = { ...base, findings: [...a.findings, { audit: "persistence" as const, severity: "warn" as const, text: "finding: persistence" }], experiments: [ask] };
  assert.deepEqual(both(doubted), ["test:worth", "pursue-staged", "doubted-reversible"]);
  assert.match(withoutTest(doubted).advice, /go as far as the first stage .* and no further: the checks left a doubt/);
});

test("no verdict but a test carries an answer without one, and the answer never moves the verdict", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "a.example", "market", 60);
  report(w, "rental.cinema-camera-kit.rate", "b.example", "market", 66);
  const a = camera(w).run(withCost);
  assert.equal(a.untested === null, a.verdict !== "test-first");
  const again = camera(w).run(noTests);
  assert.equal(again.untested, null);
  if (a.verdict === "test-first") assert.deepEqual([a.untested!.verdict, a.untested!.cause], [again.verdict, again.cause]);
});

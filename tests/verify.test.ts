import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world/world.ts";
import type { SourceKind, ClaimUnit } from "../src/world/types.ts";
import { instantiate } from "../src/genome/templates.ts";
import { adapt, ground, setQuantity } from "../src/genome/ops.ts";
import type { Genome } from "../src/genome/types.ts";
import { ProfileStore, decisionInputs } from "../src/profile/profile.ts";
import { assess, decide, econContext, stake, stressOverrides } from "../src/verify/assess.ts";
import { WARNING } from "../src/verify/audit.ts";
import { withResults, type TestResult } from "../src/genome/tested.ts";
import type { Assessment } from "../src/verify/types.ts";
import { simulate } from "../src/econ/simulate.ts";
import { tornado } from "../src/econ/sensitivity.ts";
import { miniGenome } from "./helpers.ts";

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
  assert.ok(a.bar.stake !== null && a.bar.stake > 0, "time put in before the first exit is a stake");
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

function rule(price: number, confirmed: boolean, change: (g: Genome) => Genome = (g) => g, more: (w: World) => void = () => {}): Assessment {
  const store = person("I'm a bookkeeper and I charge $30 an hour. I have $20,000 saved. I can do 20 hours a week.");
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
    const a = rule(150, confirmed);
    assert.ok(a.sim!.summary.meanNpv < 0);
    assert.equal(a.verdict, "reject");
    assert.equal(a.cause, "not-worth-it");
  }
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
  const overrides = stressOverrides(a.genome, a.swings);
  assert.ok(!("rate" in overrides), "a measured input keeps its evidence");
  assert.ok(!("running_cost" in overrides), "what the person said is not second-guessed");
  assert.ok(Object.keys(overrides).length > 0);
  assert.ok(a.stress!.meanNpv < a.sim!.summary.meanNpv);
});

test("the stake is what can be lost before the first chance to stop", () => {
  const store = person(TRADER);
  const ctx = econContext(decisionInputs(store.profile));
  const g = miniGenome({
    stages: [{ id: "try", name: "Try it", description: "A month.", from: 0, months: 1, passIf: "price > 50", resolves: ["price"], reversible: true }],
    quantities: { ...miniGenome().quantities, price: { dist: { kind: "normal", mean: 100, sd: 60 }, label: "Price", basis: "assumption" } },
  });
  const sim = simulate(g, ctx, SIM);
  const early = stake(g, ctx, sim, SIM);
  const committed = stake({ ...g, stages: [{ ...g.stages[0], reversible: false }] }, ctx, sim, SIM);
  assert.ok(early > 0);
  assert.ok(early >= 1200 - 1e-6, "the setup cost is spent before the gate");
  assert.ok(committed >= early);
  assert.ok(tornado(sim).length > 0);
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

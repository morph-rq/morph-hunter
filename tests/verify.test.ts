import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world/world.ts";
import type { SourceKind, ClaimUnit } from "../src/world/types.ts";
import { instantiate } from "../src/genome/templates.ts";
import { adapt, ground, setQuantity } from "../src/genome/ops.ts";
import type { Genome } from "../src/genome/types.ts";
import { ProfileStore, decisionInputs } from "../src/profile/profile.ts";
import { assess, econContext, stake, stressOverrides } from "../src/verify/assess.ts";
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

function camera(w: World, message = OWNER): { run: (g?: (x: Genome) => Genome) => Assessment; world: World } {
  const store = person(message);
  const g0 = instantiate("capacity-rental", { asset: "cinema camera kit", tag: "asset.camera", unit: "day", capacity: 20 }, "USD", "test");
  const { genome, fit } = adapt(g0, store.profile);
  return {
    world: w,
    run: (change = (x) => x) => {
      const gr = ground(change(genome), w, NOW);
      return assess({ genome: gr.genome, fit, grounded: gr.grounded, world: w, inputs: decisionInputs(store.profile), now: NOW, sim: SIM });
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

test("an attractive figure only a seller vouches for is neither accepted nor taken as proof against", () => {
  const w = new World(null);
  report(w, "rental.cinema-camera-kit.rate", "rent-your-gear.example", "promotional", 300);
  const a = camera(w).run(withCost);
  assert.ok(a.sim!.summary.meanNpv > 5000, "on the seller's figure it looks excellent");
  assert.equal(a.verdict, "insufficient-evidence");
  assert.equal(a.cause, "sales-only");
  assert.ok(audits(a, "block").includes("promotional-only"));
  assert.ok(!a.bar.met);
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

function rule(price: number, confirmed: boolean): Assessment {
  const store = person("I'm a bookkeeper and I charge $30 an hour. I have $20,000 saved. I can do 20 hours a week.");
  const w = new World(null);
  const g0 = instantiate("requirement-service", { rule: "the e-invoicing rule", who: "small traders", task: "e-invoicing setup", tag: "skill.bookkeeping", windowMonths: 9 }, "USD", "test");
  const adapted = adapt(g0, store.profile);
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

import { test } from "node:test";
import assert from "node:assert/strict";
import { EventLog, fixedClock } from "../src/store/log.ts";
import { World } from "../src/world/world.ts";
import type { SourceKind } from "../src/world/types.ts";
import { TEMPLATES, instantiate } from "../src/genome/templates.ts";
import { adapt, claimKeys, cohortWords, complements, ground, leverVariants, openQuantities, recombine, setQuantity, similarity, validate } from "../src/genome/ops.ts";
import { simulate } from "../src/econ/simulate.ts";
import { distMean, distQuantile } from "../src/econ/dist.ts";
import type { Genome } from "../src/genome/types.ts";
import type { Profile, Resource } from "../src/profile/types.ts";
import { close, miniGenome, PLAIN } from "./helpers.ts";

const BINDINGS: Record<string, Record<string, string | number>> = {
  "capacity-rental": { asset: "RTX 4090 workstation", tag: "compute.gpu", unit: "hour", capacity: 500 },
  "skill-service": { skill: "bookkeeping", tag: "skill.bookkeeping", buyer: "local shops" },
  "audience-product": { audience: "newsletter readers", tag: "audience.newsletter", size: 4000, product: "a template pack" },
  "resale-arbitrage": { good: "film cameras", buyMarket: "estate sales", sellMarket: "the online marketplace" },
  "requirement-service": { rule: "the e-invoicing rule", who: "small traders", task: "file invoices electronically", tag: "skill.bookkeeping", windowMonths: 9 },
  "cost-collapse-service": { job: "product photos", buyer: "small online shops", technology: "image generation", tag: "skill.design" },
};
const CTX = { hourlyValue: 20, discountRate: 0.05, taxRate: 0.2, weeklyHours: 10, liquidCapital: 5000 };

function res(tag: string, patch: Partial<Resource> = {}): Resource {
  return { id: tag, kind: "asset", tag, label: tag, status: "confirmed", source: { kind: "message" }, at: "2026-01-01T00:00:00Z", ...patch };
}
function profile(...resources: Resource[]): Profile { return { resources, retracted: [] }; }
function filled(g: Genome, value = 100): Genome {
  let out = g;
  for (const name of openQuantities(g)) out = setQuantity(out, name, name.includes("running") || name.includes("buy") ? value * 0.2 : value, "test");
  return out;
}
function world(): World { return new World(new EventLog(null, fixedClock("2026-01-01T00:00:00Z"))); }
function report(w: World, key: string, origin: string, kind: SourceKind, value: number): void {
  const s = w.addSource({ title: `${origin} ${key} ${value}`, origin, kind, publishedAt: "2026-01-01T00:00:00Z", retrievedAt: "2026-01-01T00:00:00Z" });
  w.addEvidence(key, { sourceId: s.id, quote: `value ${value}`, value, stance: "supports", verified: true });
}

test("every template builds a valid genome whose money amounts start open", () => {
  for (const [id, template] of Object.entries(TEMPLATES)) {
    const g = instantiate(id, BINDINGS[id], "USD", "test");
    assert.deepEqual(validate(g), [], `${id} is valid`);
    const open = openQuantities(g);
    assert.ok(open.length >= 1, `${id} leaves at least one amount open`);
    for (const name of open) {
      const q = g.quantities[name];
      assert.ok((q.claim && q.question) || q.userKnows, `${id}.${name} says how it can be found out, or that only the person knows`);
    }
    assert.throws(() => simulate(g, CTX, { n: 50 }), /still open/, `${id} cannot be valued while amounts are open`);
    const sim = simulate(filled(g), CTX, { n: 400 });
    assert.ok(Number.isFinite(sim.summary.meanNpv), `${id} simulates once filled`);
    assert.ok(g.persistence.length > 0 && g.experiments.length > 0 && g.stages.length > 0, `${id} explains itself and can be tested`);
    assert.equal(template.id, id);
  }
});

test("the same binding always gives the same genome id; a different one does not", () => {
  const a = instantiate("skill-service", BINDINGS["skill-service"], "USD", "test");
  const b = instantiate("skill-service", BINDINGS["skill-service"], "USD", "test");
  const c = instantiate("skill-service", { ...BINDINGS["skill-service"], buyer: "dentists" }, "USD", "test");
  assert.equal(a.id, b.id);
  assert.notEqual(a.id, c.id);
});

test("validate names what is wrong", () => {
  const bad = miniGenome({
    quantities: { ...miniGenome().quantities, loop: { formula: "nothing * 2", label: "x", basis: "assumption" }, hourly_value: { dist: { kind: "fixed", value: 1 }, label: "x", basis: "assumption" } },
    cashflow: [{ name: "odd", kind: "inflow", category: "revenue", amount: "units *", every: "month", from: 3, to: 1 }],
    experiments: [{ id: "x", name: "x", description: "x", measures: "revenue", kind: "binomial", cost: 0, days: 1, hours: 1 }],
  });
  const problems = validate(bad).join("\n");
  assert.match(problems, /reads unknown "nothing"/);
  assert.match(problems, /"hourly_value" is reserved/);
  assert.match(problems, /cash line "odd"/);
  assert.match(problems, /bad month range/);
  assert.match(problems, /measures a derived quantity/);
  assert.deepEqual(validate(miniGenome()), []);
});

test("expressions can read facts about the person", () => {
  const g = miniGenome({
    quantities: { ...miniGenome().quantities, room: { formula: "weekly_hours * 4 + liquid_capital / 1000 + hourly_value", label: "x", basis: "assumption" } },
    cashflow: [{ name: "x", kind: "inflow", category: "revenue", amount: "room", every: "once", from: 0 }],
  });
  const sim = simulate(g, { ...PLAIN, hourlyValue: 7, weeklyHours: 10, liquidCapital: 3000 }, { n: 10 });
  close(sim.summary.meanNpv, 40 + 3 + 7, 1e-9);
});

test("adapt: what the person holds becomes their edge, what they lack blocks or costs", () => {
  const g = instantiate("skill-service", BINDINGS["skill-service"], "USD", "test");
  const stranger = adapt(g, profile());
  assert.equal(stranger.fit.feasible, false);
  assert.match(stranger.fit.blockers[0], /bookkeeping/);

  const skilled = adapt(g, profile(res("skill.bookkeeping.payroll", { kind: "skill", label: "payroll bookkeeping" })));
  assert.equal(skilled.fit.feasible, true);
  assert.deepEqual(skilled.fit.owned.map((o) => o.requirement), ["skill"]);
  assert.deepEqual(skilled.genome.quantities.conversion.dist, g.quantities.conversion.dist);

  const connected = adapt(g, profile(res("skill.bookkeeping", { kind: "skill" }), res("network.clients", { kind: "network", label: "40 past clients", status: "inferred" })));
  assert.deepEqual(connected.genome.quantities.conversion.dist, { kind: "beta", a: 4, b: 40 });
  // They have clients. They never said how many of them buy: the range is the usual one for people who have them,
  // and it says which thing it takes them to have (docs/adr/0014-only-what-was-said-is-shown-as-said.md).
  assert.equal(connected.genome.quantities.conversion.basis, "reference-class");
  assert.equal(connected.genome.quantities.conversion.cohort, "clients");
  assert.equal(cohortWords(connected.genome, connected.genome.quantities.conversion), "people who already buy from you or know your work");
  assert.equal(skilled.genome.quantities.conversion.cohort, undefined);
  assert.match(connected.fit.edges[0], /40 past clients/);
  assert.equal(connected.fit.owned.find((o) => o.requirement === "clients")!.status, "inferred");
  assert.notEqual(connected.genome.id, skilled.genome.id);
  assert.equal(connected.genome.lineage.operator, "adapt");

  const unwilling = adapt(g, profile(res("skill.bookkeeping", { kind: "skill" }), res("constraint.no-selling", { kind: "constraint", label: "no sales work" })));
  assert.equal(unwilling.fit.feasible, false);
  assert.match(unwilling.fit.blockers[0], /no sales work/);
});

test("adapt: a missing resource that can be bought adds its cost; eligibility is never assumed", () => {
  const g = miniGenome({
    requirements: [
      { id: "tool", tag: "asset.tool", description: "a tool", critical: true, acquire: { cost: 300, months: 0, note: "buy it" } },
      { id: "licence", tag: "eligibility.licence", description: "a licence", critical: true, eligibility: true },
    ],
  });
  const none = adapt(g, profile());
  assert.equal(none.fit.feasible, true);
  assert.equal(none.genome.cashflow.at(-1)!.amount, "300");
  assert.deepEqual(none.fit.eligibility, [{ requirement: "licence", description: "a licence", confirmed: false }]);
  const base = simulate(g, PLAIN, { n: 10 }).summary.meanNpv;
  close(simulate(none.genome, PLAIN, { n: 10 }).summary.meanNpv, base - 300, 1e-9);
  const inferred = adapt(g, profile(res("eligibility.licence", { kind: "eligibility", status: "inferred" })));
  assert.equal(inferred.fit.eligibility[0].confirmed, false);
  const confirmed = adapt(g, profile(res("eligibility.licence", { kind: "eligibility" })));
  assert.equal(confirmed.fit.eligibility[0].confirmed, true);
});

test("ground: open amounts take the evidence; priors and evidence are combined by precision", () => {
  const g = instantiate("capacity-rental", BINDINGS["capacity-rental"], "USD", "test");
  const w = world();
  w.assert({ key: "rental.rtx-4090-workstation.rate", text: "hourly rate", unit: "money" });
  report(w, "rental.rtx-4090-workstation.rate", "market-a", "market", 0.4);
  report(w, "rental.rtx-4090-workstation.rate", "market-b", "market", 0.44);
  const one = ground(g, w);
  assert.deepEqual(one.grounded.map((x) => x.quantity), ["rate"]);
  assert.equal(one.grounded[0].how, "evidence");
  assert.equal(one.grounded[0].origins, 2);
  assert.equal(one.genome.quantities.rate.basis, "evidence");
  close(distMean(one.genome.quantities.rate.dist!), 0.42, 0.03);
  assert.deepEqual(openQuantities(one.genome), ["running_cost"]);
  assert.notEqual(one.genome.id, g.id);

  // The template's reference class says about a quarter of listed time is rented. One community post says 60%.
  const prior = distMean(g.quantities.utilisation.dist!);
  w.assert({ key: "rental.rtx-4090-workstation.utilisation", text: "utilisation", unit: "percent" });
  report(w, "rental.rtx-4090-workstation.utilisation", "forum", "community", 0.6);
  const weak = ground(g, w).genome.quantities.utilisation.dist!;
  const weakMean = distMean(weak);
  assert.ok(weakMean > prior && weakMean < 0.6, `one weak report moves the estimate part of the way (${weakMean})`);
  // Three independent market sources agree on 60%.
  for (const o of ["m1", "m2", "m3"]) report(w, "rental.rtx-4090-workstation.utilisation", o, "official", 0.6);
  const strong = ground(g, w);
  const strongMean = distMean(strong.genome.quantities.utilisation.dist!);
  assert.ok(strongMean > weakMean && strongMean > 0.5, `strong evidence dominates (${strongMean})`);
  assert.equal(strong.grounded.find((x) => x.quantity === "utilisation")!.how, "prior-and-evidence");
});

test("ground: one weak source against what is usual does not become the estimate, and good sources that agree do", () => {
  const g = instantiate("skill-service", BINDINGS["skill-service"], "GBP", "test");
  const key = g.quantities.conversion.claim!;
  const w = world();
  w.assert({ key, text: "share of contacts who buy", unit: "percent" });
  // About 2% of contacts buy, as a rule. A forum post says 20%.
  report(w, key, "forum", "community", 0.2);
  const weak = ground(g, w);
  const doubt = weak.grounded.find((x) => x.quantity === "conversion")!;
  const weakMean = distMean(weak.genome.quantities.conversion.dist!);
  assert.ok(weakMean < 0.1, `a forum post does not make ten times the usual share the estimate (${weakMean})`);
  assert.equal(doubt.conflictsWithPrior, true, "20% against a usual 2% is a conflict, and is said to be one");
  close(doubt.sourcesSay, 0.2, 0.01);
  assert.ok(doubt.usual! < 0.03, "what is usual is kept beside what the sources say");
  assert.ok(doubt.believed! < 0.7, `a single forum post is not believed outright (${doubt.believed})`);
  assert.ok(distQuantile(weak.genome.quantities.conversion.dist!, 0.9) > 0.15, "the range still reaches the figure the post gives");

  for (const o of ["m1", "m2"]) report(w, key, o, "market", 0.2);
  const strong = ground(g, w);
  const sure = strong.grounded.find((x) => x.quantity === "conversion")!;
  assert.ok(distMean(strong.genome.quantities.conversion.dist!) > 0.15, "three origins, two of them market pages, are believed over the rule of thumb");
  assert.ok(sure.believed! > 0.9 && sure.conflictsWithPrior);
});

test("ground: the range allows for the person's own figure lying away from the market's, except where the figure is the same for everyone", () => {
  const g = instantiate("resale-arbitrage", BINDINGS["resale-arbitrage"], "GBP", "test");
  const w = world();
  for (const [name, value] of [["buy_price", 40], ["sell_price", 80]] as const) {
    const key = g.quantities[name].claim!;
    w.assert({ key, text: name, unit: "money" });
    report(w, key, `market-${name}`, "market", value);
  }
  const out = ground(g, w);
  const width = (name: string): number => { const d = out.genome.quantities[name].dist!; return distQuantile(d, 0.9) / distQuantile(d, 0.1); };
  const how = (name: string) => out.grounded.find((x) => x.quantity === name)!;
  // A posted price is what anyone pays. What a seller gets depends on the seller.
  assert.equal(how("buy_price").allowsForOwn, false);
  assert.equal(how("sell_price").allowsForOwn, true);
  assert.ok(width("sell_price") > width("buy_price") * 1.4, `${width("sell_price")} against ${width("buy_price")}`);
  // The spread is added without raising the mean: not knowing where a person stands is no reason to expect more.
  close(distMean(out.genome.quantities.sell_price.dist!) / distMean(out.genome.quantities.buy_price.dist!), 2, 0.02);
  assert.ok(how("sell_price").median < how("sell_price").sourcesSay);
});

test("ground leaves what the person told us alone", () => {
  const g = setQuantity(instantiate("capacity-rental", BINDINGS["capacity-rental"], "USD", "test"), "rate", 0.9, "what I charge now");
  const w = world();
  w.assert({ key: "rental.rtx-4090-workstation.rate", text: "hourly rate", unit: "money" });
  report(w, "rental.rtx-4090-workstation.rate", "market-a", "market", 0.4);
  assert.deepEqual(ground(g, w).grounded, []);
});

test("only what the person said is marked as theirs: the plan's own numbers are choices, and holding something marks no figure as said", () => {
  for (const id of Object.keys(TEMPLATES)) {
    const g = instantiate(id, BINDINGS[id], "USD", "test");
    const said = (x: Genome): string[] => Object.entries(x.quantities).filter(([, q]) => q.basis === "user").map(([name]) => name).sort();
    for (const name of said(g)) assert.ok(g.quantities[name].userKnows, `${id}.${name} is marked as the person's word, yet it is nothing they are asked or told us`);
    // Someone who holds everything the plan asks for has still given no figure.
    const holder = adapt(g, profile(...g.requirements.map((r) => res(r.tag))));
    assert.deepEqual(said(holder.genome), said(g), `${id}: holding what the plan asks for marked a figure as said`);
    for (const [name, q] of Object.entries(holder.genome.quantities)) if (q.cohort !== undefined) assert.equal(q.basis, "reference-class", `${id}.${name}`);
  }
  // How many people to contact, how many units to buy, what discount to offer: the plan picked these.
  const chosen = Object.keys(TEMPLATES).flatMap((id) => Object.entries(instantiate(id, BINDINGS[id], "USD", "test").quantities).filter(([, q]) => q.basis === "choice").map(([name]) => `${id}.${name}`));
  assert.deepEqual(chosen.sort(), ["cost-collapse-service.discount", "cost-collapse-service.outreach", "resale-arbitrage.units", "skill-service.outreach"]);
});

test("ground: pages about the market at large do not speak to a range for people who already have buyers", () => {
  const g = instantiate("skill-service", BINDINGS["skill-service"], "USD", "test");
  const claim = g.quantities.conversion.claim!;
  const w = world();
  w.assert({ key: claim, text: "share of cold contacts who become clients", unit: "percent" });
  report(w, claim, "survey-a", "research", 0.02);
  report(w, claim, "survey-b", "research", 0.025);
  const skill = res("skill.bookkeeping", { kind: "skill" });
  const stranger = ground(adapt(g, profile(skill)).genome, w);
  assert.deepEqual(stranger.grounded.map((x) => x.quantity), ["conversion"], "a stranger's share is what the surveys of cold contacts are about");
  const owner = adapt(g, profile(skill, res("network.clients", { kind: "network" })));
  const kept = ground(owner.genome, w);
  assert.deepEqual(kept.grounded, []);
  assert.deepEqual(kept.genome.quantities.conversion, owner.genome.quantities.conversion);
});

test("lever variants are separate genomes that differ only in the choice", () => {
  const g = instantiate("skill-service", BINDINGS["skill-service"], "USD", "test");
  const variants = leverVariants(g);
  assert.deepEqual(variants.map((v) => (v.quantities.outreach.dist as { value: number }).value), [20, 150]);
  assert.equal(new Set([g.id, ...variants.map((v) => v.id)]).size, 3);
  assert.ok(similarity(g, variants[0]) > 0.99);
  assert.ok(similarity(g, instantiate("resale-arbitrage", BINDINGS["resale-arbitrage"], "USD", "test")) < 0.2);
});

test("recombine: one opportunity supplies what the next one needs, and the joined plan is worth more than its parts", () => {
  const first = instantiate("cost-collapse-service", BINDINGS["cost-collapse-service"], "USD", "test");
  const second = instantiate("skill-service", BINDINGS["skill-service"], "USD", "test");
  assert.deepEqual(complements(first, second), ["clients"]);
  assert.deepEqual(complements(instantiate("capacity-rental", BINDINGS["capacity-rental"], "USD", "test"), second), []);
  const joined = recombine(first, second, 3)!;
  assert.ok(joined);
  assert.deepEqual(validate(joined), []);
  assert.deepEqual(joined.quantities["b.conversion"].dist, { kind: "beta", a: 4, b: 40 });
  assert.ok(joined.quantities["a.old_price"].claim, "claims survive, so shared facts stay shared");
  assert.ok(!joined.requirements.some((r) => r.id === "2.clients"));
  assert.deepEqual(joined.lineage.parents, [first.id, second.id]);
  assert.equal(joined.horizonMonths, 15);
  const ctx = { ...CTX, weeklyHours: 40 };
  const a = simulate(filled(first, 400), ctx, { n: 2000 }).summary.meanNpv;
  const b = simulate(filled(second, 400), ctx, { n: 2000 }).summary.meanNpv;
  const ab = simulate(filled(joined, 400), ctx, { n: 2000 }).summary.meanNpv;
  assert.ok(ab > a + b, `the joined plan (${ab.toFixed(0)}) beats the two run apart (${(a + b).toFixed(0)}) because the second starts with clients`);
  assert.equal(recombine(first, first, 0), null);
  // What the first step's trial reads comes along under the new names, the number of tries included.
  const trial = joined.stages[0];
  assert.deepEqual(Object.keys(trial.readings!).sort(), ["a.conversion", "a.delivery", "a.minutes_per_contact"]);
  assert.deepEqual(trial.readings!["a.conversion"], { kind: "binomial", n: "a.outreach" });
});

test("a stage says how well its trial reads what the gate rests on, and a bad reading is refused", () => {
  for (const [id] of Object.entries(TEMPLATES)) {
    const g = instantiate(id, BINDINGS[id], "USD", "test");
    const gated = g.stages.filter((s) => s.passIf !== undefined);
    assert.ok(gated.length > 0 && gated.every((s) => s.readings && Object.keys(s.readings).length > 0), `${id}: each gate has readings`);
    for (const s of gated) for (const name of Object.keys(s.readings!)) {
      assert.ok(g.quantities[name] && g.quantities[name].formula === undefined, `${id}: ${name} is an input`);
      assert.ok(!g.quantities[name].userKnows, `${id}: ${name} is the person's own figure, which no trial has to tell them`);
    }
  }
  const g = instantiate("skill-service", BINDINGS["skill-service"], "USD", "test");
  const withReading = (name: string, reading: unknown): Genome => ({ ...g, stages: [{ ...g.stages[0], readings: { [name]: reading as never } }] });
  assert.deepEqual(validate(withReading("conversion", { kind: "binomial", n: 30 })), []);
  assert.deepEqual(validate(withReading("price", { kind: "noisy", relSd: 0 })), []);
  assert.match(validate(withReading("nothing", { kind: "noisy", relSd: 0.1 })).join("; "), /reading of "nothing", which is not an input/);
  assert.match(validate(withReading("jobs", { kind: "noisy", relSd: 0.1 })).join("; "), /reading of "jobs", which is not an input/);
  assert.match(validate(withReading("price", { kind: "noisy", relSd: -0.1 })).join("; "), /relative error between 0 and 5/);
  assert.match(validate(withReading("price", { kind: "noisy", relSd: 6 })).join("; "), /relative error between 0 and 5/);
  assert.match(validate(withReading("conversion", { kind: "binomial", n: 0 })).join("; "), /at least one trial/);
  assert.ok(validate(withReading("conversion", { kind: "binomial", n: "outreach * nobody" })).length > 0, "the number of tries must be something the genome can work out");
});

test("claimKeys lists every fact a genome rests on", () => {
  const g = instantiate("requirement-service", BINDINGS["requirement-service"], "USD", "test");
  const keys = claimKeys(g);
  for (const k of ["regulation.the-e-invoicing-rule.in_force", "regulation.the-e-invoicing-rule.delayed", "regulation.the-e-invoicing-rule.price", "regulation.the-e-invoicing-rule.share"]) assert.ok(keys.includes(k), k);
});

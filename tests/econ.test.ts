import { test } from "node:test";
import assert from "node:assert/strict";
import { parse, evaluate, dependencies, ExprError, usesTime } from "../src/econ/expr.ts";
import { type Dist, distMean, distQuantile, sampleColumn, validateDist, about, rate, relativeSpread } from "../src/econ/dist.ts";
import { simulate, quantityOrder, GenomeError, streamLabel } from "../src/econ/simulate.ts";
import { tornado, spearman } from "../src/econ/sensitivity.ts";
import { mean, quantile } from "../src/core/util.ts";
import { miniGenome, PLAIN, close } from "./helpers.ts";

test("expr: arithmetic, precedence, comparisons, functions", () => {
  assert.equal(evaluate("1 + 2 * 3", {}), 7);
  assert.equal(evaluate("(1 + 2) * 3", {}), 9);
  assert.equal(evaluate("2 ^ 3 ^ 2", {}), 512);
  assert.equal(evaluate("-2 ^ 2", {}), -4);
  assert.equal(evaluate("a.b * 2", { "a.b": 4 }), 8);
  assert.equal(evaluate("x > 3 && y <= 2", { x: 4, y: 2 }), 1);
  assert.equal(evaluate("x > 3 and not (y <= 2)", { x: 4, y: 2 }), 0);
  assert.equal(evaluate("if(x > 3, 10, 20)", { x: 1 }), 20);
  assert.equal(evaluate("min(3, 1, 2) + max(3, 1, 2)", {}), 4);
  assert.equal(evaluate("clamp(15, 0, 10)", {}), 10);
});

test("expr: time helpers", () => {
  // A ramp starting in month 2 over 4 months delivers a quarter in month 2 and everything from month 5.
  assert.equal(evaluate("ramp(t, 2, 4)", {}, 1), 0);
  assert.equal(evaluate("ramp(t, 2, 4)", {}, 2), 0.25);
  assert.equal(evaluate("ramp(t, 2, 4)", {}, 3), 0.5);
  assert.equal(evaluate("ramp(t, 2, 4)", {}, 5), 1);
  assert.equal(evaluate("ramp(t, 2, 4)", {}, 9), 1);
  assert.equal(evaluate("step(t, 3)", {}, 2), 0);
  assert.equal(evaluate("step(t, 3)", {}, 3), 1);
  close(evaluate("growth(t, 0, 0.1)", {}, 2), 1.21, 1e-12);
  close(evaluate("decay(t, 1, 0.5)", {}, 3), 0.25, 1e-12);
  assert.equal(usesTime("a * ramp(t, 0, 3)"), true);
  assert.equal(usesTime("a * 3"), false);
});

test("expr: a value named t is refused, and only names somebody gave count", () => {
  // `t` is the month. Before this, evaluate("t * 2", { t: 35 }) came to 0 without a word.
  assert.throws(() => evaluate("t * 2", { t: 35 }), /"t" is the month/);
  assert.throws(() => evaluate("rate * 2", { rate: 35, t: 1 }), /"t" is the month/);
  assert.equal(evaluate("t * 2", {}, 3), 6);
  // An inherited name is not a value: `constructor` and `toString` are on every plain object.
  assert.throws(() => evaluate("constructor * 2", {}), /unknown name "constructor"/);
  assert.throws(() => evaluate("toString + 1", {}), /unknown name "toString"/);
  assert.equal(evaluate("constructor * 2", { constructor: 4 } as unknown as Record<string, number>), 8);
});

test("expr: rejects what it does not know", () => {
  assert.throws(() => parse("a +"), ExprError);
  assert.throws(() => parse("eval(1)"), ExprError);
  assert.throws(() => parse("a.constructor('x')"), ExprError);
  assert.throws(() => parse("1; 2"), ExprError);
  assert.throws(() => parse("x".repeat(3000)), ExprError);
  assert.throws(() => evaluate("missing + 1", {}), /missing/);
  assert.deepEqual(dependencies("a * b + min(a, c) + t").sort(), ["a", "b", "c", "t"]);
});

test("dist: quantiles and means match closed forms", () => {
  const cases: Dist[] = [
    { kind: "uniform", min: 2, max: 6 },
    { kind: "triangular", min: 0, mode: 1, max: 4 },
    { kind: "pert", min: 0, mode: 2, max: 10 },
    { kind: "normal", mean: 5, sd: 2 },
    { kind: "lognormal", p10: 10, p90: 100 },
    { kind: "beta", a: 3, b: 7 },
    { kind: "bernoulli", p: 0.3 },
    { kind: "discrete", values: [1, 5, 10], weights: [1, 1, 2] },
  ];
  for (const d of cases) {
    assert.equal(validateDist(d), null);
    const col = sampleColumn(d, 20000, 3, "x");
    const m = distMean(d);
    close(mean(col), m, Math.max(0.01, Math.abs(m) * 0.02), `mean of ${d.kind}`);
  }
  close(distQuantile({ kind: "lognormal", p10: 10, p90: 100 }, 0.1), 10, 1e-4);
  close(distQuantile({ kind: "lognormal", p10: 10, p90: 100 }, 0.9), 100, 1e-3);
  close(distQuantile({ kind: "normal", mean: 0, sd: 1, min: -1 }, 0.01), -1, 1e-12);
  assert.equal(distQuantile({ kind: "bernoulli", p: 0.3 }, 0.5), 0);
  assert.equal(distQuantile({ kind: "bernoulli", p: 0.3 }, 0.8), 1);
});

test("dist: invalid shapes are named, helpers behave", () => {
  assert.match(validateDist({ kind: "uniform", min: 3, max: 1 })!, /min/);
  assert.match(validateDist({ kind: "lognormal", p10: -1, p90: 5 })!, /p10/);
  assert.match(validateDist({ kind: "beta", a: 0, b: 1 })!, /beta/);
  assert.match(validateDist({ kind: "discrete", values: [1], weights: [] })!, /discrete/);
  const a = about(100, 2);
  close(distQuantile(a, 0.5), 100, 1e-6);
  const r = rate(0.2, 10);
  close(distMean(r), 0.2, 1e-9);
  assert.ok(relativeSpread({ kind: "fixed", value: 5 }) === 0);
  assert.ok(relativeSpread(about(100, 3)) > relativeSpread(about(100, 1.2)));
});

test("simulate: a certain model gives the hand-computed answer", () => {
  const sim = simulate(miniGenome(), PLAIN, { n: 200, seed: 1 });
  // -1200 at month 0, then (10*100 - 200) = 800 a month for months 1..11.
  close(sim.summary.meanNpv, -1200 + 800 * 11, 1e-6);
  assert.equal(sim.summary.pLoss, 0);
  close(sim.summary.peakCapitalP50, 1200, 1e-9);
  assert.equal(sim.summary.paybackMonthP50, 2);
  close(sim.byCategory.revenue, 11000, 1e-6);
  close(sim.byCategory.capex, -1200, 1e-6);
  close(sim.monthly.mean[0], -1200, 1e-9);
  close(sim.monthly.mean[11], 7600, 1e-6);
});

test("simulate: discounting, tax with loss carry-forward, and time cost", () => {
  const g = miniGenome({ effort: [{ name: "work", hoursPerMonth: "20", from: 1 }] });
  const discounted = simulate(miniGenome(), { hourlyValue: 0, discountRate: 0.12, taxRate: 0 }, { n: 50 });
  const m = Math.pow(1.12, 1 / 12);
  let expected = -1200;
  for (let t = 1; t <= 11; t++) expected += 800 / Math.pow(m, t);
  close(discounted.summary.meanNpv, expected, 1e-6);

  const taxed = simulate(miniGenome(), { hourlyValue: 0, discountRate: 0, taxRate: 0.2 }, { n: 50 });
  // Profit is 7600 in total; tax is due only once cumulative profit is positive.
  close(taxed.summary.meanNpv, 7600 * 0.8, 1e-6);

  const timed = simulate(g, { hourlyValue: 30, discountRate: 0, taxRate: 0 }, { n: 50 });
  close(timed.summary.meanNpv, 7600 - 20 * 30 * 11, 1e-6);
  close(timed.summary.meanCashNpv, 7600, 1e-6);
  close(timed.summary.meanHours, 220, 1e-9);
  close(timed.byCategory.time, -6600, 1e-6);
});

test("simulate: same seed reproduces, another seed differs, overrides apply", () => {
  const g = miniGenome();
  g.quantities.units = { dist: { kind: "lognormal", p10: 4, p90: 20 }, label: "Units", basis: "assumption" };
  const a = simulate(g, PLAIN, { n: 1000, seed: 5 });
  const b = simulate(g, PLAIN, { n: 1000, seed: 5 });
  const c = simulate(g, PLAIN, { n: 1000, seed: 6 });
  assert.deepEqual(Array.from(a.npv), Array.from(b.npv));
  assert.notDeepEqual(Array.from(a.npv), Array.from(c.npv));
  assert.ok(Math.abs(a.summary.meanNpv - c.summary.meanNpv) < 4 * (a.summary.stderr + c.summary.stderr));
  const fixed = simulate(g, PLAIN, { n: 100, overrides: { units: 10 } });
  close(fixed.summary.meanNpv, 7600, 1e-6);
});

test("simulate: a failed gate stops later flows, and that is worth something", () => {
  const base = miniGenome();
  base.quantities.units = { dist: { kind: "discrete", values: [0, 10], weights: [1, 1] }, label: "Units", basis: "assumption" };
  const committed = simulate(base, PLAIN, { n: 2000, seed: 2 });
  const staged = miniGenome({
    quantities: base.quantities,
    stages: [{ id: "trial", name: "Trial", description: "Sell for three months.", from: 1, months: 3, passIf: "units > 0", resolves: ["units"], reversible: true }],
  });
  const withGate = simulate(staged, PLAIN, { n: 2000, seed: 2 });
  close(withGate.summary.pAbandon, 0.5, 0.01);
  // Without the gate, the dead half pays the running cost for eleven months; with it, for three.
  close(committed.summary.meanNpv, 0.5 * 7600 + 0.5 * (-1200 - 200 * 11), 20);
  close(withGate.summary.meanNpv, 0.5 * 7600 + 0.5 * (-1200 - 200 * 3), 20);
  assert.ok(withGate.summary.meanNpv > committed.summary.meanNpv);
});

test("simulate: quantities on one claim share draws, even across genomes", () => {
  const a = miniGenome({ id: "g_a" }), b = miniGenome({ id: "g_b" });
  a.quantities.price = { dist: { kind: "lognormal", p10: 50, p90: 200 }, label: "Price", basis: "evidence", claim: "market.price" };
  b.quantities.price = { dist: { kind: "lognormal", p10: 50, p90: 200 }, label: "Price", basis: "evidence", claim: "market.price" };
  a.quantities.units = { dist: { kind: "uniform", min: 5, max: 15 }, label: "Units", basis: "assumption" };
  b.quantities.units = { dist: { kind: "uniform", min: 5, max: 15 }, label: "Units", basis: "assumption" };
  const sa = simulate(a, PLAIN, { n: 500, seed: 9 }), sb = simulate(b, PLAIN, { n: 500, seed: 9 });
  assert.deepEqual(Array.from(sa.inputs.price), Array.from(sb.inputs.price));
  assert.notDeepEqual(Array.from(sa.inputs.units), Array.from(sb.inputs.units));
  assert.equal(streamLabel(a, "price"), "claim:market.price");
});

test("simulate: broken models are refused with the reason", () => {
  const cyc = miniGenome();
  cyc.quantities.a = { formula: "b + 1", label: "a", basis: "assumption" };
  cyc.quantities.b = { formula: "a + 1", label: "b", basis: "assumption" };
  assert.throws(() => quantityOrder(cyc), /cycle/);
  const unknown = miniGenome();
  unknown.quantities.revenue = { formula: "units * nothing", label: "r", basis: "assumption" };
  assert.throws(() => simulate(unknown, PLAIN), GenomeError);
  const timeInQuantity = miniGenome();
  timeInQuantity.quantities.revenue = { formula: "units * t", label: "r", basis: "assumption" };
  assert.throws(() => simulate(timeInQuantity, PLAIN), /may not read t/);
  const bad = miniGenome();
  bad.quantities.units = { dist: { kind: "uniform", min: 3, max: 1 }, label: "u", basis: "assumption" };
  assert.throws(() => simulate(bad, PLAIN), /units/);
});

test("sensitivity: the input that matters ranks first", () => {
  const g = miniGenome();
  g.quantities.units = { dist: { kind: "uniform", min: 2, max: 18 }, label: "Units", basis: "assumption" };
  g.quantities.cost = { dist: { kind: "uniform", min: 190, max: 210 }, label: "Cost", basis: "assumption" };
  const sim = simulate(g, PLAIN, { n: 4000, seed: 4 });
  const swings = tornado(sim);
  assert.equal(swings[0].quantity, "units");
  assert.ok(swings[0].swing > 0 && swings[0].rank > 0.9);
  const cost = swings.find((s) => s.quantity === "cost")!;
  assert.ok(cost.swing < 0);
  assert.ok(Math.abs(swings[0].swing) > 10 * Math.abs(cost.swing));
  close(spearman(Float64Array.from([1, 2, 3, 4]), Float64Array.from([10, 20, 30, 45])), 1, 1e-12);
  assert.ok(quantile(sim.npv, 0.5) > 0);
});

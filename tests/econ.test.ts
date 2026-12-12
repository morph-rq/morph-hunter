import { test } from "node:test";
import assert from "node:assert/strict";
import { parse, evaluate, dependencies, ExprError, usesTime } from "../src/econ/expr.ts";
import { type Dist, distMean, distQuantile, sampleColumn, validateDist, about, rate, relativeSpread } from "../src/econ/dist.ts";
import { simulate, quantityOrder, GenomeError, streamLabel, reviewMonths, readingOf, gateCheck, DEFAULT_READING } from "../src/econ/simulate.ts";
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

test("dist: a column drawn twice is the same column, and a caller's changes to one do not reach the next", () => {
  // Columns are kept between calls because the inverse of a beta is slow. What a caller gets is its own copy.
  const d = { kind: "beta", a: 3, b: 9 } as const;
  const first = sampleColumn(d, 500, 7, "share");
  const kept = Array.from(first);
  first.fill(-1);
  assert.deepEqual(Array.from(sampleColumn(d, 500, 7, "share")), kept);
  assert.notDeepEqual(Array.from(sampleColumn(d, 500, 8, "share")), kept, "another seed is another column");
  assert.notDeepEqual(Array.from(sampleColumn(d, 500, 7, "other")), kept, "another label is another column");
  assert.notDeepEqual(Array.from(sampleColumn({ kind: "beta", a: 3, b: 10 }, 500, 7, "share")), kept, "another belief is another column");
  const fixed = sampleColumn({ kind: "fixed", value: 4 }, 3, 1, "f");
  assert.deepEqual(Array.from(fixed), [4, 4, 4]);
  // More columns than are kept: the oldest is dropped and drawn again, to the same values.
  for (let i = 0; i < 300; i++) sampleColumn({ kind: "uniform", min: 0, max: 1 + i }, 10, 1, "u");
  assert.deepEqual(Array.from(sampleColumn(d, 500, 7, "share")), kept);
});

test("dist: quantiles and means match closed forms", () => {
  const cases: Dist[] = [
    { kind: "uniform", min: 2, max: 6 },
    { kind: "triangular", min: 0, mode: 1, max: 4 },
    { kind: "pert", min: 0, mode: 2, max: 10 },
    { kind: "normal", mean: 5, sd: 2 },
    { kind: "lognormal", p10: 10, p90: 100 },
    { kind: "beta", a: 3, b: 7 },
    { kind: "logitnormal", p10: 0.02, p90: 0.3 },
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
  close(distQuantile({ kind: "logitnormal", p10: 0.02, p90: 0.3 }, 0.1), 0.02, 1e-6);
  close(distQuantile({ kind: "logitnormal", p10: 0.02, p90: 0.3 }, 0.9), 0.3, 1e-6);
  assert.ok(distQuantile({ kind: "logitnormal", p10: 0.02, p90: 0.3 }, 1e-9) > 0 && distQuantile({ kind: "logitnormal", p10: 0.02, p90: 0.3 }, 1 - 1e-9) < 1, "a share never reaches 0 or 1");
  close(distQuantile({ kind: "normal", mean: 0, sd: 1, min: -1 }, 0.01), -1, 1e-12);
  assert.equal(distQuantile({ kind: "bernoulli", p: 0.3 }, 0.5), 0);
  assert.equal(distQuantile({ kind: "bernoulli", p: 0.3 }, 0.8), 1);
});

test("dist: invalid shapes are named, helpers behave", () => {
  assert.match(validateDist({ kind: "uniform", min: 3, max: 1 })!, /min/);
  assert.match(validateDist({ kind: "lognormal", p10: -1, p90: 5 })!, /p10/);
  assert.match(validateDist({ kind: "beta", a: 0, b: 1 })!, /beta/);
  assert.match(validateDist({ kind: "logitnormal", p10: 0.2, p90: 1 })!, /logitnormal/);
  assert.match(validateDist({ kind: "logitnormal", p10: 0.4, p90: 0.2 })!, /logitnormal/);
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
    // Three months of selling shows whether anything sells at all, so here the stage reads the figure itself.
    stages: [{ id: "trial", name: "Trial", description: "Sell for three months.", from: 1, months: 3, passIf: "units > 0", resolves: ["units"], readings: { units: { kind: "noisy", relSd: 0 } }, reversible: true }],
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

// ── Stage gates: a trial shows a sample, not the truth ──────────────────────────────────────────────────────────

/** Sells `units` a month, uncertain; a three-month trial says whether to go on. */
function trialGenome(reading: Record<string, unknown> | undefined, extra: Partial<Parameters<typeof miniGenome>[0]> = {}) {
  const g = miniGenome({ horizonMonths: 24, ...extra });
  g.quantities.units = { dist: { kind: "lognormal", p10: 1, p90: 6 }, label: "Units a month", basis: "assumption" };
  g.stages = [{ id: "trial", name: "Trial", description: "Sell for three months.", from: 0, months: 3, passIf: "units * price > cost", resolves: ["units"], reversible: true, ...(reading ? { readings: reading as never } : {}) }];
  return g;
}

test("simulate: a gate is judged on what the stage showed, so good things are dropped and bad ones kept", () => {
  const g = trialGenome({ units: { kind: "noisy", relSd: 0.6 } });
  const opts = { n: 4000, seed: 3 };
  const shown = simulate(g, PLAIN, opts), exact = simulate(g, PLAIN, { ...opts, exactGates: true }), never = simulate(g, PLAIN, { ...opts, stopAt: Infinity });
  const units = shown.inputs.units;
  let goodDropped = 0, badKept = 0, good = 0, bad = 0;
  for (let i = 0; i < opts.n; i++) {
    const worth = units[i] * 100 > 200;
    if (worth) { good++; if (shown.abandonedAt[i] === 3) goodDropped++; } else { bad++; if (shown.abandonedAt[i] > 3) badKept++; }
    // The exact model is the old one: it stops a path when, and only when, the truth fails the gate.
    assert.equal(exact.abandonedAt[i], worth ? Infinity : 3);
  }
  assert.ok(goodDropped / good > 0.02, `some things worth doing are dropped after a poor start (${goodDropped} of ${good})`);
  assert.ok(badKept / bad > 0.02, `some things not worth doing pass the first look (${badKept} of ${bad})`);
  // Perfect knowledge at the gate is worth more than a sample, and a sample is worth more than never looking.
  assert.ok(exact.summary.meanNpv > shown.summary.meanNpv + 3 * shown.summary.stderr, "the exact gate flatters the plan");
  assert.ok(shown.summary.meanNpv > never.summary.meanNpv, "a noisy look is still better than none");
  assert.ok(never.abandonedAt.every((m) => m === Infinity));
});

test("simulate: the gate is looked at again each time as much has been seen again", () => {
  const g = trialGenome({ units: { kind: "noisy", relSd: 0.6 } });
  assert.deepEqual(reviewMonths(g.stages[0], 24), [{ month: 3, seen: 1 }, { month: 6, seen: 2 }, { month: 12, seen: 4 }]);
  assert.deepEqual(reviewMonths({ ...g.stages[0], from: 2, months: 5 }, 12), [{ month: 7, seen: 1 }]);
  assert.deepEqual(reviewMonths({ ...g.stages[0], months: 0 }, 12), [{ month: 0, seen: 1 }], "a gate with no length is judged once");
  assert.equal(reviewMonths({ ...g.stages[0], from: 0, months: 1 }, 100000).length, 8, "at most eight looks");

  const r = simulate(g, PLAIN, { n: 4000, seed: 3 });
  const at = (m: number) => r.abandonedAt.filter((x) => x === m).length;
  assert.equal(at(3) + at(6) + at(12) + r.abandonedAt.filter((x) => x === Infinity).length, 4000, "a path stops at a look or not at all");
  assert.ok(at(6) > 0 && at(12) > 0, "later looks stop paths the first one let through");
  // Of the paths that were never worth it, fewer are still running after each look.
  const running = (m: number) => { let k = 0, bad = 0; for (let i = 0; i < 4000; i++) if (r.inputs.units[i] * 100 <= 200) { bad++; if (r.abandonedAt[i] > m) k++; } return k / bad; };
  assert.ok(running(3) > running(6) && running(6) > running(12), `${running(3)} > ${running(6)} > ${running(12)}`);
});

test("simulate: a count from a trial moves the belief as the conjugate rule says", () => {
  // Belief Beta(2, 6) about a rate, twenty tries in the trial: after k successes the mean is (2 + k) / 28, so the
  // gate "rate > 0.3" passes from seven successes up. The share stopped is then a beta-binomial tail.
  const g = miniGenome({ horizonMonths: 12 });
  g.quantities.rate = { dist: { kind: "beta", a: 2, b: 6 }, label: "Rate", basis: "reference-class" };
  g.stages = [{ id: "trial", name: "Trial", description: "Twenty tries.", from: 0, months: 6, passIf: "rate > 0.3", resolves: ["rate"], readings: { rate: { kind: "binomial", n: 20 } }, reversible: true }];
  const r = simulate(g, PLAIN, { n: 8000, seed: 4 });
  const lgamma = (x: number): number => { let s = 0; while (x < 20) { s -= Math.log(x); x += 1; } return s + (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3); };
  const lbeta = (a: number, b: number) => lgamma(a) + lgamma(b) - lgamma(a + b);
  const lchoose = (n: number, k: number) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
  let tail = 0;
  for (let k = 0; k <= 6; k++) tail += Math.exp(lchoose(20, k) + lbeta(2 + k, 6 + 20 - k) - lbeta(2, 6));
  close(r.summary.pAbandon, tail, 0.015);
  // The old model stopped exactly the paths whose true rate was under the mark: often a different set of paths.
  const exact = simulate(g, PLAIN, { n: 8000, seed: 4, exactGates: true });
  let differ = 0;
  for (let i = 0; i < 8000; i++) if ((exact.abandonedAt[i] === 6) !== (r.abandonedAt[i] === 6)) differ++;
  assert.ok(differ / 8000 > 0.1, `twenty tries leave the two models disagreeing on ${differ} paths of 8000`);
});

test("simulate: at a gate the person's own figure is known, an unmeasured one stays at what was believed", () => {
  const base = (patch: Record<string, unknown>, readings: Record<string, unknown>) => {
    const g = miniGenome({ horizonMonths: 12 });
    g.quantities.units = { dist: { kind: "uniform", min: 0, max: 10 }, label: "Units", basis: "assumption", ...patch };
    g.stages = [{ id: "trial", name: "Trial", description: "A look.", from: 0, months: 6, passIf: "units > 4", resolves: [], readings: readings as never, reversible: true }];
    return g;
  };
  // Theirs to know and not something the stage measures: the gate has the true figure.
  const own = simulate(base({ userKnows: true }, {}), PLAIN, { n: 2000, seed: 5 });
  for (let i = 0; i < 2000; i++) assert.equal(own.abandonedAt[i], own.inputs.units[i] > 4 ? Infinity : 6);
  // Not theirs to know and not measured: nothing was learnt, so every path gets the answer the belief gives (5 > 4).
  const blind = simulate(base({}, {}), PLAIN, { n: 2000, seed: 5 });
  assert.equal(blind.summary.pAbandon, 0);
  const blindLow = base({}, {}); blindLow.stages[0].passIf = "units > 6";
  assert.equal(simulate(blindLow, PLAIN, { n: 2000, seed: 5 }).summary.pAbandon, 1);
  // A figure that is not in doubt needs no reading.
  const sure = base({}, {}); sure.quantities.units = { dist: { kind: "fixed", value: 3 }, label: "Units", basis: "user" };
  assert.equal(simulate(sure, PLAIN, { n: 500, seed: 5 }).summary.pAbandon, 1);
});

test("simulate: a stage that does not say how well it reads gets a rough reading of what it resolves", () => {
  const plain = trialGenome(undefined);
  assert.deepEqual(readingOf(plain.stages[0], "units"), DEFAULT_READING);
  assert.equal(readingOf(plain.stages[0], "price"), undefined);
  assert.equal(readingOf(trialGenome({}).stages[0], "units"), undefined, "a stage that lists its readings is taken at its word");
  const spelt = trialGenome({ units: DEFAULT_READING });
  assert.deepEqual(Array.from(simulate(plain, PLAIN, { n: 1000, seed: 6 }).abandonedAt), Array.from(simulate(spelt, PLAIN, { n: 1000, seed: 6 }).abandonedAt));
  // A reading with no error is the truth, and so is a single draw.
  const perfect = simulate(trialGenome({ units: { kind: "noisy", relSd: 0 } }), PLAIN, { n: 1000, seed: 6 });
  assert.deepEqual(Array.from(perfect.abandonedAt), Array.from(simulate(plain, PLAIN, { n: 1000, seed: 6, exactGates: true }).abandonedAt));
  for (const units of [1, 5]) assert.equal(simulate(plain, PLAIN, { n: 1, overrides: { units } }).abandonedAt[0], units * 100 > 200 ? Infinity : 3);
});

test("simulate: what a trial shows is reproducible by seed, and a caller can run the trial itself", () => {
  const g = trialGenome({ units: { kind: "noisy", relSd: 0.6 } });
  const a = simulate(g, PLAIN, { n: 1000, seed: 7 }), b = simulate(g, PLAIN, { n: 1000, seed: 7 }), c = simulate(g, PLAIN, { n: 1000, seed: 8 });
  assert.deepEqual(Array.from(a.abandonedAt), Array.from(b.abandonedAt));
  assert.notDeepEqual(Array.from(a.abandonedAt), Array.from(c.abandonedAt));

  // stopAt puts the stop where the caller says, whatever the gate would have said.
  const stopped = simulate(g, PLAIN, { n: 1, overrides: { units: 5 }, stopAt: 6 });
  assert.equal(stopped.abandonedAt[0], 6);
  const whole = simulate(g, PLAIN, { n: 1, overrides: { units: 5 }, stopAt: Infinity });
  close(whole.npv[0] - stopped.npv[0], (5 * 100 - 200) * (24 - 6), 1e-6);

  // gateCheck answers for any values the caller has, with a fallback for the rest.
  const holds = gateCheck(g, g.stages[0], PLAIN, { units: 1, price: 100, cost: 200 });
  assert.equal(holds({}), false);
  assert.equal(holds({ units: 2.5 }), true);
  assert.equal(holds({ units: 2.5, cost: 300 }), false);
  assert.throws(() => gateCheck(g, g.stages[0], PLAIN, { units: 1 })({}), GenomeError);
  assert.equal(gateCheck(g, { ...g.stages[0], passIf: undefined }, PLAIN, {})({}), true);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { certaintyEquivalent, expectedShortfall, dominates, kellyFraction, shrunkKelly, regret, paretoFront } from "../src/decision/utility.ts";
import { binomialQuantile, binsFor, clearOf, evpi, evppi, evppiEstimate, evsi, knowledgeGradient } from "../src/decision/voi.ts";
import { sampleColumn } from "../src/econ/dist.ts";
import { mean, variance } from "../src/core/util.ts";
import { close } from "./helpers.ts";

test("certainty equivalent: neutral is the mean, aversion lowers it, small-risk approximation holds", () => {
  const gains = sampleColumn({ kind: "normal", mean: 1000, sd: 500 }, 20000, 1, "g");
  const w = 50000;
  close(certaintyEquivalent(w, gains, 0).ce, mean(gains), 1e-6);
  const ce1 = certaintyEquivalent(w, gains, 1).ce, ce3 = certaintyEquivalent(w, gains, 3).ce;
  assert.ok(ce3 < ce1 && ce1 < mean(gains));
  // CE ≈ μ − γσ²/(2w) for risks small against wealth.
  close(ce1, mean(gains) - variance(gains) / (2 * (w + mean(gains))), 0.2);
  close(ce3, mean(gains) - (3 * variance(gains)) / (2 * (w + mean(gains))), 0.6);
});

test("certainty equivalent: ruin is counted and punished", () => {
  const gains = Float64Array.from([-10000, 5000, 5000, 5000]);
  const { ce, pRuin } = certaintyEquivalent(10000, gains, 2);
  assert.equal(pRuin, 0.25);
  assert.ok(ce < 0, "a quarter chance of losing everything outweighs a gain of half");
  assert.ok(certaintyEquivalent(1e9, gains, 2).ce > 0, "the same gamble is fine for someone it cannot hurt");
});

test("expected shortfall: closed forms", () => {
  const xs = Array.from({ length: 100 }, (_, i) => i + 1);
  close(expectedShortfall(xs, 0.1), 5.5, 1e-12);
  close(expectedShortfall(xs, 0.05), 3, 1e-12);
  close(expectedShortfall([1, 2, 3, 4], 0.375), (1 + 0.5 * 2) / 1.5, 1e-12);
  const normal = sampleColumn({ kind: "normal", mean: 0, sd: 1 }, 40000, 2, "n");
  close(expectedShortfall(normal, 0.1), -1.7550, 0.01);
});

test("dominance: first order, second order, neither", () => {
  const base = sampleColumn({ kind: "normal", mean: 0, sd: 1 }, 2000, 3, "d");
  const shifted = Float64Array.from(base, (x) => x + 1);
  assert.equal(dominates(shifted, base), "first");
  assert.equal(dominates(base, shifted), null);
  const narrow = Float64Array.from(base, (x) => x * 0.5);
  assert.equal(dominates(narrow, base), "second");
  assert.equal(dominates(base, narrow), null);
  const riskyHigher = Float64Array.from(base, (x) => x * 3 + 0.5);
  assert.equal(dominates(riskyHigher, base), null);
  assert.equal(dominates(base, base), null);
});

test("kelly: closed forms, growth identity, shrinkage", () => {
  close(kellyFraction(0.6, 1), 0.2, 1e-12);
  assert.equal(kellyFraction(0.4, 1), 0);
  const g = (f: number, p: number, b: number): number => p * Math.log(1 + b * f) + (1 - p) * Math.log(1 - f);
  const f = kellyFraction(0.55, 1);
  // Half Kelly keeps about three quarters of the growth (exact for small edges).
  close(g(0.5 * f, 0.55, 1) / g(f, 0.55, 1), 0.75, 0.01);
  close(shrunkKelly(0.6, 1, 0), 0.2, 1e-12);
  assert.ok(shrunkKelly(0.6, 1, 0.1) < 0.2 * 0.6);
  assert.ok(shrunkKelly(0.6, 1, 0.05) > shrunkKelly(0.6, 1, 0.1));
});

test("regret and the efficient set", () => {
  const r = regret([[10, 0], [6, 5], [0, 8]]);
  assert.deepEqual(r.maxRegret, [8, 4, 10]);
  assert.equal(r.minimax, 1);
  const front = paretoFront(
    [[10, 5], [8, 3], [12, 9], [7, 6], [8, 3]],
    [{ name: "value", higherIsBetter: true }, { name: "risk", higherIsBetter: false }],
  );
  assert.deepEqual(front, [0, 1, 2, 4]);
});

test("evpi: closed form for a normal bet against a sure thing", () => {
  // Option A pays X ~ N(mu, s); option B pays 0. EVPI = E[max(X,0)] − max(mu,0) = s·φ(mu/s) − |mu|·Φ(−|mu|/s).
  const x = sampleColumn({ kind: "normal", mean: 100, sd: 300 }, 40000, 5, "x");
  const zero = new Float64Array(x.length);
  const z = 100 / 300;
  const phi = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  const PhiNeg = 0.36944; // Φ(−1/3)
  close(evpi([x, zero]), 300 * phi - 100 * PhiNeg, 1.5);
  assert.equal(evpi([x]), 0, "with one option nothing can change the choice");
});

test("evppi: finds the input the decision hinges on and is bounded by evpi", () => {
  const n = 20000;
  const a = sampleColumn({ kind: "normal", mean: 50, sd: 400 }, n, 6, "a");
  const b = sampleColumn({ kind: "normal", mean: 0, sd: 400 }, n, 6, "b");
  const noise = sampleColumn({ kind: "normal", mean: 0, sd: 1 }, n, 6, "irrelevant");
  const nb = [Float64Array.from(a, (v, i) => v + b[i]), new Float64Array(n)];
  const total = evpi(nb);
  const va = evppi(nb, a), vb = evppi(nb, b), vn = evppi(nb, noise);
  assert.ok(va > 50 && vb > 50);
  assert.ok(va <= total && vb <= total);
  assert.ok(vn < 0.15 * va, `an input the outcome does not read is worth little (got ${vn} against ${va})`);
  // Closed form for learning a: the posterior mean is 50 + (a − 50), spread 400.
  const z = 50 / 400;
  const exact = 400 * (Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)) - 50 * 0.45026; // Φ(−0.125)
  close(va, exact, 0.08 * exact);
  assert.equal(binsFor(4000), 20);
  assert.equal(binsFor(100), 2);
  assert.equal(binsFor(1e6), 50);
});

test("evppi: an input the payoff does not read is worth about nothing, also at a thousand draws", () => {
  // Picking the better option in each bin and scoring it on the same draws finds a gain in pure noise. At 1,000
  // draws and a payoff spread of 2,000 that came to about 49 a run, enough to make a test costing 30 look worth
  // running in 85 runs of 100. Picking on one half of each bin and scoring on the other half does not.
  const n = 1000, runs = 100;
  let total = 0, clear = 0, clearOfCost = 0, sample = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const pay = sampleColumn({ kind: "normal", mean: 0, sd: 2000 }, n, seed, "pay");
    const unread = sampleColumn({ kind: "lognormal", p10: 0.5, p90: 2 }, n, seed, "unread");
    const nb = [pay, new Float64Array(n)];
    const e = evppiEstimate(nb, unread);
    assert.equal(evppi(nb, unread), e.value);
    total += e.value;
    if (e.value > e.se) clear++;
    if (e.value - e.se > 30) clearOfCost++;
    sample += evsi(nb, unread, { kind: "noisy", relSd: 0.2 }, seed, "t");
  }
  assert.ok(total / runs < 25, `on average ${total / runs}`);
  assert.ok(sample / runs < 25, `a test of it: on average ${sample / runs}`);
  // What is left is noise around zero, and the estimate says how much: few runs clear their own standard error.
  assert.ok(clear <= 15, `${clear} runs of ${runs} scored more than their standard error`);
  assert.ok(clearOfCost <= 4, `${clearOfCost} runs of ${runs} would have paid 30 to learn it`);

  // An input that does matter keeps its worth. Learning a, with the payoff a + b: 600·φ(0).
  let learnt = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const a = sampleColumn({ kind: "normal", mean: 0, sd: 600 }, n, seed, "a"), b = sampleColumn({ kind: "normal", mean: 0, sd: 1900 }, n, seed, "b");
    learnt += evppi([Float64Array.from(a, (v, i) => v + b[i]), new Float64Array(n)], a);
  }
  const exact = 600 / Math.sqrt(2 * Math.PI);
  assert.ok(learnt / runs > 0.92 * exact && learnt / runs < 1.03 * exact, `${learnt / runs} against ${exact}`);
});

test("a figure the payoff does not read is not worth a question, and one it does read is", () => {
  // With no bar to clear (nothing yet worth doing, and an hour counted as free), "is knowing it worth more than
  // nothing?" was true whenever the estimate came out above zero, which noise alone does in about half of runs.
  const n = 1000, runs = 100;
  let above = 0, asked = 0, needed = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const pay = sampleColumn({ kind: "normal", mean: 0, sd: 2000 }, n, seed, "pay");
    const unread = sampleColumn({ kind: "lognormal", p10: 0.5, p90: 2 }, n, seed, "unread");
    const e = evppiEstimate([pay, new Float64Array(n)], unread);
    if (e.value > 0) above++;
    if (clearOf(e)) asked++;
    const a = sampleColumn({ kind: "normal", mean: 0, sd: 600 }, n, seed, "a"), b = sampleColumn({ kind: "normal", mean: 0, sd: 1900 }, n, seed, "b");
    if (clearOf(evppiEstimate([Float64Array.from(a, (v, i) => v + b[i]), new Float64Array(n)], a), 30)) needed++;
  }
  assert.ok(above >= 30, `the estimate alone is above zero in ${above} runs of ${runs}`);
  assert.ok(asked <= 15, `asked in ${asked} runs of ${runs}`);
  assert.ok(needed >= 97, `a figure worth about 240 cleared a bar of 30 in ${needed} runs of ${runs}`);
});

test("evsi: grows with the sample, never exceeds perfect information on the input", () => {
  const n = 20000;
  const p = sampleColumn({ kind: "beta", a: 2, b: 8 }, n, 7, "rate");
  // Pursue pays 10,000 × rate − 1,800; skipping pays 0. Break-even rate 0.18, prior mean 0.2.
  const nb = [Float64Array.from(p, (v) => 10000 * v - 1800), new Float64Array(n)];
  const perfect = evppi(nb, p);
  const small = evsi(nb, p, { kind: "binomial", n: 10 }, 7, "t10");
  const medium = evsi(nb, p, { kind: "binomial", n: 50 }, 7, "t50");
  const large = evsi(nb, p, { kind: "binomial", n: 400 }, 7, "t400");
  assert.ok(small > 0, "ten trials say something");
  assert.ok(small < medium && medium < large, `more trials are worth more: ${small}, ${medium}, ${large}`);
  assert.ok(large <= perfect + 1e-9);
  assert.ok(large > 0.8 * perfect, "four hundred trials are close to knowing the rate");
  const noisyTight = evsi(nb, p, { kind: "noisy", relSd: 0.05 }, 7, "n1");
  const noisyLoose = evsi(nb, p, { kind: "noisy", relSd: 1.5 }, 7, "n2");
  assert.ok(noisyLoose < noisyTight && noisyTight <= perfect + 1e-9);
});

test("binomial quantile: matches the distribution", () => {
  assert.equal(binomialQuantile(0.5, 10, 0), 0);
  assert.equal(binomialQuantile(0.5, 10, 1), 10);
  assert.equal(binomialQuantile(0.0005, 10, 0.5), 0);       // P(0) = 1/1024
  assert.equal(binomialQuantile(0.5, 10, 0.5), 5);
  const u = sampleColumn({ kind: "uniform", min: 0, max: 1 }, 20000, 8, "u");
  const ks = Array.from(u, (v) => binomialQuantile(v, 30, 0.2));
  close(mean(ks), 6, 0.05);
  close(variance(ks), 30 * 0.2 * 0.8, 0.15);
  const big = Array.from(u, (v) => binomialQuantile(v, 2000, 0.1));
  close(mean(big), 200, 0.5);
  close(variance(big), 180, 6);
});

test("knowledge gradient: zero when certain, larger where a measurement could change the leader", () => {
  const kg = knowledgeGradient([10, 9, 2], [4, 4, 4], [1, 1, 1]);
  assert.ok(kg[1] > kg[2], "the close contender is worth measuring more than the distant one");
  assert.ok(kg.every((v) => v >= 0));
  assert.deepEqual(knowledgeGradient([10, 9], [0, 0], [1, 1]), [0, 0]);
  // Symmetric case, closed form: σ̃ = 4/√5, z = −1/σ̃.
  const s = 4 / Math.sqrt(5), z = -1 / s;
  const phi = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  close(kg[0], s * (phi + z * 0.28806), 1e-3); // Φ(−0.559) ≈ 0.28806
});

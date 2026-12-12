import { test } from "node:test";
import assert from "node:assert/strict";
import { makeRng, stratifiedUniforms, hashSeed } from "../src/core/rng.ts";
import { Phi, PhiInv, betaInc, betaIncInv, lnGamma } from "../src/core/math.ts";
import { stableStringify, contentId, quantile, roundToPrecision, mean, sd } from "../src/core/util.ts";

test("rng: same seed, same stream; different seeds differ", () => {
  const a = makeRng(42), b = makeRng(42), c = makeRng(43);
  const xs = Array.from({ length: 5 }, () => a.next());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b.next()));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, () => c.next()));
  assert.ok(xs.every((x) => x > 0 && x < 1));
});

test("rng: uniform moments", () => {
  const r = makeRng("moments");
  const xs = Array.from({ length: 20000 }, () => r.next());
  assert.ok(Math.abs(mean(xs) - 0.5) < 0.01);
  assert.ok(Math.abs(sd(xs) - Math.sqrt(1 / 12)) < 0.01);
});

test("stratified uniforms: one per stratum, reproducible by label", () => {
  const u = stratifiedUniforms(100, 7, "x");
  const strata = new Set(Array.from(u, (v) => Math.floor(v * 100)));
  assert.equal(strata.size, 100);
  assert.deepEqual(Array.from(u), Array.from(stratifiedUniforms(100, 7, "x")));
  assert.notDeepEqual(Array.from(u), Array.from(stratifiedUniforms(100, 7, "y")));
  assert.notEqual(hashSeed(1, "a"), hashSeed(1, "b"));
});

test("normal cdf and its inverse agree with known values", () => {
  assert.ok(Math.abs(Phi(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(Phi(1.96) - 0.9750021) < 1e-6);
  assert.ok(Math.abs(PhiInv(0.975) - 1.959964) < 1e-5);
  assert.ok(Math.abs(PhiInv(0.1) + 1.2815516) < 1e-5);
  for (const p of [0.001, 0.02, 0.3, 0.5, 0.8, 0.999]) assert.ok(Math.abs(Phi(PhiInv(p)) - p) < 1e-6);
});

test("gamma and incomplete beta: closed forms", () => {
  assert.ok(Math.abs(lnGamma(5) - Math.log(24)) < 1e-10);
  assert.ok(Math.abs(lnGamma(0.5) - 0.5 * Math.log(Math.PI)) < 1e-10);
  assert.ok(Math.abs(betaInc(0.3, 1, 1) - 0.3) < 1e-10);            // uniform
  assert.ok(Math.abs(betaInc(0.5, 2, 2) - 0.5) < 1e-10);            // symmetric
  assert.ok(Math.abs(betaInc(0.25, 2, 1) - 0.0625) < 1e-10);        // x^2
  for (const p of [0.05, 0.5, 0.9]) assert.ok(Math.abs(betaInc(betaIncInv(p, 3, 7), 3, 7) - p) < 1e-9);
});

test("stable json and content ids ignore key order", () => {
  assert.equal(stableStringify({ b: 1, a: [2, { d: 1, c: 2 }] }), '{"a":[2,{"c":2,"d":1}],"b":1}');
  assert.equal(contentId("x", { a: 1, b: 2 }), contentId("x", { b: 2, a: 1 }));
  assert.notEqual(contentId("x", { a: 1 }), contentId("x", { a: 2 }));
});

test("quantile and precision rounding", () => {
  assert.equal(quantile([1, 2, 3, 4, 5], 0.5), 3);
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(roundToPrecision(12345.678, 0.5), 10000);
  assert.equal(roundToPrecision(12345.678, 0.1), 12000);
  assert.equal(roundToPrecision(12345.678, 0.01), 12300);
});

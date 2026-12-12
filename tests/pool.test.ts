import { test } from "node:test";
import assert from "node:assert/strict";
import { POOLING, distMoments, pool } from "../src/genome/pool.ts";
import { distMean, distQuantile, validateDist, type Dist } from "../src/econ/dist.ts";
import { close } from "./helpers.ts";

// What is usual for the share of contacts who buy a freelance service: about 2.4%, and rarely above 5%.
const USUAL: Dist = { kind: "beta", a: 1.5, b: 60 };
// One page's figure with the spread a market page's number tends to have.
const around = (median: number, sd: number, rate: boolean): { median: number; p10: number; p90: number } => {
  const z = 1.2815515655446004;
  if (!rate) return { median, p10: median * Math.exp(-z * sd), p90: median * Math.exp(z * sd) };
  const l = Math.log(median / (1 - median)), s = (x: number): number => 1 / (1 + Math.exp(-x));
  return { median, p10: s(l - z * sd), p90: s(l + z * sd) };
};
const q = (d: Dist, u: number): number => distQuantile(d, u);

test("pooling: a weak source that contradicts what is usual does not overturn it, and good sources that agree do", () => {
  const says = around(0.2, 0.45, true);
  const forum = pool({ usual: USUAL, evidence: says, rate: true, backing: 0.55 });
  assert.equal(validateDist(forum.dist), null);
  assert.ok(distMean(forum.dist) < 0.1, `a forum post saying 20% does not make 20% the estimate (${distMean(forum.dist)})`);
  assert.ok(q(forum.dist, 0.5) < 0.05, `and the middle of the range stays near what is usual (${q(forum.dist, 0.5)})`);
  assert.ok(forum.cases!.agree < 0.5, "the two cannot both be right, and the weights say so");
  assert.ok(forum.cases!.usualRight > forum.cases!.sourcesRight * 0.5, "one weak source against a usual range is not given the benefit of the doubt");

  const strong = pool({ usual: USUAL, evidence: around(0.2, 0.1, true), rate: true, backing: 0.98 });
  assert.ok(distMean(strong.dist) > 0.15, `several good sources that agree are believed (${distMean(strong.dist)})`);
  assert.ok(strong.cases!.sourcesRight > 0.8);
  const { agree, sourcesRight, usualRight } = strong.cases!;
  close(agree + sourcesRight + usualRight, 1, 1e-9);
});

test("pooling: where the sources and the usual range cannot both be right, the range reaches both", () => {
  const p = pool({ usual: USUAL, evidence: around(0.2, 0.15, true), rate: true, backing: 0.85 });
  assert.ok(q(p.dist, 0.1) < 0.051, `the low end is inside what is usual (${q(p.dist, 0.1)})`);
  assert.ok(q(p.dist, 0.9) > 0.2, `the high end reaches what the source says (${q(p.dist, 0.9)})`);
  // Setting the usual-is-right case aside leaves the case as the sources put it.
  assert.ok(distMean(p.ifSourcesRight) > distMean(p.dist));
  close(distMean(p.ifSourcesRight), 0.2, 0.03);
});

test("pooling: sources that agree with what is usual settle the market's figure and still leave room for the person's own", () => {
  const p = pool({ usual: USUAL, evidence: around(0.03, 0.15, true), rate: true, backing: 0.85 });
  assert.ok(p.cases!.agree > 0.5);
  const mean = distMean(p.dist);
  assert.ok(mean > 0.024 && mean < 0.034, `the estimate lies between what is usual and what the page says (${mean})`);
  assert.ok(q(p.dist, 0.9) / q(p.dist, 0.1) > 3, "one page about the market does not pin down one person's figure to within a fifth");
  assert.ok(q(p.dist, 0.9) / q(p.dist, 0.1) < q(USUAL, 0.9) / q(USUAL, 0.1), "but it is narrower than knowing nothing");
  assert.ok(p.ownSpread > 0);
});

test("pooling: with nothing usual, an amount keeps the sources' mean and widens by the person-to-person spread", () => {
  const says = around(400, 0.15, false);
  const p = pool({ usual: null, evidence: says, rate: false, backing: 0.85 });
  assert.equal(p.cases, null);
  assert.equal(p.dist.kind, "lognormal");
  const market = 400 * Math.exp(0.15 ** 2 / 2);
  close(distMean(p.dist), market, market * 0.01);
  const sd = Math.log(q(p.dist, 0.9) / q(p.dist, 0.1)) / (2 * 1.2815515655446004);
  close(sd, Math.sqrt(0.15 ** 2 + POOLING.ownSpread.log ** 2), 0.01);
  assert.ok(q(p.dist, 0.5) < 400, "the spread is added without raising the mean, so the middle falls a little");

  // A posted price is the same for whoever pays it.
  const posted = pool({ usual: null, evidence: says, rate: false, backing: 0.85, ownSpread: 0 });
  close(q(posted.dist, 0.1), says.p10, 0.5);
  close(q(posted.dist, 0.9), says.p90, 0.5);
  assert.equal(posted.ownSpread, 0);
});

test("pooling: a share is kept as a share, with the mean and spread of the cases it stands for", () => {
  const p = pool({ usual: USUAL, evidence: around(0.5, 0.45, true), rate: true, backing: 0.55 });
  assert.equal(p.dist.kind, "logitnormal");
  assert.ok(q(p.dist, 0.01) > 0 && q(p.dist, 0.99) < 1);
  const m = distMoments(p.dist);
  assert.ok(m.mean > distMean(USUAL) && m.mean < 0.5);
  assert.ok(Math.sqrt(m.variance) > Math.sqrt(distMoments(USUAL).variance), "a conflict leaves more doubt than the usual range had, not less");
  // The same inputs give the same range.
  assert.deepEqual(pool({ usual: USUAL, evidence: around(0.5, 0.45, true), rate: true, backing: 0.55 }), p);
});

test("pooling: backing is a chance, so values outside it are clamped and never make a case certain", () => {
  const sure = pool({ usual: USUAL, evidence: around(0.2, 0.1, true), rate: true, backing: 1 });
  assert.ok(sure.cases!.usualRight > 0);
  const none = pool({ usual: USUAL, evidence: around(0.2, 0.1, true), rate: true, backing: 0 });
  assert.ok(none.cases!.usualRight < 1 && none.cases!.usualRight > 0.9);
});

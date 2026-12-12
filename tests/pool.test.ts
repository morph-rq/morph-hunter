import { test } from "node:test";
import assert from "node:assert/strict";
import { POOLING, distMoments, pool } from "../src/genome/pool.ts";
import { distMean, distQuantile, isShare, sampleColumn, scaleDist, validateDist, type Dist } from "../src/econ/dist.ts";
import { posterior } from "../src/genome/tested.ts";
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
  // The case as the sources put it.
  const right = p.ifSourcesRight;
  assert.equal(right.kind, "lognormal");
  const market = 400 * Math.exp(0.15 ** 2 / 2);
  close(distMean(right), market, market * 0.01);
  const sd = Math.log(q(right, 0.9) / q(right, 0.1)) / (2 * 1.2815515655446004);
  close(sd, Math.sqrt(0.15 ** 2 + POOLING.ownSpread.log ** 2), 0.01);
  assert.ok(q(right, 0.5) < 400, "the spread is added without raising the mean, so the middle falls a little");

  // A posted price is the same for whoever pays it.
  const posted = pool({ usual: null, evidence: says, rate: false, backing: 0.85, ownSpread: 0 });
  close(q(posted.ifSourcesRight, 0.1), says.p10, 0.5);
  close(q(posted.ifSourcesRight, 0.9), says.p90, 0.5);
  assert.equal(posted.ownSpread, 0);
});

test("pooling: with nothing usual, the belief keeps the chance that its sources are wrong", () => {
  // One forum post and two market sources giving the same figure with the same spread: the system calls the
  // first right 55 times in 100 and the second 98. Before this repair the two got the same range.
  const says = around(900, 0.45, false);
  const weak = pool({ usual: null, evidence: says, rate: false, backing: 0.55 });
  const strong = pool({ usual: null, evidence: says, rate: false, backing: 0.98 });
  assert.deepEqual(weak.ifSourcesRight, strong.ifSourcesRight, "what the sources say is the same case in both");
  assert.equal(weak.dist.kind, "mixture");
  assert.equal(validateDist(weak.dist), null);
  close(weak.sourcesWrong!, 0.45, 1e-9);
  close(strong.sourcesWrong!, 0.02, 1e-9);
  // Not knowing whether a source is right is no reason to expect more, or less.
  const mean = distMean(weak.ifSourcesRight);
  close(distMean(weak.dist), mean, mean * 0.01);
  close(distMean(strong.dist), mean, mean * 0.01);
  // The weak source's belief reaches much lower figures; the strong one's is nearly the case as the sources put it.
  assert.ok(q(weak.dist, 0.1) < 0.65 * q(weak.ifSourcesRight, 0.1), `10% point ${q(weak.dist, 0.1)} against ${q(weak.ifSourcesRight, 0.1)}`);
  assert.ok(q(strong.dist, 0.1) > 0.93 * q(strong.ifSourcesRight, 0.1));
  assert.ok(q(weak.dist, 0.1) < q(strong.dist, 0.1));
  // The likely case keeps its own range: the top of the belief moves by far less than the bottom.
  assert.ok(q(weak.dist, 0.9) < 1.2 * q(weak.ifSourcesRight, 0.9));
  // Backing is a chance here too: never certain either way.
  close(pool({ usual: null, evidence: says, rate: false, backing: 1 }).sourcesWrong!, 0.02, 1e-9);
  close(pool({ usual: null, evidence: says, rate: false, backing: 0 }).sourcesWrong!, 0.98, 1e-9);

  // A share stays a share, between 0 and 1, with the mean of the case as the sources put it.
  const share = pool({ usual: null, evidence: around(0.2, 0.45, true), rate: true, backing: 0.55 });
  assert.ok(isShare(share.dist));
  assert.ok(q(share.dist, 0.001) > 0 && q(share.dist, 0.999) < 1);
  close(distMean(share.dist), distMean(share.ifSourcesRight), 0.005);
  // A figure that can be negative: the wrong case is declared as a multiple of the sources' own spread.
  const signed = pool({ usual: null, evidence: { median: 0, p10: -10, p90: 10 }, rate: false, backing: 0.55 });
  assert.equal(validateDist(signed.dist), null);
  close(distMean(signed.dist), 0, 1e-6);
  assert.ok(q(signed.dist, 0.1) < -10 && q(signed.dist, 0.9) > 10);
  // Where something is usual nothing changes: the sources are weighed against it there.
  assert.equal(pool({ usual: USUAL, evidence: around(0.03, 0.45, true), rate: true, backing: 0.55 }).sourcesWrong, undefined);
});

test("distributions: a mixture is sampled as what it is, one case or the other", () => {
  const narrow: Dist = { kind: "lognormal", p10: 80, p90: 125 }, wide: Dist = { kind: "lognormal", p10: 10, p90: 400 };
  const d: Dist = { kind: "mixture", parts: [{ weight: 3, of: narrow as never }, { weight: 1, of: wide as never }] };
  assert.equal(validateDist(d), null);
  close(distMean(d), 0.75 * distMean(narrow) + 0.25 * distMean(wide), 1e-9);
  // The value at a probability is the one below which that share of the two cases together lies.
  const z = 1.2815515655446004, cdf = (x: number, p: { p10: number; p90: number }): number => {
    const mu = 0.5 * (Math.log(p.p10) + Math.log(p.p90)), s = (Math.log(p.p90) - Math.log(p.p10)) / (2 * z);
    const t = (Math.log(x) - mu) / s;
    // Normal cumulative distribution by a fine sum, independent of the one the code uses.
    let a = 0; const n = 20000, lo = -10;
    for (let i = 0; i < n; i++) { const y = lo + ((i + 0.5) / n) * (t - lo); a += Math.exp(-0.5 * y * y); }
    return (a * (t - lo)) / n / Math.sqrt(2 * Math.PI);
  };
  for (const u of [0.02, 0.1, 0.5, 0.9, 0.98]) {
    const x = q(d, u);
    close(0.75 * cdf(x, narrow as never) + 0.25 * cdf(x, wide as never), u, 2e-4);
  }
  // The likely case keeps its range and the unlikely one still shows in the tails.
  assert.ok(q(d, 0.25) > 75 && q(d, 0.75) < 130, "the middle half stays near the narrow case");
  assert.ok(q(d, 0.01) < 30 && q(d, 0.99) > 300, "the far ends are the wide case's");
  const col = sampleColumn(d, 2000, 7, "x");
  assert.ok(col.every((x) => Number.isFinite(x) && x > 0));
  close(col.reduce((a, b) => a + b, 0) / col.length, distMean(d), distMean(d) * 0.03);
  // One live part is that part; a scaled mixture is the mixture of the scaled parts.
  close(q({ kind: "mixture", parts: [{ weight: 1, of: narrow as never }, { weight: 0, of: wide as never }] }, 0.3), q(narrow, 0.3), 1e-9);
  close(q(scaleDist(d, 2), 0.4), 2 * q(d, 0.4), 1e-6);
  // Only curves with a closed form go in.
  assert.match(validateDist({ kind: "mixture", parts: [{ weight: 1, of: { kind: "beta", a: 2, b: 3 } as never }] })!, /parts must be/);
  assert.match(validateDist({ kind: "mixture", parts: [] })!, /at least one/);
  assert.match(validateDist({ kind: "mixture", parts: [{ weight: 0, of: narrow as never }] })!, /above zero/);
  assert.match(validateDist({ kind: "mixture", parts: [{ weight: 1, of: { kind: "normal", mean: 0, sd: 1, min: 0 } }] })!, /bounds/);
  // A reading far from the likely case is believed, because the belief had room for it.
  const after = posterior(d, { kind: "noisy", reading: 20, relSd: 0.1 }).dist;
  assert.ok(q(after, 0.5) > 17 && q(after, 0.5) < 23, `middle after the reading: ${q(after, 0.5)}`);
  const flat = posterior(narrow, { kind: "noisy", reading: 20, relSd: 0.1 }).dist;
  assert.ok(q(flat, 0.5) > 23, "the narrow case alone gives the reading less room");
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

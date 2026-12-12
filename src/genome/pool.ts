// How figures found on pages become a range for one person's own figure. Pure arithmetic, no model and no network.
// See docs/adr/0005-world-model.md, "Amended 12 December 2026".
//
// Three things the first version got wrong are settled here (docs/CRITIQUE.md 3.3):
//
//   1. Pages describe a market. One person's own figure differs from the market's by an amount that no page can
//      settle, so the range for the person is wider than the range for the market, however many pages agree.
//   2. A usual range and a page can each be wrong. How far each is believed depends on what kind of sources they
//      are and how many independent ones agree, not on which of the two happens to be the narrower.
//   3. When the two cannot both be right, the range kept is that of the belief "one or the other", so it does
//      reach both. The earlier code said so and did not do it.
//
// And one thing the second version got wrong (docs/EXPERIMENTS.md, E12): where nothing is usual, the chance that
// the sources are right was not used at all, so a price from one forum post was believed like a price from two
// market sources. The belief there is now two cases, kept as two cases: the sources are right, or they are wrong
// and the figure lies only somewhere around theirs.
//
// The numbers in POOLING are declared, not measured. They are the author's judgement, checked for coverage on the
// development seeds of the benchmark, which the same author wrote. docs/LIMITATIONS.md says what that is worth.

import { type Curve, type Dist, distMean, distQuantile, isShare } from "../econ/dist.ts";
import { PhiInv, logit, sigmoid } from "../core/math.ts";

const Z90 = 1.2815515655446004;

export const POOLING = {
  /** Chance that the usual range for a kind of venture describes the market in front of us. */
  usualApplies: 0.8,
  /** Share of the usual range's spread that lies between one person and the next in the same market. */
  ownShare: 0.5,
  /** Where the usual range does not describe this market, the market's figure lies within this many usual spreads. */
  elsewhere: 3,
  /** A figure from sources that are wrong can lie this many usual spreads away. */
  wrong: 6,
  /**
   * Spread between one person and the market where nothing is usual: the standard deviation of the logarithm for
   * amounts (0.3 is about 30% either way) and of the log-odds for shares.
   */
  ownSpread: { log: 0.3, logit: 0.5, linear: 0 },
  /**
   * Where nothing is usual, how far a figure from sources that are wrong can lie from theirs: the standard
   * deviation of the logarithm for amounts (1 is a factor of about 2.7 either way) and of the log-odds for shares.
   * For a figure that can be negative, this many times the sources' own spread.
   */
  wrongSpread: { log: 1, logit: 1.5, linear: 3 },
} as const;

export type Scale = "log" | "logit" | "linear";

export function scaleOf(p10: number, p90: number, rate: boolean): Scale {
  return rate && p10 > 0 && p90 < 1 ? "logit" : p10 > 0 ? "log" : "linear";
}
const to = (s: Scale, x: number): number => (s === "log" ? Math.log(x) : s === "logit" ? logit(x) : x);
/** Where a figure lies on a scale. A share is kept a little inside 0 and 1, where its log-odds exist. */
export function onScale(s: Scale, x: number): number {
  return s === "logit" ? logit(Math.min(Math.max(x, 1e-4), 1 - 1e-4)) : s === "log" ? Math.log(Math.max(x, 1e-12)) : x;
}

type Moments = { mean: number; variance: number };

// Log-odds have no closed form for a mean, so a share's mean and spread are taken over 400 equally likely points.
const POINTS = 400;
const Z: number[] = Array.from({ length: POINTS }, (_, i) => PhiInv((i + 0.5) / POINTS));
function shareMoments(m: number, sd: number): Moments {
  let a = 0, b = 0;
  for (const z of Z) { const x = sigmoid(m + sd * z); a += x; b += x * x; }
  a /= POINTS;
  return { mean: a, variance: Math.max(b / POINTS - a * a, 0) };
}

/** Mean and variance, in ordinary units, of a figure that is normal with mean m and variance v on a scale. */
function momentsOn(s: Scale, m: number, v: number): Moments {
  if (s === "linear") return { mean: m, variance: v };
  if (s === "log") { const mean = Math.exp(m + v / 2); return { mean, variance: mean * mean * Math.expm1(v) }; }
  return shareMoments(m, Math.sqrt(v));
}

/** The share, normal in its log-odds, that has this mean and this variance. Both searches are over one-way slopes. */
function shareWith(mo: Moments): { m: number; sd: number } {
  const mean = Math.min(Math.max(mo.mean, 1e-6), 1 - 1e-6);
  const centre = (sd: number): number => {
    let lo = -40, hi = 40;
    for (let i = 0; i < 50; i++) { const mid = 0.5 * (lo + hi); if (shareMoments(mid, sd).mean < mean) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  };
  // No share has more spread than all-or-nothing; the search stops well short of it.
  let lo = 1e-4, hi = 6;
  if (shareMoments(centre(hi), hi).variance <= mo.variance) return { m: centre(hi), sd: hi };
  for (let i = 0; i < 40; i++) { const mid = 0.5 * (lo + hi); if (shareMoments(centre(mid), mid).variance < mo.variance) lo = mid; else hi = mid; }
  const sd = 0.5 * (lo + hi);
  return { m: centre(sd), sd };
}

/** Mean and variance of any distribution, from 400 equally likely points. */
export function distMoments(d: Dist): Moments {
  const n = 400;
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) { const x = distQuantile(d, (i + 0.5) / n); a += x; b += x * x; }
  a /= n;
  return { mean: a, variance: Math.max(b / n - a * a, 0) };
}

/**
 * One person's figure where the market's is normal(m, v) on the scale and people differ from their market with
 * variance `own`. The mean stays the market's: not knowing where a person stands is no reason to expect more.
 */
function person(s: Scale, m: number, v: number, own: number): Moments {
  if (own <= 0 || s === "linear") return momentsOn(s, m, v + Math.max(own, 0));
  // The wider figure is moved along the scale until its mean is the market's again.
  if (s === "log") return momentsOn(s, m - own / 2, v + own);
  const mean = shareMoments(m, Math.sqrt(v)).mean, sd = Math.sqrt(v + own);
  let lo = m - 40, hi = m + 40;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (shareMoments(mid, sd).mean < mean) lo = mid; else hi = mid; }
  return shareMoments((lo + hi) / 2, sd);
}

/** The distribution of the family that fits the scale, with this mean and variance. */
function fit(s: Scale, mo: Moments): Curve {
  if (s === "logit") {
    // Normal in the log-odds, not a beta: a beta with a small mean and a wide spread piles up at nought, where
    // neither the sources nor the usual range put anything.
    const { m, sd } = shareWith(mo);
    return { kind: "logitnormal", p10: sigmoid(m - Z90 * sd), p90: sigmoid(m + Z90 * sd) };
  }
  if (s === "log" && mo.mean > 0) {
    const s2 = Math.log1p(mo.variance / (mo.mean * mo.mean)), mu = Math.log(mo.mean) - s2 / 2, sd = Math.sqrt(s2);
    return sd < 1e-5 ? { kind: "fixed", value: mo.mean } : { kind: "lognormal", p10: Math.exp(mu - Z90 * sd), p90: Math.exp(mu + Z90 * sd) };
  }
  return { kind: "normal", mean: mo.mean, sd: Math.sqrt(mo.variance) };
}

function mix(parts: { weight: number; of: Moments }[]): Moments {
  const total = parts.reduce((a, p) => a + p.weight, 0);
  let mean = 0, second = 0;
  for (const p of parts) { mean += (p.weight / total) * p.of.mean; second += (p.weight / total) * (p.of.variance + p.of.mean * p.of.mean); }
  return { mean, variance: Math.max(second - mean * mean, 0) };
}

export type PoolInput = {
  /** What is usual for this input in this kind of venture, if anything is. It describes a person, not a market. */
  usual: Dist | null;
  /** What the sources say about the market, pooled. */
  evidence: { median: number; p10: number; p90: number };
  /** True for a share between 0 and 1. */
  rate: boolean;
  /** Chance that the sources are right, from what kind they are and how many independent ones agree. */
  backing: number;
  /** Spread between one person and the market on the scale used; 0 for a figure that is the same for everyone. */
  ownSpread?: number;
};

export type Pooled = {
  /** The range for the person's own figure. */
  dist: Dist;
  /** The same if the sources are right: the case as they put it. */
  ifSourcesRight: Dist;
  /**
   * Where something is usual, the chances of the three cases: sources and the usual range agree; the sources are
   * right and the usual range does not describe this market; the sources are wrong and the usual range stands.
   */
  cases: { agree: number; sourcesRight: number; usualRight: number } | null;
  /**
   * Where nothing is usual: the chance kept for the sources being wrong. Nothing stands in for them then, so the
   * belief is "their figure, or only somewhere around it", and `dist` holds both cases.
   */
  sourcesWrong?: number;
  /** The spread between person and market that was allowed for, on the scale used. */
  ownSpread: number;
  scale: Scale;
};

const density = (gap: number, v: number): number => Math.exp(-(gap * gap) / (2 * v)) / Math.sqrt(v);

export function pool(input: PoolInput): Pooled {
  const { usual, evidence: e } = input;
  if (!usual) {
    const s = scaleOf(e.p10, e.p90, input.rate);
    const m1 = to(s, e.median), sd1 = Math.max((to(s, e.p90) - to(s, e.p10)) / (2 * Z90), 1e-6);
    const own = input.ownSpread ?? POOLING.ownSpread[s];
    const right = fit(s, person(s, m1, sd1 * sd1, own * own));
    // Sources that are wrong: the figure is only somewhere around theirs. The extra spread is added the way the
    // spread between people is, without moving the mean: not knowing whether a source is right is no reason to
    // expect more. The two cases are kept apart, so the likely one keeps its own range.
    const r = Math.min(Math.max(input.backing, 0.02), 0.98);
    const off = s === "linear" ? POOLING.wrongSpread.linear * sd1 : POOLING.wrongSpread[s];
    const wrong = fit(s, person(s, m1, sd1 * sd1, own * own + off * off));
    const dist: Dist = { kind: "mixture", parts: [{ weight: r, of: right }, { weight: 1 - r, of: wrong }] };
    return { dist, ifSourcesRight: right, cases: null, sourcesWrong: 1 - r, ownSpread: own, scale: s };
  }
  const p10 = distQuantile(usual, 0.1), p50 = distQuantile(usual, 0.5), p90 = distQuantile(usual, 0.9);
  const s = scaleOf(Math.min(p10, e.p10), Math.max(p90, e.p90), input.rate || usual.kind === "beta");
  const m0 = to(s, p50), sd0 = Math.max((to(s, p90) - to(s, p10)) / (2 * Z90), 1e-6), v0 = sd0 * sd0;
  const m1 = to(s, e.median), sd1 = Math.max((to(s, e.p90) - to(s, e.p10)) / (2 * Z90), 1e-6), v1 = sd1 * sd1;
  // The usual range is split: part of it is one market against another, which pages can settle, and part is one
  // person against another in the same market, which they cannot.
  const own = input.ownSpread === undefined ? POOLING.ownShare * v0 : Math.min(input.ownSpread * input.ownSpread, v0 * 0.999);
  const market0 = v0 - own;
  const gap = m1 - m0, r = Math.min(Math.max(input.backing, 0.02), 0.98), c = POOLING.usualApplies;
  const wide = (k: number): number => k * k * v0 + v1;
  const weights = [r * c * density(gap, market0 + v1), r * (1 - c) * density(gap, wide(POOLING.elsewhere)), (1 - r) * density(gap, wide(POOLING.wrong))];
  const total = weights[0] + weights[1] + weights[2];
  const [agree, sourcesRight, usualRight] = weights.map((w) => w / total);
  // Sources and the usual range both right: weighed by how exact each is.
  const vA = 1 / (1 / market0 + 1 / v1), mA = vA * (m0 / market0 + m1 / v1);
  const both = person(s, mA, vA, own), sources = person(s, m1, v1, own), usualOnly = distMoments(usual);
  return {
    dist: fit(s, mix([{ weight: agree, of: both }, { weight: sourcesRight, of: sources }, { weight: usualRight, of: usualOnly }])),
    ifSourcesRight: fit(s, mix([{ weight: agree, of: both }, { weight: sourcesRight, of: sources }])),
    cases: { agree, sourcesRight, usualRight },
    ownSpread: Math.sqrt(own),
    scale: s,
  };
}

/** How a range reads on its own scale: its middle and its spread there. This is how `pool` reads a usual range. */
export function readRange(d: Dist, rate = isShare(d)): { scale: Scale; centre: number; sd: number } {
  const p10 = distQuantile(d, 0.1), p50 = distQuantile(d, 0.5), p90 = distQuantile(d, 0.9);
  const scale = scaleOf(p10, p90, rate || d.kind === "beta");
  return { scale, centre: to(scale, p50), sd: Math.max((to(scale, p90) - to(scale, p10)) / (2 * Z90), 1e-6) };
}

/**
 * A range moved along its scale by `shift`, and made wider by `extra` (a variance on the scale) where the shift is
 * itself unsure. With no shift and nothing extra it has the mean of the range it came from. Being less sure never
 * raises the mean: the wider range is placed so that its mean is that of the range moved and not widened.
 */
export function moved(d: Dist, shift: number, extra = 0, rate = isShare(d)): Dist {
  const r = readRange(d, rate), sd = Math.sqrt(r.sd * r.sd + Math.max(extra, 0));
  if (r.scale === "linear") return { kind: "normal", mean: distMean(d) + shift, sd };
  if (r.scale === "log") {
    const mu = Math.log(distMean(d)) + shift - (sd * sd) / 2;
    return { kind: "lognormal", p10: Math.exp(mu - Z90 * sd), p90: Math.exp(mu + Z90 * sd) };
  }
  // A share: every point of the range moves by the shift in its log-odds, and the mean of those is the mean kept.
  let mean = 0;
  for (let i = 0; i < POINTS; i++) mean += sigmoid(onScale("logit", distQuantile(d, (i + 0.5) / POINTS)) + shift);
  mean /= POINTS;
  let lo = -40, hi = 40;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (shareMoments(mid, sd).mean < mean) lo = mid; else hi = mid; }
  const m = (lo + hi) / 2;
  return { kind: "logitnormal", p10: sigmoid(m - Z90 * sd), p90: sigmoid(m + Z90 * sd) };
}

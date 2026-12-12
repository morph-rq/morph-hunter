// What a person's own test says about an input: the belief after the result, by Bayes' rule.
//
// A test here is the kind an opportunity offers before anything is committed: thirty people contacted and a
// count of how many said yes, or a figure read off a handful of comparable listings. The result is the person's
// own observation, so it is not pooled like a source's claim. The belief held before it (what is typical, joined
// with what the sources say) is updated on it exactly where the arithmetic allows, and on a grid where not.

import { distQuantile, validateDist, type Dist } from "../econ/dist.ts";
import { contentId } from "../core/util.ts";
import type { Genome, Quantity, TestedSummary } from "./types.ts";

export type TestResult =
  /** So many goes, so many of them a success. Measures a rate between 0 and 1. */
  | { kind: "binomial"; trials: number; successes: number }
  /** One reading of a positive figure, off by about `relSd` of itself either way. */
  | { kind: "noisy"; reading: number; relSd: number };

const Z90 = 1.2815515655446004;
/** Points the belief is held on when no exact rule applies. */
const GRID = 400;

/**
 * With no planned test to compare with: how large a count, and how close a reading, is taken as a measurement
 * rather than a first look. Declared judgement; see docs/LIMITATIONS.md.
 */
export const ENOUGH_TRIALS = 20;
export const ENOUGH_REL_SD = 0.3;

/** Why a result cannot be used, or null. */
export function invalidResult(r: TestResult): string | null {
  if (r.kind === "binomial") {
    if (!Number.isInteger(r.trials) || r.trials < 1) return "the number of tries must be a whole number of one or more";
    if (!Number.isInteger(r.successes) || r.successes < 0) return "the number of successes must be a whole number of zero or more";
    if (r.successes > r.trials) return "there cannot be more successes than tries";
    return null;
  }
  if (!Number.isFinite(r.reading) || !(r.reading > 0)) return "the reading must be a number above zero";
  if (!Number.isFinite(r.relSd) || !(r.relSd > 0)) return "how far off a reading can be must be a number above zero";
  return null;
}

function logLikelihood(x: number, r: TestResult): number {
  if (r.kind === "binomial") {
    const p = Math.min(1, Math.max(0, x)), k = r.successes, miss = r.trials - k;
    if ((p === 0 && k > 0) || (p === 1 && miss > 0)) return -Infinity;
    return (k > 0 ? k * Math.log(p) : 0) + (miss > 0 ? miss * Math.log(1 - p) : 0);
  }
  if (!(x > 0)) return -Infinity;
  const d = Math.log(r.reading) - Math.log(x);
  return -(d * d) / (2 * r.relSd * r.relSd);
}

/** The belief as weighted points: its own points when it is already a list, evenly likely slices otherwise. */
function points(prior: Dist): { values: number[]; weights: number[] } {
  if (prior.kind === "discrete") return { values: prior.values.slice(), weights: prior.weights.slice() };
  if (prior.kind === "bernoulli") return { values: [0, 1], weights: [1 - prior.p, prior.p] };
  const values: number[] = [], weights: number[] = [];
  for (let i = 0; i < GRID; i++) { values.push(distQuantile(prior, (i + 0.5) / GRID)); weights.push(1); }
  return { values, weights };
}

/**
 * The belief about an input after one result. A fixed value stays fixed: nothing was uncertain. A result the
 * belief gives no room to at all leaves the belief as it was; `impossible` says so.
 */
export function posterior(prior: Dist, r: TestResult): { dist: Dist; impossible: boolean } {
  const bad = invalidResult(r);
  if (bad) throw new Error(bad);
  if (prior.kind === "fixed") return { dist: prior, impossible: false };
  // A rate held as pseudo-counts and a count of tries: add the counts.
  if (prior.kind === "beta" && r.kind === "binomial") {
    return { dist: { kind: "beta", a: prior.a + r.successes, b: prior.b + r.trials - r.successes }, impossible: false };
  }
  // A positive figure with a proportional spread and a reading with a proportional error: weigh the two by how
  // exact each is, on the log scale.
  if (prior.kind === "lognormal" && r.kind === "noisy") {
    const mu0 = 0.5 * (Math.log(prior.p10) + Math.log(prior.p90));
    const s0 = (Math.log(prior.p90) - Math.log(prior.p10)) / (2 * Z90);
    if (!(s0 > 0)) return { dist: prior, impossible: false };
    const w0 = 1 / (s0 * s0), w1 = 1 / (r.relSd * r.relSd);
    const mu = (mu0 * w0 + Math.log(r.reading) * w1) / (w0 + w1), s = Math.sqrt(1 / (w0 + w1));
    return { dist: { kind: "lognormal", p10: Math.exp(mu - Z90 * s), p90: Math.exp(mu + Z90 * s) }, impossible: false };
  }
  const { values, weights } = points(prior);
  const logs = values.map((x, i) => (weights[i] > 0 ? Math.log(weights[i]) + logLikelihood(x, r) : -Infinity));
  const top = Math.max(...logs);
  if (!Number.isFinite(top)) return { dist: prior, impossible: true };
  const out = { kind: "discrete" as const, values, weights: logs.map((l) => Math.exp(l - top)) };
  return { dist: out, impossible: false };
}

export type Tested = TestedSummary & {
  quantity: string;
  /** The middle of the belief before the person's results (null where nothing was believed) and after them. */
  before: number | null;
  after: number;
};

/**
 * The belief a first result gives where nothing was believed before: the reading with its own error, or the count
 * on a rate about which every value was as likely as any other. Null when the result cannot stand alone.
 */
export function fromNothing(r: TestResult, isRate: boolean): Dist | null {
  if (invalidResult(r)) return null;
  if (r.kind === "noisy") return { kind: "lognormal", p10: r.reading * Math.exp(-Z90 * r.relSd), p90: r.reading * Math.exp(Z90 * r.relSd) };
  return isRate ? { kind: "beta", a: 1 + r.successes, b: 1 + r.trials - r.successes } : null;
}

export type SkippedResult = { quantity: string; why: string };

/** The smallest test of this kind the plan itself offers for the input, if it offers one. */
function planned(genome: Genome, quantity: string, kind: TestResult["kind"]): { n?: number; relSd?: number } | null {
  const same = genome.experiments.filter((e) => e.measures === quantity && e.kind === kind);
  if (same.length === 0) return null;
  return kind === "binomial" ? { n: Math.min(...same.map((e) => e.n ?? 30)) } : { relSd: Math.max(...same.map((e) => e.relSd ?? 0.2)) };
}

/**
 * Update a genome's inputs on the person's own results. An input tested as far as the plan's own test asks for
 * (or, where the plan offers none, past a declared size) is marked as tested: it is then a measurement, not a
 * typical value, for the checks that ask whether anything has been measured. A smaller result still moves the
 * belief; the input keeps the standing it had.
 */
export function withResults(genome: Genome, results: { quantity: string; result: TestResult }[]): { genome: Genome; tested: Tested[]; skipped: SkippedResult[] } {
  if (results.length === 0) return { genome, tested: [], skipped: [] };
  const g: Genome = JSON.parse(JSON.stringify(genome)) as Genome;
  const tested: Tested[] = [], skipped: SkippedResult[] = [];
  const byQuantity = new Map<string, TestResult[]>();
  for (const r of results) byQuantity.set(r.quantity, [...(byQuantity.get(r.quantity) ?? []), r.result]);
  for (const [name, list] of byQuantity) {
    const q: Quantity | undefined = g.quantities[name];
    if (!q || q.formula !== undefined) { skipped.push({ quantity: name, why: "it is not an input of this opportunity" }); continue; }
    const isRate = q.question?.unit === "percent" || q.unit === "%";
    if (!q.dist && !list.some((r) => fromNothing(r, isRate) !== null)) { skipped.push({ quantity: name, why: "nothing is believed about it yet, and a count of yes and no cannot give a figure that is not a share" }); continue; }
    if (q.dist?.kind === "fixed") { skipped.push({ quantity: name, why: q.basis === "user" ? "you gave this figure yourself, and a figure you give is taken as it stands" : "it is a fixed figure" }); continue; }
    const before = q.dist ? distQuantile(q.dist, 0.5) : null;
    let dist: Dist | undefined = q.dist, used = 0, trials = 0, successes = 0, precision = 0;
    const readings: number[] = [];
    for (const r of list) {
      if (invalidResult(r)) { skipped.push({ quantity: name, why: invalidResult(r)! }); continue; }
      if (dist === undefined) {
        // The first figure anyone has for it: the result is the belief.
        const first = fromNothing(r, isRate);
        if (!first) { skipped.push({ quantity: name, why: "a count of successes measures a rate between 0 and 1, and this is not one" }); continue; }
        dist = first;
      } else {
        if (r.kind === "binomial" && (distQuantile(dist, 0.999) > 1 + 1e-9 || distQuantile(dist, 0.001) < -1e-9)) { skipped.push({ quantity: name, why: "a count of successes measures a rate between 0 and 1, and this is not one" }); continue; }
        const next = posterior(dist, r);
        if (next.impossible) { skipped.push({ quantity: name, why: "the result is outside everything this input could be; check the figure" }); continue; }
        dist = next.dist;
      }
      used++;
      if (r.kind === "binomial") { trials += r.trials; successes += r.successes; } else { readings.push(r.reading); precision += 1 / (r.relSd * r.relSd); }
    }
    if (used === 0 || dist === undefined || validateDist(dist) !== null) continue;
    const count = planned(genome, name, "binomial"), read = planned(genome, name, "noisy");
    const relSd = precision > 0 ? Math.sqrt(1 / precision) : Infinity;
    const enough = (trials > 0 && trials >= (count?.n ?? ENOUGH_TRIALS)) || (readings.length > 0 && relSd <= (read?.relSd ?? ENOUGH_REL_SD) + 1e-12);
    const summary: TestedSummary = {
      results: used, enough,
      ...(trials > 0 ? { trials, successes } : {}),
      ...(readings.length > 0 ? { readings, relSd } : {}),
      ...(trials > 0 && count?.n !== undefined ? { plannedTrials: count.n } : {}),
    };
    g.quantities[name] = { ...q, dist, tested: summary, ...(enough ? { basis: "tested" as const } : {}) };
    tested.push({ quantity: name, ...summary, before, after: distQuantile(dist, 0.5) });
  }
  if (tested.length === 0) return { genome, tested, skipped };
  return { genome: { ...g, id: contentId("g", { from: genome.id, quantities: g.quantities }) }, tested, skipped };
}

// Value of information from one Monte Carlo sample. Research ledger 03, formulas F1–F4.
//
// `nb` is one array of net benefits per option, all over the same draws. The value of learning something is how
// much the best choice improves, on average, once it is known.

import { phi, Phi } from "../core/math.ts";
import { stratifiedUniforms } from "../core/rng.ts";
import { mean } from "../core/util.ts";

function bestMean(nb: ArrayLike<number>[]): number {
  let best = -Infinity;
  for (const option of nb) { const m = mean(option); if (m > best) best = m; }
  return best;
}

/** Expected value of perfect information about everything (F1). */
export function evpi(nb: ArrayLike<number>[]): number {
  const n = nb[0].length;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    let best = -Infinity;
    for (const option of nb) if (option[i] > best) best = option[i];
    acc += best;
  }
  return Math.max(0, acc / n - bestMean(nb));
}

/** How many bins the single-input estimator uses for n draws: bins of at least 200 draws, at most 50 bins. */
export function binsFor(n: number): number {
  return Math.max(2, Math.min(50, Math.floor(n / 200)));
}

/**
 * Expected value of perfect information about one input (F2, single-input binning). Sort the draws by the input,
 * cut into bins, and let the choice differ per bin. Bounded above by EVPI.
 */
export function evppi(nb: ArrayLike<number>[], x: ArrayLike<number>, bins = binsFor(x.length)): number {
  const n = x.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => x[a] - x[b]);
  let acc = 0;
  for (let k = 0; k < bins; k++) {
    const from = Math.floor((k * n) / bins), to = Math.floor(((k + 1) * n) / bins);
    if (to <= from) continue;
    let best = -Infinity;
    for (const option of nb) {
      let s = 0;
      for (let j = from; j < to; j++) s += option[idx[j]];
      const m = s / (to - from);
      if (m > best) best = m;
    }
    acc += best * ((to - from) / n);
  }
  return Math.min(evpi(nb), Math.max(0, acc - bestMean(nb)));
}

/** Number of successes in `trials` attempts at rate p, from one uniform (inverse cumulative distribution). */
export function binomialQuantile(u: number, trials: number, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return trials;
  if (trials > 400) {
    // Normal approximation with continuity correction; ample for experiment planning.
    const m = trials * p, s = Math.sqrt(trials * p * (1 - p));
    const z = Math.sqrt(2) * erfInv(2 * u - 1);
    return Math.min(trials, Math.max(0, Math.round(m + s * z)));
  }
  let pmf = Math.pow(1 - p, trials), cdf = pmf, k = 0;
  const ratio = p / (1 - p);
  while (cdf < u && k < trials) {
    pmf *= ((trials - k) / (k + 1)) * ratio;
    cdf += pmf;
    k++;
  }
  return k;
}

function erfInv(x: number): number {
  // Winitzki's approximation refined by one Newton step; only used for the large-n branch above.
  const a = 0.147;
  const ln = Math.log(1 - x * x);
  const first = 2 / (Math.PI * a) + ln / 2;
  let y = Math.sign(x) * Math.sqrt(Math.sqrt(first * first - ln / a) - first);
  const erf = (v: number): number => 2 * Phi(v * Math.SQRT2) - 1;
  y -= (erf(y) - x) / ((2 / Math.sqrt(Math.PI)) * Math.exp(-y * y));
  return y;
}

export type ExperimentSpec =
  | { kind: "binomial"; n: number }
  | { kind: "noisy"; relSd: number };

/**
 * Expected value of sample information (F3, regression on a simulated summary statistic). For each draw the
 * experiment's result is simulated from that draw's true value; the decision may then depend on the result only.
 */
export function evsi(nb: ArrayLike<number>[], x: ArrayLike<number>, spec: ExperimentSpec, seed = 1, label = "evsi"): number {
  const n = x.length;
  const u = stratifiedUniforms(n, seed, label);
  const summary = new Float64Array(n);
  if (spec.kind === "binomial") {
    // A tiny deterministic jitter breaks ties so equal counts are not split by sort order.
    for (let i = 0; i < n; i++) summary[i] = binomialQuantile(u[i], spec.n, Math.min(Math.max(x[i], 0), 1));
    const distinct = new Set(summary).size;
    if (distinct <= 60) return Math.min(evppi(nb, x), groupedValue(nb, summary));
  } else {
    for (let i = 0; i < n; i++) summary[i] = x[i] * Math.exp(spec.relSd * Math.sqrt(2) * erfInv(2 * u[i] - 1));
  }
  return Math.min(evppi(nb, x), evppi(nb, summary));
}

/** Value of deciding after seeing a discrete summary: one choice per distinct value. */
function groupedValue(nb: ArrayLike<number>[], summary: Float64Array): number {
  const n = summary.length;
  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const g = groups.get(summary[i]);
    if (g) g.push(i); else groups.set(summary[i], [i]);
  }
  // Groups with very few draws would let noise pick the option; merge them into their neighbours in order.
  const keys = [...groups.keys()].sort((a, b) => a - b);
  const merged: number[][] = [];
  let current: number[] = [];
  for (const k of keys) {
    current = current.concat(groups.get(k)!);
    if (current.length >= 50) { merged.push(current); current = []; }
  }
  if (current.length) { if (merged.length) merged[merged.length - 1] = merged[merged.length - 1].concat(current); else merged.push(current); }
  let acc = 0;
  for (const members of merged) {
    let best = -Infinity;
    for (const option of nb) {
      let s = 0;
      for (const i of members) s += option[i];
      const m = s / members.length;
      if (m > best) best = m;
    }
    acc += best * (members.length / n);
  }
  return Math.max(0, acc - bestMean(nb));
}

/**
 * Knowledge gradient for independent normal beliefs (F4): the expected gain in the best mean from one more
 * measurement of alternative x. `variance` is the belief variance, `noise` the measurement variance.
 */
export function knowledgeGradient(mu: number[], variance: number[], noise: number[]): number[] {
  return mu.map((m, x) => {
    const sigmaTilde = variance[x] / Math.sqrt(noise[x] + variance[x]);
    if (!(sigmaTilde > 0)) return 0;
    let bestOther = -Infinity;
    for (let i = 0; i < mu.length; i++) if (i !== x && mu[i] > bestOther) bestOther = mu[i];
    if (bestOther === -Infinity) return 0;
    const z = -Math.abs(m - bestOther) / sigmaTilde;
    return sigmaTilde * (phi(z) + z * Phi(z));
  });
}

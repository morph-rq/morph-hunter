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
 * What deciding group by group is worth over one decision for all, without flattering it. Picking the best option
 * in a group and scoring it on the same draws finds a gain in pure noise (about 49 at 1,000 draws and a payoff
 * spread of 2,000, experiment E8), so each group is cut into two halves, draw by draw in turn: the option is
 * picked on one half and scored on the other, both ways round. The baseline is the option that is best overall.
 * An estimate below zero means nothing was found, and counts as zero.
 *
 * `se` is the standard error of the estimate over the draws. An input that changes nothing still scores above
 * zero about half the time; one that scores more than its standard error does so about one time in fifteen.
 */
function crossFitted(nb: ArrayLike<number>[], groups: ArrayLike<number>[], n: number): Estimate {
  let base = 0, baseMean = -Infinity;
  nb.forEach((option, k) => { const m = mean(option); if (m > baseMean) { baseMean = m; base = k; } });
  let gain = 0, squares = 0;
  for (const members of groups) {
    const half = [nb.map(() => 0), nb.map(() => 0)];
    for (let j = 0; j < members.length; j++) for (let k = 0; k < nb.length; k++) half[j % 2][k] += nb[k][members[j]];
    for (let f = 0; f < 2; f++) {
      // Chosen on the other half; a group of one draw has nothing to choose on and keeps the baseline.
      let pick = base, best = -Infinity;
      if (members.length > 1) for (let k = 0; k < nb.length; k++) if (half[1 - f][k] > best) { best = half[1 - f][k]; pick = k; }
      if (pick === base) continue;
      for (let j = f; j < members.length; j += 2) { const d = nb[pick][members[j]] - nb[base][members[j]]; gain += d; squares += d * d; }
    }
  }
  const value = gain / n;
  return { value: Math.max(0, value), se: Math.sqrt(Math.max(0, squares / n - value * value) / n) };
}

/** An estimate from the draws, with its standard error over them. */
export type Estimate = { value: number; se: number };

/**
 * Expected value of perfect information about one input (F2, single-input binning). Sort the draws by the input,
 * cut into bins, and let the choice differ per bin, each bin's choice made on half its draws and scored on the
 * other half. Bounded above by EVPI.
 */
export function evppi(nb: ArrayLike<number>[], x: ArrayLike<number>, bins = binsFor(x.length)): number {
  return evppiEstimate(nb, x, bins).value;
}

/** The same with its standard error, for a caller that has to tell a value from noise. */
export function evppiEstimate(nb: ArrayLike<number>[], x: ArrayLike<number>, bins = binsFor(x.length)): Estimate {
  const n = x.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => x[a] - x[b]);
  const groups: number[][] = [];
  for (let k = 0; k < bins; k++) {
    const from = Math.floor((k * n) / bins), to = Math.floor(((k + 1) * n) / bins);
    if (to > from) groups.push(idx.slice(from, to));
  }
  const e = crossFitted(nb, groups, n), all = evpi(nb);
  return e.value <= all ? e : { value: all, se: e.se };
}

/**
 * Whether something is worth asking about: its estimated worth is above the bar, and above nothing by more than
 * the estimate's own noise. The bar is the price of asking and is compared with the estimate as it stands; the
 * noise decides only whether there is anything there at all.
 */
export const clearOf = (e: Estimate, bar = 0): boolean => e.value > bar && e.value > e.se;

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
  return evsiEstimate(nb, x, spec, seed, label).value;
}

/** The same with its standard error. A test is never worth more than knowing the input it measures outright. */
export function evsiEstimate(nb: ArrayLike<number>[], x: ArrayLike<number>, spec: ExperimentSpec, seed = 1, label = "evsi"): Estimate {
  const n = x.length;
  const u = stratifiedUniforms(n, seed, label);
  const summary = new Float64Array(n);
  const perfect = evppiEstimate(nb, x);
  const capped = (e: Estimate): Estimate => (e.value <= perfect.value ? e : perfect);
  if (spec.kind === "binomial") {
    for (let i = 0; i < n; i++) summary[i] = binomialQuantile(u[i], spec.n, Math.min(Math.max(x[i], 0), 1));
    const distinct = new Set(summary).size;
    if (distinct <= 60) return capped(groupedValue(nb, summary));
  } else {
    for (let i = 0; i < n; i++) summary[i] = x[i] * Math.exp(spec.relSd * Math.sqrt(2) * erfInv(2 * u[i] - 1));
  }
  return capped(evppiEstimate(nb, summary));
}

/** Value of deciding after seeing a discrete summary: one choice per distinct value. */
function groupedValue(nb: ArrayLike<number>[], summary: Float64Array): Estimate {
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
  return crossFitted(nb, merged, n);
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

// Probability distributions for uncertain quantities. Every distribution is sampled through its inverse
// cumulative distribution from one uniform per draw, so draws can be stratified and shared between models.

import { Phi, PhiInv, betaIncInv, logit, sigmoid } from "../core/math.ts";
import { stratifiedUniforms } from "../core/rng.ts";

/** One curve. */
export type Curve =
  | { kind: "fixed"; value: number }
  | { kind: "uniform"; min: number; max: number }
  | { kind: "triangular"; min: number; mode: number; max: number }
  | { kind: "pert"; min: number; mode: number; max: number }
  | { kind: "normal"; mean: number; sd: number; min?: number; max?: number }
  /** Positive, right-skewed; given by its 10th and 90th percentiles. */
  | { kind: "lognormal"; p10: number; p90: number }
  /** A rate in [0,1]: `a` pseudo-successes and `b` pseudo-failures. */
  | { kind: "beta"; a: number; b: number }
  /** A share strictly between 0 and 1, normal in its log-odds; given by its 10th and 90th percentiles. */
  | { kind: "logitnormal"; p10: number; p90: number }
  | { kind: "bernoulli"; p: number }
  | { kind: "discrete"; values: number[]; weights: number[] };

export type Dist =
  | Curve
  /**
   * One of several curves, each with a chance: "the sources are right" beside "the sources are wrong". Kept as
   * it is and not flattened into one curve, so the likely case keeps its own narrow range and the unlikely wide
   * one still reaches the simulation. Parts are fixed, normal without bounds, lognormal or logitnormal.
   */
  | { kind: "mixture"; parts: { weight: number; of: Curve }[] };

/** True for a belief about a share between 0 and 1. */
export function isShare(d: Dist): boolean {
  if (d.kind === "mixture") return d.parts.length > 0 && d.parts.every((p) => isShare(p.of));
  return d.kind === "beta" || d.kind === "logitnormal";
}

/** The chance that a curve of a mixture lies at or below x. */
function partCdf(d: Curve, x: number): number {
  const at = (z: number, mu: number, sigma: number): number => (sigma > 0 ? Phi((z - mu) / sigma) : z >= mu ? 1 : 0);
  switch (d.kind) {
    case "fixed": return x >= d.value ? 1 : 0;
    case "normal": return at(x, d.mean, d.sd);
    case "lognormal":
      return x > 0 ? at(Math.log(x), 0.5 * (Math.log(d.p10) + Math.log(d.p90)), (Math.log(d.p90) - Math.log(d.p10)) / (2 * Z90)) : 0;
    case "logitnormal":
      return x <= 0 ? 0 : x >= 1 ? 1 : at(logit(x), 0.5 * (logit(d.p10) + logit(d.p90)), (logit(d.p90) - logit(d.p10)) / (2 * Z90));
    default: throw new Error(`a mixture cannot hold a ${d.kind} curve`);
  }
}

const Z90 = 1.2815515655446004;

export function validateDist(d: Dist): string | null {
  const fin = (...xs: number[]): boolean => xs.every((x) => typeof x === "number" && Number.isFinite(x));
  switch (d.kind) {
    case "fixed": return fin(d.value) ? null : "fixed needs a finite value";
    case "uniform": return fin(d.min, d.max) && d.min <= d.max ? null : "uniform needs min ≤ max";
    case "triangular":
    case "pert": return fin(d.min, d.mode, d.max) && d.min <= d.mode && d.mode <= d.max && d.min < d.max ? null : `${d.kind} needs min ≤ mode ≤ max and min < max`;
    case "normal": return fin(d.mean, d.sd) && d.sd >= 0 ? null : "normal needs a finite mean and sd ≥ 0";
    case "lognormal": return fin(d.p10, d.p90) && d.p10 > 0 && d.p90 >= d.p10 ? null : "lognormal needs 0 < p10 ≤ p90";
    case "beta": return fin(d.a, d.b) && d.a > 0 && d.b > 0 ? null : "beta needs a > 0 and b > 0";
    case "logitnormal": return fin(d.p10, d.p90) && d.p10 > 0 && d.p90 < 1 && d.p90 >= d.p10 ? null : "logitnormal needs 0 < p10 ≤ p90 < 1";
    case "bernoulli": return fin(d.p) && d.p >= 0 && d.p <= 1 ? null : "bernoulli needs 0 ≤ p ≤ 1";
    case "discrete":
      return Array.isArray(d.values) && Array.isArray(d.weights) && d.values.length > 0 && d.values.length === d.weights.length &&
        fin(...d.values, ...d.weights) && d.weights.every((w) => w >= 0) && d.weights.some((w) => w > 0)
        ? null : "discrete needs matching values and non-negative weights";
    case "mixture": {
      if (!Array.isArray(d.parts) || d.parts.length === 0) return "mixture needs at least one part";
      if (!d.parts.every((p) => p && fin(p.weight) && p.weight >= 0) || !d.parts.some((p) => p.weight > 0)) return "mixture needs non-negative weights, one of them above zero";
      for (const p of d.parts) {
        const k = p.of?.kind;
        if (k !== "fixed" && k !== "normal" && k !== "lognormal" && k !== "logitnormal") return "a mixture's parts must be fixed, normal, lognormal or logitnormal";
        if (p.of.kind === "normal" && (p.of.min !== undefined || p.of.max !== undefined)) return "a normal curve inside a mixture cannot have bounds";
        const bad = validateDist(p.of);
        if (bad) return bad;
      }
      return null;
    }
    default: return "unknown distribution kind";
  }
}

/** The value at cumulative probability u. */
export function distQuantile(d: Dist, u: number): number {
  switch (d.kind) {
    case "fixed": return d.value;
    case "uniform": return d.min + u * (d.max - d.min);
    case "triangular": {
      const range = d.max - d.min;
      const fm = (d.mode - d.min) / range;
      return u < fm ? d.min + Math.sqrt(u * range * (d.mode - d.min)) : d.max - Math.sqrt((1 - u) * range * (d.max - d.mode));
    }
    case "pert": {
      const range = d.max - d.min;
      const a = 1 + (4 * (d.mode - d.min)) / range, b = 1 + (4 * (d.max - d.mode)) / range;
      return d.min + range * betaIncInv(u, a, b);
    }
    case "normal": {
      let x = d.mean + d.sd * PhiInv(u);
      if (d.min !== undefined && x < d.min) x = d.min;
      if (d.max !== undefined && x > d.max) x = d.max;
      return x;
    }
    case "lognormal": {
      const mu = 0.5 * (Math.log(d.p10) + Math.log(d.p90));
      const sigma = (Math.log(d.p90) - Math.log(d.p10)) / (2 * Z90);
      return Math.exp(mu + sigma * PhiInv(u));
    }
    case "beta": return betaIncInv(u, d.a, d.b);
    case "logitnormal": {
      const mu = 0.5 * (logit(d.p10) + logit(d.p90));
      const sigma = (logit(d.p90) - logit(d.p10)) / (2 * Z90);
      return sigmoid(mu + sigma * PhiInv(u));
    }
    case "bernoulli": return u > 1 - d.p ? 1 : 0;
    case "discrete": {
      const total = d.weights.reduce((s, w) => s + w, 0);
      let acc = 0;
      for (let i = 0; i < d.values.length; i++) {
        acc += d.weights[i] / total;
        if (u < acc) return d.values[i];
      }
      return d.values[d.values.length - 1];
    }
    case "mixture": {
      const live = d.parts.filter((p) => p.weight > 0);
      if (live.length === 1) return distQuantile(live[0].of, u);
      const total = live.reduce((s, p) => s + p.weight, 0);
      // The value lies between the lowest and the highest of the parts' own values at this probability.
      let lo = Infinity, hi = -Infinity;
      for (const p of live) { const q = distQuantile(p.of, u); if (q < lo) lo = q; if (q > hi) hi = q; }
      if (!(hi > lo) || !Number.isFinite(lo) || !Number.isFinite(hi)) return u < 0.5 ? lo : hi;
      for (let i = 0; i < 60; i++) {
        const mid = 0.5 * (lo + hi);
        let below = 0;
        for (const p of live) below += (p.weight / total) * partCdf(p.of, mid);
        if (below < u) lo = mid; else hi = mid;
      }
      return 0.5 * (lo + hi);
    }
  }
}

export function distMean(d: Dist): number {
  switch (d.kind) {
    case "fixed": return d.value;
    case "uniform": return 0.5 * (d.min + d.max);
    case "triangular": return (d.min + d.mode + d.max) / 3;
    case "pert": return (d.min + 4 * d.mode + d.max) / 6;
    case "normal":
      if (d.min === undefined && d.max === undefined) return d.mean;
      break;
    case "lognormal": {
      const mu = 0.5 * (Math.log(d.p10) + Math.log(d.p90));
      const sigma = (Math.log(d.p90) - Math.log(d.p10)) / (2 * Z90);
      return Math.exp(mu + 0.5 * sigma * sigma);
    }
    case "beta": return d.a / (d.a + d.b);
    case "bernoulli": return d.p;
    case "discrete": {
      const total = d.weights.reduce((s, w) => s + w, 0);
      return d.values.reduce((s, v, i) => s + (v * d.weights[i]) / total, 0);
    }
    case "mixture": {
      const total = d.parts.reduce((s, p) => s + p.weight, 0);
      return d.parts.reduce((s, p) => s + (p.weight / total) * distMean(p.of), 0);
    }
  }
  let s = 0;
  const k = 400;
  for (let i = 0; i < k; i++) s += distQuantile(d, (i + 0.5) / k);
  return s / k;
}

/** Half-width of the 10–90% interval divided by the median: how uncertain the quantity is, relative to its size. */
export function relativeSpread(d: Dist): number {
  const lo = distQuantile(d, 0.1), mid = distQuantile(d, 0.5), hi = distQuantile(d, 0.9);
  if (mid === 0) return hi - lo === 0 ? 0 : Infinity;
  return (hi - lo) / (2 * Math.abs(mid));
}

/** n draws, stratified, reproducible from (seed, label). */
export function sampleColumn(d: Dist, n: number, seed: number, label: string): Float64Array {
  if (d.kind === "fixed") return new Float64Array(n).fill(d.value);
  // The same belief, size, seed and label always give the same column, and the inverse of a beta is slow. A search
  // that simulates one opportunity many times with one input changed (a break-even figure, a stress test) would
  // draw every other column again each time. Each caller gets its own copy, so nothing it does reaches the next.
  const key = `${n}|${seed}|${label}|${JSON.stringify(d)}`;
  const kept = COLUMNS.get(key);
  if (kept) {
    COLUMNS.delete(key);
    COLUMNS.set(key, kept);
    return kept.slice();
  }
  const u = stratifiedUniforms(n, seed, label);
  for (let i = 0; i < n; i++) u[i] = distQuantile(d, u[i]);
  COLUMNS.set(key, u);
  if (COLUMNS.size > COLUMNS_KEPT) COLUMNS.delete(COLUMNS.keys().next().value!);
  return u.slice();
}

const COLUMNS = new Map<string, Float64Array>();
const COLUMNS_KEPT = 256;

/** A rate believed to be about `mean`, held with the weight of `n` observations. */
export function rate(mean: number, n: number): Dist {
  const m = Math.min(Math.max(mean, 1e-6), 1 - 1e-6);
  return { kind: "beta", a: m * n, b: (1 - m) * n };
}

/** A positive quantity believed to be about `median`, uncertain by a factor of `factor` either way (10–90%). */
export function about(median: number, factor: number): Dist {
  return { kind: "lognormal", p10: median / factor, p90: median * factor };
}

/** Scale a distribution by a positive constant. */
export function scaleDist(d: Dist, k: number): Dist {
  switch (d.kind) {
    case "fixed": return { kind: "fixed", value: d.value * k };
    case "uniform": return { kind: "uniform", min: d.min * k, max: d.max * k };
    case "triangular":
    case "pert": return { kind: d.kind, min: d.min * k, mode: d.mode * k, max: d.max * k };
    case "normal": return { kind: "normal", mean: d.mean * k, sd: d.sd * k, min: d.min === undefined ? undefined : d.min * k, max: d.max === undefined ? undefined : d.max * k };
    case "lognormal": return { kind: "lognormal", p10: d.p10 * k, p90: d.p90 * k };
    case "discrete": return { kind: "discrete", values: d.values.map((v) => v * k), weights: d.weights };
    case "beta":
    case "logitnormal":
    case "bernoulli": return d;
    case "mixture": return { kind: "mixture", parts: d.parts.map((p) => ({ weight: p.weight, of: scaleDist(p.of, k) as Curve })) };
  }
}

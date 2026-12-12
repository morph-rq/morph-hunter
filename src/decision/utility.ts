// Risk attitude. Research ledger 03, formulas F5, F7, F8.

import { mean, sortedCopy } from "../core/util.ts";

/**
 * Certainty equivalent of a risky gain under constant relative risk aversion, measured on total wealth.
 * Returns the sure amount the person would accept instead of the gamble. `gamma` 0 is risk neutral, 1 is log.
 * Final wealth is floored at `floorShare` of wealth; draws that hit the floor are counted as ruin.
 */
export function certaintyEquivalent(wealth: number, gains: ArrayLike<number>, gamma: number, floorShare = 0.02): { ce: number; pRuin: number } {
  if (!(wealth > 0)) throw new Error("wealth must be positive");
  const n = gains.length;
  const floor = wealth * floorShare;
  let ruin = 0, acc = 0;
  for (let i = 0; i < n; i++) {
    let w = wealth + gains[i];
    if (w <= floor) { w = floor; ruin++; }
    acc += gamma === 0 ? w : gamma === 1 ? Math.log(w) : Math.pow(w, 1 - gamma);
  }
  const m = acc / n;
  const ceWealth = gamma === 0 ? m : gamma === 1 ? Math.exp(m) : Math.pow(m, 1 / (1 - gamma));
  return { ce: ceWealth - wealth, pRuin: ruin / n };
}

/** Mean of the worst `alpha` share of outcomes (expected shortfall), F8 with fractional weighting of the boundary. */
export function expectedShortfall(values: ArrayLike<number>, alpha = 0.1): number {
  const sorted = sortedCopy(values);
  const n = sorted.length;
  const exact = alpha * n;
  const whole = Math.floor(exact);
  let s = 0;
  for (let i = 0; i < whole; i++) s += sorted[i];
  if (whole < n) s += (exact - whole) * sorted[whole];
  return exact === 0 ? sorted[0] : s / exact;
}

export type Dominance = "first" | "second" | null;

/**
 * Does A stochastically dominate B? Equal-size samples drawn with common random numbers. `tolerance` is the
 * slack allowed per comparison, in the units of the values, to absorb Monte Carlo noise.
 */
export function dominates(a: ArrayLike<number>, b: ArrayLike<number>, tolerance = 0): Dominance {
  if (a.length !== b.length) throw new Error("dominance needs equal-size samples");
  const sa = sortedCopy(a), sb = sortedCopy(b);
  const n = sa.length;
  let first = true, second = true, strictly = false, ca = 0, cb = 0;
  for (let i = 0; i < n; i++) {
    if (sa[i] < sb[i] - tolerance) first = false;
    if (sa[i] > sb[i] + tolerance) strictly = true;
    ca += sa[i]; cb += sb[i];
    if (ca < cb - tolerance * (i + 1)) { second = false; break; }
  }
  if (!strictly && !(mean(sa) > mean(sb) + tolerance)) return null;
  return first && second ? "first" : second ? "second" : null;
}

/** Kelly fraction for a binary bet at net odds b with win probability p (F6). Never negative. */
export function kellyFraction(p: number, b: number): number {
  return Math.max(0, p - (1 - p) / b);
}

/** Kelly shrunk for uncertainty in p (standard deviation sigmaP). Second-order approximation, F6. */
export function shrunkKelly(p: number, b: number, sigmaP: number): number {
  const s = kellyFraction(p, b);
  if (s === 0) return 0;
  const k = (s * s) / (s * s + Math.pow((b + 1) / b, 2) * sigmaP * sigmaP);
  return s * k;
}

/** Regret table: for each option and scenario, how far it falls short of the best option in that scenario (F10). */
export function regret(values: number[][]): { regret: number[][]; maxRegret: number[]; minimax: number } {
  const options = values.length, scenarios = values[0]?.length ?? 0;
  const best = Array.from({ length: scenarios }, (_, j) => Math.max(...values.map((row) => row[j])));
  const table = values.map((row) => row.map((v, j) => best[j] - v));
  const maxRegret = table.map((row) => Math.max(...row));
  let minimax = 0;
  for (let i = 1; i < options; i++) if (maxRegret[i] < maxRegret[minimax]) minimax = i;
  return { regret: table, maxRegret, minimax };
}

export type Criterion = { name: string; higherIsBetter: boolean };

/** Indices of the options no other option beats on every criterion. */
export function paretoFront(rows: number[][], criteria: Criterion[]): number[] {
  const better = (a: number, b: number, c: Criterion): number => (c.higherIsBetter ? a - b : b - a);
  const out: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    let dominated = false;
    for (let j = 0; j < rows.length && !dominated; j++) {
      if (i === j) continue;
      let allAtLeast = true, oneBetter = false;
      for (let c = 0; c < criteria.length; c++) {
        const d = better(rows[j][c], rows[i][c], criteria[c]);
        if (d < 0) { allAtLeast = false; break; }
        if (d > 0) oneBetter = true;
      }
      if (allAtLeast && oneBetter) dominated = true;
    }
    if (!dominated) out.push(i);
  }
  return out;
}

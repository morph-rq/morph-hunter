// Seeded Monte Carlo over a genome's cash-flow model.
//
// What a draw is: one consistent world. Every leaf quantity gets a value, formulas follow, stage gates open or
// close, and the monthly cash flows are added up with the person's own time priced in, tax taken and the result
// discounted at what their capital would earn elsewhere. Net present value is therefore measured against the
// baseline "do nothing new": a value of zero means exactly as good as the alternative.

import type { Genome } from "../genome/types.ts";
import { type Dist, sampleColumn, validateDist } from "./dist.ts";
import { compile, dependencies, type Evaluator } from "./expr.ts";
import { hashSeed, stratifiedUniforms } from "../core/rng.ts";
import { mean, quantileSorted, sd, sortedCopy } from "../core/util.ts";

export class GenomeError extends Error {}

export type EconContext = {
  /** Value of an hour of the person's time in its next best use. */
  hourlyValue: number;
  /** Annual return on the person's capital elsewhere. */
  discountRate: number;
  /** Flat effective tax rate on cumulative profit. */
  taxRate: number;
  /** Hours a week the person can give. Expressions read it as `weekly_hours`. */
  weeklyHours?: number;
  /** Money the person can deploy. Expressions read it as `liquid_capital`. */
  liquidCapital?: number;
};

/** Names every expression may read without declaring them: facts about the person, not about the opportunity. */
export const BUILTINS = ["hourly_value", "weekly_hours", "liquid_capital"] as const;

export type SimOptions = {
  n?: number;
  seed?: number;
  /** Replace leaf quantities, for scenarios and what-ifs. A number fixes the value. */
  overrides?: Record<string, Dist | number>;
};

export type SimSummary = {
  n: number;
  meanNpv: number;
  /** Standard error of the mean, from Monte Carlo noise alone. */
  stderr: number;
  medianNpv: number;
  p5: number;
  p25: number;
  p75: number;
  p95: number;
  pLoss: number;
  pAbandon: number;
  /** Mean of the worst tenth of outcomes. */
  cvar10: number;
  meanCashNpv: number;
  peakCapitalP50: number;
  peakCapitalP90: number;
  paybackMonthP50: number;
  pNeverPaysBack: number;
  meanHours: number;
};

export type SimResult = {
  genomeId: string;
  n: number;
  seed: number;
  /** Per draw: discounted value after tax, with the person's time charged at its outside value. */
  npv: Float64Array;
  /** Per draw: discounted cash after tax, time not charged. */
  cashNpv: Float64Array;
  /** Per draw: the deepest cumulative cash outlay. */
  peakCapital: Float64Array;
  /** Per draw: first month cumulative cash is back to zero; Infinity when it never is. */
  paybackMonth: Float64Array;
  hours: Float64Array;
  /** Per draw: month a stage gate stopped the path, or Infinity. */
  abandonedAt: Float64Array;
  inputs: Record<string, Float64Array>;
  derived: Record<string, Float64Array>;
  /** Cumulative cash position by month across draws. */
  monthly: { mean: number[]; p10: number[]; p50: number[]; p90: number[] };
  /** Mean undiscounted totals by category; the person's time appears as "time". */
  byCategory: Record<string, number>;
  summary: SimSummary;
};

/** Order quantity names so that every formula comes after what it reads. */
export function quantityOrder(genome: Genome): string[] {
  const names = Object.keys(genome.quantities);
  const state = new Map<string, 0 | 1 | 2>();
  const order: string[] = [];
  const visit = (name: string, path: string[]): void => {
    const s = state.get(name);
    if (s === 2) return;
    if (s === 1) throw new GenomeError(`quantities form a cycle: ${[...path, name].join(" → ")}`);
    const q = genome.quantities[name];
    if (!q) throw new GenomeError(`unknown quantity "${name}"${path.length ? ` read by "${path[path.length - 1]}"` : ""}`);
    state.set(name, 1);
    if (q.formula !== undefined) {
      for (const dep of dependencies(q.formula)) {
        if ((BUILTINS as readonly string[]).includes(dep) && !genome.quantities[dep]) continue;
        if (dep === "t") throw new GenomeError(`quantity "${name}" may not read t; only cash-flow lines vary by month`);
        visit(dep, [...path, name]);
      }
    }
    state.set(name, 2);
    order.push(name);
  };
  for (const name of names) visit(name, []);
  return order;
}

/** The label that decides which random stream a leaf uses. Quantities resting on one claim share draws. */
export function streamLabel(genome: Genome, name: string): string {
  const q = genome.quantities[name];
  if (q.claim) return "claim:" + q.claim;
  if (q.stream) return q.stream;
  return (genome.lineage.template ?? genome.id) + ":" + name;
}

export function simulate(genome: Genome, ctx: EconContext, options: SimOptions = {}): SimResult {
  const n = options.n ?? 4000;
  const seed = options.seed ?? 1;
  const H = genome.horizonMonths;
  if (!(H >= 1 && H <= 240)) throw new GenomeError("horizonMonths must be between 1 and 240");

  // 1. Quantities.
  const columns: Record<string, Float64Array> = {};
  const inputs: Record<string, Float64Array> = {};
  const derived: Record<string, Float64Array> = {};
  const builtin: Record<string, number> = { hourly_value: ctx.hourlyValue, weekly_hours: ctx.weeklyHours ?? 40, liquid_capital: ctx.liquidCapital ?? 0 };
  const resolve = (owner: string) => (name: string): Evaluator => {
    const col = columns[name];
    if (!col && name in builtin) { const v = builtin[name]; return () => v; }
    if (!col) throw new GenomeError(`"${owner}" reads unknown quantity "${name}"`);
    return (i) => col[i];
  };
  for (const name of quantityOrder(genome)) {
    const q = genome.quantities[name];
    const override = options.overrides?.[name];
    if (q.formula !== undefined && override === undefined) {
      const fn = compile(q.formula, resolve(name));
      const col = new Float64Array(n);
      for (let i = 0; i < n; i++) col[i] = fn(i, 0);
      columns[name] = derived[name] = col;
    } else {
      const dist: Dist | undefined = override === undefined ? q.dist : typeof override === "number" ? { kind: "fixed", value: override } : override;
      if (!dist) throw new GenomeError(`quantity "${name}" is still open: it has no value, no distribution and no formula`);
      const problem = validateDist(dist);
      if (problem) throw new GenomeError(`quantity "${name}": ${problem}`);
      columns[name] = inputs[name] = sampleColumn(dist, n, seed, streamLabel(genome, name));
    }
  }

  // 2. Stage gates: the month each draw stops, if it stops.
  const abandonedAt = new Float64Array(n).fill(Infinity);
  for (const stage of genome.stages) {
    const gate = stage.from + stage.months;
    if (stage.passIf !== undefined) {
      const fn = compile(stage.passIf, resolve(`stage ${stage.id}`));
      for (let i = 0; i < n; i++) if (fn(i, gate) === 0 && gate < abandonedAt[i]) abandonedAt[i] = gate;
    }
    if (stage.pSuccess !== undefined) {
      const fn = compile(stage.pSuccess, resolve(`stage ${stage.id}`));
      const u = stratifiedUniforms(n, seed, (genome.lineage.template ?? genome.id) + ":gate:" + stage.id);
      for (let i = 0; i < n; i++) if (u[i] >= fn(i, gate) && gate < abandonedAt[i]) abandonedAt[i] = gate;
    }
  }

  // 3. Cash flows.
  const lines = genome.cashflow.map((line) => {
    const to = line.every === "once" ? line.from : Math.min(line.to ?? H - 1, H - 1);
    return { line, to, fn: compile(line.amount, resolve(`cash line ${line.name}`)), sign: line.kind === "inflow" ? 1 : -1 };
  });
  const efforts = genome.effort.map((e) => ({ e, to: Math.min(e.to ?? H - 1, H - 1), fn: compile(e.hoursPerMonth, resolve(`effort ${e.name}`)) }));
  const monthlyDiscount = Math.pow(1 + ctx.discountRate, 1 / 12);
  const discount = new Float64Array(H);
  for (let t = 0; t < H; t++) discount[t] = Math.pow(monthlyDiscount, -t);

  const npv = new Float64Array(n), cashNpv = new Float64Array(n), peakCapital = new Float64Array(n);
  const paybackMonth = new Float64Array(n), hours = new Float64Array(n);
  const position: Float64Array[] = Array.from({ length: H }, () => new Float64Array(n));
  const categoryTotals: Record<string, number> = { time: 0 };

  for (let i = 0; i < n; i++) {
    let cum = 0, lowest = 0, cumProfit = 0, taxedBase = 0, value = 0, cashValue = 0, totalHours = 0;
    let payback = 0, wentNegative = false, recovered = false;
    const stop = abandonedAt[i];
    for (let t = 0; t < H; t++) {
      let net = 0, timeCost = 0;
      if (t < stop) {
        for (const l of lines) {
          if (t < l.line.from || t > l.to) continue;
          const amount = l.fn(i, t);
          if (!Number.isFinite(amount)) throw new GenomeError(`cash line "${l.line.name}" is not a finite number in month ${t}`);
          net += l.sign * amount;
          categoryTotals[l.line.category] = (categoryTotals[l.line.category] ?? 0) + l.sign * amount;
        }
        for (const ef of efforts) {
          if (t < ef.e.from || t > ef.to) continue;
          const h = ef.fn(i, t);
          if (!Number.isFinite(h) || h < 0) throw new GenomeError(`effort "${ef.e.name}" is not a non-negative number in month ${t}`);
          totalHours += h;
          // An hour spent elsewhere would have been taxed too, so time is charged at what the hour would have left.
          timeCost += h * ctx.hourlyValue * (1 - ctx.taxRate);
        }
      }
      cumProfit += net;
      const taxable = cumProfit > 0 ? cumProfit : 0;
      let tax = 0;
      if (taxable > taxedBase) { tax = ctx.taxRate * (taxable - taxedBase); taxedBase = taxable; }
      const cash = net - tax;
      cum += cash;
      if (cum < lowest) lowest = cum;
      if (cum < -1e-9) { wentNegative = true; recovered = false; }
      else if (wentNegative && !recovered) { recovered = true; payback = t; }
      cashValue += cash * discount[t];
      value += (cash - timeCost) * discount[t];
      categoryTotals.time -= timeCost;
      position[t][i] = cum;
    }
    npv[i] = value;
    cashNpv[i] = cashValue;
    peakCapital[i] = -lowest;
    paybackMonth[i] = !wentNegative ? 0 : recovered ? payback : Infinity;
    hours[i] = totalHours;
  }

  const monthly = { mean: [] as number[], p10: [] as number[], p50: [] as number[], p90: [] as number[] };
  for (let t = 0; t < H; t++) {
    const sorted = sortedCopy(position[t]);
    monthly.mean.push(mean(sorted));
    monthly.p10.push(quantileSorted(sorted, 0.1));
    monthly.p50.push(quantileSorted(sorted, 0.5));
    monthly.p90.push(quantileSorted(sorted, 0.9));
  }
  const byCategory: Record<string, number> = {};
  for (const [k, v] of Object.entries(categoryTotals)) byCategory[k] = v / n;

  return {
    genomeId: genome.id, n, seed, npv, cashNpv, peakCapital, paybackMonth, hours, abandonedAt, inputs, derived, monthly, byCategory,
    summary: summarise(npv, cashNpv, peakCapital, paybackMonth, hours, abandonedAt),
  };
}

export function summarise(
  npv: Float64Array, cashNpv: Float64Array, peakCapital: Float64Array, paybackMonth: Float64Array, hours: Float64Array, abandonedAt: Float64Array,
): SimSummary {
  const n = npv.length;
  const sorted = sortedCopy(npv);
  const k = Math.max(1, Math.ceil(0.1 * n));
  let worst = 0;
  for (let i = 0; i < k; i++) worst += sorted[i];
  let losses = 0, abandoned = 0, never = 0;
  for (let i = 0; i < n; i++) {
    if (npv[i] < 0) losses++;
    if (abandonedAt[i] !== Infinity) abandoned++;
    if (paybackMonth[i] === Infinity) never++;
  }
  const peak = sortedCopy(peakCapital);
  const finitePayback = sortedCopy(Array.from(paybackMonth).map((m) => (m === Infinity ? 1e9 : m)));
  const p50Payback = quantileSorted(finitePayback, 0.5);
  return {
    n,
    meanNpv: mean(npv),
    stderr: sd(npv) / Math.sqrt(n),
    medianNpv: quantileSorted(sorted, 0.5),
    p5: quantileSorted(sorted, 0.05),
    p25: quantileSorted(sorted, 0.25),
    p75: quantileSorted(sorted, 0.75),
    p95: quantileSorted(sorted, 0.95),
    pLoss: losses / n,
    pAbandon: abandoned / n,
    cvar10: worst / k,
    meanCashNpv: mean(cashNpv),
    peakCapitalP50: quantileSorted(peak, 0.5),
    peakCapitalP90: quantileSorted(peak, 0.9),
    paybackMonthP50: p50Payback >= 1e9 ? Infinity : p50Payback,
    pNeverPaysBack: never / n,
    meanHours: mean(hours),
  };
}

/** A stable seed for a hunt, from anything that identifies it. */
export function seedFor(...parts: (string | number)[]): number {
  return hashSeed(...parts);
}

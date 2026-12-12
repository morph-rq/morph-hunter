// Seeded Monte Carlo over a genome's cash-flow model.
//
// What a draw is: one consistent world. Every leaf quantity gets a value, formulas follow, stage gates open or
// close, and the monthly cash flows are added up with the person's own time priced in, tax taken and the result
// discounted at what their capital would earn elsewhere. Net present value is therefore measured against the
// baseline "do nothing new": a value of zero means exactly as good as the alternative.

import type { Genome, Reading, Stage } from "../genome/types.ts";
import { type Dist, distQuantile, sampleColumn, validateDist } from "./dist.ts";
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
  /**
   * Judge every stage gate on the true value of each input, as if a trial showed everything. This was the only
   * model until 11 December 2026; it is kept to show what the assumption was worth.
   */
  exactGates?: boolean;
  /** Stop every path at this month whatever the gates say. For a caller that decides the stopping itself. */
  stopAt?: number;
};

/** The reading a stage is taken to give of a quantity it resolves when it does not say how good the reading is. */
export const DEFAULT_READING: Reading = { kind: "noisy", relSd: 0.3 };

/** The months a stage's gate is judged: when the stage ends, then each time as much again has been seen. */
export function reviewMonths(stage: Stage, horizon: number): { month: number; seen: number }[] {
  const out: { month: number; seen: number }[] = [];
  if (!(stage.months > 0)) return [{ month: stage.from + stage.months, seen: 1 }];
  for (let seen = 1; stage.from + stage.months * seen < horizon && out.length < 8; seen *= 2) out.push({ month: stage.from + stage.months * seen, seen });
  return out.length > 0 ? out : [{ month: stage.from + stage.months, seen: 1 }];
}

/** Every quantity an expression rests on, inputs and formulas, each formula after what it reads. */
function restsOn(genome: Genome, src: string, order: string[]): string[] {
  const need = new Set<string>();
  const visit = (name: string): void => {
    const q = genome.quantities[name];
    if (!q || need.has(name)) return;
    need.add(name);
    if (q.formula !== undefined) for (const d of dependencies(q.formula)) visit(d);
  };
  for (const d of dependencies(src)) visit(d);
  return order.filter((name) => need.has(name));
}

/** How a stage reads an input: by its own reading, or by the default for anything it is said to resolve. */
export function readingOf(stage: Stage, name: string): Reading | undefined {
  if (stage.readings) return stage.readings[name];
  return stage.resolves.includes(name) ? DEFAULT_READING : undefined;
}

/** The number of successes in `trials` tries at rate `p`, from one uniform. */
function binomialFrom(u: number, trials: number, p: number): number {
  if (trials <= 0 || p <= 0) return 0;
  if (p >= 1) return trials;
  if (trials > 400) {
    // Too many to count one by one: the normal curve is close enough here.
    const z = distQuantile({ kind: "normal", mean: 0, sd: 1 }, u);
    return Math.min(trials, Math.max(0, Math.round(trials * p + z * Math.sqrt(trials * p * (1 - p)))));
  }
  let k = 0, pmf = Math.pow(1 - p, trials), cdf = pmf;
  const odds = p / (1 - p);
  while (cdf < u && k < trials) { pmf *= ((trials - k) / (k + 1)) * odds; k++; cdf += pmf; }
  return k;
}

/**
 * A function that says whether a stage's gate holds for given values of the inputs. For a caller, such as a
 * benchmark, that runs the trial its own way. Inputs left out take `fallback`.
 */
export function gateCheck(genome: Genome, stage: Stage, ctx: EconContext, fallback: Record<string, number>): (values: Record<string, number>) => boolean {
  if (stage.passIf === undefined) return () => true;
  const order = restsOn(genome, stage.passIf, quantityOrder(genome));
  const builtin: Record<string, number> = { hourly_value: ctx.hourlyValue, weekly_hours: ctx.weeklyHours ?? 40, liquid_capital: ctx.liquidCapital ?? 0 };
  const now: Record<string, number> = {};
  const resolve = (name: string): Evaluator => {
    if (genome.quantities[name]) return () => now[name];
    if (name in builtin) { const v = builtin[name]; return () => v; }
    throw new GenomeError(`stage ${stage.id} reads unknown quantity "${name}"`);
  };
  const formulas = order.filter((name) => genome.quantities[name].formula !== undefined).map((name) => ({ name, fn: compile(genome.quantities[name].formula!, resolve) }));
  const leaves = order.filter((name) => genome.quantities[name].formula === undefined);
  const pass = compile(stage.passIf, resolve);
  const gate = stage.from + stage.months;
  return (values) => {
    for (const name of leaves) {
      const v = values[name] ?? fallback[name];
      if (v === undefined) throw new GenomeError(`stage ${stage.id}: no value for "${name}"`);
      now[name] = v;
    }
    for (const f of formulas) now[f.name] = f.fn(0, 0);
    return pass(0, gate) !== 0;
  };
}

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
  /** Mean of the worst tenth of outcomes in money alone, the person's hours not priced. */
  cashCvar10: number;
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
  const order = quantityOrder(genome);
  for (const name of order) {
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
  const stream = genome.lineage.template ?? genome.id;
  for (const stage of genome.stages) {
    const gate = stage.from + stage.months;
    if (options.stopAt !== undefined) continue;
    if (stage.passIf !== undefined && (options.exactGates || n === 1)) {
      // With one draw nothing is in doubt, so what the stage shows and the truth are the same thing.
      const fn = compile(stage.passIf, resolve(`stage ${stage.id}`));
      for (let i = 0; i < n; i++) if (fn(i, gate) === 0 && gate < abandonedAt[i]) abandonedAt[i] = gate;
    } else if (stage.passIf !== undefined) {
      // What the person can know at the gate is not the truth of each input but a reading of it: a count of
      // successes in so many tries, or a figure with an error. They weigh the reading against what was believed
      // before (the more the reading can be trusted, the further they move towards it), judge the gate on that,
      // and judge it again each time as much has been seen again. A good thing can be dropped after a poor
      // start and a bad one kept after a lucky one, and both are counted.
      const need = restsOn(genome, stage.passIf, order);
      const seen: Record<string, Float64Array> = {};
      const see = (owner: string) => (name: string): Evaluator => {
        const col = seen[name];
        if (col) return (i) => col[i];
        return resolve(owner)(name);
      };
      type Watched = { name: string; truth: Float64Array; est: Float64Array; mu: number; v: number; reading: Reading; trials?: Evaluator; got: Float64Array; zbar: Float64Array };
      const watched: Watched[] = [];
      for (const name of need) {
        const q = genome.quantities[name];
        if (q.formula !== undefined && options.overrides?.[name] === undefined) { seen[name] = new Float64Array(n); continue; }
        const truth = columns[name];
        const mu = mean(truth);
        let v = 0;
        for (let i = 0; i < n; i++) v += (truth[i] - mu) ** 2;
        v /= n;
        const reading = readingOf(stage, name);
        if (v <= 1e-18 * (1 + mu * mu) || (!reading && q.userKnows)) { seen[name] = truth; continue; }
        if (!reading) { seen[name] = new Float64Array(n).fill(mu); continue; }
        const est = new Float64Array(n);
        seen[name] = est;
        const trials = reading.kind === "binomial" ? (typeof reading.n === "number" ? ((k: number): Evaluator => () => k)(reading.n) : compile(reading.n, resolve(`stage ${stage.id} reading of ${name}`))) : undefined;
        watched.push({ name, truth, est, mu, v, reading, trials, got: new Float64Array(n), zbar: new Float64Array(n) });
      }
      const formulas = need.filter((name) => genome.quantities[name].formula !== undefined && options.overrides?.[name] === undefined)
        .map((name) => ({ col: seen[name], fn: compile(genome.quantities[name].formula!, see(name)) }));
      const pass = compile(stage.passIf, see(`stage ${stage.id}`));
      let before = 0;
      for (const [k, review] of reviewMonths(stage, H).entries()) {
        const fresh = review.seen - before;
        for (const w of watched) {
          const label = `${stream}:trial:${stage.id}:${w.name}:${k}`;
          let noise = 0;
          if (w.reading.kind === "binomial") {
            const u = stratifiedUniforms(n, seed, label);
            for (let i = 0; i < n; i++) {
              const each = Math.max(1, Math.round(w.trials!(i, 0)));
              const p = Math.min(1, Math.max(0, w.truth[i]));
              w.got[i] += binomialFrom(u[i], each * fresh, p);
              w.est[i] = w.got[i] / (each * review.seen);
              noise += (p * (1 - p)) / (each * review.seen);
            }
          } else {
            const z = sampleColumn({ kind: "normal", mean: 0, sd: 1 }, n, seed, label);
            const sd = w.reading.relSd;
            for (let i = 0; i < n; i++) {
              // The average error over everything seen so far: the earlier part and the new part, by their sizes.
              w.zbar[i] = (w.zbar[i] * before + z[i] * Math.sqrt(fresh)) / review.seen;
              const shown = w.truth[i] * (1 + sd * w.zbar[i]);
              w.est[i] = w.truth[i] >= 0 && shown < 0 ? 0 : shown;
              noise += (sd * w.truth[i]) ** 2 / review.seen;
            }
          }
          noise /= n;
          const weight = w.v / (w.v + noise);
          for (let i = 0; i < n; i++) w.est[i] = w.mu + weight * (w.est[i] - w.mu);
        }
        for (const f of formulas) for (let i = 0; i < n; i++) f.col[i] = f.fn(i, 0);
        for (let i = 0; i < n; i++) if (review.month < abandonedAt[i] && pass(i, review.month) === 0) abandonedAt[i] = review.month;
        before = review.seen;
      }
    }
    if (stage.pSuccess !== undefined) {
      const fn = compile(stage.pSuccess, resolve(`stage ${stage.id}`));
      const u = stratifiedUniforms(n, seed, stream + ":gate:" + stage.id);
      for (let i = 0; i < n; i++) if (u[i] >= fn(i, gate) && gate < abandonedAt[i]) abandonedAt[i] = gate;
    }
  }

  if (options.stopAt !== undefined) abandonedAt.fill(options.stopAt);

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

function worstTenth(values: Float64Array): number {
  const sorted = sortedCopy(values), k = Math.max(1, Math.ceil(0.1 * values.length));
  let worst = 0;
  for (let i = 0; i < k; i++) worst += sorted[i];
  return worst / k;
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
    cashCvar10: worstTenth(cashNpv),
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

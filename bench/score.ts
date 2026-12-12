// What a decision in a generated world really pays, the simple rivals, and the statistics.
//
// Everything here reads the world's truth, which the system under test never sees. Nothing here calls a model
// or the network.

import type { EconContext } from "../src/econ/simulate.ts";
import { gateCheck, quantityOrder, readingOf, simulate } from "../src/econ/simulate.ts";
import { evaluate } from "../src/econ/expr.ts";
import { distQuantile, type Dist } from "../src/econ/dist.ts";
import { TEMPLATES, instantiate } from "../src/genome/templates.ts";
import type { Experiment, Genome, Stage } from "../src/genome/types.ts";
import type { TestResult } from "../src/genome/tested.ts";
import { PhiInv } from "../src/core/math.ts";
import { makeRng, hashSeed } from "../src/core/rng.ts";
import { mean, quantileSorted, sortedCopy } from "../src/core/util.ts";
import type { BenchWorld, Item } from "./worlds.ts";

const CURRENCY = "GBP";

/** The person as they really are. The return on their money elsewhere and their tax rate are taken as the system assumes them. */
export function trueContext(w: BenchWorld): EconContext {
  return { hourlyValue: w.hourly, discountRate: 0.05, taxRate: 0.2, weeklyHours: w.weeklyHours, liquidCapital: w.capital };
}

function build(item: Item): Genome { return instantiate(item.template, item.binding, CURRENCY, "bench"); }

/**
 * Which model of the truth a run is scored against.
 * 1. The first stage shows the true value of everything, so a thing not worth going on with is always dropped at
 *    the gate and a thing worth it never is. This is the benchmark as first published, kept runnable.
 * 2. The first stage shows a sample. The person in the world counts what happened, takes it at face value, and
 *    goes on or stops; they look again every stage-length. What going ahead pays is the average over the ways the
 *    trial could have gone.
 */
export type TruthVersion = 1 | 2;
export const TRUTH_VERSIONS: TruthVersion[] = [1, 2];

/** How many ways the trial could have gone are played out for each opportunity. */
const TRIAL_RUNS = 400;

/**
 * How far this world's trials are from what an opportunity's template takes them to be: every reading's error is
 * this many times the stated one, between half and double, as likely above as below. The system never sees it.
 */
export function trialNoise(w: BenchWorld): number {
  return Math.exp((makeRng(hashSeed("trial-noise", w.seed)).next() * 2 - 1) * Math.LN2);
}

/** The months the person in the world looks at how it is going: when the stage ends, then every stage-length after. */
export function lookMonths(stage: Stage, horizon: number): number[] {
  const out: number[] = [];
  if (!(stage.months > 0)) return [stage.from + stage.months];
  for (let j = 1; stage.from + stage.months * j < horizon && out.length < 24; j++) out.push(stage.from + stage.months * j);
  return out.length > 0 ? out : [stage.from + stage.months];
}

/** Successes in `tries` goes at rate `p`, from one uniform number. */
function countFrom(u: number, tries: number, p: number): number {
  if (tries <= 0 || p <= 0) return 0;
  if (p >= 1) return tries;
  if (tries > 1000) return Math.min(tries, Math.max(0, Math.round(tries * p + PhiInv(u) * Math.sqrt(tries * p * (1 - p)))));
  let k = 0, pmf = Math.pow(1 - p, tries), cdf = pmf;
  while (cdf < u && k < tries) { pmf *= ((tries - k) / (k + 1)) * (p / (1 - p)); k++; cdf += pmf; }
  return k;
}

/** Every input of an opportunity as it really is for this person, and as someone with only the usual figures would take it. */
function asItIs(w: BenchWorld, item: Item, settings: Record<string, number>): { genome: Genome; ctx: EconContext; noise: number; real: Record<string, number>; usual: Record<string, number>; all: Record<string, number> } {
  const genome = build(item), ctx = trueContext(w), noise = trialNoise(w);
  const draft = TEMPLATES[item.template].build(item.binding, CURRENCY);
  const adapted: Record<string, Dist> = {};
  for (const r of draft.requirements) if (r.ifOwned && item.owned.includes(r.id)) for (const [name, change] of Object.entries(r.ifOwned)) if (change.dist) adapted[name] = change.dist;

  // Every input as it really is, and as someone with only the usual figures would take it.
  const real: Record<string, number> = {}, usual: Record<string, number> = {};
  for (const [name, q] of Object.entries(genome.quantities)) {
    if (q.formula !== undefined) continue;
    const dist = adapted[name] ?? q.dist;
    const middle = dist ? distQuantile(dist, 0.5) : undefined;
    real[name] = item.truth[name] ?? settings[name] ?? middle ?? NaN;
    usual[name] = q.userKnows || name in settings || dist?.kind === "fixed" || middle === undefined ? real[name] : middle;
  }
  const all: Record<string, number> = { hourly_value: ctx.hourlyValue, weekly_hours: ctx.weeklyHours ?? 40, liquid_capital: ctx.liquidCapital ?? 0, ...real };
  for (const name of quantityOrder(genome)) { const f = genome.quantities[name].formula; if (f !== undefined) all[name] = evaluate(f, all); }
  return { genome, ctx, noise, real, usual, all };
}

/**
 * How the trial really goes for this person, played out many times: the share of times they stop at each look, and
 * the share of times they never stop (month Infinity).
 *
 * This is the world's own account of a trial, and it is not the one the system assumes. The person counts real
 * successes at their true rate, and reads each figure with this world's own error. They take the sample as it
 * stands, with no weighing against what was believed before. A figure the stage cannot show is taken at the usual
 * value for that kind of thing unless it is the person's own. They look again every stage-length, with everything
 * seen so far.
 */
export function trialStops(w: BenchWorld, item: Item, settings: Record<string, number> = {}): { month: number; share: number }[] {
  const { genome, ctx, noise, real, usual, all } = asItIs(w, item, settings);

  const stopped = new Float64Array(TRIAL_RUNS).fill(Infinity);
  for (const stage of genome.stages) {
    if (stage.pSuccess !== undefined) throw new Error(`stage "${stage.id}" passes by chance, which this account of the truth does not cover`);
    if (stage.passIf === undefined) continue;
    const holds = gateCheck(genome, stage, ctx, usual);
    const read = Object.keys(real).map((name) => ({ name, reading: readingOf(stage, name) })).filter((x) => x.reading !== undefined && Number.isFinite(real[x.name]));
    const looks = lookMonths(stage, genome.horizonMonths);
    const rng = makeRng(hashSeed("trial", w.seed, item.label, stage.id));
    for (let run = 0; run < TRIAL_RUNS; run++) {
      const got: Record<string, number> = {}, drift: Record<string, number> = {};
      let stop = Infinity;
      for (const [j, month] of looks.entries()) {
        const shown: Record<string, number> = {};
        for (const { name, reading } of read) {
          const u = rng.next();
          if (reading!.kind === "binomial") {
            const stated = typeof reading!.n === "number" ? reading!.n : evaluate(reading!.n, all);
            const tries = Math.max(1, Math.round(stated / (noise * noise)));
            got[name] = (got[name] ?? 0) + countFrom(u, tries, Math.min(1, Math.max(0, real[name])));
            shown[name] = got[name] / (tries * (j + 1));
          } else {
            drift[name] = ((drift[name] ?? 0) * j + PhiInv(u)) / (j + 1);
            const value = real[name] * (1 + reading!.relSd * noise * drift[name]);
            shown[name] = real[name] >= 0 && value < 0 ? 0 : value;
          }
        }
        // Every number is drawn whether or not the person has already stopped, so one setting's luck is another's.
        if (stop === Infinity && !holds(shown)) stop = month;
      }
      if (stop < stopped[run]) stopped[run] = stop;
    }
  }
  const shares = new Map<number, number>();
  for (const m of stopped) shares.set(m, (shares.get(m) ?? 0) + 1 / TRIAL_RUNS);
  return [...shares.entries()].map(([month, share]) => ({ month, share })).sort((a, b) => a.month - b.month);
}

/**
 * What the first look at the first stage shows someone who went ahead, once: for each input the stage reads, a
 * count at the true rate over the goes this world's trials really make, or a reading with this world's own error.
 * It is one draw of what `trialStops` plays out many times, with luck of its own. An input the world holds no true
 * value for is left out.
 */
export function firstLook(w: BenchWorld, item: Item, settings: Record<string, number> = {}): Record<string, number> {
  const { genome, noise, real, all } = asItIs(w, item, settings);
  const stage = genome.stages[0], shown: Record<string, number> = {};
  if (!stage) return shown;
  const rng = makeRng(hashSeed("first-look", w.seed, item.label, stage.id));
  for (const name of Object.keys(real).sort()) {
    const reading = readingOf(stage, name);
    if (!reading || !(name in item.truth) || !Number.isFinite(real[name])) continue;
    const u = rng.next();
    if (reading.kind === "binomial") {
      const stated = typeof reading.n === "number" ? reading.n : evaluate(reading.n, all);
      const tries = Math.max(1, Math.round(stated / (noise * noise)));
      shown[name] = countFrom(u, tries, Math.min(1, Math.max(0, real[name]))) / tries;
    } else {
      const value = real[name] * (1 + reading.relSd * noise * PhiInv(u));
      shown[name] = real[name] >= 0 && value < 0 ? 0 : value;
    }
  }
  return shown;
}

/**
 * What a test the person runs before committing comes to. Like a trial, it is a sample of the truth read with this
 * world's own error, which the system is never shown. A count is made over more or fewer goes than the test's
 * description says, and reported as that share of the described number. A reading is off by the stated error
 * times the world's. `round` tells one run of a test from the next. Null when the world holds no true value for
 * what the test measures.
 */
export function testOutcome(w: BenchWorld, item: Item, e: Experiment, round: number): TestResult | null {
  const truth = item.truth[e.measures];
  if (truth === undefined || !Number.isFinite(truth)) return null;
  const noise = trialNoise(w), rng = makeRng(hashSeed("test", w.seed, item.label, e.id, round));
  if (e.kind === "binomial") {
    const stated = Math.max(1, Math.round(e.n ?? 30)), tries = Math.max(1, Math.round(stated / (noise * noise)));
    const k = countFrom(rng.next(), tries, Math.min(1, Math.max(0, truth)));
    return { kind: "binomial", trials: stated, successes: Math.round((k / tries) * stated) };
  }
  const relSd = e.relSd ?? 0.3;
  if (!(truth > 0)) return null;
  const value = truth * (1 + relSd * noise * PhiInv(rng.next()));
  return { kind: "noisy", reading: value > 0 ? value : truth * 0.01, relSd };
}

/** What running a test costs this person: its money, and their hours at what an hour of theirs is really worth. */
export function testCost(w: BenchWorld, e: Experiment): number {
  return e.cost + e.hours * w.hourly;
}

/**
 * What taking the opportunity up would really be worth to this person, in present value over the plan's horizon,
 * with their own time priced in and the first stage's exit used when the trial says the thing is not worth going
 * on with. `settings` are the choices that are the person's to make (how many people to contact a month).
 */
export function truePayoff(w: BenchWorld, item: Item, settings: Record<string, number> = {}, version: TruthVersion = 1): number {
  // Every input is fixed at its true value, so one draw is the whole answer.
  const genome = build(item), ctx = trueContext(w), overrides = { ...settings, ...item.truth };
  if (version === 1) return simulate(genome, ctx, { n: 1, seed: 1, overrides }).npv[0];
  let total = 0;
  for (const { month, share } of trialStops(w, item, settings)) total += share * simulate(genome, ctx, { n: 1, seed: 1, overrides, stopAt: month }).npv[0];
  return total;
}

/** Every combination of the opportunity's own settings, the default first. */
export function settingChoices(item: Item): Record<string, number>[] {
  let out: Record<string, number>[] = [{}];
  for (const lever of build(item).levers ?? []) out = out.flatMap((s) => lever.options.map((o) => ({ ...s, [lever.quantity]: o })));
  return [{}, ...out];
}

/**
 * The best that someone who knew the truth could do with this opportunity: the best setting, or leaving it alone.
 * In the second account of the truth they also need no trial to tell them when to stop, so they stop at whichever
 * look is best, or never.
 */
export function oraclePayoff(w: BenchWorld, item: Item, version: TruthVersion = 1): number {
  if (version === 1) return Math.max(0, ...settingChoices(item).map((s) => truePayoff(w, item, s)));
  const genome = build(item), ctx = trueContext(w);
  const months = [Infinity, ...genome.stages.filter((s) => s.passIf !== undefined).flatMap((s) => lookMonths(s, genome.horizonMonths))];
  let best = 0;
  for (const s of settingChoices(item)) for (const stopAt of months) best = Math.max(best, simulate(genome, ctx, { n: 1, seed: 1, overrides: { ...s, ...item.truth }, stopAt }).npv[0]);
  return best;
}

/** The settings a plan the system assessed has fixed, where they are choices and not facts about the world. */
export function settingsOf(item: Item, assessed: Genome): Record<string, number> {
  const out: Record<string, number> = {};
  for (const lever of build(item).levers ?? []) {
    const d = assessed.quantities[lever.quantity]?.dist;
    if (d?.kind === "fixed") out[lever.quantity] = d.value;
  }
  return out;
}

/**
 * The spreadsheet rival: one number for every input and no doubt about any of them. It takes the plain average
 * of every figure the pages print for an input, sales pages included, reads them without error, takes what the
 * person knows from the person, and fills the rest with the middle of the usual range. It goes ahead when the
 * result is above zero, and passes when a price it needs is printed nowhere.
 */
export function faceValue(w: BenchWorld, item: Item): { pursue: boolean; estimate: number | null } {
  const draft = TEMPLATES[item.template].build(item.binding, CURRENCY);
  const adapted: Record<string, Dist> = {};
  for (const r of draft.requirements) if (r.ifOwned && item.owned.includes(r.id)) for (const [name, change] of Object.entries(r.ifOwned)) if (change.dist) adapted[name] = change.dist;
  const point: Record<string, number> = {};
  for (const [name, q] of Object.entries(draft.quantities)) {
    if (q.formula !== undefined || q.dist?.kind === "fixed") continue;
    const printed = item.planted.filter((p) => p.quantity === name && !p.future).map((p) => p.value);
    if (printed.length > 0 && !(name in adapted)) point[name] = mean(printed);
    else if (q.userKnows && name in item.truth) point[name] = item.truth[name];
    else if (adapted[name] ?? q.dist) point[name] = distQuantile((adapted[name] ?? q.dist)!, 0.5);
    else return { pursue: false, estimate: null };
  }
  const estimate = simulate(build(item), trueContext(w), { n: 1, seed: 1, overrides: point }).npv[0];
  return { pursue: estimate > 0, estimate };
}

// ── Statistics ──────────────────────────────────────────────────────────────────────────────────────────────

export type Interval = { mean: number; lo: number; hi: number };

/** The mean with a 95% interval from resampling whole worlds. */
export function bootstrap(values: number[], seed = 1, resamples = 2000): Interval {
  if (values.length === 0) return { mean: NaN, lo: NaN, hi: NaN };
  const rng = makeRng(hashSeed("bootstrap", seed, values.length));
  const means = new Float64Array(resamples);
  for (let b = 0; b < resamples; b++) {
    let s = 0;
    for (let i = 0; i < values.length; i++) s += values[rng.int(values.length)];
    means[b] = s / values.length;
  }
  const sorted = sortedCopy(means);
  return { mean: mean(values), lo: quantileSorted(sorted, 0.025), hi: quantileSorted(sorted, 0.975) };
}

/** Mean squared error of stated probabilities against what happened. Lower is better; always saying the base rate scores `base`. */
export function brier(p: number[], happened: boolean[]): { score: number; base: number; n: number } {
  const n = p.length;
  if (n === 0) return { score: NaN, base: NaN, n: 0 };
  const rate = happened.filter(Boolean).length / n;
  let s = 0;
  for (let i = 0; i < n; i++) s += (p[i] - (happened[i] ? 1 : 0)) ** 2;
  return { score: s / n, base: rate * (1 - rate), n };
}

/** How often the truth fell inside a stated range, and on which side it fell when it did not. */
export function coverage(rows: { lo: number; hi: number; truth: number }[]): { n: number; inside: number; below: number; above: number } {
  const n = rows.length;
  if (n === 0) return { n: 0, inside: NaN, below: NaN, above: NaN };
  const below = rows.filter((r) => r.truth < r.lo).length, above = rows.filter((r) => r.truth > r.hi).length;
  return { n, inside: (n - below - above) / n, below: below / n, above: above / n };
}

/** A 95% interval for a share, by Wilson's method. */
export function wilson(k: number, n: number): { lo: number; hi: number } {
  if (n === 0) return { lo: NaN, hi: NaN };
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d, half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { lo: Math.max(0, centre - half), hi: Math.min(1, centre + half) };
}

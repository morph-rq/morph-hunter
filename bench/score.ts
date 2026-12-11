// What a decision in a generated world really pays, the simple rivals, and the statistics.
//
// Everything here reads the world's truth, which the system under test never sees. Nothing here calls a model
// or the network.

import type { EconContext } from "../src/econ/simulate.ts";
import { simulate } from "../src/econ/simulate.ts";
import { distQuantile, type Dist } from "../src/econ/dist.ts";
import { TEMPLATES, instantiate } from "../src/genome/templates.ts";
import type { Genome } from "../src/genome/types.ts";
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
 * What taking the opportunity up would really be worth to this person, in present value over the plan's horizon,
 * with their own time priced in and the first stage's exit used when it shows the thing is not worth going on with.
 * `settings` are the choices that are the person's to make (how many people to contact a month).
 */
export function truePayoff(w: BenchWorld, item: Item, settings: Record<string, number> = {}): number {
  // Every input is fixed at its true value, so one draw is the whole answer.
  return simulate(build(item), trueContext(w), { n: 1, seed: 1, overrides: { ...settings, ...item.truth } }).npv[0];
}

/** Every combination of the opportunity's own settings, the default first. */
export function settingChoices(item: Item): Record<string, number>[] {
  let out: Record<string, number>[] = [{}];
  for (const lever of build(item).levers ?? []) out = out.flatMap((s) => lever.options.map((o) => ({ ...s, [lever.quantity]: o })));
  return [{}, ...out];
}

/** The best that someone who knew the truth could do with this opportunity: the best setting, or leaving it alone. */
export function oraclePayoff(w: BenchWorld, item: Item): number {
  return Math.max(0, ...settingChoices(item).map((s) => truePayoff(w, item, s)));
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

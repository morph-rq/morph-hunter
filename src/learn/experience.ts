// Learning from what happened. Pure arithmetic over the two records that already exist: the forecasts with their
// outcomes, and the person's own test results. Nothing is stored here, so a lesson cannot outlive the record it
// came from: take a test result back and what it taught goes with it.
//
// What is learned is one thing only: for an input of a kind of venture, how far results have come in from what is
// usual for it. A kind of venture starts from a usual range ("share of contacts who buy: between this and this").
// That range was written before anything was known about this person or their market. If their results keep
// coming in below it, the next forecast should start lower. See docs/adr/0013-learning-from-outcomes.md.
//
// What cannot be learned here, by construction: nothing in this file reads or writes a permission, an approval,
// a bar of evidence or a rule for going ahead. A lesson moves a usual range, by a bounded amount, and says so.

import type { Dist } from "../econ/dist.ts";
import { contentId } from "../core/util.ts";
import { moved, onScale, readRange, type Scale } from "../genome/pool.ts";
import type { TestResult } from "../genome/tested.ts";
import type { Genome } from "../genome/types.ts";
import type { Footing, Forecast, Resolution } from "./forecasts.ts";

/** Declared, not measured: the author's judgement, set before the run that tested it (docs/EXPERIMENTS.md, E13). */
export const LEARNING = Object.freeze({
  /** Before any result: how far the middle of a usual range may be off for this person, in its own spreads. */
  priorSpread: 0.5,
  /** Fewest separate results about an input before its usual range is moved at all. */
  minResults: 3,
  /** The most a usual range is ever moved, in its own spreads, whatever the results say. */
  maxShift: 2,
  /** The most any one result counts for, in spreads of its own forecast. A mistyped figure cannot swing a lesson. */
  maxMiss: 3,
} as const);

/** One result that bears on a usual range: what was forecast, on what footing, and what it came to. */
export type Observation = {
  /** One per venture and input. An outcome takes the place of a test of the same thing. */
  id: string;
  template: string;
  quantity: string;
  /** The key the person's answers and tests of this input are kept under: which venture's input this was. */
  input?: string;
  label: string;
  footing: Footing;
  /** What it came to, on the footing's scale. */
  value: number;
  /** How exact that reading is, as a standard deviation on the scale. 0 for an outcome that is not a count. */
  readingSd: number;
  from: "outcome" | "test";
  at: string;
};

export type Lesson = {
  /** The kind of venture and the input, as "skill-service:conversion", or "skill-service:conversion@clients". */
  key: string;
  template: string;
  quantity: string;
  /** Set where the results are those of people who started with something the plan asks for: which thing. */
  cohort?: string;
  label: string;
  scale: Scale;
  results: number;
  outcomes: number;
  tests: number;
  /** How far results have come in from the usual range, on the scale, after allowing for chance. */
  shift: number;
  /** How unsure that is, as a standard deviation on the scale. */
  sd: number;
  usualSd: number;
  /** False while there are too few results to move anything. */
  inForce: boolean;
};

/** What a lesson did to one input of one opportunity. */
export type Learned = { quantity: string; label: string; scale: Scale; shift: number; results: number; from: number; to: number };

/**
 * The template's name without what it was bound to, and the input's own name without a joined plan's prefix.
 * Where the usual range was the one for people who have something, that is part of the key: what such people's
 * results teach is kept apart from what everyone else's teach.
 */
export function lessonKey(template: string, quantity: string, cohort?: string): string {
  const bare = (s: string): string => s.slice(s.indexOf(".") + 1);
  return `${template.split(":")[0]}:${bare(quantity)}${cohort !== undefined ? `@${bare(cohort)}` : ""}`;
}

/** What the person's tests of one input say, taken together, as one reading on a scale. Null when they say nothing usable there. */
export function readingOf(results: TestResult[], scale: Scale): { value: number; sd: number } | null {
  let trials = 0, successes = 0, weight = 0, sum = 0;
  for (const r of results) {
    if (r.kind === "binomial") { trials += r.trials; successes += r.successes; continue; }
    // A reading off by a share of itself is off by that much of its logarithm.
    const w = 1 / (r.relSd * r.relSd);
    weight += w; sum += w * Math.log(r.reading);
  }
  if (trials > 0 && scale !== "linear") {
    // Half a success and half a failure are added, so that none in thirty is a low share and not an impossible one.
    const p = (successes + 0.5) / (trials + 1);
    return scale === "logit" ? { value: Math.log(p / (1 - p)), sd: 1 / Math.sqrt((trials + 1) * p * (1 - p)) } : { value: Math.log(p), sd: Math.sqrt((1 - p) / ((trials + 1) * p)) };
  }
  if (weight > 0) {
    const reading = Math.exp(sum / weight), rel = 1 / Math.sqrt(weight);
    if (scale === "log") return { value: Math.log(reading), sd: rel };
    if (scale === "logit") return reading > 0 && reading < 1 ? { value: onScale("logit", reading), sd: rel / (1 - Math.min(reading, 0.99)) } : null;
    return { value: reading, sd: rel * Math.abs(reading) };
  }
  return null;
}

type Recorded = Forecast & { resolution?: Resolution };

/**
 * The results on record that bear on a usual range, as they stood at `now`. Each input of each venture gives at
 * most one: its outcome if it has one, else what the person's own tests of that input came to. The footing is
 * that of the first forecast of the event, made before any result of the person's own was in it.
 *
 * An input that is forecast twice, once in a plan and once in a plan joined to another, is still one input: one
 * test of it is one result. The outcome of a share the first stage counts is read as that count.
 */
export function observationsOf(history: Recorded[], tests: { key: string; result: TestResult; at: string }[] = [], now?: string): Observation[] {
  const first = new Map<string, Recorded>();
  for (const f of history) {
    if (f.kind !== "interval" || !f.quantity || !f.footing || !f.template || first.has(f.event)) continue;
    if (now !== undefined && f.madeAt > now) continue;
    first.set(f.event, f);
  }
  const out: Observation[] = [];
  for (const f of first.values()) {
    const footing = f.footing!;
    if (!(footing.usualWeight > 0) || !(footing.usualSd > 0) || !(footing.sd > 0)) continue;
    const base = { id: f.event, template: f.template!.split(":")[0], quantity: f.quantity!, input: f.input, label: f.question.replace(/^What /, "").replace(/ turns out to be$/, ""), footing };
    const r = f.resolution;
    if (r && typeof r.outcome === "number" && (now === undefined || r.at <= now)) {
      const counted = footing.goes && footing.scale !== "linear" && r.outcome >= 0 && r.outcome <= 1
        ? readingOf([{ kind: "binomial", trials: footing.goes, successes: Math.round(r.outcome * footing.goes) }], footing.scale) : null;
      out.push({ ...base, value: counted ? counted.value : onScale(footing.scale, r.outcome), readingSd: counted ? counted.sd : 0, from: "outcome", at: r.at });
      continue;
    }
    const mine = tests.filter((t) => t.key === f.input && (now === undefined || t.at <= now));
    const reading = mine.length ? readingOf(mine.map((t) => t.result), footing.scale) : null;
    if (reading) out.push({ ...base, value: reading.value, readingSd: reading.sd, from: "test", at: mine[mine.length - 1].at });
  }
  // One result per input: an outcome before a test, and otherwise the forecast made first.
  const kept = new Map<string, Observation>();
  for (const o of out) {
    const key = o.input ?? o.id, had = kept.get(key);
    if (!had || (had.from === "test" && o.from === "outcome")) kept.set(key, o);
  }
  return out.filter((o) => kept.get(o.input ?? o.id) === o);
}

/**
 * What the results teach, one lesson per input of a kind of venture.
 *
 * The belief about the shift starts at "none", with a spread of `priorSpread` usual spreads, and is updated by
 * Bayes' rule for normal figures. A result counts for as much as its forecast rested on the usual range: where
 * good sources had settled the figure, a miss says little about the usual range, and it is weighed so. A forecast
 * made after an earlier lesson had moved the range has that move added back, so the lesson is always about the
 * range as first written. No one result counts for more than `maxMiss` spreads of its own forecast.
 */
export function lessonsFrom(observations: Observation[]): Lesson[] {
  const groups = new Map<string, Observation[]>();
  for (const o of observations) {
    const key = lessonKey(o.template, o.quantity, o.footing.cohort);
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  const out: Lesson[] = [];
  for (const [key, group] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const usualSd = group.reduce((s, o) => s + o.footing.usualSd, 0) / group.length;
    const tau = LEARNING.priorSpread * usualSd;
    let precision = 1 / (tau * tau), weighted = 0;
    for (const o of group) {
      const w = Math.min(Math.max(o.footing.usualWeight, 0), 1), v = o.footing.sd * o.footing.sd + o.readingSd * o.readingSd;
      const most = LEARNING.maxMiss * Math.sqrt(v);
      const miss = Math.min(Math.max(o.value - o.footing.centre, -most), most) + w * o.footing.moved;
      precision += (w * w) / v;
      weighted += (w * miss) / v;
    }
    const limit = LEARNING.maxShift * usualSd, raw = weighted / precision;
    out.push({
      key, template: group[0].template, quantity: group[0].quantity.slice(group[0].quantity.indexOf(".") + 1), label: group[0].label, scale: group[0].footing.scale,
      ...(group[0].footing.cohort !== undefined ? { cohort: group[0].footing.cohort.slice(group[0].footing.cohort.indexOf(".") + 1) } : {}),
      results: group.length, outcomes: group.filter((o) => o.from === "outcome").length, tests: group.filter((o) => o.from === "test").length,
      shift: Math.min(Math.max(raw, -limit), limit), sd: 1 / Math.sqrt(precision), usualSd,
      inForce: group.length >= LEARNING.minResults,
    });
  }
  return out;
}

const middle = (d: Dist): number => {
  const r = readRange(d);
  return r.scale === "log" ? Math.exp(r.centre) : r.scale === "logit" ? 1 / (1 + Math.exp(-r.centre)) : r.centre;
};

/**
 * Start an opportunity from what the results so far have taught: each input that rests on a usual range, and has a
 * lesson in force, has that range moved. Inputs the person stated, and inputs with no usual range, are left alone.
 * Call it before the sources are weighed in, so that a moved range is weighed against them like any other.
 *
 * An input is never taught by its own result. A test of this very input is applied to it directly, by Bayes' rule
 * (src/genome/tested.ts); if it also moved the range that test is applied to, it would count twice. `keyOf` gives
 * the key an input's own results are kept under, and results under that key are left out of its lesson.
 */
export function applyLessons(genome: Genome, observations: Observation[], keyOf: (name: string) => string = () => ""): { genome: Genome; learned: Learned[] } {
  if (observations.length === 0 || !genome.lineage.template) return { genome, learned: [] };
  const byKey = new Map<string, Observation[]>();
  for (const o of observations) {
    const key = lessonKey(o.template, o.quantity, o.footing.cohort);
    byKey.set(key, [...(byKey.get(key) ?? []), o]);
  }
  const g: Genome = JSON.parse(JSON.stringify(genome)) as Genome;
  const learned: Learned[] = [];
  for (const [name, q] of Object.entries(g.quantities)) {
    if (q.formula !== undefined || q.basis !== "reference-class" || !q.dist || q.dist.kind === "fixed") continue;
    // A joined plan's input belongs to the plan it came from.
    const dot = name.indexOf("."), part = dot > 0 ? genome.lineage.bindings?.[name.slice(0, dot)] : undefined;
    const own = keyOf(name);
    const others = (byKey.get(lessonKey(part ?? genome.lineage.template, name, q.cohort)) ?? []).filter((o) => o.input === undefined || o.input !== own);
    const lesson = lessonsFrom(others)[0];
    if (!lesson || !lesson.inForce || lesson.shift === 0 || lesson.scale !== readRange(q.dist).scale) continue;
    const dist = moved(q.dist, lesson.shift, lesson.sd * lesson.sd);
    learned.push({ quantity: name, label: q.label, scale: lesson.scale, shift: lesson.shift, results: lesson.results, from: middle(q.dist), to: middle(dist) });
    g.quantities[name] = { ...q, dist, learned: { shift: lesson.shift, results: lesson.results } };
  }
  return learned.length ? { genome: { ...g, id: contentId("g", { from: genome.id, quantities: g.quantities }) }, learned } : { genome, learned: [] };
}

/** A lesson in a sentence a person can check: which way, by how much, from how many results. */
export function lessonWords(l: Lesson): string {
  const n = `${l.results} ${l.results === 1 ? "result" : "results"}`;
  const what = l.cohort !== undefined ? `${l.label}, where you started with ${l.cohort}` : l.label;
  if (!l.inForce) return `${what}: ${n} so far, too few to move anything (it takes ${LEARNING.minResults}).`;
  const factor = Math.exp(l.shift), lower = l.shift < 0;
  const size = l.scale === "linear" ? `${lower ? "lower" : "higher"} by ${Math.abs(l.shift).toPrecision(2)}`
    : l.scale === "logit" ? `${lower ? "lower" : "higher"}: the odds are taken as ${factor.toPrecision(2)} times the usual`
    : `${lower ? "lower" : "higher"}: taken as ${factor.toPrecision(2)} times the usual`;
  return `${what}: your results have come in ${size} (${n}: ${l.outcomes} from how things turned out, ${l.tests} from your own tests).`;
}

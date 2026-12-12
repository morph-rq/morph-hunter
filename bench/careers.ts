/**
 * Careers: does learning from results help? (E13, docs/EXPERIMENTS.md)
 *
 * A career is a run of worlds in one setting met by one system. After each world the system keeps what a real
 * person would have: what the tests it advised came to, and, for each opportunity it ended by going ahead with,
 * what one look at the first stage showed for the inputs it had forecast (`firstLook`). The true values are never
 * shown to it, and nothing else carries over. Each career is run twice on the same worlds, once with what was
 * kept handed to the next world and once with nothing handed on.
 *
 * The same caution as the rest of Track A applies, and more: the worlds' truth follows the system's own formulas,
 * the harsh setting is wrong on exactly the scale the learner learns on, and one author wrote both.
 */
import type { Args } from "../src/cli/main.ts";
import { ProfileStore } from "../src/profile/profile.ts";
import { World } from "../src/world/world.ts";
import { Answers, answerKey } from "../src/pipeline/answers.ts";
import { Results } from "../src/pipeline/results.ts";
import { Forecasts } from "../src/learn/forecasts.ts";
import { lessonsFrom, observationsOf, type Lesson, type Observation } from "../src/learn/experience.ts";
import { distQuantile } from "../src/econ/dist.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { makeWorld, REGIMES, type Regime } from "./worlds.ts";
import { bootstrap, coverage, firstLook, settingsOf, truePayoff, TRUTH_VERSIONS, type Interval, type TruthVersion } from "./score.ts";
import { assessmentOf, converse, follow, type Held } from "./run.ts";

export const CAREER_LENGTH = 20;

/** The inputs that have both a forecast and a usual range in these worlds: all that can be learned here. */
export const LEARNABLE = ["utilisation", "conversion"] as const;

/** `usual`: the range rests on what is usual for such a venture alone. No page was read for it and the person gave no figure of their own. */
export type RangeRow = { name: string; lo: number; hi: number; truth: number; grounded: boolean; usual: boolean; moved: number };

export type Step = {
  seed: number;
  /** Money over the world's opportunities with tests followed and paid for. */
  earned: number;
  goAheads: number;
  /** Go-aheads whose true payoff is below zero. */
  losers: number;
  tests: number;
  /** The first assessment's 10% to 90% range for each learnable input, before any test of the person's own. */
  ranges: RangeRow[];
  /** What this world leaves behind for the next. */
  observations: Observation[];
};

/**
 * One world met by a system holding `experience` from earlier worlds. With none, it earns exactly what the
 * `hunter-follow` arm of the main benchmark earns on the same world.
 */
export async function careerWorld(seed: number, regime: Regime, n: number, version: TruthVersion = 2, experience: Observation[] = []): Promise<Step> {
  const w = makeWorld(seed, regime);
  const forecasts = new Forecasts(null);
  const held: Held = { store: new ProfileStore(null), world: new World(null), answers: new Answers(null), results: new Results(null), forecasts, experience };
  held.store.ingest(w.message);
  const first = await converse(w, w.docs, n, held);

  const ranges: RangeRow[] = [];
  for (const item of w.items) {
    const a = assessmentOf(first, item);
    if (!a) continue;
    for (const name of LEARNABLE) {
      const q = a.genome.quantities[name];
      if (!q?.dist || q.dist.kind === "fixed" || !(name in item.truth)) continue;
      const grounded = a.grounded.some((g) => g.quantity === name);
      ranges.push({ name, lo: distQuantile(q.dist, 0.1), hi: distQuantile(q.dist, 0.9), truth: item.truth[name], grounded, usual: !grounded && q.basis === "reference-class", moved: q.learned?.shift ?? 0 });
    }
  }

  const followed = await follow(w, w.docs, n, first);
  let earned = 0, goAheads = 0, losers = 0, tests = 0;
  const settled = new Set<string>();
  for (const item of w.items) {
    const f = assessmentOf(followed.run, item);
    const went = f?.verdict === "pursue-staged";
    const after = f && went ? truePayoff(w, item, settingsOf(item, f.genome), version) : 0;
    earned += after - (followed.cost.get(item.label) ?? 0);
    tests += followed.tests.get(item.label)?.length ?? 0;
    if (!f || !went) continue;
    goAheads++;
    if (after < 0) losers++;
    // Having gone ahead, the person sees the first stage once. Each forecast of an input it shows gets its outcome.
    for (const [name, value] of Object.entries(firstLook(w, item, settingsOf(item, f.genome)))) {
      const key = answerKey(f.genome, name);
      for (const made of forecasts.history()) {
        if (made.kind !== "interval" || made.input !== key || settled.has(made.event)) continue;
        forecasts.resolve(made.id, value, "the first stage, seen once", w.now);
        settled.add(made.event);
      }
    }
  }
  // Two people who own the same kind of thing own two things: what one of them saw is not the other's own result.
  const observations = observationsOf(forecasts.history(), held.results.all())
    .map((o) => ({ ...o, id: `${seed}:${o.id}`, ...(o.input !== undefined ? { input: `${seed}:${o.input}` } : {}) }));
  return { seed, earned, goAheads, losers, tests, ranges, observations };
}

export type Career = { regime: Regime; firstSeed: number; learning: Step[]; fresh: Step[]; lessons: Lesson[] };

/**
 * A run of worlds, met twice: by a system that is handed what the earlier worlds left behind, and by one that is
 * handed nothing. Until a lesson is in force nothing is moved, so the two are one run and it is made once.
 */
export async function runCareer(regime: Regime, firstSeed: number, length: number, n: number, version: TruthVersion = 2): Promise<Career> {
  const learning: Step[] = [], fresh: Step[] = [];
  let kept: Observation[] = [];
  for (let i = 0; i < length; i++) {
    const plain = await careerWorld(firstSeed + i, regime, n, version);
    const step = lessonsFrom(kept).some((l) => l.inForce) ? await careerWorld(firstSeed + i, regime, n, version, kept) : plain;
    fresh.push(plain);
    learning.push(step);
    kept = [...kept, ...step.observations];
  }
  return { regime, firstSeed, learning, fresh, lessons: lessonsFrom(kept) };
}

type Arms<T> = { learning: T; fresh: T };

export type CareerSummary = {
  regime: Regime;
  careers: number;
  length: number;
  draws: number;
  firstSeed: number;
  /** Money per world over worlds 2 to the last. Every interval resamples whole careers. */
  money: Arms<Interval> & { gain: Interval; parts: { from: number; to: number; gain: Interval }[]; differ: number; worlds: number };
  /** The lesson at the end of a career, per learnable input. A career with no lesson in force counts as no shift. */
  lessons: { key: string; inForce: number; down: number; up: number; meanShift: number; meanResults: number }[];
  /** Ranges that rest on what is usual alone, from world `rangesFrom` on: how often the truth lay inside. */
  rangesFrom: number;
  ranges: Arms<{ n: number; inside: number; below: number; above: number }>;
  decisions: Arms<{ goAheads: number; losers: number; tests: number }>;
};

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const none: Interval = { mean: NaN, lo: NaN, hi: NaN };

export function summariseCareers(careers: Career[], regime: Regime, draws: number, rangesAt = 8): CareerSummary {
  const length = careers[0]?.learning.length ?? 0;
  const perCareer = (pick: (c: Career, i: number) => number, from: number, to: number): Interval => {
    if (to <= from || careers.length === 0) return none;
    return bootstrap(careers.map((c) => mean(Array.from({ length: to - from }, (_, k) => pick(c, from + k)))));
  };
  const gainAt = (c: Career, i: number): number => c.learning[i].earned - c.fresh[i].earned;
  // Three parts of the career after its first world, which is the same in both arms by construction.
  const a = 1 + Math.floor((length - 1) / 3), b = 1 + Math.floor((2 * (length - 1)) / 3);
  const parts = [[1, a], [a, b], [b, length]].filter(([from, to]) => to > from).map(([from, to]) => ({ from: from + 1, to, gain: perCareer(gainAt, from, to) }));
  let differ = 0;
  for (const c of careers) for (let i = 1; i < length; i++) if (c.learning[i].earned !== c.fresh[i].earned) differ++;

  const keys = [...new Set(careers.flatMap((c) => c.lessons.map((l) => l.key)))].sort();
  const lessons = keys.map((key) => {
    const mine = careers.map((c) => c.lessons.find((l) => l.key === key));
    const forced = mine.filter((l) => l?.inForce) as Lesson[];
    return {
      key, inForce: forced.length, down: forced.filter((l) => l.shift < 0).length, up: forced.filter((l) => l.shift > 0).length,
      meanShift: mean(mine.map((l) => (l?.inForce ? l.shift : 0))), meanResults: mean(mine.map((l) => l?.results ?? 0)),
    };
  });

  const rangesFrom = Math.min(Math.max(2, rangesAt), Math.max(2, length));
  const onUsual = (arm: "learning" | "fresh") => coverage(careers.flatMap((c) => c[arm].slice(rangesFrom - 1).flatMap((s) => s.ranges.filter((r) => r.usual))));
  const decided = (arm: "learning" | "fresh") => {
    const steps = careers.flatMap((c) => c[arm].slice(1));
    return { goAheads: steps.reduce((t, s) => t + s.goAheads, 0), losers: steps.reduce((t, s) => t + s.losers, 0), tests: steps.reduce((t, s) => t + s.tests, 0) };
  };
  return {
    regime, careers: careers.length, length, draws, firstSeed: careers[0]?.firstSeed ?? 0,
    money: { learning: perCareer((c, i) => c.learning[i].earned, 1, length), fresh: perCareer((c, i) => c.fresh[i].earned, 1, length), gain: perCareer(gainAt, 1, length), parts, differ, worlds: careers.length * Math.max(0, length - 1) },
    lessons, rangesFrom,
    ranges: { learning: onUsual("learning"), fresh: onUsual("fresh") },
    decisions: { learning: decided("learning"), fresh: decided("fresh") },
  };
}

const money = (x: number): string => (Number.isFinite(x) ? `${x < 0 ? "-" : ""}£${Math.round(Math.abs(x)).toLocaleString("en")}` : "n/a");
const range = (i: Interval): string => `${money(i.mean)} (${money(i.lo)} to ${money(i.hi)})`;
const share = (x: number): string => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "n/a");
const signed = (x: number): string => (Number.isFinite(x) ? `${x < 0 ? "-" : "+"}${Math.abs(x).toFixed(2)}` : "n/a");

export function renderCareers(s: CareerSummary): string {
  const held = (r: { n: number; inside: number; below: number; above: number }): string =>
    r.n === 0 ? "no such ranges" : `${share(r.inside)} of ${r.n} (truth under the range ${share(r.below)}, over it ${share(r.above)})`;
  const lines = [
    `Careers, ${s.regime}: ${s.careers} of ${s.length} worlds, seeds ${s.firstSeed} to ${s.firstSeed + s.careers * s.length - 1}, ${s.draws} draws.`,
    `Money per world over worlds 2 to ${s.length}, tests followed and paid for (intervals resample whole careers):`,
    `  learning       ${range(s.money.learning)}`,
    `  not learning   ${range(s.money.fresh)}`,
    `  difference     ${range(s.money.gain)}`,
    ...s.money.parts.map((p) => `    worlds ${p.from} to ${p.to}: ${range(p.gain)}`),
    `  The two came to different money in ${s.money.differ} of ${s.money.worlds} worlds.`,
    `Lessons at the end of a career, on the log-odds scale (a career with no lesson in force counts as no shift):`,
    ...(s.lessons.length ? s.lessons.map((l) => `  ${l.key}: in force in ${l.inForce} of ${s.careers}, down in ${l.down}, up in ${l.up}, mean shift ${signed(l.meanShift)}, from ${l.meanResults.toFixed(1)} results a career`) : ["  none: no result of a learnable input was kept"]),
    `Ranges resting on what is usual alone, worlds ${s.rangesFrom} to ${s.length}: how often the 10% to 90% range held the truth`,
    `  learning       ${held(s.ranges.learning)}`,
    `  not learning   ${held(s.ranges.fresh)}`,
    `Over worlds 2 to ${s.length}: learning went ahead ${s.decisions.learning.goAheads} times, ${s.decisions.learning.losers} of them at a loss, after ${s.decisions.learning.tests} tests; not learning ${s.decisions.fresh.goAheads} times, ${s.decisions.fresh.losers} at a loss, after ${s.decisions.fresh.tests} tests.`,
  ];
  return lines.join("\n");
}

/** `hunter bench --careers <how many> [--length 20] [--from <seed>] [--regime <name>|all] [--n <draws>] [--truth 1|2] [--ranges-from 8] [--out <file>]` */
export async function careers(args: Args): Promise<void> {
  const flag = (name: string): string | undefined => (typeof args.flags[name] === "string" ? (args.flags[name] as string) : undefined);
  const count = Number(flag("careers")), length = Number(flag("length") ?? CAREER_LENGTH), firstSeed = Number(flag("from") ?? 1), draws = Number(flag("n") ?? 1000);
  const which = flag("regime") ?? "all", rangesAt = Number(flag("ranges-from") ?? 8);
  const regimes = which === "all" ? REGIMES : REGIMES.filter((r) => r === which);
  if (regimes.length === 0) throw new Error(`--regime is one of: ${REGIMES.join(", ")}, all`);
  if (!(Number.isInteger(rangesAt) && rangesAt >= 2)) throw new Error("--ranges-from is the world of a career from which ranges are scored, 2 or later");
  if (!(Number.isInteger(count) && count >= 1 && Number.isInteger(length) && length >= 2 && Number.isInteger(firstSeed) && firstSeed >= 0 && Number.isInteger(draws) && draws >= 100)) throw new Error("--careers <how many> is a whole number, --length is at least 2, --from is a whole number, and --n is at least 100");
  const version = (args.flags.truth === undefined ? 2 : Number(flag("truth"))) as TruthVersion;
  if (!TRUTH_VERSIONS.includes(version)) throw new Error("--truth is 1 (a trial stage shows everything) or 2 (it shows a sample)");

  console.log(`Track A, careers: learning from results against not learning, on the same worlds. Generated worlds whose truth follows the system's own formulas, by the system's own author; see docs/EXPERIMENTS.md, E13.\n`);
  const summaries: CareerSummary[] = [], perCareer: unknown[] = [];
  for (const regime of regimes) {
    const run: Career[] = [];
    for (let c = 0; c < count; c++) run.push(await runCareer(regime, firstSeed + c * length, length, draws, version));
    const summary = summariseCareers(run, regime, draws, rangesAt);
    summaries.push(summary);
    for (const c of run) perCareer.push({
      regime, firstSeed: c.firstSeed, learning: c.learning.map((s) => s.earned), fresh: c.fresh.map((s) => s.earned),
      lessons: c.lessons.map((l) => ({ key: l.key, shift: l.shift, sd: l.sd, results: l.results, outcomes: l.outcomes, tests: l.tests, inForce: l.inForce })),
    });
    console.log(renderCareers(summary) + "\n");
  }
  const out = flag("out");
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ track: "A-careers", truthVersion: version, firstSeed, careers: count, length, draws, summaries, perCareer }, null, 2) + "\n");
    console.log(`Summary written to ${out}`);
  }
}

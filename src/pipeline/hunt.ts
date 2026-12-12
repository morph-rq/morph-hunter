// One hunt, end to end: read the person, look at the world, propose, research, put each proposal on trial,
// improve what survives, choose what fits together, and decide what (if anything) is worth asking the person.
//
// The kernel calls no model here. A model can sit behind the extractor and, later, behind discovery; every number
// still comes from the same deterministic tools, and "nothing clears the bar" is an ordinary result.

import type { Genome, Quantity, Stage } from "../genome/types.ts";
import type { DecisionInputs, Known, Profile, ResourceKind } from "../profile/types.ts";
import { decisionInputs, SPARE_HOUR } from "../profile/profile.ts";
import type { World } from "../world/world.ts";
import type { EventLog } from "../store/log.ts";
import type { SearchSource } from "../research/types.ts";
import { Researcher, type DocNote, type Extractor, type Rejection, type ResearchRequest } from "../research/research.ts";
import { discover, scanQueries, type Dropped } from "../discover/discover.ts";
import { adapt, ground, leverVariants, type Fit } from "../genome/ops.ts";
import { assess, econContext, value, TIME_MATTERS_HOURS } from "../verify/assess.ts";
import { money } from "../verify/audit.ts";
import type { Assessment, Verdict } from "../verify/types.ts";
import { quantityOrder, readingOf, simulate, type SimOptions, type SimResult } from "../econ/simulate.ts";
import { evaluate } from "../econ/expr.ts";
import { distQuantile, type Dist } from "../econ/dist.ts";
import { clearOf, evppiEstimate } from "../decision/voi.ts";
import { expectedShortfall } from "../decision/utility.ts";
import { mean, quantile } from "../core/util.ts";
import { Answers, answerKey } from "./answers.ts";
import { Results } from "./results.ts";
import type { Tested } from "../genome/tested.ts";
import { eventOf, type Footing, type Forecast, type Forecasts, type NewForecast } from "../learn/forecasts.ts";
import { applyLessons, type Learned, type Observation } from "../learn/experience.ts";
import { moved, readRange } from "../genome/pool.ts";

export type HuntOptions = {
  /** The moment of the hunt. Passed in, never read from a clock, so a hunt can be repeated exactly. */
  now: string;
  /** Point-in-time rule: nothing published later is read. */
  asOf?: string;
  sim?: Pick<SimOptions, "n" | "seed">;
  /** Most candidates carried into research and verification. */
  maxCandidates?: number;
  /** Look for developments in the world before proposing. */
  scan?: boolean;
  /** Documents read per question on the first pass and on the second, deeper pass. */
  depth?: { first?: number; second?: number };
  /** Most questions put to the person. */
  maxQuestions?: number;
  /** Questions the person chose not to answer. They are not asked again; the next most useful ones take their place. */
  declined?: string[];
};

export type HuntDeps = {
  profile: Profile;
  world: World;
  sources: SearchSource[];
  log?: EventLog | null;
  answers?: Answers;
  /** What the person's own tests came to. */
  results?: Results;
  forecasts?: Forecasts;
  /** The results on record that bear on usual ranges (src/learn/experience.ts). Left out, every usual range stands as written. */
  experience?: Observation[];
  extractor?: Extractor;
  onStep?: (step: Step) => void;
};

export type Step = { id: string; title: string; detail: string };

export type Assessed = Assessment & {
  /** The id the candidate had when it was proposed, before it was fitted to the person. */
  candidate: string;
  strategy: string;
  /** What set the proposal off, in words the person can check. */
  why: string;
  /**
   * A change to one of its own settings that made it clearly better, if one was found. `assumes` lists figures of the
   * person's own that the change turns on and that they chose not to give: it was made on what was assumed for them.
   */
  improved?: { setting: string; to: number; gain: number; assumes?: SettingAsk[] };
  /**
   * A change to a setting that looked clearly better and was not made, because whether it is better turns on a
   * figure the person knows and has not been asked for. The setting stays as it was and the figure is asked for
   * first (ADR 0015).
   */
  heldBack?: { setting: string; to: number; gain: number; asks: SettingAsk[] };
  /**
   * A setting that looked clearly better still and was not taken, because at that size the verdict would be a lower
   * one: what it would add over the figures shown, what it would need first, and what it puts in before the first
   * chance to stop beside what the advised setting does.
   */
  passedOver?: { setting: string; to: number; gain: number; needs: string[]; hours: [number, number] | null; stake: [number, number] | null };
  /** Inputs fixed from the person's own answers. */
  answered: string[];
  /** Inputs moved by results of the person's own tests. */
  tested: Tested[];
  /** Inputs whose usual range was moved by how earlier forecasts turned out. */
  learned: Learned[];
};

/** A figure of the person's own that the choice of a setting turns on: what was assumed for it, and what knowing it is worth to that choice. */
export type SettingAsk = { key: string; quantity: string; label: string; unit: string; about: number; worth: number };

export type Question = {
  id: string;
  target: { kind: "input"; key: string; quantity: string } | { kind: "profile"; tag: string; resource: ResourceKind };
  text: string;
  why: string;
  unit: string;
  /** What knowing the answer is expected to be worth, in money. Null when the answer is needed before any value exists. */
  worth: number | null;
  /** Titles of the opportunities the answer bears on. */
  bearsOn: string[];
};

export type Portfolio = {
  /** Value to this person of everything chosen, taken together, with risk allowed for. */
  certaintyEquivalent: number;
  meanNpv: number;
  pLoss: number;
  /** Mean of the worst tenth of joint outcomes, in money: the person's hours are not priced into it. */
  shortfall10: number;
  weeklyHours: number;
  peakCapital: number;
  /** Risks more than one chosen opportunity is exposed to: they can go wrong together. */
  shared: { tag: string; titles: string[] }[];
  /** Left out although worth doing alone, and why. */
  leftOut: { title: string; because: string }[];
};

export type HuntResult = {
  now: string;
  inputs: DecisionInputs;
  assessments: Assessed[];
  /** Proposed, but closed to this person; not researched. */
  notOpen: { title: string; strategy: string; fit: Fit }[];
  dropped: Dropped[];
  byStrategy: Record<string, number>;
  /** Candidate ids worth committing a first stage to, best first. */
  chosen: string[];
  /** Worth a small test before anything else. */
  tests: string[];
  /** Waiting on something in the world. */
  watch: string[];
  portfolio: Portfolio | null;
  /** True when nothing is worth doing or testing now. Not a failure. */
  nothing: boolean;
  questions: Question[];
  research: {
    queries: number; documents: number; findings: number; rejected: Rejection[]; notes: DocNote[]; signals: number;
    /** What stood in the way of looking things up: a source that failed, a search service that did not answer. */
    problems: { part: string; problem: string }[];
  };
  forecasts: Forecast[];
  steps: Step[];
};

const HOURS_PER_WEEK_MONTH = 4.33;
const RANK: Record<Verdict, number> = { "pursue-staged": 4, "test-first": 3, monitor: 2, "insufficient-evidence": 1, reject: 0 };

export function requestsFor(genome: Genome, only?: (name: string, q: Quantity) => boolean): ResearchRequest[] {
  const out: ResearchRequest[] = [];
  for (const [name, q] of Object.entries(genome.quantities)) {
    // A range for people who have what this person has is not what a page about the market at large reports.
    if (!q.claim || !q.question || q.formula !== undefined || q.basis === "user" || q.cohort !== undefined) continue;
    if (only && !only(name, q)) continue;
    out.push({ claim: q.claim, text: q.label, question: q.question });
  }
  if (!only) {
    for (const c of [...genome.enablers, ...genome.killConditions]) if (c.question) out.push({ claim: c.claim, text: c.text, question: c.question });
  }
  return out;
}

const unique = (requests: ResearchRequest[]): ResearchRequest[] => {
  const seen = new Set<string>();
  return requests.filter((r) => !seen.has(r.claim) && !!seen.add(r.claim));
};

/** Hours a week an opportunity takes on average while it runs. */
const weeklyHoursOf = (a: Assessment): number => (a.sim ? a.sim.summary.meanHours / a.genome.horizonMonths / HOURS_PER_WEEK_MONTH : 0);

function addInto(total: Float64Array, more: Float64Array): Float64Array {
  const out = new Float64Array(total.length);
  for (let i = 0; i < out.length; i++) out[i] = total[i] + more[i];
  return out;
}

/** Two candidates that are the same plan, or where one is a step of the other, are not done twice. */
function overlaps(a: Assessed, b: Assessed, parents: Map<string, string[]>): boolean {
  return a.candidate === b.candidate || (parents.get(a.candidate) ?? []).includes(b.candidate) || (parents.get(b.candidate) ?? []).includes(a.candidate);
}

/**
 * Choose what to do together. Candidates are taken in order of their value to the person and added while the
 * hours and the cash fit and the joint result, with risks shared between them counted once, is worth more.
 */
function choose(ready: Assessed[], inputs: DecisionInputs, parents: Map<string, string[]>): { chosen: Assessed[]; portfolio: Portfolio | null } {
  const order = [...ready].sort((a, b) => b.valuation!.certaintyEquivalent - a.valuation!.certaintyEquivalent);
  const chosen: Assessed[] = [], leftOut: Portfolio["leftOut"] = [];
  let joint: Float64Array | null = null, jointCash: Float64Array | null = null, hours = 0, cash = 0, best = 0;
  const capitalKnown = inputs.liquidCapital.status !== "unknown";
  for (const a of order) {
    const twin = chosen.find((c) => overlaps(a, c, parents));
    if (twin) { leftOut.push({ title: a.genome.title, because: `it covers the same ground as "${twin.genome.title}"` }); continue; }
    const h = weeklyHoursOf(a), c = a.sim!.summary.peakCapitalP90;
    if (chosen.length > 0 && hours + h > inputs.weeklyHours.value * 1.05) { leftOut.push({ title: a.genome.title, because: `together they would need about ${Math.round(hours + h)} hours a week` }); continue; }
    if (chosen.length > 0 && capitalKnown && cash + c > inputs.liquidCapital.value) { leftOut.push({ title: a.genome.title, because: "together they could tie up more cash than you have" }); continue; }
    const next: Float64Array = joint ? addInto(joint, a.sim!.npv) : a.sim!.npv;
    const nextCash: Float64Array = jointCash ? addInto(jointCash, a.sim!.cashNpv) : a.sim!.cashNpv;
    const worth = value({ npv: next, cashNpv: nextCash }, inputs).certaintyEquivalent;
    if (worth <= best) { leftOut.push({ title: a.genome.title, because: "adding it makes the whole worth less once shared risk is counted" }); continue; }
    chosen.push(a); joint = next; jointCash = nextCash; hours += h; cash += c; best = worth;
  }
  if (!joint || !jointCash) return { chosen, portfolio: null };
  let losses = 0;
  for (let i = 0; i < joint.length; i++) if (joint[i] < 0) losses++;
  const tags = new Map<string, string[]>();
  for (const a of chosen) for (const tag of new Set(a.genome.risks.flatMap((r) => r.tags))) tags.set(tag, [...(tags.get(tag) ?? []), a.genome.title]);
  return {
    chosen,
    portfolio: {
      certaintyEquivalent: best, meanNpv: mean(joint), pLoss: losses / joint.length, shortfall10: expectedShortfall(jointCash, 0.1),
      weeklyHours: hours, peakCapital: cash,
      shared: [...tags].filter(([, titles]) => titles.length > 1).map(([tag, titles]) => ({ tag, titles })),
      leftOut,
    },
  };
}

type Scenario = { weight: number; inputs: DecisionInputs };

/** Low, middle and high values of an uncertain fact about the person, weighted 0.3, 0.4, 0.3. */
function scenarios(inputs: DecisionInputs, key: "hourlyValue" | "weeklyHours"): Scenario[] {
  const k: Known = inputs[key];
  if (!k.range) return [];
  return [[0.1, 0.3], [0.5, 0.4], [0.9, 0.3]].map(([u, weight]) => ({ weight, inputs: { ...inputs, [key]: { ...k, value: distQuantile(k.range!, u) } } }));
}

/**
 * What it is worth to know a fact about the person before deciding, by the plainest route: for each plausible
 * value, which opportunities would be taken up and what they would be worth; against the best single choice
 * made without knowing. Zero when no plausible value changes the choice.
 */
function worthOfKnowing(valued: Assessed[], states: Scenario[], sim: SimOptions): number {
  if (states.length === 0 || valued.length === 0) return 0;
  const ce = states.map((s) => valued.map((a) => value(simulate(a.genome, econContext(s.inputs), sim), s.inputs).certaintyEquivalent));
  const hours = valued.map(weeklyHoursOf);
  // A plan is an ordered set; under a state it is carried out as far as the hours allow.
  const carriedOut = (plan: number[], s: number): number => {
    let used = 0, total = 0;
    for (const i of plan) {
      if (used > 0 && used + hours[i] > states[s].inputs.weeklyHours.value * 1.05) continue;
      used += hours[i]; total += ce[s][i];
    }
    return total;
  };
  const bestPlan = (s: number): number[] => valued.map((_, i) => i).filter((i) => ce[s][i] > 0).sort((a, b) => ce[s][b] - ce[s][a]);
  const plans = [...states.map((_, s) => bestPlan(s)), []];
  const informed = states.reduce((sum, st, s) => sum + st.weight * carriedOut(plans[s], s), 0);
  const uninformed = Math.max(...plans.map((plan) => states.reduce((sum, st, s) => sum + st.weight * carriedOut(plan, s), 0)));
  return Math.max(0, informed - uninformed);
}

/**
 * What an answer has to be worth before the person is asked for it: a few minutes of theirs, or a small part of the
 * best thing in hand, whichever is more.
 */
function askingBar(valued: Assessed[], inputs: DecisionInputs): number {
  const best = Math.max(0, ...valued.map((a) => a.valuation!.certaintyEquivalent));
  return Math.max(inputs.hourlyValue.value * 0.05, best * 0.03);
}

/** A figure the person could give and has not: theirs to know, not yet said, not yet measured by a test of their own. */
const askable = (q: Quantity): boolean => !!q.userKnows && q.formula === undefined && q.basis !== "user" && q.basis !== "tested" && !!q.dist && q.dist.kind !== "fixed";

/**
 * The figures of the person's own that the choice between a plan as it stands and the same plan with one setting
 * changed turns on. The two are simulated on the same draws, so for each such figure the worth of knowing it before
 * choosing can be read off: it is above nothing only where one setting is better at some values of the figure and
 * the other at others. A figure is named when that worth is above the bar for asking and clear of its own noise.
 */
function settingAsks(a: Assessed, changed: SimResult, bar: number): SettingAsk[] {
  const here = a.sim!;
  if (changed.n !== here.n) return [];
  const asks: SettingAsk[] = [];
  for (const [name, q] of Object.entries(a.genome.quantities)) {
    const draws = here.inputs[name];
    if (!askable(q) || !draws) continue;
    const known = evppiEstimate([here.npv, changed.npv], draws);
    if (!clearOf(known, bar)) continue;
    asks.push({ key: answerKey(a.genome, name), quantity: name, label: q.label, unit: q.unit ?? "", about: distQuantile(q.dist!, 0.5), worth: known.value });
  }
  return asks.sort((x, y) => y.worth - x.worth);
}

/** The questions worth putting to the person, the needed ones first. Exported so that a test can reach it. */
export function questionsFor(all: Assessed[], inputs: DecisionInputs, sim: SimOptions, limit: number): Question[] {
  const live = all.filter((a) => !a.findings.some((f) => f.severity === "block"));
  const valued = live.filter((a) => a.sim !== null);
  const needed: Question[] = [], optional: Question[] = [];

  // 1. Figures only the person has, without which an opportunity cannot be valued at all.
  const blocked = new Map<string, Question>();
  for (const a of live) {
    for (const name of a.open) {
      const q = a.genome.quantities[name];
      if (!q.userKnows) continue;
      const key = answerKey(a.genome, name);
      const prior = blocked.get(key);
      if (prior) { prior.bearsOn.push(a.genome.title); continue; }
      blocked.set(key, {
        id: `input:${key}`, target: { kind: "input", key, quantity: name }, text: `Can you tell me ${q.label}?`,
        why: `Only you know it, and without it "${a.genome.title}" cannot be valued.`, unit: q.unit ?? "", worth: null, bearsOn: [a.genome.title],
      });
    }
  }
  needed.push(...[...blocked.values()].sort((a, b) => b.bearsOn.length - a.bearsOn.length));

  // 1b. A figure of theirs that a change to a plan's setting waits on: the change is not made until they say.
  for (const a of valued) {
    if (!a.heldBack) continue;
    const h = a.heldBack;
    for (const x of h.asks) {
      const prior = needed.find((n) => n.id === `input:${x.key}`);
      if (prior) { if (!prior.bearsOn.includes(a.genome.title)) prior.bearsOn.push(a.genome.title); continue; }
      needed.push({
        id: `input:${x.key}`, target: { kind: "input", key: x.key, quantity: x.quantity }, text: `Can you tell me ${x.label}?`,
        why: `I assumed about ${round(x.about)}. At that figure, changing "${h.setting}" to ${round(h.to)} would make "${a.genome.title}" look better; at another it would cost you. I have left the setting as it is until you say.`,
        unit: x.unit, worth: x.worth, bearsOn: [a.genome.title],
      });
    }
  }

  // 2. Facts about the person that every valuation rests on and that are missing outright.
  const timeHeavy = valued.filter((a) => a.sim!.summary.meanHours >= TIME_MATTERS_HOURS);
  if (inputs.hourlyValue.status === "unknown" && timeHeavy.length > 0) {
    needed.push({
      id: `profile:${SPARE_HOUR}`, target: { kind: "profile", tag: SPARE_HOUR, resource: "time" }, text: "What is an hour of your spare time worth to you?",
      why: "Until I know, your time is counted as free, which flatters anything that takes many hours.", unit: `${inputs.currency} per hour`, worth: null, bearsOn: timeHeavy.map((a) => a.genome.title),
    });
  }
  // A "no" given at a price for the person's hours that they never stated, where it would be a "yes" at a lower
  // one: only they can say what a spare hour is worth to them.
  const hourTurns = valued.filter((a) => a.cause === "person-unknown" && a.turnsOnHour);
  if (hourTurns.length > 0) {
    needed.push({
      id: `profile:${SPARE_HOUR}`, target: { kind: "profile", tag: SPARE_HOUR, resource: "time" }, text: "What is an hour of your spare time worth to you?",
      why: `So far an hour of yours is priced at ${money(inputs.hourlyValue.value, inputs.currency)}, the rate you charge, which is what a client pays. An hour you would not have sold may be worth less to you. Whether ${hourTurns.length === 1 ? `"${hourTurns[0].genome.title}" is` : "some of these are"} worth doing turns on it.`, unit: `${inputs.currency} per hour`, worth: null, bearsOn: hourTurns.map((a) => a.genome.title),
    });
  }
  // A verdict that waits on a figure about the person is never left without its question.
  const held = (a: Assessed, audit: string): boolean => a.cause === "person-unknown" && a.findings.some((f) => f.audit === audit && f.severity === "warn");
  const cashHeavy = valued.filter((a) => a.sim!.summary.peakCapitalP90 > 0 && (a.valuation!.certaintyEquivalent > 0 || held(a, "liquidity")));
  if (inputs.liquidCapital.status === "unknown" && cashHeavy.length > 0) {
    needed.push({
      id: "profile:capital.liquid", target: { kind: "profile", tag: "capital.liquid", resource: "capital" }, text: "How much money could you put to work without it hurting?",
      why: "Some of these tie up cash before they pay back, and without this I cannot allow for the risk to you.", unit: inputs.currency, worth: null, bearsOn: cashHeavy.map((a) => a.genome.title),
    });
  }

  // A figure about the person that was assumed, where an opportunity that would otherwise go on does not fit the
  // assumed figure: the verdict on it waits for their answer.
  const waiting = (audit: string): string[] => valued.filter((a) => held(a, audit)).map((a) => a.genome.title);
  const tight = waiting("capacity"), deep = waiting("affordable-loss");
  if (tight.length > 0) {
    needed.push({
      id: "profile:time.weekly", target: { kind: "profile", tag: "time.weekly", resource: "time" }, text: "How many hours a week could you give this?",
      why: `${inputs.weeklyHours.why} Something here needs more than that.`, unit: "hours a week", worth: null, bearsOn: tight,
    });
  }
  if (deep.length > 0) {
    needed.push({
      id: "profile:risk.affordable-loss", target: { kind: "profile", tag: "risk.affordable-loss", resource: "risk" }, text: "How much could you lose on something like this without it hurting?",
      why: `${inputs.affordableLoss.why} A bad outcome here loses more than that.`, unit: inputs.currency, worth: null, bearsOn: deep,
    });
  }

  // What bears on most opportunities is asked first.
  needed.sort((a, b) => b.bearsOn.length - a.bearsOn.length);

  // 3. Things assumed or inferred, asked about only when the answer could change what is worth doing.
  const cheap: SimOptions = { n: Math.min(sim.n ?? 4000, 1000), seed: sim.seed };
  const bar = askingBar(valued, inputs);
  const profileQuestions: { key: "hourlyValue" | "weeklyHours"; tag: string; resource: ResourceKind; text: string; unit: string }[] = [
    { key: "hourlyValue", tag: SPARE_HOUR, resource: "time", text: "What is an hour of your spare time worth to you?", unit: `${inputs.currency} per hour` },
    { key: "weeklyHours", tag: "time.weekly", resource: "time", text: "How many hours a week could you give this?", unit: "hours a week" },
  ];
  for (const p of profileQuestions) {
    const known = inputs[p.key];
    if (known.status === "confirmed" || known.status === "unknown") continue;
    const worth = worthOfKnowing(valued, scenarios(inputs, p.key), cheap);
    if (worth > bar) {
      optional.push({
        id: `profile:${p.tag}`, target: { kind: "profile", tag: p.tag, resource: p.resource }, text: p.text,
        why: `${known.why} The plausible range is wide enough to change what is worth doing.`, unit: p.unit, worth, bearsOn: valued.map((a) => a.genome.title),
      });
    }
  }
  for (const a of valued) {
    const zero = new Float64Array(a.sim!.n);
    for (const [name, q] of Object.entries(a.genome.quantities)) {
      if (!askable(q)) continue;
      // The worth is an estimate from the simulation's own draws. A question is put only when it is above the bar
      // and cannot be put down to noise: a figure the payoff does not read scores above zero in about half of runs.
      const known = evppiEstimate([a.sim!.npv, zero], a.sim!.inputs[name]);
      if (!clearOf(known, bar)) continue;
      const worth = known.value;
      const key = answerKey(a.genome, name);
      if (needed.some((n) => n.id === `input:${key}`)) continue;
      const same = optional.find((o) => o.id === `input:${key}`);
      if (same) { same.worth = (same.worth ?? 0) + worth; same.bearsOn.push(a.genome.title); continue; }
      optional.push({
        id: `input:${key}`, target: { kind: "input", key, quantity: name }, text: `Can you tell me ${q.label}?`,
        why: `I assumed about ${round(distQuantile(q.dist!, 0.5))}, and the real figure could change whether "${a.genome.title}" is worth doing.`, unit: q.unit ?? "", worth, bearsOn: [a.genome.title],
      });
    }
  }
  optional.sort((a, b) => (b.worth ?? 0) - (a.worth ?? 0));
  const seen = new Set<string>();
  return [...needed, ...optional].filter((q) => !seen.has(q.id) && !!seen.add(q.id)).slice(0, limit);
}

const round = (x: number): string => (Math.abs(x) >= 100 ? Math.round(x).toLocaleString("en") : Number(x.toPrecision(2)).toString());

/**
 * What a forecast of one input rests on. There is a footing only where a usual range was in play and nothing of
 * the person's own had yet been put into the figure: that is the case an outcome can teach something about.
 */
function footingOf(start: Genome, a: Assessed, name: string, world: World, now: string): Footing | undefined {
  const usual = start.quantities[name], final = a.genome.quantities[name];
  if (!usual?.dist || usual.dist.kind === "fixed" || usual.basis !== "reference-class") return undefined;
  if (!final?.dist || final.dist.kind === "fixed" || final.tested || final.basis === "user") return undefined;
  const u = readRange(usual.dist), share = u.scale === "logit", f = readRange(final.dist, share);
  if (u.scale !== f.scale) return undefined;
  let usualWeight = 1;
  if (a.grounded.some((g) => g.quantity === name)) {
    // The sources were weighed in. Weigh them in again with the usual range a little higher, and see how far the
    // forecast follows.
    const step = 0.5 * u.sd;
    const written = usual.dist;
    const with_ = (shift: number): Dist | undefined => ground({ ...start, quantities: { [name]: { ...usual, dist: moved(written, shift) } } }, world, now).genome.quantities[name].dist;
    const base = with_(0), higher = with_(step);
    if (!base || !higher) return undefined;
    usualWeight = Math.min(Math.max((readRange(higher, share).centre - readRange(base, share).centre) / step, 0), 1);
  }
  return { scale: f.scale, centre: f.centre, sd: f.sd, usualSd: u.sd, usualWeight, moved: usual.learned?.shift ?? 0, ...(usual.cohort !== undefined ? { cohort: usual.cohort } : {}) };
}

/** Over how many goes a stage counts an input, as planned: a number, or a formula read at the middle of every input. Undefined where it does not count it. */
function goesOf(genome: Genome, stage: Stage, name: string): number | undefined {
  const reading = readingOf(stage, name);
  if (!reading || reading.kind !== "binomial") return undefined;
  let n = NaN;
  if (typeof reading.n === "number") n = reading.n;
  else {
    const at: Record<string, number> = {};
    for (const [q, x] of Object.entries(genome.quantities)) if (x.formula === undefined && x.dist) at[q] = distQuantile(x.dist, 0.5);
    // A formula that needs something of the person's (what an hour is worth) is left out: a count never does.
    for (const q of quantityOrder(genome)) { const f = genome.quantities[q].formula; if (f !== undefined) try { at[q] = evaluate(f, at); } catch { /* not needed for a count */ } }
    try { n = evaluate(reading.n, at); } catch { return undefined; }
  }
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : undefined;
}

function forecastsFor(a: Assessed, now: string, foot: (name: string) => Footing | undefined = () => undefined): NewForecast[] {
  if (!a.sim) return [];
  const out: NewForecast[] = [];
  const base = { genome: a.genome.id, template: a.genome.lineage.template?.split(":")[0], subject: a.genome.title, madeAt: now };
  const first = a.genome.stages[0];
  if (first && (first.passIf !== undefined || first.pSuccess !== undefined)) {
    const gate = first.from + first.months;
    let stopped = 0;
    for (let i = 0; i < a.sim.n; i++) if (a.sim.abandonedAt[i] === gate) stopped++;
    const due = new Date(Date.parse(now) + gate * 30.44 * 86400000).toISOString().slice(0, 10);
    out.push({ ...base, kind: "binary", question: `The first stage ("${first.name}") shows it is worth continuing`, p: 1 - stopped / a.sim.n, due });
    for (const name of first.resolves) {
      const x = a.sim.inputs[name], q = a.genome.quantities[name];
      if (!x || !q || q.dist?.kind === "fixed") continue;
      const rests = foot(name), goes = rests ? goesOf(a.genome, first, name) : undefined;
      const footing = rests && goes ? { ...rests, goes } : rests;
      out.push({ ...base, kind: "interval", question: `What ${q.label} turns out to be`, quantity: name, input: answerKey(a.genome, name), ...(footing ? { footing } : {}), lo: quantile(x, 0.1), hi: quantile(x, 0.9), level: 0.8, unit: q.unit, due });
    }
  }
  return out;
}

export async function hunt(deps: HuntDeps, options: HuntOptions): Promise<HuntResult> {
  const { profile, world, now } = { ...deps, now: options.now };
  const sim: SimOptions = { n: options.sim?.n ?? 4000, seed: options.sim?.seed ?? 1 };
  const answers = deps.answers ?? new Answers(null);
  const results = deps.results ?? new Results(null);
  const steps: Step[] = [];
  const step = (id: string, title: string, detail: string): void => {
    const s = { id, title, detail };
    steps.push(s);
    deps.log?.append("hunt.step", s, "system");
    deps.onStep?.(s);
  };
  const plural = (n: number, one: string, many = one + "s"): string => `${n} ${n === 1 ? one : many}`;

  // 1. The person.
  const inputs = decisionInputs(profile);
  const assumed = (["liquidCapital", "weeklyHours", "hourlyValue"] as const).filter((k) => inputs[k].status !== "confirmed");
  step("person", "Read what you told me", `${plural(profile.resources.length, "thing")} to work with${assumed.length ? `; not yet known for sure: ${assumed.map((k) => ({ liquidCapital: "your capital", weeklyHours: "your hours", hourlyValue: "the value of your time" })[k]).join(", ")}` : ""}.`);

  // 2. The world.
  const researcher = new Researcher(world, deps.sources, { currency: inputs.currency, now, asOf: options.asOf, extractor: deps.extractor });
  const research: HuntResult["research"] = { queries: 0, documents: 0, findings: 0, rejected: [], notes: [], signals: 0, problems: [] };
  const tally = (r: Awaited<ReturnType<Researcher["ask"]>>): number => {
    research.queries += r.queries; research.documents += r.documents; research.findings += r.findings.length;
    research.rejected.push(...r.rejected); research.notes.push(...r.notes); research.signals += r.signals.length;
    return r.findings.length;
  };
  if (options.scan !== false && deps.sources.length > 0) {
    const region = inputs.region.value === "unknown" ? undefined : inputs.region.value;
    const scan = await researcher.scan(scanQueries(profile, region));
    tally(scan);
    step("scan", "Looked for developments that touch what you have", `${plural(scan.documents, "document")} read, ${plural(scan.signals.length, "development")} noted.`);
  }

  // 3. Proposals.
  const discovery = discover({ profile, world, now, currency: inputs.currency });
  const kept = discovery.candidates.slice(0, options.maxCandidates ?? 12);
  step("discover", "Proposed candidates", `${plural(discovery.candidates.length, "candidate")} from ${Object.entries(discovery.byStrategy).filter(([, n]) => n > 0).map(([s, n]) => `${s} (${n})`).join(", ") || "no strategy"}; ${plural(discovery.dropped.length, "proposal")} set aside.`);

  // 4. Fit to the person. What is closed to them is not researched.
  const parents = new Map(kept.map((c) => [c.genome.id, c.genome.lineage.parents]));
  type Live = { candidate: string; strategy: string; why: string; genome: Genome; fit: Fit; answered: string[]; learned: Learned[] };
  const live: Live[] = [], notOpen: HuntResult["notOpen"] = [];
  for (const c of kept) {
    const fitted = adapt(c.genome, profile);
    if (!fitted.fit.feasible) { notOpen.push({ title: c.genome.title, strategy: c.strategy, fit: fitted.fit }); continue; }
    const told = answers.apply(fitted.genome);
    // What earlier results taught comes after what the person said and before what the sources say: a figure the
    // person gave is theirs, and a moved usual range is weighed against the sources like any other.
    const taught = applyLessons(told.genome, deps.experience ?? [], (name) => answerKey(told.genome, name));
    live.push({ candidate: c.genome.id, strategy: c.strategy, why: c.why, genome: taught.genome, fit: fitted.fit, answered: told.applied, learned: taught.learned });
  }
  step("fit", "Checked each against what you have", `${plural(live.length, "candidate")} open to you${notOpen.length ? `, ${notOpen.length} not` : ""}.`);

  // 5. Evidence, first pass: every figure a candidate needs from the world, and every condition it depends on.
  if (deps.sources.length > 0 && live.length > 0) {
    const first = unique(live.flatMap((l) => requestsFor(l.genome)));
    const found = tally(await researcher.ask(first, options.depth?.first ?? 3));
    step("evidence", "Gathered evidence", `${plural(first.length, "question")} asked of the sources, ${plural(found, "checked finding")}.`);
  }

  // 6. Trial.
  const judge = (l: Live): Assessed => {
    const g = ground(l.genome, world, now);
    // The person's own results come last: they update what is typical and what the sources say, never the reverse.
    const t = results.apply(g.genome);
    return { ...assess({ genome: t.genome, fit: l.fit, grounded: g.grounded, setAside: g.setAside, world, inputs, now, sim }), candidate: l.candidate, strategy: l.strategy, why: l.why, answered: l.answered, tested: t.tested, learned: l.learned };
  };
  let assessed = live.map(judge);

  // 7. Evidence, second pass: only where more would change something. Figures still missing, figures the
  // evidence bar found too thin, and the few inputs the result swings on most.
  if (deps.sources.length > 0) {
    const deeper: ResearchRequest[] = [];
    for (const a of assessed) {
      if (a.findings.some((f) => f.severity === "block")) continue;
      // A figure only a seller gave is the first place to look harder: one independent page settles it.
      const thin = new Set([...a.open, ...a.bar.gapQuantities, ...a.setAside.map((s) => s.quantity)]);
      for (const s of a.swings.slice(0, 3)) {
        const g = a.grounded.find((x) => x.quantity === s.quantity);
        if (!g || g.origins < 2) thin.add(s.quantity);
      }
      deeper.push(...requestsFor(a.genome, (name) => thin.has(name)));
      // What decides whether it still exists is looked for again where nothing settled it.
      for (const [audit, conditions] of [["enabler", a.genome.enablers], ["kill-condition", a.genome.killConditions]] as const) {
        if (a.findings.some((f) => f.audit === audit)) deeper.push(...conditions.filter((c) => c.question).map((c) => ({ claim: c.claim, text: c.text, question: c.question! })));
      }
    }
    const again = unique(deeper);
    if (again.length > 0) {
      const found = tally(await researcher.ask(again, options.depth?.second ?? 8));
      if (found > 0) assessed = live.map(judge);
      step("deeper", "Looked harder where it mattered", `${plural(again.length, "question")} taken further, ${plural(found, "more finding")}.`);
    }
  }
  const count = (v: Verdict): number => assessed.filter((a) => a.verdict === v).length;
  step("trial", "Put each on trial", `worth a first stage: ${count("pursue-staged")}; test first: ${count("test-first")}; watch: ${count("monitor")}; not enough evidence: ${count("insufficient-evidence")}; rejected: ${count("reject")}.`);

  // 8. Improvement: a setting of the opportunity's own (a price, a volume) that makes it clearly better.
  // A change that is better at a figure assumed for the person, and worse at another figure they might give, is
  // not made on the assumption: it is held, and the figure is asked for first. Someone who has said they would
  // rather not give it is not kept waiting; the change is then made, and the report says what it rests on.
  const declined = new Set(options.declined ?? []);
  const askBar = askingBar(assessed.filter((a) => a.sim !== null && !a.findings.some((f) => f.severity === "block")), inputs);
  let improvedCount = 0, heldCount = 0;
  assessed = assessed.map((a) => {
    if (!a.sim || RANK[a.verdict] < RANK["test-first"] || !(a.genome.levers?.length)) return a;
    const ctx = econContext(inputs);
    const current = a.valuation!.certaintyEquivalent;
    const clear = current + Math.max(2 * a.sim.summary.stderr, Math.abs(current) * 0.02);
    // Every setting clearly better than the present one, best first. The best whose verdict is no lower is taken.
    // One whose verdict would be lower is not taken, and is not dropped in silence either: the best of those is
    // named with what it would need, so the person knows a larger plan was looked at and why it is not the advice.
    const ranked = leverVariants(a.genome)
      .map((g) => { const s = simulate(g, ctx, sim); return { g, s, ce: value(s, inputs).certaintyEquivalent }; })
      .filter((v) => v.ce > clear).sort((x, y) => y.ce - x.ce);
    let over: { setting: string; to: number; ce: number; needs: string[]; hours: number | null; stake: number | null } | null = null;
    const pair = (x: number | null, y: number | null | undefined): [number, number] | null => (x !== null && y !== null && y !== undefined ? [x, y] : null);
    const passed = (shown: Assessment): Pick<Assessed, "passedOver"> => (over && over.ce > shown.valuation!.certaintyEquivalent
      ? { passedOver: { setting: over.setting, to: over.to, gain: over.ce - shown.valuation!.certaintyEquivalent, needs: over.needs, hours: pair(over.hours, shown.bar?.hours), stake: pair(over.stake, shown.bar?.stake) } }
      : {});
    for (const v of ranked) {
      const better = assess({ genome: v.g, fit: a.fit, grounded: a.grounded, setAside: a.setAside, world, inputs, now, sim });
      const lever = a.genome.levers!.find((l) => v.g.quantities[l.quantity].dist?.kind === "fixed" && JSON.stringify(v.g.quantities[l.quantity].dist) !== JSON.stringify(a.genome.quantities[l.quantity].dist))!;
      const to = (v.g.quantities[lever.quantity].dist as { value: number }).value;
      if (RANK[better.verdict] < RANK[a.verdict]) {
        over ??= { setting: lever.label, to, ce: better.valuation?.certaintyEquivalent ?? v.ce, needs: better.bar && !better.bar.met ? better.bar.gaps : better.reasons.slice(0, 1), hours: better.bar?.hours ?? null, stake: better.bar?.stake ?? null };
        continue;
      }
      const gain = better.valuation!.certaintyEquivalent - current;
      const asks = settingAsks(a, v.s, askBar), waiting = asks.filter((x) => !declined.has(`input:${x.key}`));
      if (waiting.length > 0) {
        heldCount++;
        return { ...a, heldBack: { setting: lever.label, to, gain, asks: waiting }, ...passed(a) };
      }
      improvedCount++;
      return { ...better, genome: { ...v.g, title: a.genome.title }, candidate: a.candidate, strategy: a.strategy, why: a.why, answered: a.answered, tested: a.tested, learned: a.learned, improved: { setting: lever.label, to, gain, ...(asks.length ? { assumes: asks } : {}) }, ...passed(better) };
    }
    return over ? { ...a, ...passed(a) } : a;
  });
  if (improvedCount + heldCount > 0) {
    step("improve", "Tried each survivor's own settings", [
      improvedCount ? `${plural(improvedCount, "candidate")} improved by changing one setting.` : "",
      heldCount ? `${plural(heldCount, "change")} held until you give a figure of your own that ${heldCount === 1 ? "it turns" : "they turn"} on.` : "",
    ].filter(Boolean).join(" "));
  }

  // 9. What fits together.
  const ready = assessed.filter((a) => a.verdict === "pursue-staged" && a.valuation!.certaintyEquivalent > 0);
  const { chosen, portfolio } = choose(ready, inputs, parents);
  const tests = assessed.filter((a) => a.verdict === "test-first" && !chosen.some((c) => overlaps(a, c, parents))).sort((a, b) => (b.test?.net ?? 0) - (a.test?.net ?? 0));
  const watch = assessed.filter((a) => a.verdict === "monitor");
  const nothing = chosen.length === 0 && tests.length === 0;
  // A test named only to get a first figure has no worth worked out for it, and is not called worth running.
  const valuedTests = tests.filter((a) => !a.test?.unvalued).length;
  step("choose", "Chose what fits together", nothing
    ? "Nothing investigated is worth committing to or testing now."
    : `${plural(chosen.length, "opportunity", "opportunities")} worth a first stage${valuedTests ? `, ${plural(valuedTests, "small test")} worth running` : ""}${tests.length - valuedTests ? `, ${plural(tests.length - valuedTests, "missing figure")} with a cheap way to find out` : ""}.`);

  // 10. What to ask, if anything.
  const questions = questionsFor(assessed, inputs, sim, (options.maxQuestions ?? 2) + declined.size).filter((q) => !declined.has(q.id)).slice(0, options.maxQuestions ?? 2);
  if (questions.length > 0) step("ask", "Worked out what is worth asking you", `${plural(questions.length, "question")}; everything else would not change the answer enough to be worth your time.`);

  // 11. Predictions, written down before anything happens.
  const forecasts: Forecast[] = [];
  for (const a of [...chosen, ...tests]) {
    const start = live.find((l) => l.candidate === a.candidate)?.genome;
    for (const f of forecastsFor(a, now, (name) => (start ? footingOf(start, a, name, world, now) : undefined))) forecasts.push(deps.forecasts ? deps.forecasts.register(f) : { ...f, id: `f_${forecasts.length}`, event: eventOf(f) });
  }
  if (forecasts.length > 0) step("forecast", "Wrote down what I expect, to be checked later", `${plural(forecasts.length, "forecast")} recorded.`);

  const order = new Map<string, number>([...chosen, ...tests, ...watch].map((a, i) => [a.candidate, i]));
  assessed.sort((a, b) => (order.get(a.candidate) ?? 99) - (order.get(b.candidate) ?? 99) || RANK[b.verdict] - RANK[a.verdict]);
  research.problems = researcher.problems();
  if (research.problems.length) step("sources", "Could not look everywhere", research.problems.map((p) => `${p.part}: ${p.problem}`).join("; "));
  return {
    now, inputs, assessments: assessed, notOpen, dropped: discovery.dropped, byStrategy: discovery.byStrategy,
    chosen: chosen.map((a) => a.candidate), tests: tests.map((a) => a.candidate), watch: watch.map((a) => a.candidate),
    portfolio, nothing, questions, research, forecasts, steps,
  };
}

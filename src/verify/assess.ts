// Putting an opportunity on trial: simulate, value it for this person, attack it, price the tests that could
// settle it, and reach a verdict. "Not worth it" and "not enough evidence" are ordinary outcomes.

import type { Genome } from "../genome/types.ts";
import { openQuantities, type Fit, type Grounding, type SetAside } from "../genome/ops.ts";
import { simulate, type EconContext, type SimOptions, type SimResult, type SimSummary } from "../econ/simulate.ts";
import { tornado, type Swing } from "../econ/sensitivity.ts";
import { distQuantile, type Dist } from "../econ/dist.ts";
import { certaintyEquivalent, expectedShortfall } from "../decision/utility.ts";
import { evsiEstimate } from "../decision/voi.ts";
import { mean } from "../core/util.ts";
import type { World } from "../world/world.ts";
import type { DecisionInputs } from "../profile/types.ts";
import { audit, evidenceBar, money, WARNING, type AuditInput } from "./audit.ts";
import type { Assessment, AuditFinding, Cause, ExperimentValue, Untested, Valuation, Verdict } from "./types.ts";

export function econContext(inputs: DecisionInputs): EconContext {
  return {
    hourlyValue: inputs.hourlyValue.value, discountRate: inputs.discountRate.value, taxRate: inputs.taxRate.value,
    weeklyHours: inputs.weeklyHours.value, liquidCapital: inputs.liquidCapital.value,
  };
}

/**
 * What an uncertain result is worth to this person. Each outcome is split into a part that is weighed against
 * their capital and a part that is only charged for:
 *   - where the takings more than cover the hours, the gain after the hours is weighed;
 *   - where money is lost, the money lost is weighed, and the hours are charged beside it at their price;
 *   - where money comes in but not enough to pay for the hours, nothing is weighed and the shortfall is charged.
 * So an hour spent is never money lost and no number of hours is ruin; a thing that covers its hours in every
 * outcome is never worth less than nothing; and a better outcome never lowers the worth. (Taking the allowance for
 * risk on the takings before the hours, and the hours off at their average, breaks the second of these when
 * takings and hours rise together: docs/EXPERIMENTS.md, E11.) Without known wealth there is no basis for a risk
 * allowance.
 */
export function value(sim: { npv: Float64Array; cashNpv: Float64Array }, inputs: DecisionInputs): Valuation {
  const shortfall10 = expectedShortfall(sim.cashNpv, 0.1);
  const timeCost = mean(sim.cashNpv) - mean(sim.npv);
  if (inputs.liquidCapital.status === "unknown" || !(inputs.liquidCapital.value > 0)) {
    return { certaintyEquivalent: mean(sim.npv), riskNeutral: true, pRuin: 0, shortfall10, timeCost };
  }
  const n = sim.npv.length, weighed = new Float64Array(n);
  let charged = 0;
  for (let i = 0; i < n; i++) {
    weighed[i] = Math.max(sim.npv[i], Math.min(sim.cashNpv[i], 0));
    charged += sim.npv[i] - weighed[i];
  }
  const { ce, pRuin } = certaintyEquivalent(inputs.liquidCapital.value, weighed, inputs.riskAversion.value);
  return { certaintyEquivalent: ce + (n ? charged / n : 0), riskNeutral: false, pRuin, shortfall10, timeCost };
}

/**
 * The pessimist's version: every input that matters and that nobody has measured is set to the unfavourable
 * end of its range (its 20th or 80th percentile, whichever hurts). A figure that rests on one report counts as
 * unmeasured here: its range is centred wherever that one report put it, and nothing independent says the
 * report is not hopeful. So does a figure whose reports contradict each other: they do not confirm each other,
 * and its range is centred between them (docs/adr/0017-one-report.md). Figures that independent sources agree
 * on, the person's own and tested ones keep their evidence.
 */
export function stressOverrides(genome: Genome, swings: Swing[], grounded: Grounding[] = []): Record<string, Dist | number> {
  const overrides: Record<string, number> = {};
  const unsettled = new Set(grounded.filter((g) => g.origins < 2 || g.contradicted).map((g) => g.quantity));
  for (const s of swings) {
    const q = genome.quantities[s.quantity];
    if (!q?.dist || q.dist.kind === "fixed") continue;
    if (q.basis === "user" || q.basis === "tested") continue;
    if (q.basis === "evidence" && !unsettled.has(s.quantity)) continue;
    if (Math.abs(s.rank) < 0.05) continue;
    overrides[s.quantity] = distQuantile(q.dist, s.rank > 0 ? 0.2 : 0.8);
  }
  return overrides;
}

function experimentValues(genome: Genome, sim: SimResult, ctx: EconContext, seed: number): ExperimentValue[] {
  const zero = new Float64Array(sim.n);
  const out: ExperimentValue[] = [];
  for (const e of genome.experiments) {
    const x = sim.inputs[e.measures];
    if (!x) continue;
    const spec = e.kind === "binomial" ? { kind: "binomial" as const, n: e.n ?? 30 } : { kind: "noisy" as const, relSd: e.relSd ?? 0.2 };
    const { value: worth, se } = evsiEstimate([sim.npv, zero], x, spec, seed, `evsi:${e.id}`);
    const cost = e.cost + e.hours * ctx.hourlyValue;
    const repeat = genome.quantities[e.measures]?.tested !== undefined;
    out.push({ id: e.id, name: e.name, measures: e.measures, value: worth, se, cost, net: worth - cost, days: e.days, ...(repeat ? { repeat } : {}) });
  }
  return out.sort((a, b) => b.net - a.net);
}

/**
 * What is put in before the first chance to stop: of the first stage alone when that stage can be undone, of the
 * whole plan otherwise. Money and hours are kept apart: the money is what is lost in the worst tenth of results,
 * the hours are what the person puts in on average. Hours are not turned into money here.
 */
export function stake(genome: Genome, ctx: EconContext, sim: SimResult, options?: SimOptions): { cash: number; hours: number } {
  const first = genome.stages[0];
  const upTo = first?.reversible && first.from + first.months < genome.horizonMonths
    ? simulate({ ...genome, horizonMonths: Math.max(1, first.from + first.months), stages: [] }, ctx, options)
    : sim;
  return { cash: Math.max(0, -expectedShortfall(upTo.cashNpv, 0.1)), hours: upTo.summary.meanHours };
}

/** The least an hour of the person's time could be worth to them, where what it is worth was not said. */
function leastHour(inputs: DecisionInputs): number | null {
  const h = inputs.hourlyValue;
  if (h.status !== "inferred" || !h.range) return null;
  const least = Math.max(0, "min" in h.range && h.range.min !== undefined ? h.range.min : distQuantile(h.range, 0.05));
  return least < h.value ? least : null;
}

/**
 * A "no" that rests on a price for the person's hours that they never gave. Where the opportunity does not pay at
 * that price and would at the least an hour could be worth to them, and the chance of that is worth more than is
 * too small to tell from nothing: the worth of an hour under which it pays. Null where the answer does not turn on it.
 */
function hourTurn(genome: Genome, inputs: DecisionInputs, ctx: EconContext, sim: SimResult, valuation: Valuation, options?: SimOptions): { under: number } | null {
  const least = leastHour(inputs);
  if (least === null || valuation.certaintyEquivalent > 0 || sim.summary.meanHours < TIME_MATTERS_HOURS) return null;
  const cheap = simulate(genome, { ...ctx, hourlyValue: least }, options);
  const atLeast = value(cheap, inputs);
  if (!(atLeast.certaintyEquivalent > materiality(inputs))) return null;
  // The worth falls as the price of an hour rises. Where it reaches nothing is found by halving the interval six
  // times (to a sixty-fourth of the range), and the lower end is the one named: a price at which it does pay.
  const top = inputs.hourlyValue.value;
  let under = least, over = top;
  for (let i = 0; i < 6; i++) {
    const mid = (under + over) / 2;
    if (value(simulate(genome, { ...ctx, hourlyValue: mid }, options), inputs).certaintyEquivalent > 0) under = mid; else over = mid;
  }
  // The verdict waits on the person only where their answer could be worth the waiting: the chance, on the range an
  // hour could be worth, that it is worth less than that, times about half of what the opportunity is worth with
  // hours at their least (the worth falls away to nothing as the price of an hour rises to the break-even).
  const chance = (under - least) / (top - least);
  if (!(chance * atLeast.certaintyEquivalent / 2 > materiality(inputs))) return null;
  return { under };
}

export type AssessInput = {
  genome: Genome;
  fit: Fit;
  grounded: Grounding[];
  /** Figures grounding found that only sellers vouch for, and kept out of the estimate. */
  setAside?: SetAside[];
  world: World;
  inputs: DecisionInputs;
  now: string;
  sim?: SimOptions;
};

/**
 * The opportunity as its sellers put it: their figures in place, everything else as it stands. Null when nothing
 * was set aside or something is still missing even so.
 */
function sellerCase(genome: Genome, setAside: SetAside[], ctx: EconContext, options?: SimOptions): SimSummary | null {
  if (setAside.length === 0) return null;
  const quantities = { ...genome.quantities };
  for (const s of setAside) quantities[s.quantity] = { ...quantities[s.quantity], dist: s.dist, basis: "evidence" };
  const asSold: Genome = { ...genome, quantities };
  return openQuantities(asSold).length === 0 ? simulate(asSold, ctx, options).summary : null;
}

const sig2 = (x: number): number => Number(x.toPrecision(2));

/** The planned tests that would give a first figure for an input nothing is believed about, cheapest first. */
function firstFigureTests(genome: Genome, open: string[], ctx: EconContext): ExperimentValue[] {
  return genome.experiments
    .filter((e) => open.includes(e.measures) && e.kind === "noisy")
    .map((e) => { const cost = e.cost + e.hours * ctx.hourlyValue; return { id: e.id, name: e.name, measures: e.measures, value: 0, cost, net: -cost, days: e.days, unvalued: true }; })
    .sort((a, b) => a.cost - b.cost || a.days - b.days);
}

/**
 * The value of one missing amount of money at which the opportunity is expected to do exactly as well as doing
 * nothing, everything else as it stands: found by search over simulations that share their draws. Null when the
 * input is not an amount of money, when another input is missing too, or when no such value lies between a
 * millionth and a million million (the result does not rise with it, or it pays at any value).
 */
export function breakEven(genome: Genome, name: string, ctx: EconContext, options: SimOptions = {}): number | null {
  const q = genome.quantities[name];
  if (!q || q.formula !== undefined || !q.question?.unit.startsWith("money")) return null;
  const withValue = (x: number): Genome => ({ ...genome, quantities: { ...genome.quantities, [name]: { ...q, dist: { kind: "fixed", value: x }, basis: "assumption" } } });
  if (openQuantities(withValue(1)).length > 0) return null;
  const n = Math.min(options.n ?? 4000, 500);
  const at = (x: number): number => simulate(withValue(x), ctx, { ...options, n }).summary.meanNpv;
  let lo = 1, hi = 1;
  if (at(1) > 0) { for (let i = 0; i < 20 && at(lo) > 0; i++) { hi = lo; lo /= 2; } if (at(lo) > 0) return null; }
  else { for (let i = 0; i < 40 && at(hi) <= 0; i++) { lo = hi; hi *= 2; } if (at(hi) <= 0) return null; }
  for (let i = 0; i < 10; i++) { const mid = Math.sqrt(lo * hi); if (at(mid) > 0) hi = mid; else lo = mid; }
  return Math.sqrt(lo * hi);
}

export function assess(a: AssessInput): Assessment {
  const { genome, fit, grounded, world, inputs, now } = a;
  const ctx = econContext(inputs);
  const open = openQuantities(genome);
  let sim: SimResult | null = null, swings: Swing[] = [], valuation: Valuation | null = null, stress: SimSummary | null = null;
  let stressedDespiteEvidence: NonNullable<Assessment["stressedDespiteEvidence"]> = [];
  let experiments: ExperimentValue[] = [];
  if (open.length === 0) {
    sim = simulate(genome, ctx, a.sim);
    swings = tornado(sim);
    valuation = value(sim, inputs);
    const overrides = stressOverrides(genome, swings, grounded);
    stressedDespiteEvidence = Object.keys(overrides).filter((name) => genome.quantities[name]?.basis === "evidence")
      .map((quantity) => ({ quantity, why: grounded.find((x) => x.quantity === quantity)?.contradicted ? "contradicted" as const : "one-report" as const }));
    stress = Object.keys(overrides).length > 0 ? simulate(genome, ctx, { ...a.sim, overrides: { ...a.sim?.overrides, ...overrides } }).summary : sim.summary;
    experiments = experimentValues(genome, sim, ctx, a.sim?.seed ?? 1);
  }
  // A figure the person has since given or measured themselves needs no seller's figure beside it.
  const setAside = (a.setAside ?? []).filter((s) => { const q = genome.quantities[s.quantity]; return q !== undefined && q.basis !== "user" && q.basis !== "tested"; });
  const asSold = sellerCase(genome, setAside, ctx, a.sim);
  if (open.length > 0) experiments = firstFigureTests(genome, open, ctx);
  // With one figure missing that nobody sells either, the value it would have to beat can still be worked out.
  const needs = open.length === 1 && setAside.length === 0 ? breakEven(genome, open[0], ctx, a.sim) : null;
  const even = needs === null ? null : { quantity: open[0], value: needs };
  const auditInput: AuditInput = { genome, fit, grounded, setAside, open, sim, swings, world, inputs, now };
  const findings = audit(auditInput);
  const bar = evidenceBar(auditInput, sim ? stake(genome, ctx, sim, a.sim) : null);
  const turnsOnHour = sim && valuation ? hourTurn(genome, inputs, ctx, sim, valuation, a.sim) : null;
  const deciding: DecideInput = { genome, open, sim, valuation, stress, bar, findings, experiments, setAside, sellerCase: asSold, breakEven: even, now, material: materiality(inputs), personGaps: personGaps(genome, inputs, sim, turnsOnHour), turnsOnHour };
  const { verdict, cause, reasons, test } = decide(deciding);
  return { genome, fit, grounded, setAside, sellerCase: asSold, breakEven: even, open, sim, swings, valuation, stress, stressedDespiteEvidence, turnsOnHour, bar, findings, experiments, test: test ?? null, verdict, cause, reasons, untested: verdict === "test-first" ? withoutTest(deciding) : null };
}

/**
 * The answer for a person who will not run the test: the same rules, in the same order, with no test on offer.
 * "Test first" alone leaves such a person with nothing, even where the system's own figures say the opportunity
 * clears as it stands and the test would only add to it (docs/adr/0016-the-answer-without-the-test.md).
 */
export function withoutTest(d: DecideInput): Untested {
  const { verdict, cause } = decide({ ...d, experiments: [] });
  const stage = d.genome.stages[0], lead = "If you would rather not run the test,";
  const advice =
    cause === "clears" ? `It clears as it stands. ${lead} start with the first stage only${stage ? `: ${stage.name}` : ""}.`
    : cause === "doubted-reversible" ? `${lead} go as far as the first stage ("${stage!.name}"), which can be undone, and no further: the checks left a doubt that the figures cannot settle.`
    : cause === "stressed-reversible" ? `${lead} go as far as the first stage ("${stage!.name}"), which can be undone, and no further: it turns negative if the unmeasured inputs come out badly.`
    : cause === "stressed-irreversible" ? `${lead} leave this one: it turns negative if the unmeasured inputs come out badly, and its first step cannot be undone.`
    : cause === "not-worth-the-risk" ? `${lead} leave this one: the average is positive, but not by enough to be worth the risk to your money.`
    : cause === "too-small" ? `${lead} leave this one: as it stands it comes out ahead by too little to be worth your attention.`
    : verdict === "reject" ? `${lead} leave this one: as it stands it is not expected to beat doing nothing.`
    : cause === "sales-only" || cause === "open-input" ? `${lead} there is nothing to decide on: with no figure to start from, no estimate can be made. Commit nothing to it.`
    : cause === "bar:no-test" ? `${lead} commit nothing yet: the evidence is not enough for what is at stake.`
    : cause === "doubted" ? `${lead} commit nothing yet: its first step cannot be undone, and the checks left a doubt that the figures cannot settle.`
    : `${lead} commit nothing yet.`;
  return { verdict, cause, advice };
}

type DecideInput = Pick<Assessment, "genome" | "open" | "sim" | "valuation" | "stress" | "bar" | "findings" | "experiments"> & Partial<Pick<Assessment, "setAside" | "sellerCase" | "breakEven" | "turnsOnHour">> & {
  now: string;
  material?: number;
  /** Things about the person that are not known and that this opportunity's value turns on. */
  personGaps?: string[];
};

/** An opportunity that takes real time or cash is judged on the person's time and cash. Below this, time is noise. */
export const TIME_MATTERS_HOURS = 20;

/**
 * What is not known about the person and decides this opportunity. Time is counted as free when its value is
 * unknown, and risk is not allowed for when capital is unknown, so a result that leans on either is not a result.
 */
export function personGaps(genome: Genome, inputs: DecisionInputs, sim: SimResult | null, turnsOnHour: { under: number } | null = null): string[] {
  if (!sim) return [];
  const s = sim.summary, gaps: string[] = [];
  if (turnsOnHour) {
    const cur = genome.currency, under = Number(turnsOnHour.under.toPrecision(2));
    gaps.push(`It takes about ${Number(s.meanHours.toPrecision(2))} hours of your time over ${genome.horizonMonths} months. With an hour charged at ${money(inputs.hourlyValue.value, cur)} it does not pay; it does if a spare hour is worth less than about ${money(under, cur)} to you. ${inputs.hourlyValue.why}`);
  }
  if (inputs.hourlyValue.status === "unknown" && s.meanHours >= TIME_MATTERS_HOURS) {
    const perHour = s.meanNpv / (s.meanHours * (1 - inputs.taxRate.value));
    const limit = perHour > 0 ? ` It beats doing nothing only if that is under about ${money(Number(perHour.toPrecision(2)), genome.currency)}.` : "";
    gaps.push(`It takes about ${Number(s.meanHours.toPrecision(2))} hours of your time over ${genome.horizonMonths} months, and I do not know what an hour of your time is worth.${limit} The figures count your time as free.`);
  }
  // Capital nobody stated is the audit's warning ("liquidity"), which the verdict reads with the other things only
  // the person can say.
  return gaps;
}

/**
 * A gain smaller than this is not told apart from nothing by a model of this kind, and is not worth a person's
 * attention: five hours of their time, or a hundredth of the money they could put to work, whichever is more.
 */
export function materiality(inputs: DecisionInputs): number {
  const time = inputs.hourlyValue.status === "unknown" ? 0 : 5 * inputs.hourlyValue.value;
  const capital = inputs.liquidCapital.status === "unknown" ? 0 : 0.01 * inputs.liquidCapital.value;
  return Math.max(time, capital);
}

/** The verdict and the reasons for it, in the order a person would want them. */
export function decide(d: DecideInput): { verdict: Verdict; cause: Cause; reasons: string[]; test?: ExperimentValue } {
  const blocks = d.findings.filter((f) => f.severity === "block");
  if (blocks.length > 0) return { verdict: "reject", cause: "blocked", reasons: blocks.map((b) => b.text) };
  // A warning is something the numbers cannot allow for. Each is read below, by what it is about.
  const warned = (effect: "ask" | "watch" | "doubt"): AuditFinding[] => d.findings.filter((f) => f.severity === "warn" && WARNING[f.audit] === effect);

  if (d.open.length > 0) {
    const label = (n: string): string => `"${d.genome.quantities[n].label}"`, cur = d.genome.currency;
    const aside = new Set((d.setAside ?? []).map((s) => s.quantity));
    const sold = d.open.filter((n) => aside.has(n)), unknown = d.open.filter((n) => !aside.has(n));
    const told = sold.length > 0 ? `The only figure found for ${sold.map(label).join(", ")} comes from someone with something to sell. It is not taken as an estimate.` : "";
    if (unknown.length > 0 || !d.sellerCase) {
      const none = `No value could be found for ${(unknown.length > 0 ? unknown : d.open).map(label).join(", ")}, so nothing was simulated. No figure was invented.`;
      const even = d.breakEven ? [`It is expected to beat doing nothing only if ${label(d.breakEven.quantity)} comes to more than about ${money(sig2(d.breakEven.value), cur)}.`] : [];
      // A figure the person may know themselves is asked for first: a question is free and a test is not. And a
      // test is named only when every missing figure has one, so that paying for it leads somewhere.
      const tests = d.experiments.filter((e) => e.unvalued);
      const testable = unknown.length > 0 && unknown.every((n) => !d.genome.quantities[n].userKnows && tests.some((e) => e.measures === n));
      const first = testable ? tests.find((e) => unknown.includes(e.measures)) : undefined;
      if (first) {
        return {
          verdict: "test-first", cause: "open-input:test", test: first,
          reasons: [none, ...even, ...(told ? [told] : []), `The cheapest way to get one: ${first.name}.`, "What the result is worth cannot be put in money until there is a figure to start from."],
        };
      }
      return { verdict: "insufficient-evidence", cause: "open-input", reasons: [none, ...even, ...(told ? [told] : [])] };
    }
    // Every missing figure is one only a seller gave. Their figure is neither the estimate nor the end of the
    // matter: it is the most the opportunity is claimed to be, which is enough to drop it or to say what to measure.
    const claimed = d.sellerCase.meanNpv;
    if (claimed <= 0) return { verdict: "reject", cause: "not-worth-it", reasons: [told, `Even with the seller's own figure taken as it stands, it is not expected to beat doing nothing (${money(claimed, cur)} over ${d.genome.horizonMonths} months).`] };
    const first = d.experiments.find((e) => e.unvalued);
    if (!first) return { verdict: "insufficient-evidence", cause: "sales-only", reasons: [told, "Until someone with nothing to sell gives a figure, or you measure it yourself, nothing can be estimated."] };
    if (first.cost >= claimed) return { verdict: "reject", cause: "not-worth-it", reasons: [told, `Even with the seller's own figure taken as it stands, it would earn about ${money(claimed, cur)} over ${d.genome.horizonMonths} months, which is less than finding out the real figure would cost you (${money(first.cost, cur)}, counting your time).`] };
    return {
      verdict: "test-first", cause: "sales-only:test", test: first,
      reasons: [told, `A figure of your own is the way past that. The cheapest way to get one: ${first.name}.`, "What the result is worth cannot be put in money until there is a figure to start from."],
    };
  }
  const v = d.valuation!, s = d.sim!.summary;
  const unconfirmed = warned("watch"), doubts = warned("doubt");
  // What only the person can say: the worth of their time, and whatever a check could not confirm about them.
  const person = [...(d.personGaps ?? []), ...warned("ask").map((f) => f.text)];
  const notYet = d.genome.timing?.opens !== undefined && d.genome.timing.opens.slice(0, 10) > d.now.slice(0, 10);
  const best = d.experiments[0];
  // A test is worth running when what is left after its cost is more than the simulation could show by chance.
  const worthTesting = best !== undefined && best.net > (best.se ?? 0);
  const stressed = d.stress !== null && d.stress.meanNpv < 0;

  // A "no" that would be a "yes" at another worth of the person's hours, which they have not given, is theirs to settle.
  if (v.certaintyEquivalent <= 0 && !worthTesting && !d.turnsOnHour) {
    return { verdict: "reject", cause: v.riskNeutral || s.meanNpv <= 0 ? "not-worth-it" : "not-worth-the-risk", reasons: [v.riskNeutral || s.meanNpv <= 0
      ? "After your time and the costs are counted, it is not expected to beat doing nothing."
      : "The average is positive, but not by enough to be worth the risk to your money at your level of capital and caution."] };
  }
  const material = d.material ?? 0;
  if (v.certaintyEquivalent > 0 && v.certaintyEquivalent < material && !(worthTesting && best.net >= material)) {
    return { verdict: "reject", cause: "too-small", reasons: [`It comes out ahead, but only by about ${money(Number(v.certaintyEquivalent.toPrecision(2)), d.genome.currency)} over ${d.genome.horizonMonths} months. That is too little to tell apart from nothing, or to be worth your attention.`] };
  }
  if (person.length > 0) return { verdict: "insufficient-evidence", cause: "person-unknown", reasons: [...person, "That is yours to say, and it comes before anything else here."] };
  if (unconfirmed.length > 0) return { verdict: "monitor", cause: "enabler-unconfirmed", reasons: [...unconfirmed.map((f) => f.text), "Worth watching until that is settled; nothing to commit yet."] };
  // A test that is worth more than it costs comes first, whether or not the opportunity clears as it stands: the
  // worth is the system's own estimate of what the answer saves or adds, and going ahead against it would be
  // going ahead against its own arithmetic (docs/EXPERIMENTS.md, E12).
  if (worthTesting) {
    const clears = d.bar.met && !stressed && v.certaintyEquivalent > 0;
    const why = !d.bar.met ? d.bar.gaps[0] : stressed ? "it turns negative if the unmeasured inputs come out on the unfavourable side"
      : !clears ? "it is not worth committing to as it stands"
      : "it is expected to beat doing nothing as it stands, but the answer is expected to save or add more than the test costs";
    return { verdict: "test-first", cause: !d.bar.met ? "test:bar" : stressed ? "test:stress" : clears ? "test:worth" : "test:value", test: best, reasons: [`${best.repeat ? "A further round of a test you have run" : "A small test"} is worth more than it costs: ${best.name}.`, `Why test before committing: ${why}.`] };
  }
  if (!d.bar.met) {
    // The simulation takes each source at its stated reliability. The bar is the guard against a source that is
    // simply wrong: with enough at stake, one voice is not enough however confident the arithmetic looks.
    const gaps = d.bar.gaps.map((g) => `Not enough evidence for what is at stake: ${g}.`);
    const closing = d.experiments.filter((e) => d.bar.gapQuantities.includes(e.measures)).sort((a, b) => a.cost - b.cost)[0];
    const outlay = d.bar.outlay ?? d.bar.stake ?? Infinity;
    if (closing && closing.cost < outlay) return { verdict: "test-first", cause: "bar:test", test: closing, reasons: [...gaps, `The cheapest way to settle it yourself: ${closing.name}.`] };
    return { verdict: "insufficient-evidence", cause: "bar:no-test", reasons: [...gaps, "No test on offer settles it for less than starting would cost; more sources are needed first."] };
  }
  if (stressed) {
    const first = d.genome.stages[0];
    if (first?.reversible) return { verdict: "pursue-staged", cause: "stressed-reversible", reasons: [`It holds up on the evidence, though it turns negative if the unmeasured inputs come out badly. The first stage ("${first.name}") can be undone, so it is the test.`, ...doubts.map((f) => f.text)] };
    return { verdict: "reject", cause: "stressed-irreversible", reasons: ["It turns negative if the unmeasured inputs come out on the unfavourable side, and there is no cheap way to find out first."] };
  }
  if (doubts.length > 0) {
    // The figures say yes and a check says the figures may not be the whole picture. No test on offer measures
    // that, so what is advised is the step that can be taken back, and no more.
    const first = d.genome.stages[0], texts = doubts.map((f) => f.text);
    const lead = `On the figures it is expected to beat doing nothing, but the checks left ${doubts.length === 1 ? "a doubt" : `${doubts.length} doubts`} that the figures cannot settle.`;
    if (first?.reversible) return { verdict: "pursue-staged", cause: "doubted-reversible", reasons: [lead, ...texts, `The first stage ("${first.name}") can be undone. Go that far and no further until ${doubts.length === 1 ? "it is" : "they are"} answered.`] };
    return { verdict: "insufficient-evidence", cause: "doubted", reasons: [lead, ...texts, "Its first step cannot be undone, so nothing should be committed until that is answered."] };
  }
  const reasons = ["It is expected to beat doing nothing after your time, costs and risk are counted, and it survived the checks."];
  if (notYet) reasons.push(`Nothing can be earned before ${d.genome.timing!.opens}; preparation can start now.`);
  if (d.genome.stages[0]) reasons.push(`Start with the first stage only: ${d.genome.stages[0].name}.`);
  return { verdict: "pursue-staged", cause: "clears", reasons };
}

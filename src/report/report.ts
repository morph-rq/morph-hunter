// From a hunt's result to something a person can read and act on: typed blocks for a page, and the same content
// as Markdown. Nothing here estimates anything. Every figure is read off the result, and every sentence about a
// source is tied to a quote the host found in that source.

import type { HuntResult, Assessed } from "../pipeline/hunt.ts";
import type { Profile, DecisionInputs, Known } from "../profile/types.ts";
import type { World } from "../world/world.ts";
import type { Verdict } from "../verify/types.ts";
import { TIME_MATTERS_HOURS } from "../verify/assess.ts";
import type { TestedSummary } from "../genome/types.ts";
import { cohortWords } from "../genome/ops.ts";
import type {
  ActivityBlock, Block, CashflowBlock, DistributionBlock, EvidenceBlock, EvidenceInput, ExperimentBlock, Figure,
  FitBlock, ForecastsBlock, OpportunityBlock, PortfolioBlock, ProfileBlock, QuestionBlock, Report, SensitivityBlock,
  VerdictBlock,
} from "./blocks.ts";
import { isShare } from "../econ/dist.ts";
import { capital, count, est, list, money, months, pct, plain, showDist, showRange, showValue, sig, unitOf } from "./format.ts";
import { day, quantileSorted, sortedCopy } from "../core/util.ts";

export type ReportContext = {
  world: World;
  profile: Profile;
  /** Said at the top when the sources are not real ones. */
  caution?: string;
  /** Candidates to show in full although they are not recommended: the person asked about them. */
  expand?: string[];
};

export const VERDICT_LABEL: Record<Verdict, string> = {
  "pursue-staged": "Worth starting, one step at a time",
  "test-first": "Worth a small test first",
  monitor: "Not yet: worth watching",
  "insufficient-evidence": "Cannot be judged yet",
  reject: "Not worth it",
};

const BASIS_LABEL = {
  "reference-class": "typical for ventures of this kind",
  user: "you told me",
  choice: "the plan's choice, yours to change",
  assumption: "assumed, not measured",
  tested: "your own test",
  open: "not known",
} as const;

const BASIS_ORDER = { open: 0, evidence: 1, tested: 2, user: 3, choice: 4, "reference-class": 5, assumption: 6 } as const;

/** What a person's own results came to, in a few words: "4 of 30", "a reading of 38". */
export function testWords(t: TestedSummary, show: (v: number) => string = String): string {
  const parts: string[] = [];
  if (t.trials !== undefined) parts.push(`${t.successes ?? 0} of ${t.trials}`);
  if (t.readings?.length) parts.push(t.readings.length === 1 ? `a reading of ${show(t.readings[0])}` : `${t.readings.length} readings, ${list(t.readings.map(show))}`);
  return parts.join(", and ");
}

function histogram(values: Float64Array, bins = 24): DistributionBlock["bins"] {
  const sorted = sortedCopy(values);
  const lo = quantileSorted(sorted, 0.01), hi = quantileSorted(sorted, 0.99);
  if (!(hi > lo)) return [{ from: lo, to: hi, share: 1 }];
  const width = (hi - lo) / bins;
  const counts = new Array<number>(bins).fill(0);
  for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / width)))]++;
  return counts.map((c, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, share: c / values.length }));
}

const hoursWords = (h: number): string => `about ${plain(h)} ${Math.abs(sig(h, 2)) === 1 ? "hour" : "hours"}`;

/**
 * "GBP 400 of your money at stake (5% of your capital) and about 30 hours of your time (7% of a year of your spare
 * hours)". Money and hours are said apart: savings can be lost, and an evening can only be spent.
 */
/**
 * A setting that looked better still and was not advised: what it would add, why it is not the advice, and what
 * would have to be in hand first. Said in the report so that a larger plan is never dropped without a word.
 */
/**
 * A change to a setting that was not made because whether it is better turns on a figure the person knows and has
 * not given: what it looked worth at the assumed figure, and that it waits for them.
 */
export function heldBackWords(h: NonNullable<Assessed["heldBack"]>, cur: string): string {
  const many = h.asks.length > 1;
  const named = list(h.asks.map((x) => `${x.label} (about ${plain(sig(x.about, 2))})`));
  return `Changing "${h.setting}" to ${plain(h.to)} would look worth about ${est(h.gain, cur)} more at the figure${many ? "s" : ""} I assumed for ${named}. Whether it is better turns on ${many ? "those figures" : "that figure"}, which you know and I do not, so I have left the setting as it is until you tell me.`;
}

/** A change to a setting that was made, with what it rests on where a figure of the person's own had to be assumed. */
export function improvedWords(i: NonNullable<Assessed["improved"]>, cur: string): string {
  const rests = i.assumes?.length ? ` It rests on ${i.assumes.length > 1 ? "figures" : "a figure"} of yours I had to assume (${list(i.assumes.map((x) => `${x.label}, about ${plain(sig(x.about, 2))}`))}).` : "";
  return `Changing "${i.setting}" to ${plain(i.to)} makes it worth about ${est(i.gain, cur)} more; the figures here use that.${rests}`;
}

export function passedOverWords(p: NonNullable<Assessed["passedOver"]>, cur: string): string {
  const more: string[] = [];
  if (p.hours && p.hours[0] > p.hours[1] + 0.5) more.push(`${hoursWords(p.hours[0])} of your time against ${hoursWords(p.hours[1])}`);
  if (p.stake && p.stake[0] > p.stake[1] + 0.5) more.push(`${money(p.stake[0], cur)} that could be lost against ${money(p.stake[1], cur)}`);
  const size = more.length ? ` At that size more goes in before the first chance to stop (${more.join(", and ")}).` : "";
  const needs = p.needs.length ? ` It would first need this: ${p.needs.join("; ")}.` : "";
  return `Setting "${p.setting}" to ${plain(p.to)} looks worth about ${est(p.gain, cur)} more than the figures here, and is not what is advised yet.${size}${needs}`;
}

export function stakeWords(bar: { stake: number | null; atRiskShare: number | null; hours: number | null; timeShare: number | null }, cur: string): string | null {
  if (bar.stake === null) return null;
  const cash = bar.stake > 0 ? `${est(bar.stake, cur)} of your money at stake${bar.atRiskShare !== null ? ` (${pct(bar.atRiskShare)} of your capital)` : ""}` : "no money of yours at stake";
  return bar.hours !== null && bar.hours >= 1 ? `${cash} and ${hoursWords(bar.hours)} of your time${bar.timeShare !== null ? ` (${pct(bar.timeShare)} of a year of your spare hours)` : ""}` : cash;
}

function opportunity(a: Assessed, inputs: DecisionInputs, compact: boolean): OpportunityBlock {
  const g = a.genome, cur = g.currency, figures: Figure[] = [];
  if (a.sim && a.valuation) {
    const s = a.sim.summary, v = a.valuation;
    const hourly = inputs.hourlyValue.status === "unknown" ? "your time not charged, because its value is not known" : `your time charged at ${money(inputs.hourlyValue.value, cur)} an hour`;
    figures.push({
      label: "Worth to you", value: est(v.certaintyEquivalent, cur),
      note: `over ${months(g.horizonMonths)}, after tax, ${hourly}${v.riskNeutral ? "; a plain average, because without knowing your capital I cannot allow for risk" : ", with the risk to your money allowed for"}`,
    });
    figures.push({ label: "Average outcome", value: est(s.meanNpv, cur) });
    figures.push({ label: "Nine times in ten", value: `${est(s.p5, cur)} to ${est(s.p95, cur)}` });
    figures.push({ label: "Chance of ending behind", value: pct(s.pLoss) });
    if (a.bar.stake !== null) {
      // Money that can be lost, and hours that can be spent, before the first chance to stop: two figures, because
      // an evening is not a pound and cannot be lost the way savings can.
      figures.push(a.bar.stake > 0
        ? { label: "Money at stake before the first exit", value: est(a.bar.stake, cur), note: a.bar.atRiskShare !== null ? `${pct(a.bar.atRiskShare)} of your capital` : "in the worst tenth of outcomes" }
        : { label: "Money at stake before the first exit", value: "none" });
      if (a.bar.hours !== null && a.bar.hours >= 1) {
        figures.push({ label: "Your time before the first exit", value: hoursWords(a.bar.hours), ...(a.bar.timeShare !== null ? { note: `${pct(a.bar.timeShare)} of a year of your spare hours` } : {}) });
      }
    }
    figures.push({ label: "Your time", value: `about ${plain(s.meanHours)} hours`, note: `over ${months(g.horizonMonths)}` });
    if (s.meanHours >= TIME_MATTERS_HOURS) {
      // What the money comes to for each hour, before tax so that it reads against a rate: the simulation charges an
      // hour at the price put on it less tax, and this is the price at which the average would come to nothing.
      const perHour = s.meanCashNpv / (s.meanHours * (1 - inputs.taxRate.value));
      const against = inputs.hourlyValue.status === "unknown" ? "no price is put on your hour yet" : `against ${money(inputs.hourlyValue.value, cur)} put on an hour of yours`;
      figures.push(perHour > 0
        ? { label: "What it pays for each hour", value: `about ${est(perHour, cur)}`, note: `on average, before tax; ${against}` }
        : { label: "What it pays for each hour", value: "nothing", note: "on average the money alone comes out behind, before your time is counted" });
    }
    if (s.peakCapitalP90 > 0) figures.push({ label: "Most cash tied up", value: est(s.peakCapitalP90, cur), note: "in a bad case" });
    if (s.peakCapitalP50 > 0) {
      figures.push({ label: "Cash back by", value: Number.isFinite(s.paybackMonthP50) ? `month ${Math.round(s.paybackMonthP50)}` : `not within ${months(g.horizonMonths)}`, note: "on the middle path" });
    }
    if (a.stress) {
      // A figure one report gives, or one whose reports contradict each other, is taken badly here with the
      // unmeasured ones. Named, so that nobody reads the line as leaving out a figure that has a source.
      const named = (why: "one-report" | "contradicted"): string[] => (a.stressedDespiteEvidence ?? []).filter((x) => x.why === why).map((x) => `"${g.quantities[x.quantity]?.label ?? x.quantity}"`);
      const lone = named("one-report"), split = named("contradicted");
      const counting = [
        ...(lone.length > 0 ? [`${list(lone)}, which ${lone.length > 1 ? "rest" : "rests"} on one report`] : []),
        ...(split.length > 0 ? [`${list(split)}, whose sources contradict each other`] : []),
      ];
      figures.push({ label: "If the unmeasured inputs come out badly", value: est(a.stress.meanNpv, cur), ...(counting.length > 0 ? { note: `counting ${counting.join("; and ")}` } : {}) });
    }
  }
  const m = g.mechanism;
  return {
    type: "opportunity", id: a.candidate, title: g.title, summary: g.summary, verdict: a.verdict, label: VERDICT_LABEL[a.verdict],
    how: `${bare(capital(m.payer))}, for ${lower(bare(m.job))}. ${bare(capital(m.valueSource))}.`,
    why: a.why, strategy: a.strategy, reasons: a.reasons, figures,
    findings: a.findings.filter((f) => f.severity !== "note" || !compact).map((f) => ({ severity: f.severity, text: f.text })),
    stages: g.stages.map((st) => ({ name: st.name, description: st.description, when: st.months > 0 ? `month ${st.from + 1}${st.months > 1 ? ` to ${st.from + st.months}` : ""}` : `month ${st.from + 1}`, reversible: st.reversible })),
    persistence: g.persistence.map((b) => b.text),
    ...(a.improved ? { improved: improvedWords(a.improved, cur) } : {}),
    ...(a.heldBack ? { heldBack: heldBackWords(a.heldBack, cur) } : {}),
    ...(a.passedOver ? { passedOver: passedOverWords(a.passedOver, cur) } : {}),
    ...(g.timing ? { timing: [g.timing.note, g.timing.opens ? `Opens ${day(g.timing.opens)}.` : "", g.timing.closes ? `Closes ${day(g.timing.closes)}.` : ""].filter(Boolean).join(" ") } : {}),
    compact,
  };
}

function distribution(a: Assessed, inputs: DecisionInputs): DistributionBlock | null {
  if (!a.sim) return null;
  const s = a.sim.summary;
  const r = (x: number): number => sig(x, 2);
  return {
    type: "distribution", id: a.candidate, title: a.genome.title, currency: a.genome.currency,
    bins: histogram(a.sim.npv),
    marks: { p5: r(s.p5), p25: r(s.p25), p50: r(s.medianNpv), p75: r(s.p75), p95: r(s.p95), mean: r(s.meanNpv) },
    pLoss: s.pLoss,
    note: `Value over ${months(a.genome.horizonMonths)} after tax${inputs.hourlyValue.status === "unknown" ? "" : ", with your time charged"}, against doing nothing new. ${a.sim.n.toLocaleString("en-US")} simulated outcomes; the shape is only as good as the inputs listed under what it rests on.`,
  };
}

function cashflow(a: Assessed): CashflowBlock | null {
  if (!a.sim) return null;
  const s = a.sim.summary, mo = a.sim.monthly;
  const r = (xs: number[]): number[] => xs.map((x) => sig(x, 3));
  return {
    type: "cashflow", id: a.candidate, title: a.genome.title, currency: a.genome.currency,
    p10: r(mo.p10), p50: r(mo.p50), p90: r(mo.p90),
    paybackMonth: Number.isFinite(s.paybackMonthP50) ? Math.round(s.paybackMonthP50) : null,
    peak: { typical: sig(s.peakCapitalP50, 2), bad: sig(s.peakCapitalP90, 2) },
    byCategory: Object.entries(a.sim.byCategory).filter(([, v]) => Math.abs(v) > 0).map(([category, total]) => ({ category, total: sig(total, 2) })).sort((x, y) => y.total - x.total),
    note: "Cash in hand at the end of each month, before tax and without charging your time: a bad path, the middle path and a good one.",
  };
}

function evidence(a: Assessed, ctx: ReportContext, rejected: HuntResult["research"]["rejected"], compact: boolean): EvidenceBlock {
  const g = a.genome, cur = g.currency, inputs: EvidenceInput[] = [];
  for (const [name, q] of Object.entries(g.quantities)) {
    if (q.formula !== undefined) continue;
    const open = a.open.includes(name);
    const basis: EvidenceInput["basis"] = open ? "open" : q.basis;
    const unit = unitOf(q, cur);
    const shown = q.dist ? showDist(q.dist, unit, cur, q.basis === "user" || q.basis === "choice") : { value: "not known" };
    const shownUnit = unit === "" && q.dist !== undefined && isShare(q.dist) ? "percent" : unit;
    const grounding = a.grounded.find((x) => x.quantity === name);
    const claim = q.claim ? ctx.world.claims.get(q.claim) : undefined;
    const sources: EvidenceInput["sources"] = [];
    // A seller's figure that was left out of the estimate is not listed among what the estimate rests on.
    const leftOut = new Set(claim && !claim.retractedAt && basis === "evidence" && grounding?.leftOut ? ctx.world.leftOut(claim.key) : []);
    if (claim && !claim.retractedAt && basis === "evidence") {
      for (const e of claim.evidence) {
        if (!e.verified || leftOut.has(e.sourceId)) continue;
        const s = ctx.world.sources.get(e.sourceId);
        if (!s) continue;
        sources.push({
          title: s.title, origin: s.origin, kind: s.kind, ...(s.url ? { url: s.url } : {}), ...(s.publishedAt ? { published: day(s.publishedAt) } : {}),
          quote: e.quote, ...(e.value !== undefined ? { value: showValue(e.value, unit, cur, true) } : {}), stance: e.stance,
        });
      }
    }
    const stated = basis === "evidence"
      ? `${count(grounding?.origins ?? 0)} independent ${grounding?.origins === 1 ? "source" : "sources"} on the market${grounding?.how === "prior-and-evidence" ? ", weighed with what is typical" : ""}${grounding?.allowsForOwn ? "; the range allows for your own figure lying away from the market's" : ""}${doubt(grounding)}`
      : basis === "reference-class" && q.cohort !== undefined ? `typical when you start with ${cohortWords(a.genome, q)}; yours has not been measured`
      : BASIS_LABEL[basis];
    // A person's own result is named with the figure it gave. One too small to count as a measurement is named as that.
    const own = q.tested ? testWords(q.tested, (v) => showValue(v, unit, cur, true)) : "";
    // A usual range that earlier results moved is said to have been moved, and which way.
    const taught = q.learned ? `; what is typical was set ${q.learned.shift < 0 ? "lower" : "higher"} after ${q.learned.results} earlier results of your own` : "";
    const basisLabel = !q.tested ? stated + taught
      : basis === "tested" ? `your own test (${own}), weighed with what was known before`
      : `${stated}, moved by your test so far (${own}${q.tested.plannedTrials !== undefined ? `; the test as planned is ${q.tested.plannedTrials}` : ""})`;
    // A figure only a seller gave is shown with the page it came from, apart from what the estimate rests on.
    let aside: string | undefined;
    const kept = a.setAside.find((x) => x.quantity === name);
    if (kept && claim && !claim.retractedAt) {
      const sold = claim.evidence.filter((e) => e.verified && e.stance === "supports" && typeof e.value === "number" && ctx.world.sources.get(e.sourceId)?.kind === "promotional");
      const e = sold[0], s = e && ctx.world.sources.get(e.sourceId);
      if (e && s) aside = `A seller's figure of ${showValue(e.value as number, unit, cur, true)} was found and set aside: "${e.quote}" (${s.title}, ${s.origin})${sold.length > 1 ? `, and ${count(sold.length - 1)} more like it` : ""}. It is no part of the estimate.`;
    }
    // The same where others gave a figure too: the seller's is shown, and said to be no part of the estimate.
    if (!aside && claim && leftOut.size > 0) {
      const sold = claim.evidence.filter((e) => e.verified && e.stance === "supports" && typeof e.value === "number" && leftOut.has(e.sourceId));
      const e = sold[0], s = e && ctx.world.sources.get(e.sourceId), n = grounding?.origins ?? 0;
      if (e && s) aside = `A seller's figure of ${showValue(e.value as number, unit, cur, true)} was found and left out: "${e.quote}" (${s.title}, ${s.origin})${sold.length > 1 ? `, and ${count(sold.length - 1)} more like it` : ""}. It is no part of the estimate, which rests on ${n === 1 ? "the one other source" : `the ${count(n)} other sources`}.`;
    }
    // Sources and the usual range that cannot both be right: both figures are named, and how they were weighed.
    const conflict = basis === "evidence" && grounding?.conflictsWithPrior && grounding.usual !== undefined && grounding.believed !== undefined
      ? `The sources put this at about ${showValue(grounding.sourcesSay, shownUnit, cur)}, and what is usual for this kind of venture is about ${showValue(grounding.usual, shownUnit, cur)}. They cannot both be right. Going by what kind of sources these are and how many agree, they were given a ${pct(grounding.believed)} chance of being the ones that are right, and the range allows for either.`
      : undefined;
    inputs.push({
      name, label: q.label, value: shown.value, ...(shown.range ? { range: shown.range } : {}), basis, basisLabel, critical: q.critical === true,
      ...(grounding ? { origins: grounding.origins, stale: grounding.stale, conflictsWithPrior: grounding.conflictsWithPrior } : {}),
      ...(conflict ? { conflict } : {}),
      sources, ...(q.note ? { note: q.note } : {}), ...(aside ? { aside } : {}),
    });
  }
  inputs.sort((x, y) => BASIS_ORDER[x.basis] - BASIS_ORDER[y.basis] || Number(y.critical) - Number(x.critical));
  const claims = new Set(Object.values(g.quantities).map((q) => q.claim).filter(Boolean));
  const refused = rejected.filter((r) => claims.has(r.claim));
  const cautions = refused.length ? [`${capital(count(refused.length))} ${refused.length === 1 ? "figure was" : "figures were"} found and not used: ${[...new Set(refused.map((r) => r.why))].join("; ")}.`] : [];
  return {
    type: "evidence", id: a.candidate, title: g.title, inputs,
    bar: {
      tier: a.bar.tier, met: a.bar.met, stake: a.bar.stake !== null ? est(a.bar.stake, cur) : null,
      share: a.bar.atRiskShare !== null ? pct(a.bar.atRiskShare) : null, atStake: stakeWords(a.bar, cur), gaps: a.bar.gaps,
    },
    cautions, compact,
  };
}

function sensitivity(a: Assessed): SensitivityBlock | null {
  if (!a.sim || a.swings.length === 0) return null;
  // An input whose low and high cases round to the same figure does not move the result in any way worth showing.
  const top = a.swings.filter((s) => sig(s.low, 2) !== sig(s.high, 2)).slice(0, 5);
  if (top.length === 0) return null;
  return {
    type: "sensitivity", id: a.candidate, title: a.genome.title, currency: a.genome.currency, base: sig(a.sim.summary.meanNpv, 2),
    rows: top.map((s) => ({ quantity: s.quantity, label: a.genome.quantities[s.quantity]?.label ?? s.quantity, low: sig(s.low, 2), high: sig(s.high, 2), swing: sig(s.swing, 2) })),
    note: "The average result when each input is in its lowest fifth and in its highest fifth, everything else left to vary.",
  };
}

function fit(a: Assessed): FitBlock {
  const f = a.fit, cur = a.genome.currency;
  return {
    type: "fit", id: a.candidate, title: a.genome.title, feasible: f.feasible, blockers: f.blockers,
    owned: f.owned.map((o) => ({ description: o.description, resource: o.resource, status: o.status })),
    missing: f.missing.map((m) => ({ description: m.description, critical: m.critical, ...(m.acquire ? { acquire: `${money(m.acquire.cost, cur)} and ${months(m.acquire.months)}: ${m.acquire.note}` } : {}) })),
    eligibility: f.eligibility.map((e) => ({ description: e.description, confirmed: e.confirmed })),
    edges: f.edges,
  };
}

function nextStep(a: Assessed): ExperimentBlock | null {
  const g = a.genome, cur = g.currency;
  if (a.verdict === "test-first" && a.test) {
    const e = g.experiments.find((x) => x.id === a.test!.id);
    return {
      type: "experiment", id: a.candidate, title: g.title, kind: "test", name: a.test.name, description: e?.description ?? "",
      measures: g.quantities[a.test.measures]?.label ?? a.test.measures,
      figures: [
        { label: "Costs", value: est(a.test.cost, cur), note: e ? `${money(e.cost, cur)} and ${hoursWords(e.hours)} of your time` : undefined },
        { label: "Takes", value: `${a.test.days} ${a.test.days === 1 ? "day" : "days"}` },
        // With nothing believed about the input there is nothing to value the result against, and no figure is made up.
        ...(a.test.unvalued ? [] : [{ label: "Expected to be worth", value: est(a.test.value, cur), note: "by letting the decision depend on the result" }]),
      ].map((f) => (f.note === undefined ? { label: f.label, value: f.value } : f)),
      reversible: true,
      why: a.reasons[a.reasons.length - 1] ?? "",
      ...(e ? { afterwards: e.kind === "binomial"
        ? `When you have run it, tell me how it went, for example "test result: 4 of ${e.n ?? 30}" (how many said yes, of how many). I will update the estimate on it and look again.`
        : `When you have run it, tell me the figure you read off, for example "test result: 38". I will update the estimate on it and look again.` } : {}),
      ...(a.untested ? { otherwise: a.untested.advice } : {}),
    };
  }
  if (a.verdict === "pursue-staged" && g.stages[0]) {
    const st = g.stages[0];
    const figures: Figure[] = [{ label: "Runs", value: months(Math.max(1, st.months)) }];
    if (a.bar.stake !== null) figures.push(a.bar.stake > 0 ? { label: "Money at stake in it", value: est(a.bar.stake, cur), note: "in the worst tenth of outcomes" } : { label: "Money at stake in it", value: "none" });
    if (a.bar.hours !== null && a.bar.hours >= 1) figures.push({ label: "Your time in it", value: hoursWords(a.bar.hours) });
    return {
      type: "experiment", id: a.candidate, title: g.title, kind: "first-stage", name: st.name, description: st.description,
      ...(st.resolves.length ? { measures: list(st.resolves.map((n) => g.quantities[n]?.label ?? n)) } : {}),
      figures, reversible: st.reversible,
      why: st.reversible ? "It can be undone, and at its end you will know the figures the rest depends on." : "It cannot be fully undone, so it is the point to be sure before.",
    };
  }
  return null;
}

function knownLine(label: string, k: Known, show: (v: number) => string): ProfileBlock["inputs"][number] {
  return { label, value: k.status === "unknown" ? "not known" : show(k.value), status: k.status, why: k.why };
}

export function profileBlock(profile: Profile, inputs: DecisionInputs): ProfileBlock {
  const cur = inputs.currency;
  return {
    type: "profile",
    resources: profile.resources.map((r) => ({ label: r.label, kind: r.kind, status: r.status, ...(r.status === "inferred" && r.source.reason ? { reason: r.source.reason } : {}) })),
    inputs: [
      knownLine("Money you could put to work", inputs.liquidCapital, (v) => money(v, cur)),
      knownLine("Hours a week", inputs.weeklyHours, (v) => plain(v)),
      knownLine("What an hour of your time is worth", inputs.hourlyValue, (v) => money(sig(v, 2), cur)),
      knownLine("Most you could afford to lose", inputs.affordableLoss, (v) => money(sig(v, 2), cur)),
      knownLine("Caution about risk", inputs.riskAversion, (v) => (v >= 3 ? "cautious" : v <= 1 ? "bold" : "typical")),
      knownLine("What your money earns elsewhere", inputs.discountRate, (v) => `${pct(v)} a year`),
      knownLine("Tax on profit", inputs.taxRate, (v) => pct(v)),
    ],
  };
}

function headline(r: HuntResult, by: Map<string, Assessed>): string {
  const titles = (ids: string[]): string => list(ids.map((id) => `"${by.get(id)!.genome.title}"`));
  // A test named only to get a first figure has no worth worked out for it, so it is never called worth running.
  const valued = r.tests.filter((id) => !by.get(id)!.test?.unvalued), figures = r.tests.filter((id) => by.get(id)!.test?.unvalued);
  const n = r.chosen.length, t = valued.length, f = figures.length;
  const missing = f > 0 ? `For ${titles(figures)} one figure is missing, and there is a cheap way to find it out.` : "";
  if (n > 0) {
    const tests = t > 0 ? ` ${capital(count(t))} more ${t === 1 ? "is" : "are"} worth a small test first.` : "";
    return `${capital(count(n))} ${n === 1 ? "thing is" : "things are"} worth starting now: ${titles(r.chosen)}.${tests}${missing ? ` ${missing}` : ""}`;
  }
  if (t > 0) return `Nothing is ready to commit to, but ${count(t)} small ${t === 1 ? "test is" : "tests are"} worth running: ${titles(valued)}.${missing ? ` ${missing}` : ""}`;
  if (f > 0) return `Nothing can be recommended yet. ${missing}`;
  const waiting = r.assessments.filter((a) => a.verdict === "insufficient-evidence" && (a.open.length > 0 || a.cause === "person-unknown" || r.questions.some((q) => q.bearsOn.includes(a.genome.title)))).length;
  if (r.assessments.length === 0) return "I found nothing to propose from what I know about you and the sources I could read.";
  if (waiting > 0 && r.questions.length > 0) return `Nothing I looked at can be recommended yet. ${waiting === r.assessments.length && waiting === 1 ? "It hinges" : `${capital(count(waiting))} of them ${waiting === 1 ? "hinges" : "hinge"}`} on something only you can tell me.`;
  return "Nothing I looked at is worth doing now. That is a result, not a failure to find one.";
}

const bare = (text: string): string => text.trim().replace(/[.\s]+$/, "");
const lower = (text: string): string => (text ? text[0].toLowerCase() + text.slice(1) : text);

const firstReason = (a: Assessed): string => a.reasons[0] ?? "";

/**
 * Where nothing is usual for a figure, its range keeps the chance that its sources are wrong (docs/EXPERIMENTS.md,
 * E12). The report says so when that chance is a tenth or more, with the chance.
 */
function doubt(g: { origins: number; sourcesWrong?: number } | undefined): string {
  if (!g || g.sourcesWrong === undefined || g.sourcesWrong < 0.1) return "";
  return `; the range also allows a ${Math.round(g.sourcesWrong * 100)}% chance that ${g.origins === 1 ? "this one source is" : "these sources are"} wrong`;
}

export function buildReport(r: HuntResult, ctx: ReportContext): Report {
  const by = new Map(r.assessments.map((a) => [a.candidate, a]));
  const lead = new Set([...r.chosen, ...r.tests, ...(ctx.expand ?? [])]);
  const countOf = (v: Verdict): number => r.assessments.filter((a) => a.verdict === v).length;
  const head = headline(r, by);

  const verdict: VerdictBlock = {
    type: "verdict", headline: head, nothing: r.nothing,
    counts: {
      examined: r.assessments.length, pursue: r.chosen.length, test: r.tests.length, watch: r.watch.length,
      unknown: countOf("insufficient-evidence"), rejected: countOf("reject"), notOpen: r.notOpen.length,
    },
    lines: r.assessments.map((a) => ({ id: a.candidate, title: a.genome.title, verdict: a.verdict, label: VERDICT_LABEL[a.verdict], reason: firstReason(a) })),
    ...(ctx.caution ? { caution: ctx.caution } : {}),
  };

  const blocks: Block[] = [verdict];
  for (const a of r.assessments) {
    if (!lead.has(a.candidate)) continue;
    blocks.push(opportunity(a, r.inputs, false));
    const step = nextStep(a);
    if (step) blocks.push(step);
    const dist = distribution(a, r.inputs), cash = cashflow(a), sens = sensitivity(a);
    if (dist) blocks.push(dist);
    if (cash && cash.peak.bad > 0) blocks.push(cash);
    blocks.push(evidence(a, ctx, r.research.rejected, false));
    if (sens) blocks.push(sens);
    blocks.push(fit(a));
  }
  if (r.portfolio && r.chosen.length > 1) {
    const p = r.portfolio, cur = r.inputs.currency;
    const block: PortfolioBlock = {
      type: "portfolio", titles: r.chosen.map((id) => by.get(id)!.genome.title),
      figures: [
        { label: "Worth to you together", value: est(p.certaintyEquivalent, cur) },
        { label: "Chance of ending behind", value: pct(p.pLoss) },
        { label: "Hours a week", value: `about ${plain(p.weeklyHours)}` },
        { label: "Most cash tied up", value: est(p.peakCapital, cur), note: "if both go badly at once" },
      ],
      shared: p.shared.map((s) => ({ risk: s.tag, titles: s.titles })), leftOut: p.leftOut,
    };
    blocks.push(block);
  }
  for (const q of r.questions) {
    const block: QuestionBlock = { type: "question", id: q.id, text: q.text, why: q.why, unit: q.unit, worth: q.worth !== null ? est(q.worth, r.inputs.currency) : null, bearsOn: q.bearsOn };
    blocks.push(block);
  }
  for (const a of r.assessments) {
    if (lead.has(a.candidate)) continue;
    blocks.push(opportunity(a, r.inputs, true));
    // What an opportunity that could not be judged rests on is the useful part: it shows what is missing.
    if (a.verdict === "insufficient-evidence" || a.verdict === "monitor") blocks.push(evidence(a, ctx, r.research.rejected, true));
  }
  if (r.forecasts.length > 0) {
    const cur = r.inputs.currency;
    const block: ForecastsBlock = {
      type: "forecasts",
      items: r.forecasts.map((f) => {
        const q = f.quantity ? by.get([...by.keys()].find((id) => by.get(id)!.genome.id === f.genome) ?? "")?.genome.quantities[f.quantity] : undefined;
        const unit = q ? unitOf(q, cur) : "";
        const statement = f.kind === "binary"
          ? `${f.question}: ${pct(f.p ?? 0)} likely.`
          : `${f.question}: ${showRange(f.lo ?? 0, f.hi ?? 0, unit, cur)}, ${count(Math.round((f.level ?? 0.8) * 5))} times in five.`;
        return { id: f.id, subject: f.subject, statement, ...(f.due ? { due: f.due } : {}) };
      }),
      note: "Written down now, before anything has happened, so they can be scored against what does.",
    };
    blocks.push(block);
  }
  blocks.push(profileBlock(ctx.profile, r.inputs));
  const notes = new Map<string, string>();
  for (const n of r.research.notes) notes.set(`${n.docId}:${n.note}`, `"${n.title}": ${n.detail}.`);
  const activity: ActivityBlock = {
    type: "activity", steps: r.steps,
    research: { queries: r.research.queries, documents: r.research.documents, findings: r.research.findings, rejected: r.research.rejected.length, signals: r.research.signals },
    cautions: [...notes.values()],
  };
  blocks.push(activity);

  return { headline: head, blocks, markdown: toMarkdown(blocks, r) };
}

// ---- Markdown ------------------------------------------------------------------------------------------------

const figureLine = (f: Figure): string => `- **${f.label}:** ${f.value}${f.note ? ` (${f.note})` : ""}`;

function sparkline(values: number[]): string {
  const marks = "▁▂▃▄▅▆▇█";
  const lo = Math.min(...values), hi = Math.max(...values);
  if (!(hi > lo)) return marks[0].repeat(values.length);
  return values.map((v) => marks[Math.min(marks.length - 1, Math.floor(((v - lo) / (hi - lo)) * marks.length))]).join("");
}

export function toMarkdown(blocks: Block[], r: { now: string }): string {
  const out: string[] = [];
  const push = (...lines: string[]): void => { out.push(...lines); };
  let compactHeader = "";
  for (const b of blocks) {
    switch (b.type) {
      case "verdict": {
        push(`# What I found (${day(r.now)})`, "");
        if (b.caution) push(`> ${b.caution}`, "");
        push(`**${b.headline}**`, "");
        const c = b.counts;
        const parts = [
          c.pursue ? `${c.pursue} worth starting` : "", c.test ? `${c.test} worth testing first` : "", c.watch ? `${c.watch} to watch` : "",
          c.unknown ? `${c.unknown} that cannot be judged yet` : "", c.rejected ? `${c.rejected} not worth it` : "",
        ].filter(Boolean);
        if (c.examined > 0) push(`I examined ${c.examined} ${c.examined === 1 ? "idea" : "ideas"}: ${list(parts)}.${c.notOpen ? ` ${capital(count(c.notOpen))} more ${c.notOpen === 1 ? "was" : "were"} closed to you and not researched.` : ""}`, "");
        break;
      }
      case "opportunity": {
        if (b.compact) {
          const group = b.verdict === "reject" ? "## Looked at and rejected" : "## Cannot be recommended yet";
          if (group !== compactHeader) { push(group, ""); compactHeader = group; }
          push(`### ${b.title}`, `*${b.label}.* ${b.reasons.join(" ")}`, "");
          const wanted = new Set(["Average outcome", "Chance of ending behind", "Your time"]);
          const few = b.figures.filter((f) => wanted.has(f.label));
          if (few.length) push(`${few.map((f) => `${f.label.toLowerCase()} ${f.value}`).join("; ")}.`.replace(/^./, (c) => c.toUpperCase()), "");
          const blocksOnly = b.findings.filter((f) => f.severity === "block").map((f) => f.text).filter((t) => !b.reasons.includes(t));
          for (const t of blocksOnly) push(`- ${t}`);
          if (blocksOnly.length) push("");
          break;
        }
        push(`## ${b.title}`, `*${b.label}.*`, "", b.summary, "", `**Who pays, and why there is money in it.** ${b.how}`, "", `**Why it came up.** ${b.why}`, "");
        if (b.persistence.length) push(`**Why the gap is still open.** ${b.persistence.join(" ")}`, "");
        push(...b.reasons.map((x) => `- ${x}`), "");
        if (b.figures.length) push(...b.figures.map(figureLine), "");
        if (b.improved) push(b.improved, "");
        if (b.heldBack) push(b.heldBack, "");
        if (b.passedOver) push(b.passedOver, "");
        if (b.timing) push(`**Timing.** ${b.timing}`, "");
        const warnings = b.findings.filter((f) => f.severity !== "note");
        if (warnings.length) push("**What the checks found**", ...warnings.map((f) => `- ${f.severity === "block" ? "Stops it: " : ""}${f.text}`), "");
        const noted = b.findings.filter((f) => f.severity === "note");
        if (noted.length) push(...noted.map((f) => `- Noted: ${f.text}`), "");
        if (b.stages.length) push("**Stages**", ...b.stages.map((s, i) => `${i + 1}. ${s.name} (${s.when}${s.reversible ? ", can be undone" : ", cannot be fully undone"}): ${s.description}`), "");
        break;
      }
      case "experiment":
        push(`### ${b.kind === "test" ? "The test to run first" : "The first step"}: ${b.name}`, b.description, "");
        if (b.measures) push(`It settles: ${b.measures}.`, "");
        push(...b.figures.map(figureLine), "", b.why, "");
        if (b.afterwards) push(b.afterwards, "");
        if (b.otherwise) push(b.otherwise, "");
        break;
      case "distribution":
        push("### Range of outcomes", `\`${sparkline(b.bins.map((x) => x.share))}\`  from ${money(sig(b.bins[0].from, 2), b.currency)} to ${money(sig(b.bins[b.bins.length - 1].to, 2), b.currency)}`, "",
          `Middle outcome ${money(b.marks.p50, b.currency)}; half of outcomes fall between ${money(b.marks.p25, b.currency)} and ${money(b.marks.p75, b.currency)}; chance of ending behind ${pct(b.pLoss)}.`, "", b.note, "");
        break;
      case "cashflow":
        push("### Cash over time", `Middle path by month: \`${sparkline(b.p50)}\``, "",
          `Most cash tied up: ${money(b.peak.typical, b.currency)} typically, ${money(b.peak.bad, b.currency)} in a bad case. ${b.paybackMonth !== null ? `Back to zero by month ${b.paybackMonth} on the middle path.` : "Not back to zero within the horizon on the middle path."}`, "", b.note, "");
        break;
      case "evidence": {
        push(`### What "${b.title}" rests on`, "");
        const shown = b.compact ? b.inputs.filter((i) => i.basis === "open" || i.basis === "evidence" || i.basis === "user" || i.basis === "choice" || i.basis === "tested" || i.aside !== undefined) : b.inputs;
        for (const i of shown) {
          if (i.basis === "open") { push(`- **${capital(i.label)}:** not known. Nothing was assumed in its place.`); if (i.aside) push(`  - ${i.aside}`); continue; }
          const flags = [i.stale ? "the newest report is old" : "", i.conflictsWithPrior && !i.conflict ? "the sources are far from what is typical, and the range allows for either" : ""].filter(Boolean);
          push(`- **${capital(i.label)}:** ${i.value}${i.range ? ` (${i.range})` : ""}. ${capital(i.basisLabel)}${flags.length ? `; ${flags.join("; ")}` : ""}.`);
          if (i.conflict) push(`  - ${i.conflict}`);
          for (const s of i.sources) push(`  - ${s.stance === "refutes" ? "Against: " : ""}"${s.quote}" (${s.title}, ${s.origin}${s.published ? `, ${s.published}` : ""}; ${s.kind})`);
          if (i.aside) push(`  - ${i.aside}`);
        }
        const rest = b.inputs.length - shown.length;
        if (rest > 0) push(`- Plus ${rest} ${rest === 1 ? "figure" : "figures"} taken as typical or assumed.`);
        push("");
        if (b.bar.atStake) push(`With ${b.bar.atStake} before the first exit, the evidence ${b.bar.met ? "is enough" : "is not enough"}${b.bar.gaps.length ? `: ${b.bar.gaps.join("; ")}` : ""}.`, "");
        if (b.cautions.length) push(...b.cautions, "");
        break;
      }
      case "sensitivity":
        push("### What moves the result most", ...b.rows.map((x) => `- **${capital(x.label)}:** from ${money(x.low, b.currency)} when low to ${money(x.high, b.currency)} when high`), "", b.note, "");
        break;
      case "fit": {
        const lines = [
          ...b.owned.map((o) => `- You have: ${o.description} (${o.resource}${o.status === "inferred" ? ", inferred, not confirmed" : ""})`),
          ...b.edges.map((e) => `- Your edge: ${e}`),
          ...b.missing.map((m) => `- You lack: ${m.description}${m.acquire ? ` (${m.acquire})` : ""}`),
          ...b.eligibility.map((e) => `- ${e.confirmed ? "Confirmed" : "Not confirmed, and never assumed"}: ${e.description}`),
          ...b.blockers.map((x) => `- Closed to you: ${x}`),
        ];
        if (lines.length) push("### How it fits you", ...lines, "");
        break;
      }
      case "portfolio":
        push("## Taken together", ...b.figures.map(figureLine), "");
        if (b.shared.length) push(...b.shared.map((s) => `- They can go wrong together through ${s.risk}: ${list(s.titles)}.`), "");
        if (b.leftOut.length) push(...b.leftOut.map((l) => `- Left out: ${l.title}, because ${l.because}.`), "");
        break;
      case "question":
        if (!out.includes("## What I need from you")) push("## What I need from you", "");
        push(`- **${b.text}**${b.unit ? ` (${b.unit.replace("/", " per ")})` : ""} ${b.why}${b.worth ? ` Knowing is worth about ${b.worth}.` : ""}`, "");
        break;
      case "forecasts":
        push("## What I expect, to be checked later", ...b.items.map((f) => `- ${f.subject}. ${f.statement}${f.due ? ` Known by ${f.due}.` : ""}`), "", b.note, "");
        break;
      case "profile":
        push("## What I took as given about you", ...b.inputs.map((i) => `- **${i.label}:** ${i.value} (${i.status})${i.status === "confirmed" ? "" : `. ${i.why}`}`), "");
        if (b.resources.length) push(`What you have, as I understood it: ${list(b.resources.map((x) => `${x.label}${x.status === "inferred" ? " (inferred)" : ""}`))}.`, "");
        break;
      case "activity": {
        push("## How I got here", ...b.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.detail}`), "");
        const res = b.research;
        push(`Sources: ${res.queries} searches, ${res.documents} documents read, ${res.findings} findings kept after checking each quote against its page, ${res.rejected} refused.`, "");
        if (b.cautions.length) push("Pages read with suspicion:", ...b.cautions.map((c) => `- ${c}`), "");
        break;
      }
      case "approval": {
        const state = b.status === "waiting" ? "Waiting for your yes" : b.status === "approved" ? (b.outcome ? (b.outcome.ok ? "Done, as you approved" : "Approved, but it did not go through") : "Approved") : b.status === "declined" ? "Declined, nothing was done" : "Lapsed, nothing was done";
        // The first line says what it would do; the lines under it are the request itself, kept as they are.
        const [first = "", ...rest] = b.summary.split("\n");
        push(`**${state}:** ${first}`, "");
        const payload = rest.join("\n").trim();
        if (payload) push(...payload.split("\n").map((line) => `    ${line}`), "");
        if (b.outcome?.answer) push("What came back (outside text, quoted as it was):", ...b.outcome.answer.split("\n").slice(0, 40).map((l) => `> ${l}`), "");
        break;
      }
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}


// The attacks. Each audit is one way an attractive-looking opportunity turns out to be wrong; each reads only
// the genome, the simulation and the world model, and none can be argued with.
//
// A finding is one of three things, and each word is held to what it does (tests/verify.test.ts):
// - "block" stops the opportunity.
// - "warn" is something the numbers cannot allow for. With one standing the verdict is never a go-ahead without
//   condition; `WARNING` says what each does instead.
// - "note" is said and moves no verdict by itself, because the numbers already allow for it, and it says where.

import type { Genome } from "../genome/types.ts";
import { cohortWords, type Fit, type Grounding, type SetAside } from "../genome/ops.ts";
import type { SimResult } from "../econ/simulate.ts";
import type { Swing } from "../econ/sensitivity.ts";
import type { World } from "../world/world.ts";
import type { DecisionInputs } from "../profile/types.ts";
import { day } from "../core/util.ts";
import type { AuditFinding, EvidenceBar } from "./types.ts";

export type AuditInput = {
  genome: Genome;
  fit: Fit;
  grounded: Grounding[];
  /** Figures only sellers vouch for, which grounding kept out of the estimate. */
  setAside?: SetAside[];
  open: string[];
  sim: SimResult | null;
  swings: Swing[];
  world: World;
  inputs: DecisionInputs;
  now: string;
};

/**
 * What a warning does to a verdict that would otherwise be a go-ahead. "ask": the person has to say first. "watch":
 * nothing is committed until it is settled. "doubt": the picture may be incomplete, so the most that is advised is
 * a first stage that can be undone. Every audit that can warn is listed; a warning from any other is an error.
 */
export const WARNING: Record<string, "ask" | "watch" | "doubt"> = {
  eligibility: "ask", capacity: "ask", liquidity: "ask", "affordable-loss": "ask",
  enabler: "watch", "kill-condition": "watch",
  persistence: "doubt", "missing-cost": "doubt", "too-good": "doubt",
};

export const money = (v: number, currency: string): string => {
  const a = Math.abs(v);
  const digits = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return `${v < 0 ? "−" : ""}${currency} ${a.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 })}`;
};

/** Verified evidence behind a claim, by the kind of source. */
function kindsBehind(world: World, claim: string): string[] {
  const c = world.claims.get(claim);
  if (!c || c.retractedAt) return [];
  return c.evidence.filter((e) => e.verified).map((e) => world.sources.get(e.sourceId)?.kind ?? "unknown");
}

export function audit(a: AuditInput): AuditFinding[] {
  const { genome: g, fit, grounded, sim, world, inputs, now } = a;
  const out: AuditFinding[] = [];
  const add = (audit: string, severity: AuditFinding["severity"], text: string, extra: Partial<AuditFinding> = {}): void => {
    if (severity === "warn" && !(audit in WARNING)) throw new Error(`audit "${audit}" warns, and nothing says what its warning does`);
    out.push({ audit, severity, text, ...extra });
  };
  const cur = g.currency;

  // Can this person do it at all?
  for (const b of fit.blockers) add("feasibility", "block", `Not open to you: ${b}.`);
  for (const e of fit.eligibility) if (!e.confirmed) add("eligibility", "warn", `Whether you are allowed is not confirmed: ${e.description}.`);

  // Is it still possible, and has anything ended it?
  for (const c of g.enablers) {
    const h = world.holds(c, now);
    if (h === false) add("enabler", "block", `What makes this possible does not hold: ${c.text}.`, { claim: c.claim });
    else if (h === "unknown") add("enabler", "warn", `Nothing confirms what makes this possible: ${c.text}.`, { claim: c.claim });
  }
  for (const c of g.killConditions) {
    const p = world.probability(c, now);
    if (p !== null && p >= 0.7) add("kill-condition", "block", `A condition that ends it appears to hold: ${c.text}.`, { claim: c.claim });
    else if (p !== null && p >= 0.3) add("kill-condition", "warn", `A condition that would end it may hold (about ${Math.round(p * 100)}%): ${c.text}.`, { claim: c.claim });
  }
  const today = day(now);
  if (g.timing?.closes && day(g.timing.closes) < today) add("expiry", "block", `The window closed on ${day(g.timing.closes)}.`);
  if (g.timing?.opens && day(g.timing.opens) > today) add("expiry", "note", `Nothing can be earned before ${day(g.timing.opens)}.`);

  // Why has nobody closed the gap?
  if (g.persistence.length === 0) add("persistence", "warn", "Nothing explains why others have not already taken this. Unexplained profit is usually a missing cost.");
  else {
    const mine = new Set(fit.owned.map((o) => o.requirement));
    const through = g.persistence.filter((b) => b.requirement === undefined || mine.has(b.requirement));
    if (through.length === 0) add("persistence", "warn", "The barriers that protect it are ones you do not hold a way through, so you would compete on equal terms with everyone else.");
    for (const b of g.persistence) {
      if (!b.claim) continue;
      const c = world.credence(b.claim, now);
      if (c && c.p < 0.3) add("persistence", "warn", `The barrier it rests on looks false: ${b.text}`, { claim: b.claim });
    }
  }

  // Are the costs all there?
  const outflows = g.cashflow.filter((l) => l.kind === "outflow");
  const categories = new Set(outflows.map((l) => l.category));
  const hasRevenue = g.cashflow.some((l) => l.kind === "inflow");
  if (outflows.length === 0 && g.effort.length === 0) add("missing-cost", "block", "It lists no costs and none of your time. Nothing real is free.");
  else {
    if (g.effort.length === 0) add("missing-cost", "warn", "None of your own time is counted.");
    if (hasRevenue && !categories.has("acquisition") && g.effort.length === 0) add("missing-cost", "warn", "Nothing is counted for finding customers.");
    if ((g.involves ?? []).includes("inventory") && !categories.has("working-capital") && !outflows.some((l) => /stock|inventory|purchase|goods/i.test(l.name))) add("missing-cost", "warn", "It holds stock but counts no money tied up in it.");
    if (["spatial-arbitrage", "intermediation", "capacity-utilisation"].includes(g.mechanism.kind) && !categories.has("fees")) add("missing-cost", "warn", "It sells through a marketplace or a middleman but counts no fees.");
  }

  // Evidence behind the numbers.
  const byQuantity = new Map(grounded.map((x) => [x.quantity, x]));
  const aside = new Map((a.setAside ?? []).map((x) => [x.quantity, x]));
  const top = new Set(a.swings.slice(0, 3).map((s) => s.quantity));
  for (const [name, q] of Object.entries(g.quantities)) {
    if (q.formula !== undefined) continue;
    const gr = byQuantity.get(name), sa = aside.get(name);
    // A figure only a seller vouches for was kept out of the estimate. That is said, and it is no reason to stop:
    // what the estimate rests on instead (what is typical, the person's own test, or nothing yet) decides.
    if (sa && q.basis !== "tested" && q.basis !== "user") add("promotional-only", "note", `The only figure found for "${q.label}" comes from someone with something to sell, so it was set aside and is no part of the estimate.`, { quantity: name, claim: sa.claim });
    if (gr) {
      // The person's own test, done as far as the plan asks, is support of another kind: it comes from no seller and
      // from no single page.
      if (q.basis === "tested") { /* measured by the person */ }
      // The four below are notes: each is already in the numbers, and says where.
      else if (gr.origins < 2 && q.critical) add("single-origin", "note", `"${q.label}" rests on a single independent source. The unfavourable case takes it at a bad value, and the verdict has to hold there too. With enough at stake, a second source or a test of your own is asked for first.`, { quantity: name, claim: gr.claim });
      if (gr.stale) add("stale", "note", `The evidence for "${q.label}" is old enough that it may no longer hold. Its range is wider for that.`, { quantity: name, claim: gr.claim });
      if (gr.conflictsWithPrior) add("base-rate", "note", `What the sources say about "${q.label}" is far from what is typical for this kind of venture, and the two cannot both be right. The estimate weighs which is the likelier to be wrong, and its range allows for either.`, { quantity: name, claim: gr.claim });
    } else if (!sa && (q.basis === "assumption" || q.basis === "reference-class") && (q.critical || top.has(name)) && q.dist) {
      add("unmeasured", "note",
        q.basis === "assumption" ? `The result leans on "${q.label}", which is an assumption nobody has measured. The unfavourable case takes it at a bad value, and the verdict has to hold there too.` : q.cohort !== undefined ? `"${q.label}" is what is typical when you start with ${cohortWords(g, q)}. Nobody has measured yours.`
        : `"${q.label}" is taken from what is typical for this kind of venture, not from this case.`, { quantity: name });
    }
  }
  const keys = new Set(Object.values(g.quantities).map((q) => q.claim).concat(g.enablers.map((c) => c.claim), g.killConditions.map((c) => c.claim)).filter((k): k is string => !!k));
  // Figures that are pooled and disagree widen the estimate's range; a figure that was left out moves nothing.
  // Where the figures pooled into an estimate contradict each other, the unfavourable case does not take the
  // estimate as measured (docs/adr/0017-one-report.md), and the note says so.
  const unsettled = new Set(grounded.filter((x) => x.contradicted).map((x) => x.claim));
  for (const c of world.contradictions(now)) if (keys.has(c.key)) add("contradiction", "note", `Sources disagree: ${c.detail}${unsettled.has(c.key) ? ". The unfavourable case takes the figure at a bad value, and the verdict has to hold there too" : ""}`, { claim: c.key });

  if (sim) {
    const s = sim.summary;
    // Does it fit the person's time and money?
    const weekly = s.meanHours / (g.horizonMonths * 4.345);
    if (weekly > inputs.weeklyHours.value * 1.1) add("capacity", inputs.weeklyHours.status === "confirmed" ? "block" : "warn", `It needs about ${Math.round(weekly)} hours a week on average; you have ${inputs.weeklyHours.status === "confirmed" ? "" : "an assumed "}${Math.round(inputs.weeklyHours.value)}.`);
    if (s.peakCapitalP90 > 0) {
      if (inputs.liquidCapital.status === "unknown") add("liquidity", "warn", `It can tie up as much as ${money(Number(s.peakCapitalP90.toPrecision(2)), cur)} in a bad case before it pays back, and I do not know how much you could put to work, so I cannot allow for the risk to you.`);
      else if (s.peakCapitalP90 > inputs.liquidCapital.value) add("liquidity", "block", `It can tie up as much as ${money(s.peakCapitalP90, cur)}; you have ${money(inputs.liquidCapital.value, cur)}.`);
      // A loss the person can or cannot afford is a loss of money. Their hours are counted elsewhere.
      if (inputs.affordableLoss.status !== "unknown" && -s.cashCvar10 > inputs.affordableLoss.value) add("affordable-loss", inputs.affordableLoss.status === "confirmed" ? "block" : "warn", `In the worst tenth of outcomes it loses about ${money(-s.cashCvar10, cur)}, more than the ${money(inputs.affordableLoss.value, cur)} you ${inputs.affordableLoss.status === "confirmed" ? "said you can afford to lose" : "are assumed to be able to lose"}.`);
    }
    // Is it too good?
    const put = -Object.entries(sim.byCategory).filter(([, v]) => v < 0).reduce((t, [, v]) => t + v, 0);
    const measured = Object.values(g.quantities).some((q) => q.critical && (q.basis === "evidence" || q.basis === "user" || q.basis === "tested"));
    if (s.meanNpv > 0 && put > 0 && s.meanNpv / put > 3) add("too-good", "warn", `It returns more than three times everything put in (${money(s.meanNpv, cur)} on ${money(put, cur)} of cost and time). Gaps that wide rarely stay open; look for what is missing.`);
    if (s.meanNpv > 0 && s.pLoss < 0.03 && !measured) add("too-good", "warn", "It almost never loses, yet none of the inputs that matter has been measured.");
    if (s.pNeverPaysBack > 0.5 && s.meanNpv > 0) add("payback", "note", "In more than half the outcomes the money put in does not come back within the horizon; the average is carried by a few good ones.");
  }
  return out;
}

/** A year of the hours the person has spare: what the hours an opportunity asks for are held against. */
export const SPARE_WEEKS = 52;

/**
 * How much evidence the stakes call for. What is at stake is what the person commits before their first chance to
 * stop: the money they would lose in a bad outcome, held against their capital, and the hours they put in, held
 * against a year of the hours they have spare. The larger of the two shares sets how much independent confirmation
 * the inputs that matter must have. Hours are not priced: the share of a year is the same whatever an hour is worth.
 */
export function evidenceBar(a: AuditInput, stake: { cash: number; hours: number } | null): EvidenceBar {
  const { genome: g, grounded, world, inputs } = a;
  const known = inputs.liquidCapital.status !== "unknown" && inputs.liquidCapital.value > 0;
  const share = known && stake !== null ? stake.cash / inputs.liquidCapital.value : null;
  const timeShare = stake !== null && inputs.weeklyHours.value > 0 ? stake.hours / (inputs.weeklyHours.value * SPARE_WEEKS) : null;
  const cash = a.sim?.summary.peakCapitalP90 ?? 0;
  const of = (x: number): EvidenceBar["tier"] => (x > 0.2 ? 2 : x >= 0.05 ? 1 : 0);
  const byMoney: EvidenceBar["tier"] = share === null ? (cash > 0 ? 1 : 0) : of(share);
  const tier = Math.max(byMoney, timeShare === null ? 0 : of(timeShare)) as EvidenceBar["tier"];
  const gaps: string[] = [], gapQuantities: string[] = [];
  const gap = (name: string, text: string): void => { gaps.push(text); gapQuantities.push(name); };
  const byQuantity = new Map(grounded.map((x) => [x.quantity, x]));
  const aside = new Set((a.setAside ?? []).map((x) => x.quantity));
  const demand = (name: string, label: string): boolean => /conversion|share|demand|utilisation|sell_through|uptake/i.test(`${name} ${label}`);
  let demandValidated = false;
  const demandInputs: string[] = [];
  for (const [name, q] of Object.entries(g.quantities)) {
    if (q.formula !== undefined || !q.critical) continue;
    if (demand(name, q.label)) demandInputs.push(name);
    // What the person said stands as said, and a number the plan picked is a decision, not an estimate.
    if (q.basis === "user" || q.basis === "choice") continue;
    // A test of the person's own, as large as the plan asks for, is what the gaps below ask for. A count of real
    // people who said yes or no is demand tested with real buyers; a figure read off listings is not.
    if (q.basis === "tested") { if (q.tested?.trials !== undefined && demand(name, q.label)) demandValidated = true; continue; }
    const gr = byQuantity.get(name);
    const kinds = gr ? kindsBehind(world, gr.claim) : [];
    const credible = kinds.filter((k) => k !== "promotional");
    const tested = kinds.includes("experiment");
    if (tested && demand(name, q.label)) demandValidated = true;
    if (gr && credible.length === 0) gap(name, `"${q.label}" has no credible source`);
    else if (!gr && q.basis === "assumption") gap(name, aside.has(name) ? `"${q.label}" has only a seller's figure behind it, which is not counted; it needs an independent source or a test of your own` : `"${q.label}" is a bare assumption`);
    else if (!gr && tier >= 1 && q.cohort !== undefined) gap(name, `"${q.label}" is only what is typical when you start with ${cohortWords(g, q)}; with this much at stake it needs a test of your own`);
    else if (!gr && tier >= 1) gap(name, aside.has(name)
      ? `"${q.label}" has only a seller's figure behind it, which is not counted, so it rests on what is typical elsewhere; with this much at stake it needs an independent source or a test of your own`
      : `"${q.label}" is only what is typical elsewhere; with this much at stake it needs a source or a test of your own`);
    else if (gr && tier >= 1 && gr.origins < 2 && !tested) gap(name, `"${q.label}" needs a second independent source or a test of your own`);
  }
  if (tier === 2 && !demandValidated) {
    gaps.push("with this much at stake, demand has to be tested with real buyers first");
    for (const n of demandInputs) if (!gapQuantities.includes(n)) gapQuantities.push(n);
  }
  return { tier, atRiskShare: share, stake: stake?.cash ?? null, hours: stake?.hours ?? null, timeShare,
    outlay: stake ? stake.cash + stake.hours * (inputs.hourlyValue.status === "unknown" ? 0 : inputs.hourlyValue.value) : null, met: gaps.length === 0, gaps, gapQuantities };
}

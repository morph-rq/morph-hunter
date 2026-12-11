// The discovery laboratory: several independent ways of arriving at candidate opportunities. Each strategy
// only proposes; whether a candidate is real is decided later by research and verification. Strategies read the
// person's resources and the world model, never a list of industries.

import type { Genome } from "../genome/types.ts";
import type { Profile, Resource } from "../profile/types.ts";
import type { World } from "../world/world.ts";
import type { Signal } from "../world/types.ts";
import { instantiate, type Binding } from "../genome/templates.ts";
import { complements, matchResource, recombine, similarity } from "../genome/ops.ts";
import { day, daysBetween } from "../core/util.ts";

export type Candidate = {
  genome: Genome;
  /** Which strategy proposed it. */
  strategy: string;
  /** One sentence on what set it off, in words the person can check. */
  why: string;
};

export type Dropped = { title: string; strategy: string; because: string };

export type DiscoverInput = { profile: Profile; world: World; now: string; currency: string };

export type Strategy = {
  id: string;
  name: string;
  /** What the strategy looks for, in one line. */
  looksFor: string;
  run(input: DiscoverInput, soFar: Candidate[], drop: (d: Dropped) => void): Candidate[];
};

const make = (template: string, binding: Binding, input: DiscoverInput, strategy: string, why: string): Candidate =>
  ({ genome: instantiate(template, binding, input.currency, strategy, why), strategy, why });

/** How an idle thing is usually rented: by which unit, and how many of them a month are plausibly spare. */
function rentalTerms(r: Resource): { unit: string; capacity: number } {
  if (r.kind === "compute") return { unit: "hour", capacity: 400 };
  if (/^asset\.(space|property|room|kitchen|workshop|storage)/.test(r.tag)) return { unit: "day", capacity: 20 };
  return { unit: "day", capacity: 12 };
}

/** Start from what the person has: spare capacity is rented, a skill is packaged, an audience is offered something. */
const fromResources: Strategy = {
  id: "resources",
  name: "From what you have",
  looksFor: "Things the person owns, knows or reaches that others would pay to use.",
  run(input) {
    const out: Candidate[] = [];
    for (const r of input.profile.resources) {
      if (r.kind === "compute" || r.kind === "asset") {
        const t = rentalTerms(r);
        out.push(make("capacity-rental", { asset: r.label, tag: r.tag, unit: t.unit, capacity: t.capacity, capacityAssumed: 1 }, input, this.id, `You said you have ${article(r.label)} ${r.label}.`));
      } else if (r.kind === "skill") {
        out.push(make("skill-service", { skill: r.label, tag: r.tag }, input, this.id, `You said you can do ${r.label}.`));
      } else if (r.kind === "audience" && r.value !== undefined && r.value > 0) {
        out.push(make("audience-product", { audience: r.label, tag: r.tag, size: r.value }, input, this.id, `You said you reach ${Math.round(r.value).toLocaleString("en")} people.`));
      }
    }
    return out;
  },
};

const article = (label: string): string => (/^[aeiou]/i.test(label) ? "an" : "a");
const text = (s: Signal, slot: string): string | undefined => { const v = s.slots[slot]; return v === undefined || v === "" ? undefined : String(v); };

/** A rule, a technology or a shift in demand changes who needs what. Each recorded signal is read for who gains. */
const fromSignals: Strategy = {
  id: "signals",
  name: "From what is changing",
  looksFor: "New rules, technologies that made something cheap, and demand that appeared.",
  run(input, _soFar, drop) {
    const out: Candidate[] = [];
    const today = day(input.now);
    for (const s of input.world.signals.values()) {
      if (s.kind === "price") continue;
      if (s.closes && day(s.closes) < today) { drop({ title: s.title, strategy: this.id, because: `its window closed on ${day(s.closes)}` }); continue; }
      if (s.kind === "regulation") {
        const rule = text(s, "rule"), who = text(s, "who"), task = text(s, "task");
        if (!rule || !who || !task) { drop({ title: s.title, strategy: this.id, because: "the report does not say who must do what" }); continue; }
        const months = s.closes ? Math.max(1, Math.round(daysBetween(input.now, s.closes) / 30.44)) : Number(s.slots.windowMonths ?? 9);
        const b: Binding = { rule, who, task, windowMonths: months, signalClaim: s.claim };
        if (text(s, "tag")) b.tag = text(s, "tag")!;
        if (s.opens) b.opens = day(s.opens);
        if (s.closes) b.closes = day(s.closes);
        out.push(make("requirement-service", b, input, this.id, `A rule change was reported: ${s.title}.`));
      } else if (s.kind === "technology") {
        const job = text(s, "job"), buyer = text(s, "buyer"), technology = text(s, "technology");
        if (!job || !buyer || !technology) { drop({ title: s.title, strategy: this.id, because: "the report does not say which job became cheap for whom" }); continue; }
        const b: Binding = { job, buyer, technology, signalClaim: s.claim };
        if (text(s, "tag")) b.tag = text(s, "tag")!;
        out.push(make("cost-collapse-service", b, input, this.id, `A cost fell: ${s.title}.`));
      } else if (s.kind === "demand") {
        const tag = text(s, "tag"), buyer = text(s, "buyer");
        const mine = tag ? matchResource(input.profile, tag) : undefined;
        if (!tag || !buyer || !mine) { drop({ title: s.title, strategy: this.id, because: tag ? `it calls for ${tag.split(".").slice(1).join(" ") || tag}, which you have not mentioned` : "the report does not say what is wanted" }); continue; }
        out.push(make("skill-service", { skill: mine.label, tag: mine.tag, buyer, slug: `${mine.label} for ${buyer}` }, input, this.id, `Demand was reported: ${s.title}.`));
      }
    }
    return out;
  },
};

/** The same thing priced differently in two places. Only reported prices are compared; nothing is assumed. */
const fromPriceGaps: Strategy = {
  id: "price-gaps",
  name: "From prices that disagree",
  looksFor: "One good reported at clearly different prices in two markets.",
  run(input, _soFar, drop) {
    const byGood = new Map<string, { market: string; claim: string; median: number }[]>();
    for (const s of input.world.signals.values()) {
      if (s.kind !== "price") continue;
      const good = text(s, "good"), market = text(s, "market");
      const est = input.world.estimate(s.claim, input.now);
      if (!good || !market || !est || !(est.median > 0)) continue;
      const list = byGood.get(good) ?? [];
      if (!list.some((x) => x.claim === s.claim)) list.push({ market, claim: s.claim, median: est.median });
      byGood.set(good, list);
    }
    const out: Candidate[] = [];
    for (const [good, list] of byGood) {
      list.sort((a, b) => a.median - b.median);
      const low = list[0], high = list[list.length - 1];
      if (list.length < 2 || low.market === high.market) continue;
      const ratio = high.median / low.median;
      // Below a quarter the gap is inside what fees, shipping and returns usually take.
      if (ratio < 1.25) { drop({ title: `${good}: ${low.market} against ${high.market}`, strategy: this.id, because: `the gap is ${Math.round((ratio - 1) * 100)}%, inside what fees and shipping usually take` }); continue; }
      out.push(make("resale-arbitrage", { good, buyMarket: low.market, sellMarket: high.market, buyClaim: low.claim, sellClaim: high.claim }, input, this.id,
        `${good} is reported at about ${Math.round(low.median)} on ${low.market} and ${Math.round(high.median)} on ${high.market}.`));
    }
    return out;
  },
};

/**
 * One opportunity can supply what another needs. Where the person lacks something a candidate requires and
 * another candidate produces it, the two are joined into one plan.
 */
const byCombining: Strategy = {
  id: "combine",
  name: "By joining two",
  looksFor: "A first step that produces what a second step needs and the person lacks.",
  run(input, soFar) {
    const out: Candidate[] = [];
    for (const first of soFar) {
      for (const second of soFar) {
        if (first === second || first.genome.lineage.operator === "recombine" || second.genome.lineage.operator === "recombine") continue;
        const gives = complements(first.genome, second.genome)
          .map((id) => second.genome.requirements.find((r) => r.id === id)!)
          .filter((r) => !matchResource(input.profile, r.tag));
        if (gives.length === 0) continue;
        const delay = Math.max(1, first.genome.stages[0] ? first.genome.stages[0].from + first.genome.stages[0].months : 3);
        const joined = recombine(first.genome, second.genome, delay);
        if (!joined) continue;
        out.push({ genome: { ...joined, lineage: { ...joined.lineage, strategy: this.id } }, strategy: this.id, why: `The first gives you ${gives.map((r) => r.description).join(" and ")}, which the second needs and you do not have yet.` });
      }
    }
    return out;
  },
};

export const STRATEGIES: Strategy[] = [fromResources, fromSignals, fromPriceGaps, byCombining];

export type Discovery = { candidates: Candidate[]; dropped: Dropped[]; byStrategy: Record<string, number> };

/** Run every strategy and keep a varied set: an exact repeat or a near copy of something already kept is dropped. */
export function discover(input: DiscoverInput, strategies: Strategy[] = STRATEGIES, alike = 0.85): Discovery {
  const candidates: Candidate[] = [], dropped: Dropped[] = [], byStrategy: Record<string, number> = {};
  for (const strategy of strategies) {
    byStrategy[strategy.id] = 0;
    for (const c of strategy.run(input, candidates, (d) => dropped.push(d))) {
      const twin = candidates.find((k) => k.genome.id === c.genome.id || similarity(k.genome, c.genome) >= alike);
      if (twin) { dropped.push({ title: c.genome.title, strategy: strategy.id, because: `it is nearly the same as "${twin.genome.title}"` }); continue; }
      candidates.push(c);
      byStrategy[strategy.id]++;
    }
  }
  return { candidates, dropped, byStrategy };
}

/**
 * What to look for in the world on this person's behalf: developments that touch what they know, own or do.
 * The queries go to whatever search sources are configured; what comes back is ingested as signals.
 */
export function scanQueries(profile: Profile, region?: string): string[] {
  const out: string[] = [];
  const where = region ? ` ${region}` : "";
  for (const r of profile.resources) {
    if (r.kind === "skill") out.push(`${r.label} new rule requirement deadline${where}`, `${r.label} demand small businesses${where}`, `${r.label} cheaper automation`);
    else if (r.kind === "compute" || r.kind === "asset") out.push(`${r.label} rental demand${where}`, `${r.label} resale price`);
    else if (r.kind === "audience") out.push(`${r.label} paid products`);
    else if (r.kind === "business") out.push(`${r.label} new rule requirement${where}`, `${r.label} cost falling technology`);
  }
  out.push(`new regulation small business deadline${where}`, "price difference between marketplaces", "technology made cheaper service");
  return [...new Set(out)].slice(0, 16);
}


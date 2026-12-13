// What can be done with a genome: check it, bind it to a person, ground it in the world model, vary it, combine it.
// These are the operators the discovery lab composes. See docs/adr/0004-opportunity-genome.md.

import type { Genome, GenomeDraft, Lineage, Quantity, Requirement } from "./types.ts";
import { BARRIERS, MECHANISMS } from "./types.ts";
import type { Profile, Resource } from "../profile/types.ts";
import type { World } from "../world/world.ts";
import { type Dist, distQuantile, validateDist } from "../econ/dist.ts";
import { pool } from "./pool.ts";
import { dependencies, parse } from "../econ/expr.ts";
import { BUILTINS, quantityOrder, streamLabel } from "../econ/simulate.ts";
import { contentId } from "../core/util.ts";


export function finalise(draft: GenomeDraft, lineage: Lineage): Genome {
  const id = contentId("g", { draft, template: lineage.template, bindings: lineage.bindings, parents: lineage.parents });
  return { ...draft, id, lineage };
}

/** Leaf quantities that have no value yet. A genome with open quantities cannot be simulated. */
export function openQuantities(genome: Genome): string[] {
  return Object.entries(genome.quantities).filter(([, q]) => q.formula === undefined && q.dist === undefined).map(([name]) => name);
}

/** Every world-model claim the genome rests on. */
export function claimKeys(genome: Genome): string[] {
  const keys = new Set<string>();
  for (const q of Object.values(genome.quantities)) if (q.claim) keys.add(q.claim);
  for (const c of [...genome.enablers, ...genome.killConditions]) keys.add(c.claim);
  for (const b of genome.persistence) if (b.claim) keys.add(b.claim);
  return [...keys];
}

/** Structural problems. An empty list means the genome can be handed to the simulator once it has no open quantities. */
export function validate(genome: Genome): string[] {
  const problems: string[] = [];
  const names = new Set(Object.keys(genome.quantities));
  const known = (n: string): boolean => names.has(n) || (BUILTINS as readonly string[]).includes(n);
  if (!genome.title.trim()) problems.push("no title");
  if (!(MECHANISMS as readonly string[]).includes(genome.mechanism.kind)) problems.push(`unknown mechanism "${genome.mechanism.kind}"`);
  if (!(genome.horizonMonths >= 1 && genome.horizonMonths <= 240)) problems.push("horizonMonths must be between 1 and 240");
  for (const b of genome.persistence) if (!(BARRIERS as readonly string[]).includes(b.kind)) problems.push(`unknown barrier "${b.kind}"`);
  for (const [name, q] of Object.entries(genome.quantities)) {
    if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name)) problems.push(`quantity name "${name}" is not a valid identifier`);
    if ((BUILTINS as readonly string[]).includes(name) || name === "t") problems.push(`quantity name "${name}" is reserved`);
    if (q.dist && q.formula !== undefined) problems.push(`quantity "${name}" has both a distribution and a formula`);
    if (q.dist) { const p = validateDist(q.dist); if (p) problems.push(`quantity "${name}": ${p}`); }
    if (q.formula !== undefined) {
      try { for (const d of dependencies(q.formula)) if (!known(d)) problems.push(`quantity "${name}" reads unknown "${d}"`); }
      catch (e) { problems.push(`quantity "${name}": ${(e as Error).message}`); }
    }
  }
  if (problems.length === 0) { try { quantityOrder(genome); } catch (e) { problems.push((e as Error).message); } }
  const expr = (where: string, src: string, allowTime: boolean): void => {
    try {
      parse(src);
      for (const d of dependencies(src)) {
        if (d === "t") { if (!allowTime) problems.push(`${where} may not read t`); continue; }
        if (!known(d)) problems.push(`${where} reads unknown "${d}"`);
      }
    } catch (e) { problems.push(`${where}: ${(e as Error).message}`); }
  };
  if (genome.cashflow.length === 0) problems.push("no cash-flow lines");
  for (const l of genome.cashflow) {
    expr(`cash line "${l.name}"`, l.amount, true);
    if (l.from < 0 || (l.to !== undefined && l.to < l.from)) problems.push(`cash line "${l.name}" has a bad month range`);
  }
  for (const e of genome.effort) expr(`effort "${e.name}"`, e.hoursPerMonth, true);
  const reqIds = new Set<string>();
  for (const r of genome.requirements) {
    if (reqIds.has(r.id)) problems.push(`requirement id "${r.id}" is used twice`);
    reqIds.add(r.id);
    for (const [qn, rep] of Object.entries(r.ifOwned ?? {})) {
      if (!names.has(qn)) problems.push(`requirement "${r.id}" replaces unknown quantity "${qn}"`);
      if (rep.dist) { const p = validateDist(rep.dist); if (p) problems.push(`requirement "${r.id}" → "${qn}": ${p}`); }
      if (rep.formula !== undefined) expr(`requirement "${r.id}" → "${qn}"`, rep.formula, false);
    }
  }
  for (const b of genome.persistence) if (b.requirement && !reqIds.has(b.requirement)) problems.push(`barrier points at unknown requirement "${b.requirement}"`);
  for (const s of genome.stages) {
    if (s.passIf !== undefined) expr(`stage "${s.id}" passIf`, s.passIf, false);
    if (s.pSuccess !== undefined) expr(`stage "${s.id}" pSuccess`, s.pSuccess, false);
    for (const r of s.resolves) if (!names.has(r)) problems.push(`stage "${s.id}" resolves unknown quantity "${r}"`);
    for (const [r, reading] of Object.entries(s.readings ?? {})) {
      if (!names.has(r) || genome.quantities[r].formula !== undefined) problems.push(`stage "${s.id}" has a reading of "${r}", which is not an input`);
      if (reading.kind === "noisy" && !(reading.relSd >= 0 && reading.relSd <= 5)) problems.push(`stage "${s.id}": the reading of "${r}" needs a relative error between 0 and 5`);
      if (reading.kind === "binomial" && typeof reading.n === "number" && !(reading.n >= 1)) problems.push(`stage "${s.id}": the reading of "${r}" needs at least one trial`);
      if (reading.kind === "binomial" && typeof reading.n === "string") expr(`stage "${s.id}" reading of "${r}"`, reading.n, false);
    }
    if (s.from < 0 || s.months < 0) problems.push(`stage "${s.id}" has a bad month range`);
  }
  for (const x of genome.experiments) {
    const q = genome.quantities[x.measures];
    if (!q) problems.push(`experiment "${x.id}" measures unknown quantity "${x.measures}"`);
    else if (q.formula !== undefined) problems.push(`experiment "${x.id}" measures a derived quantity; it must measure an input`);
    if (x.kind === "binomial" && !(x.n && x.n >= 1)) problems.push(`experiment "${x.id}" needs a number of trials`);
    if (x.kind === "noisy" && !(x.relSd && x.relSd > 0)) problems.push(`experiment "${x.id}" needs a relative error`);
    if (x.cost < 0 || x.days < 0 || x.hours < 0) problems.push(`experiment "${x.id}" has a negative cost`);
  }
  for (const l of genome.levers ?? []) {
    const q = genome.quantities[l.quantity];
    if (!q || q.formula !== undefined) problems.push(`lever "${l.id}" must set an input quantity`);
    if (l.options.length === 0) problems.push(`lever "${l.id}" has no options`);
  }
  return problems;
}

export function matchResource(profile: Profile, tag: string): Resource | undefined {
  const hit = (r: Resource): boolean => r.tag === tag || r.tag.startsWith(tag + ".");
  return profile.resources.find((r) => hit(r) && r.status === "confirmed") ?? profile.resources.find(hit);
}

export type Fit = {
  feasible: boolean;
  /** Why not, when infeasible. */
  blockers: string[];
  owned: { requirement: string; description: string; resource: string; status: "confirmed" | "inferred" }[];
  missing: { requirement: string; description: string; critical: boolean; acquire?: Requirement["acquire"] }[];
  /** Legal and eligibility conditions. Never assumed met. */
  eligibility: { requirement: string; description: string; confirmed: boolean }[];
  /** How the person's own resources change the numbers: their advantage, in words. */
  edges: string[];
};

/**
 * Bind a genome to a person. What they already hold changes the numbers (their edge), what they lack is either
 * bought, with its cost added, or makes the opportunity infeasible, and what they ruled out excludes it.
 */
export function adapt(genome: Genome, profile: Profile): { genome: Genome; fit: Fit } {
  const g: Genome = JSON.parse(JSON.stringify(genome)) as Genome;
  const fit: Fit = { feasible: true, blockers: [], owned: [], missing: [], eligibility: [], edges: [] };
  for (const req of g.requirements) {
    if (req.eligibility) {
      const r = matchResource(profile, req.tag);
      fit.eligibility.push({ requirement: req.id, description: req.description, confirmed: !!r && r.status === "confirmed" });
      continue;
    }
    const r = matchResource(profile, req.tag);
    if (r) {
      fit.owned.push({ requirement: req.id, description: req.description, resource: r.label, status: r.status });
      for (const [name, rep] of Object.entries(req.ifOwned ?? {})) {
        const q = g.quantities[name];
        // The person has the thing. They did not give this figure: it is what is usual for people who have it.
        const next: Quantity = { ...q, basis: "reference-class", cohort: req.id, note: rep.note };
        delete next.dist; delete next.formula;
        if (rep.formula !== undefined) next.formula = rep.formula; else next.dist = rep.dist;
        g.quantities[name] = next;
        fit.edges.push(`${r.label}: ${rep.note}`);
      }
    } else {
      fit.missing.push({ requirement: req.id, description: req.description, critical: req.critical, acquire: req.acquire });
      if (req.acquire) {
        g.cashflow.push({ name: `get ${req.id}`, kind: "outflow", category: "capex", amount: String(req.acquire.cost), every: "once", from: 0 });
      } else if (req.critical) {
        fit.feasible = false;
        fit.blockers.push(`needs ${req.description}, which cannot simply be bought`);
      }
    }
  }
  const limits = profile.resources.filter((r) => r.kind === "constraint");
  for (const what of g.involves ?? []) {
    const hit = limits.find((l) => l.tag === `constraint.no-${what}`);
    if (hit) { fit.feasible = false; fit.blockers.push(`involves ${what}, which you ruled out ("${hit.label}")`); }
  }
  const id = contentId("g", { from: genome.id, quantities: g.quantities, cashflow: g.cashflow });
  return { genome: { ...g, id, lineage: { ...g.lineage, operator: "adapt", parents: [genome.id], template: genome.lineage.template ?? genome.id } }, fit };
}

export type Grounding = {
  quantity: string;
  claim: string;
  origins: number;
  sources: number;
  stale: boolean;
  /** How the value was formed. */
  how: "evidence" | "prior-and-evidence";
  /** More likely than not, what the sources say and what is usual cannot both be right. */
  conflictsWithPrior: boolean;
  /** The middle of the range kept for the person's own figure. */
  median: number;
  /** What the sources say about the market, before anything else is weighed. */
  sourcesSay: number;
  /** The middle of the usual range, where there is one. */
  usual?: number;
  /** Where there is a usual range: the chance given to the sources being right about this market. */
  believed?: number;
  /** Where nothing is usual: the chance kept for the sources being wrong, which the range allows for. */
  sourcesWrong?: number;
  /** True when the range allows for the person's own figure lying away from the market's. */
  allowsForOwn: boolean;
  /** Origins whose figure was left out of the estimate because they sell the thing and someone else gave a figure. */
  leftOut: number;
  /** True when the reports the estimate is made of contradict each other (`Estimate.contradicted`). */
  contradicted?: boolean;
};

/**
 * A figure found for an input that only sellers vouch for. It is kept apart, not used: the input stays at what is
 * typical, or open where nothing is typical. `median` is the figure the sellers give. `dist` is the case as they
 * put it: the range for the person's own figure if the sellers were right about the market.
 */
export type SetAside = { quantity: string; claim: string; dist: Dist; median: number; origins: number; sources: number };

/**
 * Replace a genome's claim-backed inputs with what the world model knows. Pages describe a market, so the range
 * kept is for one person in that market and is wider than the market's own. Where the genome carries a usual
 * range, the sources are weighed against it: one weak report does not overturn it, several good ones do, and
 * where the two cannot both be right the range reaches both (src/genome/pool.ts).
 */
export function ground(genome: Genome, world: World, now?: string): { genome: Genome; grounded: Grounding[]; setAside: SetAside[] } {
  const g: Genome = JSON.parse(JSON.stringify(genome)) as Genome;
  const grounded: Grounding[] = [], setAside: SetAside[] = [];
  for (const [name, q] of Object.entries(g.quantities)) {
    if (!q.claim || q.formula !== undefined || q.basis === "user" || q.cohort !== undefined) continue;
    const est = world.estimate(q.claim, now);
    if (!est) continue;
    const claim = world.claims.get(q.claim)!;
    const usual = q.dist && q.dist.kind !== "fixed" ? q.dist : null;
    const pooled = pool({ usual, evidence: est, rate: claim.unit === "percent", backing: world.backing(q.claim, now) ?? 0.5, ...(q.ownSpread !== undefined ? { ownSpread: q.ownSpread } : {}) });
    // Someone with something to sell is the only voice: their figure is neither the estimate nor a reason to stop.
    if (world.sellerOnly(q.claim)) {
      setAside.push({ quantity: name, claim: q.claim, dist: pooled.ifSourcesRight, median: est.median, origins: est.origins, sources: est.sources });
      continue;
    }
    g.quantities[name] = { ...q, dist: pooled.dist, basis: "evidence" };
    grounded.push({
      quantity: name, claim: q.claim, origins: est.origins, sources: est.sources, stale: est.stale,
      how: usual ? "prior-and-evidence" : "evidence",
      conflictsWithPrior: pooled.cases !== null && pooled.cases.agree < 0.5,
      median: distQuantile(pooled.dist, 0.5), sourcesSay: est.median,
      ...(usual ? { usual: distQuantile(usual, 0.5) } : {}),
      ...(pooled.cases ? { believed: pooled.cases.agree + pooled.cases.sourcesRight } : {}),
      ...(pooled.sourcesWrong !== undefined ? { sourcesWrong: pooled.sourcesWrong } : {}),
      allowsForOwn: pooled.ownSpread > 0,
      ...(est.contradicted ? { contradicted: true } : {}),
      leftOut: est.leftOut,
    });
  }
  return { genome: grounded.length ? { ...g, id: contentId("g", { from: genome.id, quantities: g.quantities }) } : g, grounded, setAside };
}

/** Fix an input from something the person told us. */
/**
 * What the person is taken to start with, for a range that is the usual one for people who have it: "people
 * who already buy from you or know your work". The report and the checks name it, since the system may only have
 * inferred that the person has it.
 */
export function cohortWords(genome: Genome, q: Quantity): string {
  const req = q.cohort === undefined ? undefined : genome.requirements.find((r) => r.id === q.cohort || r.id.endsWith(`.${q.cohort}`));
  return req?.description ?? "what you have";
}

export function setQuantity(genome: Genome, name: string, value: Dist | number, note: string): Genome {
  const g: Genome = JSON.parse(JSON.stringify(genome)) as Genome;
  const q = g.quantities[name];
  if (!q || q.formula !== undefined) throw new Error(`"${name}" is not an input of this opportunity`);
  g.quantities[name] = { ...q, dist: typeof value === "number" ? { kind: "fixed", value } : value, basis: "user", note };
  return { ...g, id: contentId("g", { from: genome.id, quantities: g.quantities }) };
}

/** One variant per option of one lever. */
export function leverVariants(genome: Genome): Genome[] {
  const out: Genome[] = [];
  for (const lever of genome.levers ?? []) {
    const current = genome.quantities[lever.quantity].dist;
    for (const option of lever.options) {
      if (current?.kind === "fixed" && current.value === option) continue;
      const g: Genome = JSON.parse(JSON.stringify(genome)) as Genome;
      g.quantities[lever.quantity] = { ...g.quantities[lever.quantity], dist: { kind: "fixed", value: option } };
      g.title = `${genome.title} (${lever.label}: ${option})`;
      out.push({
        ...g, id: contentId("g", { from: genome.id, lever: lever.id, option }),
        lineage: { operator: "mutate", strategy: "lever", template: genome.lineage.template, parents: [genome.id], note: `${lever.label} set to ${option}` },
      });
    }
  }
  return out;
}

/** Can `first` hand `second` something it needs? Returns the requirement ids of `second` it would satisfy. */
export function complements(first: Genome, second: Genome): string[] {
  return second.requirements
    .filter((r) => !r.eligibility && first.produces.some((p) => p === r.tag || p.startsWith(r.tag + ".")))
    .map((r) => r.id);
}

/**
 * Join two genomes into one plan where the first produces something the second needs. The second starts `delay`
 * months in, with the produced resource counted as owned, so its numbers take the improved values. Quantities
 * keep their meaning under a prefix, and shared claims still share their draws.
 */
export function recombine(first: Genome, second: Genome, delay: number): Genome | null {
  const satisfied = complements(first, second);
  if (satisfied.length === 0 || first.id === second.id) return null;
  const pa = "a.", pb = "b.";
  const rename = (src: string, prefix: string, names: Set<string>): string =>
    src.replace(/[A-Za-z_][A-Za-z0-9_.]*/g, (id, offset: number, whole: string) => {
      if (!names.has(id)) return id;
      const before = whole[offset - 1];
      return before !== undefined && /[0-9.]/.test(before) ? id : prefix + id;
    });
  const shiftTime = (src: string): string => (delay === 0 ? src : src.replace(/\bt\b/g, `(t - ${delay})`));
  const quantities: Genome["quantities"] = {};
  const part = (g: Genome, prefix: string, owned: string[]): void => {
    const names = new Set(Object.keys(g.quantities));
    for (const [name, q0] of Object.entries(g.quantities)) {
      let q: Quantity = { ...q0 };
      if (q.formula === undefined && !q.claim) q.stream = streamLabel(g, name);
      for (const reqId of owned) {
        const rep = g.requirements.find((r) => r.id === reqId)?.ifOwned?.[name];
        if (rep) { q = { ...q, basis: "assumption", note: rep.note }; delete q.dist; delete q.formula; if (rep.formula !== undefined) q.formula = rep.formula; else q.dist = rep.dist; }
      }
      if (q.formula !== undefined) q.formula = rename(q.formula, prefix, names);
      quantities[prefix + name] = q;
    }
  };
  part(first, pa, []);
  part(second, pb, satisfied);
  const na = new Set(Object.keys(first.quantities)), nb = new Set(Object.keys(second.quantities));
  const horizon = Math.min(240, Math.max(first.horizonMonths, second.horizonMonths + delay));
  const draft: GenomeDraft = {
    title: `${first.title}, then ${second.title.charAt(0).toLowerCase()}${second.title.slice(1)}`,
    summary: `${first.summary} After ${delay} month${delay === 1 ? "" : "s"} it supplies what the second step needs: ${second.summary}`,
    mechanism: { kind: "bundling", payer: `${first.mechanism.payer}; ${second.mechanism.payer}`, job: `${first.mechanism.job}; ${second.mechanism.job}`, valueSource: `The first step produces ${satisfied.map((id) => second.requirements.find((r) => r.id === id)!.description).join(" and ")} for the second.` },
    persistence: [
      ...first.persistence.map((b) => (b.requirement ? { ...b, requirement: `1.${b.requirement}` } : b)),
      ...second.persistence.filter((b) => !b.requirement || !satisfied.includes(b.requirement)).map((b) => (b.requirement ? { ...b, requirement: `2.${b.requirement}` } : b)),
    ],
    quantities,
    cashflow: [
      ...first.cashflow.map((l) => ({ ...l, name: `1: ${l.name}`, amount: rename(l.amount, pa, na) })),
      ...second.cashflow.map((l) => ({ ...l, name: `2: ${l.name}`, amount: shiftTime(rename(l.amount, pb, nb)), from: l.from + delay, to: l.to === undefined ? undefined : l.to + delay })),
    ],
    effort: [
      ...first.effort.map((e) => ({ ...e, name: `1: ${e.name}`, hoursPerMonth: rename(e.hoursPerMonth, pa, na) })),
      ...second.effort.map((e) => ({ ...e, name: `2: ${e.name}`, hoursPerMonth: shiftTime(rename(e.hoursPerMonth, pb, nb)), from: e.from + delay, to: e.to === undefined ? undefined : e.to + delay })),
    ],
    requirements: [
      ...first.requirements.map((r) => ({ ...r, id: `1.${r.id}`, ifOwned: prefixKeys(r.ifOwned, pa, na, rename) })),
      ...second.requirements.filter((r) => !satisfied.includes(r.id)).map((r) => ({ ...r, id: `2.${r.id}`, ifOwned: prefixKeys(r.ifOwned, pb, nb, rename) })),
    ],
    produces: [...new Set([...first.produces, ...second.produces])],
    enablers: [...first.enablers, ...second.enablers],
    killConditions: [...first.killConditions, ...second.killConditions],
    stages: [
      ...first.stages.map((s) => ({ ...s, id: `1.${s.id}`, passIf: s.passIf && rename(s.passIf, pa, na), pSuccess: s.pSuccess && rename(s.pSuccess, pa, na), resolves: s.resolves.map((r) => pa + r), readings: s.readings && Object.fromEntries(Object.entries(s.readings).map(([k, r]) => [pa + k, r.kind === "binomial" && typeof r.n === "string" ? { ...r, n: rename(r.n, pa, na) } : r])) })),
      // A failed gate in the second step would stop the whole plan in this model, so its gates are left to the
      // first step: the second begins only if the first is still running.
    ],
    experiments: [
      ...first.experiments.map((x) => ({ ...x, id: `1.${x.id}`, measures: pa + x.measures })),
      ...second.experiments.map((x) => ({ ...x, id: `2.${x.id}`, measures: pb + x.measures })),
    ],
    risks: [...first.risks, ...second.risks],
    involves: [...new Set([...(first.involves ?? []), ...(second.involves ?? [])])],
    horizonMonths: horizon,
    currency: first.currency,
    domain: first.domain === second.domain ? first.domain : `${first.domain}+${second.domain}`,
  };
  return finalise(draft, {
    operator: "recombine", strategy: "complementarity", parents: [first.id, second.id],
    // Where each half's inputs came from, so a figure the person gave for one plan is found again in the joined one.
    bindings: { a: first.lineage.template ?? first.id, b: second.lineage.template ?? second.id },
    note: `the first step produces ${satisfied.join(", ")} for the second`,
  });
}

function prefixKeys(
  ifOwned: Requirement["ifOwned"], prefix: string, names: Set<string>, rename: (src: string, prefix: string, names: Set<string>) => string,
): Requirement["ifOwned"] {
  if (!ifOwned) return undefined;
  return Object.fromEntries(Object.entries(ifOwned).map(([k, v]) => [prefix + k, v.formula !== undefined ? { ...v, formula: rename(v.formula, prefix, names) } : v]));
}

/** How alike two genomes are in what they are, from 0 to 1. Used to keep the candidate set varied. */
export function similarity(a: Genome, b: Genome): number {
  const features = (g: Genome): Set<string> => new Set([
    `m:${g.mechanism.kind}`, `d:${g.domain}`, `t:${g.lineage.template?.split(":")[0] ?? ""}`,
    ...g.requirements.map((r) => `r:${r.tag}`), ...claimKeys(g).map((k) => `c:${k}`),
  ]);
  const fa = features(a), fb = features(b);
  let inter = 0;
  for (const f of fa) if (fb.has(f)) inter++;
  return inter / (fa.size + fb.size - inter);
}

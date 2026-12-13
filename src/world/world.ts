// The economic world model: sources, claims with their evidence, and a signed causal graph, all derived from the
// event log. Belief in a claim comes from independent origins, never from how many pages repeat it.

import type { EventLog, Event } from "../store/log.ts";
import type { Dist } from "../econ/dist.ts";
import type { Condition } from "../genome/types.ts";
import { Phi, logit, sigmoid } from "../core/math.ts";
import { contentId, daysBetween } from "../core/util.ts";
import type { CausalLink, Claim, ClaimStatus, ClaimUnit, Contradiction, Estimate, Evidence, Signal, Source, SourceKind } from "./types.ts";

/** Prior chance that a statement from a source of this kind is right. */
export const RELIABILITY: Record<SourceKind, number> = {
  official: 0.92, experiment: 0.9, user: 0.88, market: 0.85, research: 0.85, press: 0.7, community: 0.55, unknown: 0.5, promotional: 0.35,
};
/** How far off (as a standard deviation of the logarithm) one number from a source of this kind tends to be. */
export const NUMERIC_NOISE: Record<SourceKind, number> = {
  official: 0.1, experiment: 0.15, user: 0.15, market: 0.15, research: 0.15, press: 0.3, community: 0.45, unknown: 0.5, promotional: 0.8,
};
const Z90 = 1.2815515655446004;

type OriginReport = { origin: string; x: number; var: number; sourceIds: string[]; newest: string; raw: number };

/** Standard errors between the lowest and the highest report beyond which they are said to contradict each other. */
const APART = 3;

/** True when the lowest and the highest of these reports lie further apart than their own uncertainty explains. */
function apart(reports: OriginReport[]): boolean {
  if (reports.length < 2) return false;
  let lo = reports[0], hi = reports[0];
  for (const r of reports) { if (r.x < lo.x) lo = r; if (r.x > hi.x) hi = r; }
  return (hi.x - lo.x) / Math.sqrt(lo.var + hi.var) > APART;
}

export class World {
  readonly sources = new Map<string, Source>();
  readonly claims = new Map<string, Claim>();
  readonly links: CausalLink[] = [];
  readonly signals = new Map<string, Signal>();
  private readonly log: EventLog | null;
  /** The moment this view describes. Evidence recorded later is not in it. */
  readonly asOf: string | undefined;

  constructor(log: EventLog | null, asOf?: string) {
    this.log = asOf === undefined ? log : null;
    this.asOf = asOf;
    if (log) for (const e of log.replay({ asOf, prefix: "world." })) this.apply(e);
  }

  private apply(e: Event): void {
    const d = e.data as Record<string, unknown>;
    switch (e.type) {
      case "world.source": this.sources.set((d as Source).id, d as Source); break;
      case "world.claim": {
        const c = d as Omit<Claim, "evidence">;
        const old = this.claims.get(c.key);
        this.claims.set(c.key, { ...c, evidence: old?.evidence ?? [], recordedAt: old?.recordedAt ?? e.at });
        break;
      }
      case "world.evidence": {
        const c = this.claims.get(d.key as string);
        if (c) c.evidence.push({ ...(d.evidence as Evidence), recordedAt: e.at });
        break;
      }
      case "world.retract": {
        const c = this.claims.get(d.key as string);
        if (c) c.retractedAt = e.at;
        break;
      }
      case "world.signal": {
        const g = d as Signal;
        if (!this.signals.has(g.id)) this.signals.set(g.id, { ...g, at: e.at });
        break;
      }
      case "world.link": {
        const l = d as CausalLink;
        const i = this.links.findIndex((x) => x.from === l.from && x.to === l.to);
        if (i >= 0) this.links[i] = l; else this.links.push(l);
        break;
      }
    }
  }

  private record(type: string, data: unknown, actor: string): void {
    if (this.asOf !== undefined) throw new Error("a point-in-time view of the world cannot be changed");
    if (this.log) this.apply(this.log.append(type, data, actor));
    else this.apply({ seq: 0, type, at: new Date().toISOString(), actor, data, prev: "", hash: "" });
  }

  addSource(s: Omit<Source, "id"> & { id?: string }, actor = "research"): Source {
    const id = s.id ?? contentId("src", [s.origin, s.url ?? s.title, s.contentHash ?? ""]);
    const existing = this.sources.get(id);
    if (existing) return existing;
    const source: Source = { ...s, id };
    this.record("world.source", source, actor);
    return source;
  }

  /** State what a claim says. Calling it again for the same key updates the wording, never the evidence. */
  assert(c: { key: string; text: string; status?: ClaimStatus; unit?: ClaimUnit; halfLifeDays?: number }, actor = "system"): Claim {
    const old = this.claims.get(c.key);
    const next = { key: c.key, text: c.text, status: c.status ?? old?.status ?? "observation", unit: c.unit ?? old?.unit ?? "other", halfLifeDays: c.halfLifeDays ?? old?.halfLifeDays };
    if (!old || old.text !== next.text || old.status !== next.status || old.unit !== next.unit || old.halfLifeDays !== next.halfLifeDays) {
      this.record("world.claim", next, actor);
    }
    return this.claims.get(c.key)!;
  }

  addEvidence(key: string, ev: Omit<Evidence, "recordedAt">, actor = "research"): void {
    const claim = this.claims.get(key);
    if (!claim) throw new Error(`no claim "${key}"`);
    if (!this.sources.has(ev.sourceId)) throw new Error(`no source "${ev.sourceId}"`);
    if (claim.evidence.some((x) => x.sourceId === ev.sourceId && x.quote === ev.quote && x.stance === ev.stance)) return;
    this.record("world.evidence", { key, evidence: ev }, actor);
  }

  addSignal(g: Omit<Signal, "id" | "at">, actor = "research"): Signal {
    const id = contentId("sig", [g.kind, g.claim, g.slots]);
    const existing = this.signals.get(id);
    if (existing) return existing;
    this.record("world.signal", { ...g, id }, actor);
    return this.signals.get(id)!;
  }

  retract(key: string, reason: string, actor = "system"): void {
    this.record("world.retract", { key, reason }, actor);
  }

  link(l: CausalLink, actor = "system"): void {
    this.record("world.link", l, actor);
  }

  private usable(claim: Claim): Evidence[] {
    if (claim.retractedAt) return [];
    return claim.evidence.filter((e) => e.verified && this.sources.has(e.sourceId));
  }

  private ageFactor(claim: Claim, source: Source, now: string): number {
    if (!claim.halfLifeDays) return 1;
    const age = Math.max(0, daysBetween(source.publishedAt ?? source.retrievedAt, now));
    return Math.pow(2, age / claim.halfLifeDays);
  }

  /**
   * Probability that a yes/no claim is true. Each independent origin moves the log-odds once, by the reliability
   * of its best source; an origin that says both yes and no moves nothing.
   */
  credence(key: string, now: string = this.asOf ?? new Date().toISOString(), prior = 0.5): { p: number; origins: number; supporting: string[]; refuting: string[] } | null {
    const claim = this.claims.get(key);
    if (!claim) return null;
    const evidence = this.usable(claim);
    if (evidence.length === 0) return null;
    const byOrigin = new Map<string, { up: number; down: number }>();
    for (const e of evidence) {
      const s = this.sources.get(e.sourceId)!;
      const r = RELIABILITY[s.kind];
      const weight = Math.log(r / (1 - r)) / this.ageFactor(claim, s, now);
      const o = byOrigin.get(s.origin) ?? { up: 0, down: 0 };
      if (e.stance === "supports") o.up = Math.max(o.up, weight); else o.down = Math.max(o.down, weight);
      byOrigin.set(s.origin, o);
    }
    let lo = logit(prior);
    const supporting: string[] = [], refuting: string[] = [];
    for (const [origin, o] of byOrigin) {
      // A source less reliable than a coin flip has a negative weight; its word counts for nothing, not against.
      const up = Math.max(0, o.up), down = Math.max(0, o.down);
      lo += up - down;
      if (o.up !== 0 && o.down === 0) supporting.push(origin);
      if (o.down !== 0 && o.up === 0) refuting.push(origin);
    }
    return { p: sigmoid(lo), origins: byOrigin.size, supporting, refuting };
  }

  /**
   * The figures given for a numeric claim, one report an origin. A source less reliable than a coin flip is treated
   * here as it is for a yes-or-no claim: its word counts for nothing where a better source speaks, so its figure is
   * returned apart (`aside`) and is no part of the pool. Where nobody better gives a figure, such sources are the
   * reports, and `sellerOnly` says what they are.
   */
  private reports(claim: Claim, now: string): { scale: "log" | "logit" | "linear"; reports: OriginReport[]; aside: OriginReport[] } {
    const evidence = this.usable(claim).filter((e) => e.stance === "supports" && typeof e.value === "number" && Number.isFinite(e.value));
    const weak = (e: Evidence): boolean => RELIABILITY[this.sources.get(e.sourceId)!.kind] < 0.5;
    const better = evidence.some((e) => !weak(e));
    const pooled = better ? evidence.filter((e) => !weak(e)) : evidence;
    // The scale and the typical size come from the figures that are pooled. A figure that is left out has no say in
    // how the others are read; it is placed on their scale, at the scale's edge where it lies beyond it.
    const values = pooled.map((e) => e.value!);
    const scale = claim.unit === "percent" && values.every((v) => v > 0 && v < 1) ? "logit" : values.every((v) => v > 0) ? "log" : "linear";
    const edge = (v: number): number => (scale === "log" ? Math.max(v, 1e-9) : scale === "logit" ? Math.min(Math.max(v, 1e-6), 1 - 1e-6) : v);
    const typical = values.length ? Math.max(...values.map((v) => Math.abs(v)), 1e-9) : 1;
    const gather = (from: Evidence[], apart = false): OriginReport[] => {
      const tf = (v: number): number => { const x = apart ? edge(v) : v; return scale === "log" ? Math.log(x) : scale === "logit" ? logit(x) : x; };
      const byOrigin = new Map<string, { wx: number; w: number; minVar: number; ids: string[]; newest: string; raws: number[] }>();
      for (const e of from) {
        const s = this.sources.get(e.sourceId)!;
        let v = Math.pow(NUMERIC_NOISE[s.kind], 2) * this.ageFactor(claim, s, now);
        if (scale === "linear") v *= typical * typical;
        const o = byOrigin.get(s.origin) ?? { wx: 0, w: 0, minVar: Infinity, ids: [], newest: "", raws: [] };
        o.wx += tf(e.value!) / v; o.w += 1 / v; o.minVar = Math.min(o.minVar, v);
        o.ids.push(s.id); o.raws.push(e.value!);
        const when = s.publishedAt ?? s.retrievedAt;
        if (when > o.newest) o.newest = when;
        byOrigin.set(s.origin, o);
      }
      return [...byOrigin.entries()].map(([origin, o]) => ({
        origin, x: o.wx / o.w, var: o.minVar, sourceIds: o.ids, newest: o.newest, raw: o.raws.reduce((a, b) => a + b, 0) / o.raws.length,
      }));
    };
    return { scale, reports: gather(pooled), aside: better ? gather(evidence.filter(weak), true) : [] };
  }

  /** The sources whose figure for a numeric claim was left out of its estimate because a better source gave one. */
  leftOut(key: string, now: string = this.asOf ?? new Date().toISOString()): string[] {
    const claim = this.claims.get(key);
    return claim ? this.reports(claim, now).aside.flatMap((r) => r.sourceIds) : [];
  }

  /**
   * Pooled estimate of a numeric claim. Reports from one origin count once; the spread narrows only as independent
   * origins agree, and widens when they disagree by more than their own noise explains. A seller's figure is left
   * out where anyone else gives one (see `reports`).
   */
  estimate(key: string, now: string = this.asOf ?? new Date().toISOString()): Estimate | null {
    const claim = this.claims.get(key);
    if (!claim) return null;
    const { scale, reports, aside } = this.reports(claim, now);
    if (reports.length === 0) return null;
    let w = 0, wx = 0;
    for (const r of reports) { w += 1 / r.var; wx += r.x / r.var; }
    const mu = wx / w;
    let variance = 1 / w, disagreement = 1;
    if (reports.length >= 2) {
      let chi = 0;
      for (const r of reports) chi += Math.pow(r.x - mu, 2) / r.var;
      disagreement = chi / (reports.length - 1);
      if (disagreement > 1) variance *= disagreement;
    }
    const sdv = Math.sqrt(variance);
    const back = (x: number): number => (scale === "log" ? Math.exp(x) : scale === "logit" ? sigmoid(x) : x);
    const newest = reports.reduce((a, r) => (r.newest > a ? r.newest : a), "");
    const stale = claim.halfLifeDays !== undefined && newest !== "" && daysBetween(newest, now) > claim.halfLifeDays;
    return {
      median: back(mu), p10: back(mu - Z90 * sdv), p90: back(mu + Z90 * sdv),
      origins: reports.length, sources: reports.reduce((a, r) => a + r.sourceIds.length, 0), disagreement, contradicted: apart(reports), newest, stale,
      leftOut: aside.length,
    };
  }

  /**
   * True when every usable figure for a numeric claim comes from someone selling the thing it is about. Such a
   * figure says what a seller would like believed; taken alone it is not an estimate.
   */
  sellerOnly(key: string): boolean {
    const claim = this.claims.get(key);
    if (!claim) return false;
    const figures = this.usable(claim).filter((e) => e.stance === "supports" && typeof e.value === "number" && Number.isFinite(e.value));
    return figures.length > 0 && figures.every((e) => this.sources.get(e.sourceId)!.kind === "promotional");
  }

  /**
   * Chance that the sources behind a numeric claim are right about it: at least one independent origin is, each
   * counted by the best kind of source it has. Origins that disagree with each other by more than their own
   * noise explains back the pooled figure less, as if there were fewer of them.
   */
  backing(key: string, now: string = this.asOf ?? new Date().toISOString()): number | null {
    const claim = this.claims.get(key);
    const est = this.estimate(key, now);
    if (!claim || !est) return null;
    let miss = 1;
    for (const r of this.reports(claim, now).reports) miss *= 1 - Math.max(...r.sourceIds.map((id) => RELIABILITY[this.sources.get(id)!.kind]));
    return 1 - Math.pow(miss, 1 / Math.max(1, est.disagreement));
  }

  /** The estimate as a distribution a genome can sample. */
  estimateDist(key: string, now?: string): Dist | null {
    const claim = this.claims.get(key);
    const est = this.estimate(key, now);
    if (!claim || !est) return null;
    if (claim.unit === "percent" && est.p10 > 0 && est.p90 < 1) {
      // Match a beta to the pooled median and spread.
      const m = est.median, s = Math.max((est.p90 - est.p10) / (2 * Z90), 1e-4);
      const nu = Math.max(2, (m * (1 - m)) / (s * s) - 1);
      return { kind: "beta", a: m * nu, b: (1 - m) * nu };
    }
    if (est.p10 > 0) return est.p90 / est.p10 < 1.0001 ? { kind: "fixed", value: est.median } : { kind: "lognormal", p10: est.p10, p90: est.p90 };
    return { kind: "normal", mean: est.median, sd: Math.max((est.p90 - est.p10) / (2 * Z90), 0) };
  }

  contradictions(now: string = this.asOf ?? new Date().toISOString()): Contradiction[] {
    const out: Contradiction[] = [];
    for (const claim of this.claims.values()) {
      if (claim.retractedAt) continue;
      if (claim.unit === "boolean") {
        const c = this.credence(claim.key, now);
        if (c && c.supporting.length > 0 && c.refuting.length > 0) {
          const ids = (stance: string): string[] => this.usable(claim).filter((e) => e.stance === stance).map((e) => e.sourceId);
          out.push({
            key: claim.key, text: claim.text, kind: "boolean",
            detail: `${c.supporting.length} independent origin(s) say yes and ${c.refuting.length} say no`,
            sides: [{ stance: "supports", origins: c.supporting, sourceIds: ids("supports") }, { stance: "refutes", origins: c.refuting, sourceIds: ids("refutes") }],
          });
        }
        continue;
      }
      // A seller's figure that was left out of the estimate still contradicts the others, and that is still said.
      const { reports: pooled, aside } = this.reports(claim, now);
      const reports = [...pooled, ...aside];
      if (reports.length < 2) continue;
      const sorted = [...reports].sort((a, b) => a.x - b.x);
      const lo = sorted[0], hi = sorted[sorted.length - 1];
      if (apart(reports)) {
        const mid = (lo.x + hi.x) / 2;
        const side = (pick: (r: OriginReport) => boolean, stance: string): Contradiction["sides"][number] => ({
          stance, origins: sorted.filter(pick).map((r) => r.origin), sourceIds: sorted.filter(pick).flatMap((r) => r.sourceIds),
        });
        out.push({
          key: claim.key, text: claim.text, kind: "numeric",
          detail: `independent reports range from ${fmt(lo.raw)} to ${fmt(hi.raw)}, more than their own uncertainty explains`,
          sides: [side((r) => r.x <= mid, "low"), side((r) => r.x > mid, "high")],
        });
      }
    }
    return out;
  }

  /** Probability a condition on a claim holds, or null when nothing verified bears on it. */
  probability(cond: Condition, now: string = this.asOf ?? new Date().toISOString()): number | null {
    const claim = this.claims.get(cond.claim);
    if (!claim || claim.retractedAt) return null;
    if (claim.unit === "boolean" || typeof cond.value === "boolean" || cond.op === "exists") {
      const c = this.credence(cond.claim, now);
      if (c) return cond.op === "!=" || cond.value === false ? 1 - c.p : c.p;
      if (cond.op === "exists") return this.estimate(cond.claim, now) ? 1 : null;
      return null;
    }
    const est = this.estimate(cond.claim, now);
    if (!est || typeof cond.value !== "number") return null;
    const positive = est.p10 > 0 && cond.value > 0;
    const x = positive ? Math.log(cond.value) : cond.value;
    const mu = positive ? Math.log(est.median) : est.median;
    const sd = positive ? Math.log(est.p90 / est.p10) / (2 * Z90) : (est.p90 - est.p10) / (2 * Z90);
    const below = sd > 0 ? Phi((x - mu) / sd) : mu < x ? 1 : mu > x ? 0 : 0.5;
    switch (cond.op) {
      case "<": case "<=": return below;
      case ">": case ">=": return 1 - below;
      case "==": return Math.abs(est.median - cond.value) <= 0.02 * Math.abs(cond.value) ? 1 : 0;
      case "!=": return Math.abs(est.median - cond.value) <= 0.02 * Math.abs(cond.value) ? 0 : 1;
      default: return null;
    }
  }

  /** Three-valued reading of a condition: it holds, it does not, or the evidence does not settle it. */
  holds(cond: Condition, now?: string): true | false | "unknown" {
    const p = this.probability(cond, now);
    if (p === null) return "unknown";
    return p >= 0.7 ? true : p <= 0.3 ? false : "unknown";
  }

  /**
   * What a change in one node implies downstream, by sign. A node reached by paths that disagree is marked 0:
   * the direction cannot be told from signs alone.
   */
  propagate(node: string, sign: 1 | -1, depth = 3): { node: string; sign: 1 | -1 | 0; order: number; via: string[][] }[] {
    const reached = new Map<string, { signs: Set<number>; order: number; via: string[][] }>();
    const walk = (at: string, s: number, path: string[]): void => {
      if (path.length > depth) return;
      for (const l of this.links) {
        if (l.from !== at || path.includes(l.to)) continue;
        const next = s * l.sign, via = [...path, l.to];
        const r = reached.get(l.to) ?? { signs: new Set<number>(), order: via.length - 1, via: [] };
        r.signs.add(next); r.order = Math.min(r.order, via.length - 1);
        if (r.via.length < 4) r.via.push(via);
        reached.set(l.to, r);
        walk(l.to, next, via);
      }
    };
    walk(node, sign, [node]);
    return [...reached.entries()]
      .map(([n, r]) => ({ node: n, sign: (r.signs.size > 1 ? 0 : [...r.signs][0]) as 1 | -1 | 0, order: r.order, via: r.via }))
      .sort((a, b) => a.order - b.order || a.node.localeCompare(b.node));
  }

  /** How belief in a numeric claim moved as each piece of evidence arrived. */
  history(key: string): { at: string; median: number; p10: number; p90: number; origins: number }[] {
    const claim = this.claims.get(key);
    if (!claim) return [];
    const out: { at: string; median: number; p10: number; p90: number; origins: number }[] = [];
    const all = claim.evidence;
    for (let i = 1; i <= all.length; i++) {
      const view = Object.create(this) as World;
      const partial: Claim = { ...claim, evidence: all.slice(0, i) };
      Object.defineProperty(view, "claims", { value: new Map([[key, partial]]) });
      const est = view.estimate(key, all[i - 1].recordedAt);
      if (est) out.push({ at: all[i - 1].recordedAt, median: est.median, p10: est.p10, p90: est.p90, origins: est.origins });
    }
    return out;
  }
}

function fmt(x: number): string {
  return Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 1 ? x.toFixed(2) : x.toPrecision(2);
}

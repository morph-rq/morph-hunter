// The person's profile: a set of resources rebuilt from the event log, and the decision inputs derived from it.

import type { EventLog, Event } from "../store/log.ts";
import type { DecisionInputs, Known, Profile, Resource } from "./types.ts";
import { type Found, extract } from "./extract.ts";
import { contentId } from "../core/util.ts";

/** The tag under which a person's own word for what a spare hour is worth to them is kept. A rate they charge is another fact. */
export const SPARE_HOUR = "time.spare-value";

export class ProfileStore {
  readonly profile: Profile = { resources: [], retracted: [] };
  private readonly log: EventLog | null;
  /** What each removed thing held when it went, so that a removal can be put back. */
  private readonly removed = new Map<string, Resource>();

  constructor(log: EventLog | null) {
    this.log = log;
    if (log) for (const e of log.replay({ prefix: "profile." })) this.apply(e);
  }

  private apply(e: Event): void {
    const d = e.data as Record<string, unknown>;
    if (e.type === "profile.resource") {
      const r = { ...(d as unknown as Resource), at: e.at };
      const i = this.profile.resources.findIndex((x) => x.tag === r.tag);
      if (i >= 0) this.profile.resources[i] = r; else this.profile.resources.push(r);
      this.profile.retracted = this.profile.retracted.filter((t) => t !== r.tag);
      this.removed.delete(r.tag);
    } else if (e.type === "profile.retract") {
      const tag = d.tag as string;
      const was = this.profile.resources.find((x) => x.tag === tag);
      if (was) this.removed.set(tag, was);
      this.profile.resources = this.profile.resources.filter((x) => x.tag !== tag);
      if (!this.profile.retracted.includes(tag)) this.profile.retracted.push(tag);
    }
  }
  private record(type: string, data: unknown, actor: string): void {
    if (this.log) this.apply(this.log.append(type, data, actor));
    else this.apply({ seq: 0, type, at: new Date().toISOString(), actor, data, prev: "", hash: "" });
  }

  /**
   * Add or update a resource. A confirmed fact is never replaced by an inferred one, and something the person
   * removed is not brought back by inference.
   */
  put(found: Found, actor = "profile"): Resource | null {
    const old = this.profile.resources.find((r) => r.tag === found.tag);
    if (found.status === "inferred" && (old?.status === "confirmed" || this.profile.retracted.includes(found.tag))) return null;
    if (old && old.status === found.status && old.value === found.value && old.label === found.label) return old;
    const id = old?.id ?? contentId("res", [found.tag]);
    this.record("profile.resource", { ...found, id }, actor);
    return this.profile.resources.find((r) => r.tag === found.tag)!;
  }

  /** Read one message from the person. Returns what was new or changed. */
  ingest(message: string, ref?: string): Resource[] {
    const changed: Resource[] = [];
    for (const f of extract(message, ref)) {
      const before = this.profile.resources.find((r) => r.tag === f.tag);
      const after = this.put(f, "user");
      if (after && after !== before) changed.push(after);
    }
    return changed;
  }

  confirm(tag: string): Resource | null {
    const old = this.profile.resources.find((r) => r.tag === tag);
    if (!old) return null;
    if (old.status === "confirmed") return old;
    const { id: _id, at: _at, ...rest } = old;
    return this.put({ ...rest, status: "confirmed", source: { kind: "edit", reason: "confirmed by the person" } }, "user");
  }

  /** Remove one thing. `actor` is who removed it: the person, unless a tool did it for a model. */
  retract(tag: string, actor = "user"): boolean {
    if (!this.profile.resources.some((r) => r.tag === tag)) return false;
    this.record("profile.retract", { tag }, actor);
    return true;
  }

  /** Put back something that was removed, as it stood when it went. Null when nothing was removed under that tag. */
  restore(tag: string, actor = "user"): Resource | null {
    const was = this.removed.get(tag);
    if (!was || this.profile.resources.some((r) => r.tag === tag)) return null;
    const { at: _at, ...rest } = was;
    this.record("profile.resource", rest, actor);
    return this.profile.resources.find((r) => r.tag === tag) ?? null;
  }
}

const find = (p: Profile, tag: string): Resource | undefined => p.resources.find((r) => r.tag === tag || r.tag.startsWith(tag + "."));

/**
 * The numbers every valuation needs about the person. Each is confirmed, inferred, assumed or unknown, and says
 * why. Assumed values carry a range, so the system can test whether asking would change any decision before it
 * spends a question on it.
 */
export function decisionInputs(profile: Profile): DecisionInputs {
  const units = profile.resources.filter((r) => ["capital", "income", "risk"].includes(r.kind) && r.unit && /^[A-Z]{3}$/.test(r.unit)).map((r) => r.unit!);
  const currency = units.sort((a, b) => units.filter((u) => u === b).length - units.filter((u) => u === a).length)[0] ?? "USD";

  const capital = find(profile, "capital.liquid");
  const liquidCapital: Known = capital?.value !== undefined
    ? { value: capital.value, status: capital.status, why: capital.source.quote ?? capital.label }
    : { value: 0, status: "unknown", why: "You have not said how much money you could put to work." };

  // What a spare hour is worth to the person is theirs to say. The rate a client pays for an hour is the most it
  // could be worth: an hour that would not have been sold costs them less than that, down to nothing.
  const spare = find(profile, SPARE_HOUR), hourly = find(profile, "income.hourly"), monthly = find(profile, "income.monthly");
  const hourlyValue: Known = spare?.value !== undefined
    ? { value: spare.value, status: "confirmed", why: spare.source.quote ?? spare.label }
    : hourly?.value !== undefined
    ? { value: hourly.value, status: "inferred", range: { kind: "uniform", min: 0, max: hourly.value }, why: `That price is the rate you charge (${hourly.source.quote ? `"${hourly.source.quote}"` : hourly.label}), which is what a client pays for an hour. An hour you would not have sold may be worth less to you.` }
    : monthly?.value !== undefined
      ? { value: monthly.value / 160, status: "inferred", range: { kind: "pert", min: monthly.value / 320, mode: monthly.value / 160, max: monthly.value / 120 }, why: "Your monthly income spread over about 160 working hours. A spare hour may be worth less or more to you than a working one." }
      : { value: 0, status: "unknown", why: "You have not said what an hour of your time is worth, so your time is counted in hours, not in money." };

  const time = find(profile, "time.weekly");
  const weeklyHours: Known = time?.value !== undefined
    ? { value: time.value, status: time.status, why: time.source.quote ?? time.label }
    : { value: 10, status: "assumed", range: { kind: "pert", min: 3, mode: 10, max: 25 }, why: "Assumed: about ten hours a week alongside other commitments." };

  const cautious = find(profile, "risk.low"), bold = find(profile, "risk.high");
  const riskAversion: Known = cautious
    ? { value: 3, status: "inferred", range: { kind: "uniform", min: 2, max: 5 }, why: `You said: "${cautious.source.quote ?? cautious.label}"` }
    : bold
      ? { value: 1, status: "inferred", range: { kind: "uniform", min: 0.3, max: 1.5 }, why: `You said: "${bold.source.quote ?? bold.label}"` }
      : { value: 2, status: "assumed", range: { kind: "uniform", min: 1, max: 4 }, why: "Assumed: a typical aversion to risk. Studies of household choices mostly find values between 1 and 4." };

  const loss = find(profile, "risk.affordable-loss");
  const affordableLoss: Known = loss?.value !== undefined
    ? { value: loss.value, status: "confirmed", why: loss.source.quote ?? loss.label }
    : liquidCapital.status !== "unknown"
      ? { value: liquidCapital.value * 0.2, status: "assumed", range: { kind: "uniform", min: liquidCapital.value * 0.05, max: liquidCapital.value * 0.5 }, why: "Assumed: a fifth of the money you could put to work." }
      : { value: 0, status: "unknown", why: "You have not said how much you could afford to lose." };

  const place = profile.resources.find((r) => r.kind === "location");
  return {
    currency,
    liquidCapital, weeklyHours, hourlyValue, riskAversion, affordableLoss,
    discountRate: { value: 0.05, status: "assumed", range: { kind: "uniform", min: 0.02, max: 0.12 }, why: "Assumed: what the money would earn if left in a savings account or a broad fund, about 5% a year." },
    taxRate: { value: 0.2, status: "assumed", range: { kind: "uniform", min: 0.1, max: 0.4 }, why: "Assumed: a flat fifth of profit. The real rate depends on where you live and how you are registered." },
    region: place ? { value: place.label, status: place.status } : { value: "unknown", status: "assumed" },
  };
}

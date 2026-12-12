// The record of what was predicted and what happened. A forecast is written down before its outcome is known and
// never edited; scoring reads only resolved forecasts. This is what later lets the system's confidence be checked
// against reality instead of against its own opinion of itself.

import type { EventLog } from "../store/log.ts";
import { contentId } from "../core/util.ts";

/**
 * What a forecast of an input rested on, kept with it so that its outcome can teach something
 * (src/learn/experience.ts). All of it is on the scale the input is held on: the logarithm for an amount, the
 * log-odds for a share.
 */
export type Footing = {
  scale: "log" | "logit" | "linear";
  /** The middle and the spread of the forecast. */
  centre: number;
  sd: number;
  /** The spread of what is usual for this input in this kind of venture. */
  usualSd: number;
  /**
   * How far the forecast would have moved had the usual range lain one unit higher: 1 where nothing but the usual
   * range was known, near 0 where good sources settled the figure.
   */
  usualWeight: number;
  /** Set where the usual range was the one for people who have something the plan asks for: that requirement's id. */
  cohort?: string;
  /** How far earlier results had already moved the usual range when the forecast was made. */
  moved: number;
  /**
   * Where the first stage counts this figure (so many rented days out of so many offered), over how many goes it
   * counts as planned. The outcome of a counted share is a count, and "none in twelve" is not an exact zero.
   */
  goes?: number;
};

export type Forecast = {
  id: string;
  /**
   * What the forecast is about, the same however often the opportunity is assessed again: the kind of opportunity,
   * what the person sees it called, and the question. Two opportunities of one kind have two events.
   */
  event: string;
  /** The earlier forecast about the same event that this one replaces as the current view. The earlier one stays on the record. */
  revises?: string;
  /** The assessment that produced it. This changes whenever the figures behind the opportunity change. */
  genome: string;
  /** The shape of opportunity, so calibration can be read per kind. */
  template?: string;
  subject: string;
  question: string;
  kind: "binary" | "interval";
  /** Binary: the probability given to "yes". */
  p?: number;
  /** Interval: the range the value was expected to fall in, and how often such ranges should hold. */
  lo?: number;
  hi?: number;
  level?: number;
  unit?: string;
  /** The input the forecast is about, when it is one. */
  quantity?: string;
  /** The key the person's own answers and tests of that input are kept under. */
  input?: string;
  footing?: Footing;
  madeAt: string;
  /** When the outcome should be known. */
  due?: string;
};

/** A forecast as it is handed in to be written down. */
export type NewForecast = Omit<Forecast, "id" | "event" | "revises">;

export type Resolution = { id: string; outcome: number | boolean; note?: string; at: string };

/** What was said earlier about the same event, before the current forecast replaced it. */
export type Earlier = Pick<Forecast, "id" | "madeAt" | "p" | "lo" | "hi" | "level">;

/** The key of the event a forecast is about. */
export function eventOf(f: Pick<Forecast, "genome" | "template" | "subject" | "question" | "quantity">): string {
  return contentId("e", { kind: f.template ?? f.genome, subject: f.subject, question: f.question, quantity: f.quantity ?? null });
}

/** Do two forecasts of one event say the same thing? A change smaller than a point of probability, or a fiftieth of a range, is not a new forecast. */
function sameView(a: NewForecast, b: NewForecast): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "binary") return Math.abs(a.p! - b.p!) < 0.01;
  const width = Math.max(Math.abs(a.hi! - a.lo!), Math.abs(b.hi! - b.lo!), 1e-12);
  return a.level === b.level && Math.abs(a.lo! - b.lo!) <= width / 50 && Math.abs(a.hi! - b.hi!) <= width / 50;
}

/** Is this forecast about a share? Shares are held as fractions: 0.27, not 27. */
export const isShare = (f: Pick<Forecast, "unit">): boolean => /percent|share/i.test(f.unit ?? "");

/**
 * A figure a person gave, in the scale the forecast is held in. For a share, "27%" and "27" both mean 0.27, and
 * "0.27" is left as it is. A percentage given for something that is not a share is refused.
 */
export function asOutcome(f: Pick<Forecast, "unit">, value: number, percent = false): number {
  if (!Number.isFinite(value)) throw new Error("the outcome must be a number");
  if (!isShare(f)) {
    if (percent) throw new Error("that forecast is not a share, and the figure is a percentage");
    return value;
  }
  if (value < 0 || value > 100) throw new Error("a share is between 0 and 100 percent");
  return percent || value > 1 ? value / 100 : value;
}

export type Bucket = { from: number; to: number; n: number; meanP: number; observed: number };

export type Score = {
  binary: {
    n: number;
    /** Mean squared error of the probabilities: 0 is perfect, 0.25 is what always saying 50% scores. */
    brier: number | null;
    /** The same score for someone who always gave the observed base rate: the bar a forecaster has to beat. */
    baseline: number | null;
    logLoss: number | null;
    calibration: Bucket[];
  };
  interval: { n: number; coverage: number | null; nominal: number | null };
};

export class Forecasts {
  private readonly log: EventLog | null;
  private readonly made = new Map<string, Forecast>();
  /** Every forecast of an event, in the order made. The last is the current one. */
  private readonly events = new Map<string, string[]>();
  /** One outcome per event. */
  private readonly resolved = new Map<string, Resolution>();

  constructor(log: EventLog | null = null) {
    this.log = log;
    for (const e of log?.replay({ prefix: "forecast." }) ?? []) {
      if (e.type === "forecast.made") this.keep(e.data as Forecast);
      else if (e.type === "forecast.resolved") {
        const r = e.data as Omit<Resolution, "at">;
        const f = this.made.get(r.id);
        if (f && !this.resolved.has(f.event)) this.resolved.set(f.event, { ...r, at: e.at });
      }
    }
  }

  /** Forecasts written before events had keys of their own are given one as they are read. */
  private keep(f: Forecast): void {
    const forecast = f.event ? f : { ...f, event: eventOf(f) };
    this.made.set(forecast.id, forecast);
    this.events.set(forecast.event, [...(this.events.get(forecast.event) ?? []), forecast.id]);
  }

  /**
   * Write a forecast down. Nothing written is ever changed. Saying the same thing again about the same event records
   * nothing. Saying something different records a new forecast that replaces the earlier one as the current view,
   * with the earlier one kept. Once the outcome is known nothing more is recorded: what is said after the fact is
   * not a forecast.
   */
  register(f: NewForecast): Forecast {
    if (f.kind === "binary" && !(f.p !== undefined && f.p >= 0 && f.p <= 1)) throw new Error("a yes/no forecast needs a probability between 0 and 1");
    if (f.kind === "interval" && !(f.lo !== undefined && f.hi !== undefined && f.lo <= f.hi && f.level !== undefined && f.level > 0 && f.level < 1)) throw new Error("an interval forecast needs a range and a level");
    const event = eventOf(f);
    const before = this.events.get(event) ?? [];
    const last = before.length ? this.made.get(before[before.length - 1])! : undefined;
    if (last && (this.resolved.has(event) || sameView(last, f))) return last;
    const forecast: Forecast = {
      ...f, event,
      id: contentId("f", { event, madeAt: f.madeAt, p: f.p ?? null, lo: f.lo ?? null, hi: f.hi ?? null, n: before.length }),
      ...(last ? { revises: last.id } : {}),
    };
    this.log?.append("forecast.made", forecast, "system", f.madeAt);
    this.keep(forecast);
    return forecast;
  }

  /**
   * Record what happened. The outcome belongs to the event, so it settles every forecast made about it, and it is
   * recorded once: a second outcome is refused, not overwritten.
   */
  resolve(id: string, outcome: number | boolean, note?: string, at?: string): Resolution {
    const f = this.made.get(id);
    if (!f) throw new Error(`no forecast ${id}`);
    if (this.resolved.has(f.event)) throw new Error(`forecast ${id} already has an outcome`);
    if (f.kind === "binary" && typeof outcome !== "boolean") throw new Error("a yes/no forecast resolves to true or false");
    if (f.kind === "interval" && typeof outcome !== "number") throw new Error("an interval forecast resolves to a number");
    const e = this.log?.append("forecast.resolved", { id, outcome, note }, "user", at);
    const r: Resolution = { id, outcome, note, at: e?.at ?? at ?? new Date().toISOString() };
    this.resolved.set(f.event, r);
    return r;
  }

  private current(): Forecast[] {
    return [...this.events.values()].map((ids) => this.made.get(ids[ids.length - 1])!);
  }

  /** The current forecast of each event, with its outcome if there is one and with what was said about it before. */
  all(): (Forecast & { resolution?: Resolution; earlier?: Earlier[] })[] {
    return this.current().map((f) => {
      const ids = this.events.get(f.event)!;
      const earlier = ids.slice(0, -1).map((id) => { const e = this.made.get(id)!; return { id: e.id, madeAt: e.madeAt, p: e.p, lo: e.lo, hi: e.hi, level: e.level }; });
      return { ...f, resolution: this.resolved.get(f.event), ...(earlier.length ? { earlier } : {}) };
    });
  }

  /** Every forecast ever written down, replaced ones included, in the order made. */
  history(): (Forecast & { resolution?: Resolution })[] {
    return [...this.made.values()].map((f) => ({ ...f, resolution: this.resolved.get(f.event) }));
  }

  /** Does this id name a forecast, current or replaced? */
  find(id: string): (Forecast & { resolution?: Resolution }) | undefined {
    const f = this.made.get(id);
    return f ? { ...f, resolution: this.resolved.get(f.event) } : undefined;
  }

  /** Events still waiting for an outcome, soonest first, each as its current forecast. */
  open(): Forecast[] {
    return this.current().filter((f) => !this.resolved.has(f.event)).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  }

  /**
   * How good the resolved forecasts were. Each event counts once, however often its forecast was revised: by the
   * last forecast made before the outcome was known, or, with `which` set to "first", by the first one. `filter`
   * narrows it, for instance to one kind of opportunity.
   */
  score(filter: (f: Forecast) => boolean = () => true, which: "latest" | "first" = "latest"): Score {
    const one = (ids: string[]): Forecast => this.made.get(which === "first" ? ids[0] : ids[ids.length - 1])!;
    const done = [...this.events.values()].map(one)
      .map((f) => ({ ...f, resolution: this.resolved.get(f.event) }))
      .filter((f) => f.resolution !== undefined && filter(f));
    const binary = done.filter((f) => f.kind === "binary").map((f) => ({ p: f.p!, y: f.resolution!.outcome === true ? 1 : 0 }));
    const intervals = done.filter((f) => f.kind === "interval");
    const n = binary.length;
    const rate = n ? binary.reduce((s, b) => s + b.y, 0) / n : 0;
    const clip = (p: number): number => Math.min(1 - 1e-6, Math.max(1e-6, p));
    const calibration: Bucket[] = [];
    for (let i = 0; i < 5; i++) {
      const from = i / 5, to = (i + 1) / 5;
      const inside = binary.filter((b) => b.p >= from && (b.p < to || (i === 4 && b.p <= 1)));
      if (inside.length) calibration.push({ from, to, n: inside.length, meanP: inside.reduce((s, b) => s + b.p, 0) / inside.length, observed: inside.reduce((s, b) => s + b.y, 0) / inside.length });
    }
    const hits = intervals.filter((f) => { const v = f.resolution!.outcome as number; return v >= f.lo! && v <= f.hi!; }).length;
    return {
      binary: {
        n,
        brier: n ? binary.reduce((s, b) => s + (b.p - b.y) ** 2, 0) / n : null,
        baseline: n ? rate * (1 - rate) : null,
        logLoss: n ? -binary.reduce((s, b) => s + (b.y ? Math.log(clip(b.p)) : Math.log(1 - clip(b.p))), 0) / n : null,
        calibration,
      },
      interval: {
        n: intervals.length,
        coverage: intervals.length ? hits / intervals.length : null,
        nominal: intervals.length ? intervals.reduce((s, f) => s + f.level!, 0) / intervals.length : null,
      },
    };
  }
}

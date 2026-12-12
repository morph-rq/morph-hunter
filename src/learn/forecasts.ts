// The record of what was predicted and what happened. A forecast is written down before its outcome is known and
// never edited; scoring reads only resolved forecasts. This is what later lets the system's confidence be checked
// against reality instead of against its own opinion of itself.

import type { EventLog } from "../store/log.ts";
import { contentId } from "../core/util.ts";

export type Forecast = {
  id: string;
  /** The opportunity it is about. */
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
  madeAt: string;
  /** When the outcome should be known. */
  due?: string;
};

export type Resolution = { id: string; outcome: number | boolean; note?: string; at: string };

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
  private readonly resolved = new Map<string, Resolution>();

  constructor(log: EventLog | null = null) {
    this.log = log;
    for (const e of log?.replay({ prefix: "forecast." }) ?? []) {
      if (e.type === "forecast.made") { const f = e.data as Forecast; this.made.set(f.id, f); }
      else if (e.type === "forecast.resolved") { const r = e.data as Omit<Resolution, "at">; this.resolved.set(r.id, { ...r, at: e.at }); }
    }
  }

  /** Write a forecast down. The same forecast about the same opportunity made at the same time is recorded once. */
  register(f: Omit<Forecast, "id">): Forecast {
    if (f.kind === "binary" && !(f.p !== undefined && f.p >= 0 && f.p <= 1)) throw new Error("a yes/no forecast needs a probability between 0 and 1");
    if (f.kind === "interval" && !(f.lo !== undefined && f.hi !== undefined && f.lo <= f.hi && f.level !== undefined && f.level > 0 && f.level < 1)) throw new Error("an interval forecast needs a range and a level");
    const forecast: Forecast = { ...f, id: contentId("f", { genome: f.template ?? f.genome, question: f.question, madeAt: f.madeAt.slice(0, 10) }) };
    if (this.made.has(forecast.id)) return this.made.get(forecast.id)!;
    this.log?.append("forecast.made", forecast, "system", f.madeAt);
    this.made.set(forecast.id, forecast);
    return forecast;
  }

  /** Record what happened. A forecast is resolved once; a second outcome is refused, not overwritten. */
  resolve(id: string, outcome: number | boolean, note?: string, at?: string): Resolution {
    const f = this.made.get(id);
    if (!f) throw new Error(`no forecast ${id}`);
    if (this.resolved.has(id)) throw new Error(`forecast ${id} already has an outcome`);
    if (f.kind === "binary" && typeof outcome !== "boolean") throw new Error("a yes/no forecast resolves to true or false");
    if (f.kind === "interval" && typeof outcome !== "number") throw new Error("an interval forecast resolves to a number");
    const e = this.log?.append("forecast.resolved", { id, outcome, note }, "user", at);
    const r: Resolution = { id, outcome, note, at: e?.at ?? at ?? new Date().toISOString() };
    this.resolved.set(id, r);
    return r;
  }

  all(): (Forecast & { resolution?: Resolution })[] {
    return [...this.made.values()].map((f) => ({ ...f, resolution: this.resolved.get(f.id) }));
  }

  /** Forecasts still waiting for an outcome, soonest first. */
  open(): Forecast[] {
    return [...this.made.values()].filter((f) => !this.resolved.has(f.id)).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  }

  /** How good the resolved forecasts were. `filter` narrows it, for instance to one kind of opportunity. */
  score(filter: (f: Forecast) => boolean = () => true): Score {
    const done = this.all().filter((f) => f.resolution !== undefined && filter(f));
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

import { createHash } from "node:crypto";

/** JSON with object keys sorted, so equal values always serialise to equal text. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return "[" + value.map((v) => stableStringify(v)).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(obj[k])).join(",") + "}";
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** A short content-derived id: the same content always gets the same id. */
export function contentId(prefix: string, value: unknown): string {
  return prefix + "_" + sha256(stableStringify(value)).slice(0, 12);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function sum(xs: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return s;
}

export function mean(xs: ArrayLike<number>): number {
  return xs.length === 0 ? NaN : sum(xs) / xs.length;
}

export function variance(xs: ArrayLike<number>): number {
  const n = xs.length;
  if (n < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (let i = 0; i < n; i++) s += (xs[i] - m) * (xs[i] - m);
  return s / (n - 1);
}

export function sd(xs: ArrayLike<number>): number {
  return Math.sqrt(variance(xs));
}

export function sortedCopy(xs: ArrayLike<number>): Float64Array {
  const out = Float64Array.from(xs as ArrayLike<number>);
  out.sort();
  return out;
}

/** Quantile of an already sorted sample by linear interpolation (type 7). */
export function quantileSorted(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const h = clamp(p, 0, 1) * (n - 1);
  const lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

export function quantile(xs: ArrayLike<number>, p: number): number {
  return quantileSorted(sortedCopy(xs), p);
}

/**
 * Round to the number of significant figures the uncertainty supports: a value known to ±20% is shown with two
 * figures, not seven. `relUncertainty` is the half-width of the interval divided by the value.
 */
export function roundToPrecision(x: number, relUncertainty: number): number {
  if (!Number.isFinite(x) || x === 0) return x;
  const figures = relUncertainty >= 0.3 ? 1 : relUncertainty >= 0.03 ? 2 : 3;
  const mag = Math.floor(Math.log10(Math.abs(x)));
  const factor = Math.pow(10, figures - 1 - mag);
  return Math.round(x * factor) / factor;
}

export function isoDate(d: Date | string | number): string {
  return new Date(d).toISOString();
}

/** The calendar day of a moment, as YYYY-MM-DD in UTC. */
export function day(d: Date | string | number): string {
  return new Date(d).toISOString().slice(0, 10);
}

/** Whole days from a to b (b later is positive). */
export function daysBetween(a: string, b: string): number {
  return (Date.parse(b) - Date.parse(a)) / 86400000;
}

export function uniq<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

export function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const list = out.get(k);
    if (list) list.push(x); else out.set(k, [x]);
  }
  return out;
}

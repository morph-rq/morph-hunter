// How numbers are shown. An estimate is rounded to two significant figures: the simulation can print seven, and
// none of the inputs behind it supports more than two. Figures the person gave are shown as given.

import type { Quantity } from "../genome/types.ts";
import { distQuantile, type Dist } from "../econ/dist.ts";

export function sig(x: number, figures = 2): number {
  if (!Number.isFinite(x) || x === 0) return x;
  const mag = Math.floor(Math.log10(Math.abs(x)));
  const factor = Math.pow(10, figures - 1 - mag);
  return Math.round(x * factor) / factor;
}

/** An amount, to the precision given. */
export function money(v: number, currency: string): string {
  const a = Math.abs(v);
  const digits = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return `${v < 0 ? "−" : ""}${currency} ${a.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 })}`;
}

/** An estimated amount. */
export const est = (v: number, currency: string): string => money(sig(v, 2), currency);

export function pct(p: number): string {
  if (!Number.isFinite(p)) return "unknown";
  if (p > 0 && p < 0.01) return "under 1%";
  if (p < 1 && p > 0.99) return "over 99%";
  return `${Math.round(p * 100)}%`;
}

export const plain = (v: number): string => {
  const r = sig(v, Math.abs(v) >= 1000 ? 3 : 2);
  return r.toLocaleString("en-US", { maximumFractionDigits: 6 });
};

/** The typed unit a quantity's value is in, when it has one. */
export function unitOf(q: Quantity, currency: string): string {
  const u = q.unit ?? "";
  if (u === currency) return "money";
  // "GBP/day" says more than "an amount per unit".
  if (u.startsWith(currency + "/")) return u;
  return q.question?.unit ?? u;
}

type Shape = { before: string; number: string; after: string };

function shape(v: number, unit: string, currency: string, exact: boolean): Shape {
  const n = exact ? v : sig(v, 2);
  const cash = (after: string): Shape => ({ before: "", number: money(n, currency), after });
  switch (unit) {
    case "money": case "money-per-unit": return cash("");
    case "money-per-hour": return cash(" an hour");
    case "money-per-month": return cash(" a month");
    case "percent": return { before: "", number: exact && v > 0 && v < 0.01 ? `${plain(v * 100)}%` : pct(v), after: "" };
    case "hours": return { before: "", number: plain(n), after: Math.abs(sig(v, 2)) === 1 ? " hour" : " hours" };
    case "months": return { before: "", number: plain(n), after: n === 1 ? " month" : " months" };
    case "boolean": return { before: "", number: v >= 0.5 ? "yes" : "no", after: "" };
    case "count": case "": return { before: "", number: plain(n), after: "" };
    case "count-per-month": return { before: "", number: plain(n), after: " a month" };
    default: return unit.startsWith(currency)
      ? cash(unit.slice(currency.length).replace(/^\s*\/\s*/, " per "))
      : { before: "", number: plain(n), after: ` ${unit.replace("/", " a ")}` };
  }
}

export function showValue(v: number, unit: string, currency: string, exact = false): string {
  const s = shape(v, unit, currency, exact);
  return s.before + s.number + s.after;
}

/** A range, with its unit said once. */
export function showRange(lo: number, hi: number, unit: string, currency: string): string {
  const a = shape(lo, unit, currency, false), b = shape(hi, unit, currency, false);
  return `${a.number} to ${b.number}${b.after}`;
}

/** The middle value of an input and, when it is uncertain, the range it is expected to fall in four times in five. */
export function showDist(d: Dist, unit: string, currency: string, exact: boolean): { value: string; range?: string } {
  if (d.kind === "fixed") return { value: showValue(d.value, unit, currency, exact) };
  if (d.kind === "bernoulli") return { value: pct(d.p) + " likely" };
  const u = unit === "" && (d.kind === "beta" || d.kind === "logitnormal") ? "percent" : unit;
  return { value: showValue(distQuantile(d, 0.5), u, currency), range: showRange(distQuantile(d, 0.1), distQuantile(d, 0.9), u, currency) };
}

export function months(n: number): string {
  return `${n} ${n === 1 ? "month" : "months"}`;
}

export function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const count = (n: number): string => WORDS[n] ?? String(n);
export const capital = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);

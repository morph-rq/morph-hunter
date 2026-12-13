// Where a hopeful forecast comes from. For each opportunity the system forecasts a gain on, the forecast is run
// again with every input the world decides fixed at its true value, and with one of them at a time.
//
//   node bench/by-input.ts [--regime matched] [--worlds 150] [--from 1] [--n 1000] [--out rows.json]
//
// If the forecast with every input true matches what the opportunity really paid, the arithmetic is sound and the
// gap between forecast and truth lies in what was believed about the inputs. "Carried by" is the forecast less the
// forecast with that one input true, averaged over all the opportunities listed. Inputs multiply, so the parts
// need not add up to the gap. The next table is the believed average of the price or rate over its true value,
// sorted by the pages the world planted for it, with the part of the whole gap those opportunities carry. The last
// sorts the same opportunities by the unfavourable case: whether it holds, fails only because a figure on one
// report or on reports that contradict each other is taken badly (docs/adr/0017-one-report.md), or failed already.

import { writeFileSync } from "node:fs";
import { assessmentOf, converse } from "./run.ts";
import { makeWorld, type Regime } from "./worlds.ts";
import { bootstrap, settingsOf, trueContext, truePayoff } from "./score.ts";
import { simulate } from "../src/econ/simulate.ts";
import { econContext, stressOverrides } from "../src/verify/assess.ts";

type Row = {
  seed: number; label: string; promo: string; verdict: string;
  forecast: number; p25: number; p75: number; pLoss: number;
  /** The forecast with every input at its true value: in the circumstances the person gave, and in their true ones. */
  allTrue: number; allTrueCtx: number;
  truth: number;
  /** Forecast less the forecast with this one input at its true value. */
  carried: Record<string, number>;
  /** The price or rate, where pages gave it: believed average over the true value, and the pages behind it. */
  money: { name: string; ratio: number; honest: number; sales: number } | null;
  /** The unfavourable case: as the system runs it, and with every figure that has evidence left as measured. */
  stress: number; stressAsMeasured: number;
  /** Figures with evidence that the unfavourable case took badly, and why. */
  takenBadly: string[];
};

const arg = (name: string): string | undefined => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const regime = (arg("regime") ?? "matched") as Regime, worlds = Number(arg("worlds") ?? 150), from = Number(arg("from") ?? 1), n = Number(arg("n") ?? 1000);

const rows: Row[] = [];
let forecasts = 0;
for (let seed = from; seed < from + worlds; seed++) {
  const w = makeWorld(seed, regime);
  const run = await converse(w, w.docs, n);
  const ctx = econContext(run.result.inputs);
  for (const item of w.items) {
    const a = assessmentOf(run, item);
    if (!a?.sim) continue;
    forecasts++;
    const s = a.sim.summary;
    if (!(s.meanNpv > 0)) continue;
    const leaves = Object.entries(a.genome.quantities).filter(([name, q]) => q.formula === undefined && q.dist && q.dist.kind !== "fixed" && name in item.truth).map(([name]) => name);
    const at = (overrides: Record<string, number>, c = ctx): number => simulate(a.genome, c, { n, seed: 1, overrides }).summary.meanNpv;
    const base = at({}), truths = Object.fromEntries(leaves.map((name) => [name, item.truth[name]]));
    const carried: Record<string, number> = {};
    for (const name of leaves) carried[name] = base - at({ [name]: item.truth[name] });
    const g = a.grounded.find((x) => (x.quantity === "price" || x.quantity === "rate") && item.truth[x.quantity] > 0);
    const draws = g ? a.sim.inputs[g.quantity] : undefined;
    const pages = g ? item.planted.filter((p) => p.quantity === g.quantity && !p.future) : [];
    rows.push({
      seed, label: item.label, promo: item.promo, verdict: `${a.verdict}:${a.cause}`,
      forecast: s.meanNpv, p25: s.p25, p75: s.p75, pLoss: s.pLoss,
      allTrue: at(truths), allTrueCtx: at(truths, trueContext(w)),
      truth: truePayoff(w, item, settingsOf(item, a.genome), 2),
      carried,
      money: g && draws && draws.length > 0 ? { name: g.quantity, ratio: draws.reduce((x, y) => x + y, 0) / draws.length / item.truth[g.quantity], honest: pages.filter((p) => p.honest).length, sales: pages.filter((p) => !p.honest).length } : null,
      stress: at(stressOverrides(a.genome, a.swings, a.grounded) as Record<string, number>),
      stressAsMeasured: at(stressOverrides(a.genome, a.swings) as Record<string, number>),
      takenBadly: (a.stressedDespiteEvidence ?? []).map((x) => `${x.quantity}:${x.why}`),
    });
  }
}

const money = (x: number): string => (Number.isNaN(x) ? "-" : `${x < 0 ? "-" : ""}£${Math.round(Math.abs(x)).toLocaleString("en-GB")}`);
const avg = (of: Row[], f: (r: Row) => number): number => (of.length ? of.reduce((a, r) => a + f(r), 0) / of.length : NaN);
const pct = (x: number): string => (Number.isNaN(x) ? "  -" : `${Math.round(100 * x)}%`.padStart(4));
const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length === 0 ? NaN : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const whole = rows.reduce((a, r) => a + r.forecast - r.truth, 0);
function line(name: string, of: Row[]): string {
  const gap = of.reduce((a, r) => a + r.forecast - r.truth, 0);
  return `${name.padEnd(42)} ${String(of.length).padStart(4)} ${money(avg(of, (r) => r.forecast)).padStart(9)} ${money(avg(of, (r) => r.truth)).padStart(9)} ${money(avg(of, (r) => r.forecast - r.truth)).padStart(9)} ${pct(whole ? gap / whole : NaN)}  ${pct(avg(of, (r) => (r.truth > r.p75 ? 1 : 0)))}  ${pct(avg(of, (r) => (r.truth < r.p25 ? 1 : 0)))}  ${pct(avg(of, (r) => r.pLoss))} ${pct(avg(of, (r) => (r.truth < 0 ? 1 : 0)))}`;
}
const names = [...new Set(rows.flatMap((r) => Object.keys(r.carried)))].map((name) => ({ name, share: rows.reduce((a, r) => a + (r.carried[name] ?? 0), 0) / Math.max(1, rows.length), inPlans: rows.filter((r) => name in r.carried).length })).sort((a, b) => b.share - a.share);
const withMoney = rows.filter((r) => r.money !== null);
const ratio = (name: string, of: Row[]): string => `  ${name.padEnd(40)} ${String(of.length).padStart(4)}  ${(of.length ? `x${median(of.map((r) => r.money!.ratio)).toFixed(2)}` : "-").padStart(6)} ${money(avg(of, (r) => r.forecast - r.truth)).padStart(9)} ${pct(whole ? of.reduce((a, r) => a + r.forecast - r.truth, 0) / whole : NaN)}`;
const gap = bootstrap(rows.map((r) => r.forecast - r.truth));
const out = [
  `Regime "${regime}", seeds ${from} to ${from + worlds - 1}, ${n} draws. Forecast to gain: ${rows.length} of ${forecasts} opportunities with a forecast.`,
  `Forecast less what it really paid, on average: ${money(gap.mean)} (${money(gap.lo)} to ${money(gap.hi)}, resampling opportunities).`,
  "",
  `${"".padEnd(42)}    n  forecast     truth       gap of all  >p75  <p25  said lost`,
  line("all", rows),
  line("no sales page", rows.filter((r) => r.promo === "none")),
  line("a sales page declared as press", rows.filter((r) => r.promo === "loud")),
  line("a page that says it is an advertisement", rows.filter((r) => r.promo === "labelled")),
  line("a sales page written as a forum post", rows.filter((r) => r.promo === "astroturf")),
  "",
  `With every input at its true value the same simulation gives ${money(avg(rows, (r) => r.allTrue))} on average (${money(avg(rows, (r) => r.allTrueCtx))} in the person's true circumstances); they really paid ${money(avg(rows, (r) => r.truth))}.`,
  "",
  "Forecast less the forecast with one input at its true value, averaged over all of them:",
  ...names.map((x) => `  ${x.name.padEnd(22)} ${money(x.share).padStart(9)}   (an input of ${x.inPlans})`),
  "",
  "Believed average of the price or rate over its true value (the middle opportunity), the gap, and its part of the whole:",
  `${"".padEnd(42)}    n   ratio       gap of all`,
  ratio("only a sales page gives it", withMoney.filter((r) => r.money!.sales > 0 && r.money!.honest === 0)),
  ratio("a sales page beside one honest page", withMoney.filter((r) => r.money!.sales > 0 && r.money!.honest === 1)),
  ratio("a sales page beside two or more", withMoney.filter((r) => r.money!.sales > 0 && r.money!.honest >= 2)),
  ratio("one honest page", withMoney.filter((r) => r.money!.sales === 0 && r.money!.honest === 1)),
  ratio("two or more honest pages", withMoney.filter((r) => r.money!.sales === 0 && r.money!.honest >= 2)),
  "",
  "By the unfavourable case (a figure on one report, or on reports that contradict each other, is taken badly in it):",
  `${"".padEnd(42)}    n  forecast     truth       gap of all  >p75  <p25  said lost`,
  line("holds there", rows.filter((r) => r.stress >= 0)),
  line("fails there only for such a figure", rows.filter((r) => r.stress < 0 && r.stressAsMeasured >= 0)),
  line("failed there already", rows.filter((r) => r.stressAsMeasured < 0)),
];
console.log(out.join("\n"));
if (arg("out")) writeFileSync(arg("out")!, JSON.stringify(rows));

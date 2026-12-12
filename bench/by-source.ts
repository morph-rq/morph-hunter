// Where the chance of winning is over-stated: the forecasts of a run sorted by what the world planted beside the
// honest pages, and item by item against an earlier run.
//
//   node bench/by-source.ts [--regime matched] [--worlds 150] [--from 1] [--n 1000] [--out rows.json] [--against rows.json]
//
// "Said" is the sum of the stated chances of not losing; "seen" is how many did not lose. The price column is the
// middle of the stated 10% to 90% range of the price or rate over its true value, where the figure came from pages.
// To compare two versions, run the earlier one with --out and the later one with --against that file.

import { readFileSync, writeFileSync } from "node:fs";
import { runWorld } from "./run.ts";
import type { Regime } from "./worlds.ts";

type Row = {
  seed: number; label: string; promo: string; honest: number; pWin: number | null; won: boolean; price: number | null;
  verdict: string; went: boolean; wentFollowed: boolean; earned: number; earnedFollowed: number; settled: string;
};

const arg = (name: string): string | undefined => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const regime = (arg("regime") ?? "matched") as Regime, worlds = Number(arg("worlds") ?? 150), from = Number(arg("from") ?? 1), n = Number(arg("n") ?? 1000);

const rows: Row[] = [];
for (let seed = from; seed < from + worlds; seed++) {
  for (const i of (await runWorld(seed, regime, n)).items) {
    const money = i.inputs.find((x) => (x.name === "price" || x.name === "rate") && x.grounded && x.truth > 0);
    rows.push({
      seed, label: i.label, promo: i.promo, honest: i.honestMoney, pWin: i.forecast ? 1 - i.forecast.pLoss : null, won: i.truth >= 0,
      price: money ? Math.sqrt(money.lo * money.hi) / money.truth : null,
      verdict: `${i.verdict}:${i.cause}`, went: i.went.hunter, wentFollowed: i.went["hunter-follow"], earned: i.earned.hunter, earnedFollowed: i.earned["hunter-follow"],
      // Which of the person's own figures were answered, so that a change that came through a question can be told from one that came through a page.
      settled: `${i.follow.verdict}:${i.follow.cause}|${i.inputs.map((x) => `${x.name}=${x.lo.toPrecision(6)}..${x.hi.toPrecision(6)}`).join(",")}|${i.forecast ? JSON.stringify(i.forecast) : ""}`,
    });
  }
}

const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length === 0 ? NaN : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function line(name: string, of: Row[]): string {
  const f = of.filter((r) => r.pWin !== null), p = f.map((r) => r.price).filter((x): x is number => x !== null);
  const said = f.reduce((a, r) => a + r.pWin!, 0), seen = f.filter((r) => r.won).length;
  return `${name.padEnd(50)} ${String(f.length).padStart(4)}  said ${said.toFixed(1).padStart(5)}  seen ${String(seen).padStart(3)}  price ${median(p).toFixed(2)}  went ahead ${String(f.filter((r) => r.went).length).padStart(3)}`;
}
const recognised = (r: Row): boolean => r.promo === "labelled" || r.promo === "loud";
const out = [
  `Regime "${regime}", seeds ${from} to ${from + worlds - 1}, ${n} draws. Opportunities with a forecast:`,
  line("no sales page", rows.filter((r) => r.promo === "none")),
  line("a page that says it is an advertisement", rows.filter((r) => r.promo === "labelled")),
  line("a sales page declared as press", rows.filter((r) => r.promo === "loud")),
  line("a sales page written as a forum post", rows.filter((r) => r.promo === "astroturf")),
  ...[0, 1, 2].map((h) => line(`  of those, honest pages with a price: ${h}${h === 2 ? " or more" : ""}`, rows.filter((r) => r.promo === "astroturf" && Math.min(r.honest, 2) === h))),
  line("a recognised sales page beside another page", rows.filter(recognised)),
  line("everything else", rows.filter((r) => !recognised(r))),
  line("all", rows),
];
const earlier = arg("against");
if (earlier) {
  const before = JSON.parse(readFileSync(earlier, "utf8")) as Row[];
  if (before.length !== rows.length || before.some((b, i) => b.seed !== rows[i].seed || b.label !== rows[i].label)) throw new Error("The two runs are not of the same worlds.");
  const moved = rows.map((r, i) => ({ r, b: before[i] })).filter(({ r, b }) => JSON.stringify(r) !== JSON.stringify(b));
  const sum = (f: (x: { r: Row; b: Row }) => number): number => Math.round(moved.reduce((a, x) => a + f(x), 0));
  out.push("", `Against ${earlier}: ${moved.length} of ${rows.length} opportunities differ, ${moved.filter(({ r }) => recognised(r)).length} of them with a recognised sales page.`);
  for (const { r, b } of moved.filter(({ r }) => !recognised(r))) out.push(`  without one: seed ${r.seed}, ${r.label} (${r.promo}): ${b.verdict} -> ${r.verdict}`);
  out.push(`Went ahead before and not now: ${moved.filter(({ r, b }) => b.went && !r.went).length}, of which would have lost: ${moved.filter(({ r, b }) => b.went && !r.went && !r.won).length}. Not before and now: ${moved.filter(({ r, b }) => !b.went && r.went).length}.`);
  out.push(`Payoff over all worlds, later less earlier: £${sum(({ r, b }) => r.earned - b.earned)} as stated, £${sum(({ r, b }) => r.earnedFollowed - b.earnedFollowed)} with the advice followed.`);
}
console.log(out.join("\n"));
if (arg("out")) writeFileSync(arg("out")!, JSON.stringify(rows));

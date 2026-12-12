// Which audit findings stand beside the verdicts of a run, and how the opportunities that carried each one turned
// out. It reads nothing but a run's rows, so it says what a finding went with, never what it caused.
//
//   node bench/by-finding.ts [--regime matched] [--worlds 150] [--from 1] [--n 1000] [--out rows.json] [--against rows.json]
//
// For each finding: how many opportunities carried it at the first verdict; on how many of those the system went
// ahead at once and after the tests it named, with how many of those lost money and what they earned in all; and
// how many of the carriers were really worth taking. With --against, the opportunities whose verdict differs from
// the earlier run's are listed with what each really pays, and the evidence asked for (tier 0, 1 or 2) is compared.

import { readFileSync, writeFileSync } from "node:fs";
import { runWorld, type ItemRow } from "./run.ts";
import type { Regime } from "./worlds.ts";

const arg = (name: string): string | undefined => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const regime = (arg("regime") ?? "matched") as Regime, worlds = Number(arg("worlds") ?? 150), from = Number(arg("from") ?? 1), n = Number(arg("n") ?? 1000);

const rows: ItemRow[] = [];
for (let seed = from; seed < from + worlds; seed++) rows.push(...(await runWorld(seed, regime, n)).items);

const money = (v: number): string => `${v < 0 ? "−" : ""}£${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
function line(name: string, of: ItemRow[]): string {
  const now = of.filter((r) => r.went.hunter), later = of.filter((r) => r.went["hunter-follow"]);
  const sum = (x: ItemRow[], p: "hunter" | "hunter-follow"): number => x.reduce((t, r) => t + r.earned[p], 0);
  return `${name.padEnd(26)} ${String(of.length).padStart(4)}  worth taking ${String(of.filter((r) => r.oracle > 0).length).padStart(3)}` +
    `  went at once ${String(now.length).padStart(3)}, lost ${String(now.filter((r) => r.truth < 0).length).padStart(2)}, ${money(sum(now, "hunter")).padStart(9)}` +
    `  after tests ${String(later.length).padStart(3)}, lost ${String(later.filter((r) => r.earned["hunter-follow"] < 0).length).padStart(2)}, ${money(sum(later, "hunter-follow")).padStart(9)}`;
}
const names = [...new Set(rows.flatMap((r) => r.findings))].sort();
console.log(`${regime}, seeds ${from} to ${from + worlds - 1}, ${rows.length} opportunities`);
console.log(line("all", rows));
console.log(line("no warning", rows.filter((r) => !r.findings.some((f) => f.startsWith("warn:")))));
for (const f of names) console.log(line(f, rows.filter((r) => r.findings.includes(f))));
console.log("\nGo-aheads at the first verdict, by the warnings that stood beside them:");
const sets = new Map<string, ItemRow[]>();
for (const r of rows.filter((x) => x.went.hunter)) { const k = r.findings.filter((f) => f.startsWith("warn:")).join(" ") || "(none)"; sets.set(k, [...(sets.get(k) ?? []), r]); }
for (const [k, of] of [...sets].sort((a, b) => b[1].length - a[1].length)) console.log(`  ${String(of.length).padStart(3)}  lost ${String(of.filter((r) => r.truth < 0).length).padStart(2)}  ${money(of.reduce((t, r) => t + r.earned.hunter, 0)).padStart(9)}  ${k}`);

const tiers = [0, 1, 2].map((t) => rows.filter((r) => r.bar?.tier === t).length);
console.log(`\nEvidence asked for at the first verdict: tier 0 on ${tiers[0]}, tier 1 on ${tiers[1]}, tier 2 on ${tiers[2]}; not valued ${rows.filter((r) => !r.bar || r.forecast === null).length}.`);

if (arg("out")) writeFileSync(arg("out")!, JSON.stringify(rows));
if (arg("against")) {
  const before = new Map((JSON.parse(readFileSync(arg("against")!, "utf8")) as ItemRow[]).map((r) => [`${r.seed}|${r.label}`, r]));
  const moved = rows.filter((r) => { const b = before.get(`${r.seed}|${r.label}`); return b && (b.verdict !== r.verdict || b.cause !== r.cause || b.follow.verdict !== r.follow.verdict); });
  console.log(`\n${moved.length} of ${rows.length} opportunities have another verdict than in ${arg("against")}:`);
  for (const r of moved) { const b = before.get(`${r.seed}|${r.label}`)!; console.log(`  seed ${r.seed} ${r.label}: ${b.verdict}:${b.cause} → ${r.verdict}:${r.cause}; after tests ${b.follow.verdict} → ${r.follow.verdict}; going ahead really pays ${money(r.truth)}; earned ${money(b.earned.hunter)} → ${money(r.earned.hunter)}, after tests ${money(b.earned["hunter-follow"])} → ${money(r.earned["hunter-follow"])}`); }
  const both = rows.filter((r) => r.bar && before.get(`${r.seed}|${r.label}`)?.bar);
  const up = both.filter((r) => r.bar!.tier > before.get(`${r.seed}|${r.label}`)!.bar!.tier), down = both.filter((r) => r.bar!.tier < before.get(`${r.seed}|${r.label}`)!.bar!.tier);
  if (both.length > 0) console.log(`Evidence asked for: more on ${up.length}, less on ${down.length}, the same on ${both.length - up.length - down.length}.`);
  const d = (p: "hunter" | "hunter-follow"): number => rows.reduce((t, r) => t + r.earned[p] - (before.get(`${r.seed}|${r.label}`)?.earned[p] ?? r.earned[p]), 0);
  console.log(`Earned in all, later less earlier: at the first verdict ${money(d("hunter"))}, after tests ${money(d("hunter-follow"))}, over ${worlds} worlds.`);
}

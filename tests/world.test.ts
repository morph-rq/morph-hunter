import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventLog, fixedClock } from "../src/store/log.ts";
import { World } from "../src/world/world.ts";
import type { SourceKind } from "../src/world/types.ts";
import { close } from "./helpers.ts";

function setup(): { log: EventLog; world: World; clock: ReturnType<typeof fixedClock> } {
  const clock = fixedClock("2026-01-01T00:00:00Z");
  const log = new EventLog(null, clock);
  return { log, world: new World(log), clock };
}
function report(world: World, key: string, origin: string, kind: SourceKind, value: number | undefined, stance: "supports" | "refutes" = "supports", publishedAt = "2026-01-01T00:00:00Z"): void {
  const s = world.addSource({ title: `${origin} page ${Math.random()}`, origin, kind, publishedAt, retrievedAt: publishedAt });
  world.addEvidence(key, { sourceId: s.id, quote: `value ${value}`, value, stance, verified: true });
}

test("event log: chained, replayable as of a time, and tamper-evident on disk", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hunter-log-"));
  const file = path.join(dir, "events.jsonl");
  const clock = fixedClock("2026-01-01T00:00:00Z", 60_000);
  const log = new EventLog(file, clock);
  log.append("a", { n: 1 });
  log.append("b", { n: 2 });
  log.append("a", { n: 3 });
  assert.equal(log.length, 3);
  assert.deepEqual(log.verify(), { ok: true });
  assert.equal(log.replay({ asOf: "2026-01-01T00:01:30Z" }).length, 2);
  assert.equal(log.replay({ types: ["a"] }).length, 2);
  log.close();

  const reopened = new EventLog(file, clock);
  assert.equal(reopened.length, 3);
  reopened.append("c", {});
  reopened.close();

  const lines = fs.readFileSync(file, "utf8").trim().split("\n");
  const edited = JSON.parse(lines[1]);
  edited.data.n = 99;
  lines[1] = JSON.stringify(edited);
  fs.writeFileSync(file, lines.join("\n") + "\n");
  assert.throws(() => new EventLog(file), /chain is broken at event 1/);
  fs.rmSync(dir, { recursive: true });
});

test("world: ten pages from one origin count as one; independent origins narrow the estimate", () => {
  const { world } = setup();
  world.assert({ key: "price", text: "Hourly price", unit: "money" });
  for (let i = 0; i < 10; i++) report(world, "price", "blog-network", "press", 50);
  const one = world.estimate("price")!;
  assert.equal(one.origins, 1);
  assert.equal(one.sources, 10);
  const spreadOne = one.p90 / one.p10;

  report(world, "price", "statistics-office", "official", 52);
  report(world, "price", "marketplace", "market", 49);
  const three = world.estimate("price")!;
  assert.equal(three.origins, 3);
  assert.ok(three.p90 / three.p10 < spreadOne * 0.6, "agreement between independent origins narrows the range");
  close(three.median, 51, 1.5);
});

test("world: disagreement widens the estimate and is reported as a contradiction", () => {
  const { world } = setup();
  world.assert({ key: "rate", text: "Hourly rate", unit: "money" });
  report(world, "rate", "a", "market", 10);
  report(world, "rate", "b", "market", 11);
  const agree = world.estimate("rate")!;
  assert.equal(world.contradictions().length, 0);
  assert.equal(agree.contradicted, false);
  report(world, "rate", "c", "market", 40);
  const disagree = world.estimate("rate")!;
  assert.ok(disagree.disagreement > 4);
  assert.equal(disagree.contradicted, true, "the estimate says of itself what the list of contradictions says of it");
  assert.ok(disagree.p90 / disagree.p10 > 2 * (agree.p90 / agree.p10));
  const c = world.contradictions();
  assert.equal(c.length, 1);
  assert.equal(c[0].kind, "numeric");
  assert.deepEqual(c[0].sides.map((s) => s.origins.length), [2, 1]);
});

test("world: backing is the chance the sources behind a figure are right, by origin and by how far they agree", () => {
  const { world } = setup();
  world.assert({ key: "rate", text: "Hourly rate", unit: "money" });
  assert.equal(world.backing("rate"), null, "nothing has been said yet");
  assert.equal(world.backing("no such claim"), null);
  report(world, "rate", "a", "community", 10);
  close(world.backing("rate")!, 0.55, 1e-9);
  // A second page from the same origin is the same voice: the origin counts by the best kind of source it has.
  report(world, "rate", "a", "market", 10);
  close(world.backing("rate")!, 0.85, 1e-9);
  // A second origin that agrees: at least one of the two is right.
  report(world, "rate", "b", "market", 10.5);
  close(world.backing("rate")!, 1 - 0.15 * 0.15, 1e-9);
  // A third that says four times as much: more origins, and less reason to trust the pooled figure.
  report(world, "rate", "c", "market", 40);
  assert.ok(world.estimate("rate")!.disagreement > 4);
  assert.ok(world.backing("rate")! < 0.85, `origins that contradict each other back the figure less than one alone (${world.backing("rate")})`);
});

test("world: a seller's own claim barely moves a pooled number", () => {
  const { world } = setup();
  world.assert({ key: "income", text: "Monthly income", unit: "money" });
  report(world, "income", "market", "market", 300);
  report(world, "income", "seller", "promotional", 5000);
  const est = world.estimate("income")!;
  assert.ok(est.median < 450, `the pooled value stays near the market's (${est.median})`);
});

test("world: a seller's figure is left out of a number anyone else gives, and is still shown to contradict it", () => {
  const { world } = setup();
  world.assert({ key: "income", text: "Monthly income", unit: "money" });
  report(world, "income", "forum", "community", 300);
  const alone = world.estimate("income")!, backedAlone = world.backing("income")!;
  assert.equal(alone.leftOut, 0);
  // One forum post against a seller's page that prints four times as much: the estimate is the forum post's.
  report(world, "income", "seller", "promotional", 1200);
  const est = world.estimate("income")!;
  assert.deepEqual([est.median, est.p10, est.p90, est.origins, est.sources, est.disagreement], [alone.median, alone.p10, alone.p90, 1, 1, 1], "the seller's figure moves nothing");
  assert.equal(est.leftOut, 1);
  assert.equal(world.backing("income"), backedAlone, "and a seller's page is no reason to trust the figure more, or less");
  assert.equal(world.sellerOnly("income"), false);
  const out = world.leftOut("income");
  assert.equal(out.length, 1);
  assert.equal(world.sources.get(out[0])!.origin, "seller");
  // Where the two are further apart than their own noise explains, the person is still told that they do not agree.
  world.assert({ key: "price", text: "Price", unit: "money" });
  report(world, "price", "listings", "market", 300);
  report(world, "price", "seller", "promotional", 5000);
  assert.deepEqual([Math.round(world.estimate("price")!.median), world.estimate("price")!.leftOut, world.estimate("price")!.disagreement], [300, 1, 1]);
  const c = world.contradictions().find((x) => x.key === "price");
  assert.ok(c, "a market page and a seller's page far apart are listed as contradicting each other");
  assert.equal(world.estimate("price")!.contradicted, false, "the estimate is made of the market's figure alone, and that figure contradicts nothing");
  assert.match(c.detail, /range from 300 to 5[,.]?000/);
  assert.deepEqual(c.sides.map((s) => s.origins), [["listings"], ["seller"]]);
  // A second seller is left out too; a source of unknown kind is no seller and is pooled.
  report(world, "income", "seller two", "promotional", 2000);
  assert.deepEqual([world.estimate("income")!.median, world.estimate("income")!.leftOut], [alone.median, 2]);
  report(world, "income", "somebody", "unknown", 330);
  assert.deepEqual([world.estimate("income")!.origins, world.estimate("income")!.leftOut], [2, 2]);
  assert.ok(world.estimate("income")!.median > 300 && world.estimate("income")!.median < 330);
});

test("world: a seller's figure that is left out does not choose the scale the others are read on", () => {
  // A seller who says "always booked" (100%) beside a listing that says 20%: the share is still read as a share.
  const alone = new World(null), beside = new World(null);
  for (const w of [alone, beside]) {
    w.assert({ key: "booked", text: "Share of days booked", unit: "percent" });
    report(w, "booked", "listings", "market", 0.2);
    w.assert({ key: "fee", text: "Fee", unit: "money" });
    report(w, "fee", "listings", "market", 40);
  }
  report(beside, "booked", "seller", "promotional", 1);
  // A seller who says "no fees" beside a listing that says 40: the amount is still read as an amount above nothing.
  report(beside, "fee", "seller", "promotional", 0);
  for (const key of ["booked", "fee"]) {
    const a = alone.estimate(key)!, b = beside.estimate(key)!;
    assert.deepEqual([b.median, b.p10, b.p90, b.origins], [a.median, a.p10, a.p90, a.origins], key);
    assert.equal(b.leftOut, 1, key);
    assert.deepEqual(beside.backing(key), alone.backing(key), key);
  }
  assert.ok(beside.estimate("booked")!.p90 < 1, "a share stays under one");
  // Both are far from the listing, and both are still listed as contradicting it.
  assert.deepEqual(beside.contradictions().map((c) => c.key).sort(), ["booked", "fee"]);
});

test("world: where only sellers give a figure, theirs is the estimate and is marked as theirs", () => {
  const { world } = setup();
  world.assert({ key: "income", text: "Monthly income", unit: "money" });
  report(world, "income", "seller", "promotional", 1200);
  report(world, "income", "seller two", "promotional", 1200);
  const est = world.estimate("income")!;
  assert.deepEqual([Math.round(est.median), est.origins, est.leftOut], [1200, 2, 0]);
  assert.equal(world.sellerOnly("income"), true);
  assert.deepEqual(world.leftOut("income"), []);
});

test("world: unverified quotes are ignored", () => {
  const { world } = setup();
  world.assert({ key: "x", text: "X", unit: "money" });
  const s = world.addSource({ title: "t", origin: "o", kind: "official", retrievedAt: "2026-01-01T00:00:00Z" });
  world.addEvidence("x", { sourceId: s.id, quote: "made up", value: 7, stance: "supports", verified: false });
  assert.equal(world.estimate("x"), null);
});

test("world: credence moves once per origin and cancels inside an origin", () => {
  const { world } = setup();
  world.assert({ key: "legal", text: "It is permitted", unit: "boolean" });
  assert.equal(world.credence("legal"), null);
  report(world, "legal", "regulator", "official", undefined);
  const one = world.credence("legal")!.p;
  close(one, 0.92, 1e-9);
  report(world, "legal", "regulator", "official", undefined);
  close(world.credence("legal")!.p, one, 1e-9, "the same origin again changes nothing");
  report(world, "legal", "forum", "community", undefined, "refutes");
  const two = world.credence("legal")!;
  assert.ok(two.p < one && two.p > 0.85);
  assert.equal(world.contradictions().length, 1);
  report(world, "legal", "seller", "promotional", undefined);
  close(world.credence("legal")!.p, two.p, 1e-9, "a source worse than a coin flip adds nothing");
});

test("world: an old report of a fast-moving value gives a wider range than the same report made last week", () => {
  const range = (published: string): number => {
    const { world } = setup();
    world.assert({ key: "p", text: "Price", unit: "money", halfLifeDays: 90 });
    report(world, "p", "one", "market", 100, "supports", published);
    const est = world.estimate("p", "2026-01-01T00:00:00Z")!;
    return est.p90 / est.p10;
  };
  assert.ok(range("2025-01-01T00:00:00Z") > 1.5 * range("2025-12-25T00:00:00Z"), "its age is in the range, which is why being old is a note and no warning");
});

test("world: old reports of a fast-moving value count for less and are flagged stale", () => {
  const { world } = setup();
  world.assert({ key: "p", text: "Price", unit: "money", halfLifeDays: 90 });
  report(world, "p", "old", "market", 100, "supports", "2025-01-01T00:00:00Z");
  const now = "2026-01-01T00:00:00Z";
  assert.equal(world.estimate("p", now)!.stale, true);
  report(world, "p", "new", "market", 60, "supports", "2025-12-20T00:00:00Z");
  const est = world.estimate("p", now)!;
  assert.equal(est.stale, false);
  assert.ok(est.median < 70, "the recent report dominates");
});

test("world: percent claims pool to a rate distribution", () => {
  const { world } = setup();
  world.assert({ key: "conv", text: "Conversion", unit: "percent" });
  report(world, "conv", "a", "research", 0.02);
  report(world, "conv", "b", "market", 0.03);
  const d = world.estimateDist("conv")!;
  assert.equal(d.kind, "beta");
  if (d.kind === "beta") close(d.a / (d.a + d.b), 0.0245, 0.004);
});

test("world: conditions are true, false or unknown", () => {
  const { world } = setup();
  world.assert({ key: "cost", text: "Cost per unit", unit: "money" });
  assert.equal(world.holds({ id: "c", text: "", claim: "cost", op: "<", value: 5 }), "unknown");
  report(world, "cost", "a", "official", 2);
  assert.equal(world.holds({ id: "c", text: "", claim: "cost", op: "<", value: 5 }), true);
  assert.equal(world.holds({ id: "c", text: "", claim: "cost", op: ">", value: 5 }), false);
  assert.equal(world.holds({ id: "c", text: "", claim: "cost", op: "<", value: 2.05 }), "unknown");
  assert.equal(world.holds({ id: "c", text: "", claim: "missing", op: "exists" }), "unknown");
});

test("world: a point-in-time view sees only what was known then, and cannot be edited", () => {
  const { log, world, clock } = setup();
  world.assert({ key: "p", text: "Price", unit: "money" });
  report(world, "p", "a", "market", 100);
  const before = clock();
  clock.set("2026-03-01T00:00:00Z");
  report(world, "p", "b", "market", 300);
  const then = new World(log, before);
  close(then.estimate("p")!.median, 100, 1e-6);
  assert.ok(world.estimate("p")!.median > 150);
  assert.throws(() => then.assert({ key: "q", text: "Q" }), /point-in-time/);
  assert.equal(world.history("p").length, 2);
});

test("world: effects propagate by sign, and conflicting paths are marked undetermined", () => {
  const { world } = setup();
  world.link({ from: "gpu-price", to: "inference-cost", sign: 1, status: "hypothesis" });
  world.link({ from: "inference-cost", to: "ai-service-margin", sign: -1, status: "hypothesis" });
  world.link({ from: "inference-cost", to: "ai-adoption", sign: -1, status: "hypothesis" });
  world.link({ from: "ai-adoption", to: "gpu-rental-demand", sign: 1, status: "hypothesis" });
  world.link({ from: "gpu-price", to: "gpu-rental-demand", sign: 1, status: "hypothesis" });
  const fx = world.propagate("gpu-price", -1);
  const get = (n: string) => fx.find((f) => f.node === n)!;
  assert.equal(get("inference-cost").sign, -1);
  assert.equal(get("ai-service-margin").sign, 1);
  assert.equal(get("ai-service-margin").order, 2);
  assert.equal(get("ai-adoption").sign, 1);
  assert.equal(get("gpu-rental-demand").sign, 0, "cheaper GPUs cut rental demand directly but raise it through adoption");
});

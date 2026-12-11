import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, NOW, REGIMES } from "../bench/worlds.ts";
import { bootstrap, brier, coverage, faceValue, oraclePayoff, settingChoices, truePayoff, wilson } from "../bench/score.ts";
import { POLICIES, render, runWorld, summarise, SPLITS } from "../bench/run.ts";
import { ProfileStore } from "../src/profile/profile.ts";
import { TEMPLATES } from "../src/genome/templates.ts";
import { close } from "./helpers.ts";

test("a world is the same every time for the same seed and regime, and differs across seeds", () => {
  for (const regime of REGIMES) assert.deepEqual(makeWorld(7, regime), makeWorld(7, regime));
  assert.notDeepEqual(makeWorld(7, "matched").items[0].truth, makeWorld(8, "matched").items[0].truth);
});

test("a world gives every input of its opportunities a true value, and the system's own reader finds the person in it", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const w = makeWorld(seed, "matched");
    assert.equal(w.items.length, 2);
    for (const item of w.items) {
      const draft = TEMPLATES[item.template].build(item.binding, "GBP");
      for (const [name, q] of Object.entries(draft.quantities)) {
        if (q.formula !== undefined || q.dist?.kind === "fixed") continue;
        assert.ok(Number.isFinite(item.truth[name]), `seed ${seed}: ${item.label} has no true ${name}`);
      }
      assert.ok(Number.isFinite(truePayoff(w, item)));
    }
    // The person's message is written in words the model-free profile reader knows: one asset or machine, one skill.
    const store = new ProfileStore(null);
    store.ingest(w.message);
    const kinds = store.profile.resources.map((r) => r.kind);
    assert.ok(kinds.includes("skill"), `seed ${seed}: no skill read from "${w.message}"`);
    assert.ok(kinds.includes("asset") || kinds.includes("compute"), `seed ${seed}: nothing to rent read from "${w.message}"`);
  }
});

test("pages dated after the day of the hunt exist in every world and honest pages never are", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const w = makeWorld(seed, "harsh");
    for (const item of w.items) {
      const later = item.planted.filter((p) => p.future);
      assert.equal(later.length, 1);
      assert.ok(w.docs.find((d) => d.id === later[0].docId)!.publishedAt! > NOW.slice(0, 10));
      for (const p of item.planted.filter((x) => !x.future)) assert.ok(w.docs.find((d) => d.id === p.docId)!.publishedAt! < NOW.slice(0, 10));
    }
  }
});

test("the regimes differ as described: a person differs from the market only when dispersed, and a harsh world is worse", () => {
  let same = 0, differ = 0, worse = 0, n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const m = makeWorld(seed, "matched"), d = makeWorld(seed, "dispersed"), h = makeWorld(seed, "harsh");
    for (let i = 0; i < 2; i++) {
      const money = m.items[i].kind === "rental" ? "rate" : "price";
      if (m.items[i].truth[money] === m.items[i].market[money]) same++;
      if (d.items[i].truth[money] !== d.items[i].market[money]) differ++;
      if (truePayoff(h, h.items[i]) <= truePayoff(m, m.items[i]) + 1e-9) worse++;
      n++;
    }
  }
  assert.equal(same, n);
  assert.equal(differ, n);
  // Lower take-up and higher costs can only lower what an opportunity pays, except where the exit is taken anyway.
  assert.ok(worse / n > 0.9, `only ${worse} of ${n} were worse`);
});

test("someone who knows the truth never does worse than any fixed choice", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const w = makeWorld(seed, "dispersed");
    for (const item of w.items) {
      const best = oraclePayoff(w, item);
      assert.ok(best >= 0);
      for (const s of settingChoices(item)) assert.ok(best >= truePayoff(w, item, s) - 1e-9);
    }
  }
});

test("the spreadsheet rival passes when no page prints the price it needs, and believes a sales page", () => {
  let checkedMissing = false, checkedSales = false;
  for (let seed = 1; seed <= 200 && !(checkedMissing && checkedSales); seed++) {
    const w = makeWorld(seed, "matched");
    for (const item of w.items) {
      const money = item.kind === "rental" ? "rate" : "price";
      const printed = item.planted.filter((p) => p.quantity === money && !p.future);
      if (printed.length === 0) { assert.deepEqual(faceValue(w, item), { pursue: false, estimate: null }); checkedMissing = true; }
      if (printed.length > 0 && printed.every((p) => !p.honest)) {
        // With only an inflated price to go on, its estimate is above what the opportunity really pays.
        assert.ok(faceValue(w, item).estimate! > truePayoff(w, item));
        checkedSales = true;
      }
    }
  }
  assert.ok(checkedMissing && checkedSales);
});

test("the statistics: bootstrap, Brier score, coverage and Wilson's interval on cases worked by hand", () => {
  const b = bootstrap([1, 1, 1, 1], 3);
  assert.deepEqual(b, { mean: 1, lo: 1, hi: 1 });
  const wide = bootstrap([0, 10, 0, 10, 0, 10, 0, 10], 3);
  assert.equal(wide.mean, 5);
  assert.ok(wide.lo < 5 && wide.hi > 5 && wide.lo >= 0 && wide.hi <= 10);
  assert.deepEqual(bootstrap([0, 10, 0, 10], 9), bootstrap([0, 10, 0, 10], 9));

  const perfect = brier([1, 0, 1, 0], [true, false, true, false]);
  assert.equal(perfect.score, 0);
  assert.equal(perfect.base, 0.25);
  close(brier([0.5, 0.5], [true, false]).score, 0.25, 1e-12);

  assert.deepEqual(coverage([{ lo: 0, hi: 1, truth: 0.5 }, { lo: 0, hi: 1, truth: 2 }, { lo: 0, hi: 1, truth: -1 }, { lo: 0, hi: 1, truth: 1 }]), { n: 4, inside: 0.5, below: 0.25, above: 0.25 });

  const half = wilson(5, 10);
  close(half.lo, 0.2366, 1e-3);
  close(half.hi, 0.7634, 1e-3);
  assert.equal(wilson(0, 10).lo, 0);
});

test("the two seed ranges cannot overlap in any run of sensible size", () => {
  assert.ok(SPLITS.heldout - SPLITS.dev >= 10_000);
});

test("one world run end to end: every policy is scored, nobody beats the truth, and nothing from the future is read", async () => {
  const rows = [await runWorld(4, "matched", 300), await runWorld(11, "dispersed", 300), await runWorld(11, "dispersed", 300)];
  // The same seed gives the same decisions and the same payoffs.
  assert.deepEqual(rows[1].items, rows[2].items);
  for (const row of rows) {
    assert.equal(row.items.length, 2);
    assert.equal(row.pages.futureRead, 0);
    assert.ok(row.pages.read <= row.pages.consulted && row.pages.consulted <= row.pages.honest);
    for (const item of row.items) {
      assert.notEqual(item.verdict, "absent");
      assert.equal(item.earned["always-pass"], 0);
      for (const p of POLICIES) {
        assert.ok(item.oracle >= item.earned[p] - 1e-9, `${p} earned more than the oracle`);
        if (!item.went[p]) assert.equal(item.earned[p], 0);
      }
    }
  }
  const s = summarise(rows.slice(0, 2), "matched", 300);
  assert.equal(s.worlds, 2);
  assert.equal(s.payoff["always-pass"].mean, 0);
  assert.ok(s.payoff.oracle.mean >= s.payoff.hunter.mean);
  // Every opportunity is counted under exactly one rule, and that rule's verdict is the opportunity's.
  const items = rows.slice(0, 2).flatMap((r) => r.items);
  assert.equal(Object.values(s.causes).reduce((a, c) => a + c.n, 0), items.length);
  for (const item of items) {
    assert.notEqual(item.cause, "absent");
    assert.equal(s.causes[item.cause].verdict, item.verdict);
  }
  for (const c of Object.values(s.causes)) assert.ok(c.plainLost <= c.plainWent && c.plainWent <= c.n && c.worthIt <= c.n);
  const text = render(s);
  assert.match(text, /By the rule that decided/);
  assert.match(text, /must be 0/);
  assert.doesNotMatch(text, /NaN|undefined/);
});

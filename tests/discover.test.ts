import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world/world.ts";
import { ProfileStore } from "../src/profile/profile.ts";
import { discover, scanQueries, type Candidate, type DiscoverInput } from "../src/discover/discover.ts";
import { validate } from "../src/genome/ops.ts";

const NOW = "2026-06-01T00:00:00.000Z";
const shape = (c: Candidate): string => c.genome.lineage.template?.split(":")[0] ?? "joined";
const BOOKKEEPER = "I'm a bookkeeper with 12 years' experience. I have an RTX 4090 workstation that sits idle most of the day and a newsletter with 4,000 subscribers about home espresso.";

function setup(message: string): DiscoverInput {
  const store = new ProfileStore(null);
  store.ingest(message);
  return { profile: store.profile, world: new World(null), now: NOW, currency: "USD" };
}
function source(w: World, origin: string): string {
  return w.addSource({ title: origin, origin, kind: "official", publishedAt: "2026-05-01", retrievedAt: NOW }).id;
}
function price(w: World, good: string, market: string, value: number): void {
  const claim = `price.${good.replace(/\s+/g, "-")}.${market.replace(/\s+/g, "-")}`;
  w.assert({ key: claim, text: `${good} on ${market}`, unit: "money" });
  const s = w.addSource({ title: `${market} ${good}`, origin: `${market.replace(/\s+/g, "")}.example`, kind: "market", publishedAt: "2026-05-01", retrievedAt: NOW });
  w.addEvidence(claim, { sourceId: s.id, quote: `${good} ${value}`, value, stance: "supports", verified: true });
  w.addSignal({ kind: "price", title: `${good} on ${market}`, claim, slots: { good, market }, sourceId: s.id });
}

test("what the person has becomes candidates, each a valid genome saying what set it off", () => {
  const input = setup(BOOKKEEPER);
  const d = discover(input);
  const templates = d.candidates.filter((c) => c.strategy === "resources").map(shape).sort();
  assert.deepEqual(templates, ["audience-product", "capacity-rental", "skill-service"]);
  for (const c of d.candidates) {
    assert.deepEqual(validate(c.genome), []);
    if (c.strategy === "resources") assert.match(c.why, /^You said/);
  }
  const rental = d.candidates.find((c) => shape(c) === "capacity-rental")!.genome;
  assert.equal(rental.quantities.capacity.basis, "assumption", "nobody said how many hours are spare, so it is not recorded as their figure");
  assert.ok(rental.quantities.capacity.userKnows);
});

test("someone with nothing stated gets no candidates rather than invented ones", () => {
  assert.equal(discover(setup("Hello, what can you do?")).candidates.length, 0);
});

test("a reported rule becomes a service for those it falls on, tied to the claim that carries its evidence", () => {
  const input = setup(BOOKKEEPER);
  const w = input.world;
  w.assert({ key: "regulation.e-invoicing.in_force", text: "E-invoicing becomes mandatory", unit: "boolean" });
  w.addSignal({ kind: "regulation", title: "E-invoicing mandatory for small traders from January", claim: "regulation.e-invoicing.in_force", slots: { rule: "the e-invoicing rule", who: "small traders", task: "set up e-invoicing", tag: "skill.bookkeeping" }, closes: "2027-01-01", sourceId: source(w, "gov.example") });
  w.addSignal({ kind: "regulation", title: "An old filing rule", claim: "regulation.old.in_force", slots: { rule: "the old rule", who: "shops", task: "file a form" }, closes: "2026-02-01", sourceId: source(w, "gov.example") });
  w.addSignal({ kind: "regulation", title: "Something is changing", claim: "regulation.vague.in_force", slots: {}, sourceId: source(w, "blog.example") });
  const d = discover(input);
  const rule = d.candidates.find((c) => shape(c) === "requirement-service");
  assert.ok(rule);
  assert.equal(rule.genome.enablers[0].claim, "regulation.e-invoicing.in_force");
  assert.equal(rule.genome.timing?.closes, "2027-01-01");
  assert.equal(rule.genome.horizonMonths, 8, "seven months to the deadline, plus one");
  assert.ok(d.dropped.some((x) => /window closed/.test(x.because)));
  assert.ok(d.dropped.some((x) => /does not say who must do what/.test(x.because)));
});

test("the same good at clearly different prices in two markets becomes a resale candidate; a thin gap does not", () => {
  const input = setup("I have $3,000 saved.");
  price(input.world, "film cameras", "estate sales", 80);
  price(input.world, "film cameras", "the online marketplace", 190);
  price(input.world, "desk lamps", "outlet", 40);
  price(input.world, "desk lamps", "the online marketplace", 44);
  const d = discover(input);
  assert.equal(d.candidates.length, 1);
  const g = d.candidates[0].genome;
  assert.equal(shape(d.candidates[0]), "resale-arbitrage");
  assert.equal(g.quantities.buy_price.claim, "price.film-cameras.estate-sales");
  assert.equal(g.quantities.sell_price.claim, "price.film-cameras.the-online-marketplace");
  assert.ok(d.dropped.some((x) => /desk lamps/.test(x.title) && /inside what fees/.test(x.because)));
});

test("a first step that produces what a second needs and the person lacks is joined to it", () => {
  const input = setup("I'm a bookkeeper.");
  const w = input.world;
  w.assert({ key: "regulation.e-invoicing.in_force", text: "E-invoicing becomes mandatory", unit: "boolean" });
  w.addSignal({ kind: "regulation", title: "E-invoicing mandatory", claim: "regulation.e-invoicing.in_force", slots: { rule: "the e-invoicing rule", who: "small traders", task: "set up e-invoicing", tag: "skill.bookkeeping" }, sourceId: source(w, "gov.example") });
  const d = discover(input);
  const joined = d.candidates.filter((c) => c.strategy === "combine");
  assert.ok(joined.length >= 1, "the rule work brings clients, which the fixed-price service needs");
  for (const c of joined) {
    assert.deepEqual(validate(c.genome), []);
    assert.equal(c.genome.lineage.parents.length, 2);
    assert.match(c.why, /which the second needs and you do not have yet/);
  }
  const withClients = setup("I'm a bookkeeper. I have 40 existing clients.");
  withClients.world.assert({ key: "regulation.e-invoicing.in_force", text: "x", unit: "boolean" });
  withClients.world.addSignal({ kind: "regulation", title: "E-invoicing mandatory", claim: "regulation.e-invoicing.in_force", slots: { rule: "the e-invoicing rule", who: "small traders", task: "set up e-invoicing", tag: "skill.bookkeeping" }, sourceId: source(withClients.world, "gov.example") });
  if (withClients.profile.resources.some((r) => r.tag.startsWith("network"))) {
    assert.equal(discover(withClients).candidates.filter((c) => c.strategy === "combine").length, 0, "nothing to join when the person already has the clients");
  }
});

test("a repeat of a candidate already kept is dropped and said to be", () => {
  const input = setup("I'm a bookkeeper.");
  const w = input.world;
  for (const [title, task] of [["E-invoicing mandatory", "set up e-invoicing"], ["E-invoicing: what traders must do", "move to electronic invoices"]]) {
    w.addSignal({ kind: "regulation", title, claim: "regulation.e-invoicing.in_force", slots: { rule: "the e-invoicing rule", who: "small traders", task, tag: "skill.bookkeeping" }, sourceId: source(w, "gov.example") });
  }
  const d = discover(input);
  assert.equal(d.candidates.filter((c) => shape(c) === "requirement-service").length, 1);
  assert.ok(d.dropped.some((x) => /nearly the same/.test(x.because)));
});

test("the scan looks for what touches the person, in a bounded number of queries", () => {
  const input = setup(BOOKKEEPER);
  const q = scanQueries(input.profile, "Leeds");
  assert.ok(q.some((x) => /bookkeeping/.test(x) && /Leeds/.test(x)));
  assert.ok(q.length <= 16);
  assert.equal(new Set(q).size, q.length);
});

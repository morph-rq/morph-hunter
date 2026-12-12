import { test } from "node:test";
import assert from "node:assert/strict";
import { EventLog, fixedClock } from "../src/store/log.ts";
import { extract, findMoney, parseNumber } from "../src/profile/extract.ts";
import { ProfileStore, decisionInputs } from "../src/profile/profile.ts";

const tags = (text: string): string[] => extract(text).map((r) => r.tag).sort();
const one = (text: string, tag: string) => extract(text).find((r) => r.tag === tag);

test("numbers and money are read in the forms people write them", () => {
  assert.equal(parseNumber("12,000"), 12000);
  assert.equal(parseNumber("1.250,50"), 1250.5);
  assert.equal(parseNumber("12.5"), 12.5);
  assert.equal(parseNumber("1 200"), 1200);
  assert.equal(parseNumber("3", "k"), 3000);
  assert.deepEqual(findMoney("about $8k and 500 euros, maybe ₸2,000,000").map((m) => [m.value, m.currency]), [[8000, "USD"], [500, "EUR"], [2000000, "KZT"]]);
  assert.deepEqual(findMoney("the 4090 has 24 GB"), []);
});

test("a first message from an engineer with a GPU", () => {
  const text = "I'm a software engineer in Lisbon. I have two RTX 4090 cards that sit idle most of the day and about $8,000 in savings. " +
    "I can give this 10 hours a week. I earn $6,000 a month. I don't want to take on any loans.";
  const found = extract(text);
  assert.deepEqual(found.map((r) => r.tag).sort(), [
    "capital.liquid", "compute.gpu.rtx-4090", "constraint.no-debt", "income.monthly", "location.lisbon", "skill.software", "time.weekly",
  ]);
  assert.equal(one(text, "capital.liquid")!.value, 8000);
  assert.equal(one(text, "capital.liquid")!.unit, "USD");
  assert.equal(one(text, "compute.gpu.rtx-4090")!.value, 2);
  assert.equal(one(text, "time.weekly")!.value, 10);
  assert.equal(one(text, "income.monthly")!.value, 6000);
  for (const r of found) {
    assert.equal(r.status, "confirmed");
    assert.ok(text.includes(r.source.quote!), `the quote for ${r.tag} is in the message`);
  }
});

test("different people, different resources", () => {
  assert.deepEqual(tags("I am a student. I speak Russian and English, and I have 3,500 followers on Telegram. I want to earn some side income."),
    ["audience.telegram", "goal.earn-some-side-income", "language.english", "language.russian"]);
  assert.deepEqual(tags("We run a small bakery in Almaty. We have a van and about 200 regular customers."),
    ["asset.vehicle.van", "business.small-bakery", "location.almaty", "network.clients"]);
  assert.deepEqual(tags("I work as a freelance designer, I charge €40 an hour, and I can't afford to lose more than €500."),
    ["income.hourly", "network.clients", "risk.affordable-loss", "risk.low", "skill.design"]);
  const freelance = extract("I work as a freelance designer.");
  assert.equal(freelance.find((r) => r.tag === "network.clients")!.status, "inferred");
  assert.match(freelance.find((r) => r.tag === "network.clients")!.source.reason!, /freelancers/);
  assert.equal(one("My salary is $72,000 a year.", "income.monthly")!.value, 6000);
  assert.equal(one("I can do 2 hours a day on this.", "time.weekly")!.value, 10);
});

test("what the person does not have is not recorded", () => {
  assert.deepEqual(tags("I need a designer and a camera for this."), []);
  assert.deepEqual(tags("I don't have a GPU."), []);
  assert.deepEqual(tags("My friend is a lawyer and he has a van."), []);
  assert.deepEqual(tags("The course costs $300."), []);
  assert.deepEqual(tags("Is renting out a GPU worth it?"), []);
  assert.deepEqual(tags("I am not a programmer."), []);
  assert.deepEqual(tags("I never want to do cold calling or hold inventory."), ["constraint.no-inventory", "constraint.no-selling"]);
});

test("a figure, a thing or a trade is recorded only when the sentence says it is the person's own", () => {
  // Each of these was recorded as confirmed before 11 December 2026 (docs/CRITIQUE.md, fault 2).
  // Money owed, spent, lost, locked away or paid out regularly is not money to put into an idea.
  assert.deepEqual(tags("I have a £200,000 mortgage and £3,000 in savings."), ["capital.liquid"]);
  assert.equal(one("I have a £200,000 mortgage and £3,000 in savings.", "capital.liquid")!.value, 3000);
  assert.deepEqual(tags("I'm a nurse. I owe £9,000 on my credit card and have no savings."), ["skill.medical"]);
  assert.deepEqual(tags("I have a budget of £50 a week for groceries."), []);
  assert.deepEqual(tags("I lost £2,000 in savings to a scam."), []);
  assert.deepEqual(tags("I spent £4,000 on a camera I have never used."), []);
  assert.deepEqual(tags("I charge £35 an hour but am fully booked; I have £20,000 invested in my pension."), ["income.hourly"]);
  assert.deepEqual(tags("My rent went up so I now pay £1,400 a month."), []);
  assert.deepEqual(tags("My rent is £900 a month and I have 5 hours a week."), ["time.weekly"]);
  assert.deepEqual(tags("My brother has £50,000 in savings."), []);
  // A limit on losses is read only where the amount is what would be lost.
  assert.deepEqual(tags("I'd lose my job if I spent more than £500 on this."), []);
  assert.deepEqual(tags("I can't afford to lose £500."), ["risk.low"]);
  assert.equal(one("I can risk up to £800 on this.", "risk.affordable-loss")!.value, 800);
  // A thing sold, lost or rented from someone is not the person's to use.
  assert.deepEqual(tags("I sold my car last year. I have no garage."), []);
  assert.deepEqual(tags("I used to have a van but it was stolen."), []);
  assert.deepEqual(tags("I have a house I rent from a landlord."), []);
  assert.deepEqual(tags("I have a spare room I rent out."), ["asset.space.room"]);
  // Someone else's trade, a trade denied and a trade still being learned are not skills the person has.
  assert.deepEqual(tags("My wife is an accountant and I am good at listening."), []);
  assert.deepEqual(tags("I'm not a programmer but I'm learning python."), []);
  assert.deepEqual(tags("I paid £500 for a course on marketing."), []);
  assert.deepEqual(tags("I am growth-minded and have experience with customers who hate me."), []);
  assert.deepEqual(tags("My wife is a nurse and I am an accountant."), ["skill.bookkeeping"]);
  assert.equal(one("My partner and I have £5,000 saved.", "capital.liquid")!.value, 5000);
  // A decimal comma is a decimal: one and a half hours, not five.
  assert.equal(one("I have 1,5 hours a week.", "time.weekly")!.value, 1.5);
  assert.equal(one("I can give it 2.5 hours a day.", "time.weekly")!.value, 12.5);

  // What these rules must not cost: plain statements still read as before.
  assert.equal(one("I have about $8,000 in savings.", "capital.liquid")!.value, 8000);
  assert.equal(one("I can invest up to €2,000.", "capital.liquid")!.value, 2000);
  assert.equal(one("I've got £1,500 set aside for this.", "capital.liquid")!.value, 1500);
  assert.equal(one("I have a budget of £3,000 for this.", "capital.liquid")!.value, 3000);
  assert.equal(one("I earn £2,400 a month.", "income.monthly")!.value, 2400);
  assert.equal(one("I work as a developer for $120k a year and have 2 hours a day free.", "income.monthly")!.value, 10000);
  assert.equal(one("My job pays £30,000 a year.", "income.monthly")!.value, 2500);
  assert.ok(one("I'm a programmer and I know python.", "skill.software"));
  assert.ok(one("I have a van and a camera.", "asset.vehicle.van"));
});

test("the profile keeps confirmed apart from inferred, survives a restart and honours a removal", () => {
  const log = new EventLog(null, fixedClock("2026-01-01T00:00:00Z"));
  const store = new ProfileStore(log);
  const first = store.ingest("I work as a freelance designer.", "m1");
  assert.deepEqual(first.map((r) => [r.tag, r.status]), [["skill.design", "confirmed"], ["network.clients", "inferred"]]);
  assert.equal(store.ingest("I work as a freelance designer.", "m2").length, 0, "saying it twice changes nothing");

  assert.equal(store.retract("network.clients"), true);
  store.ingest("As I said, I'm a freelance designer.", "m3");
  assert.ok(!store.profile.resources.some((r) => r.tag === "network.clients"), "an inference the person removed does not come back");
  store.ingest("I have 12 past clients.", "m4");
  assert.equal(store.profile.resources.find((r) => r.tag === "network.clients")!.status, "confirmed", "but their own statement does");
  assert.equal(store.profile.resources.find((r) => r.tag === "network.clients")!.value, 12);

  store.ingest("I have $2,000 in savings.", "m5");
  store.ingest("Actually I have $3,500 saved.", "m6");
  assert.equal(store.profile.resources.filter((r) => r.tag === "capital.liquid").length, 1);
  assert.equal(store.profile.resources.find((r) => r.tag === "capital.liquid")!.value, 3500);

  const again = new ProfileStore(log);
  assert.deepEqual(again.profile, store.profile);
});

test("decision inputs say what is known, what is inferred and what is only assumed", () => {
  const empty = decisionInputs({ resources: [], retracted: [] });
  assert.equal(empty.liquidCapital.status, "unknown");
  assert.equal(empty.hourlyValue.status, "unknown");
  assert.equal(empty.weeklyHours.status, "assumed");
  assert.ok(empty.weeklyHours.range, "an assumption carries its range");
  assert.equal(empty.riskAversion.value, 2);
  assert.equal(empty.currency, "USD");
  assert.equal(empty.region.status, "assumed");

  const store = new ProfileStore(null);
  store.ingest("I live in Berlin. I have €12,000 saved and earn €4,800 a month. I can't afford to lose more than €1,500. I can give it 6 hours a week.");
  const d = decisionInputs(store.profile);
  assert.equal(d.currency, "EUR");
  assert.deepEqual([d.liquidCapital.value, d.liquidCapital.status], [12000, "confirmed"]);
  assert.deepEqual([d.hourlyValue.value, d.hourlyValue.status], [30, "inferred"]);
  assert.deepEqual([d.affordableLoss.value, d.affordableLoss.status], [1500, "confirmed"]);
  assert.deepEqual([d.weeklyHours.value, d.weeklyHours.status], [6, "confirmed"]);
  assert.deepEqual([d.riskAversion.value, d.riskAversion.status], [3, "inferred"]);
  assert.deepEqual(d.region, { value: "Berlin", status: "confirmed" });
});

test("what a spare hour is worth is the person's to say, and a rate they charge is only the most it could be", () => {
  assert.deepEqual(tags("A spare hour is worth £15 to me."), ["time.spare-value"]);
  assert.equal(one("An hour of my free time is worth about $12.", "time.spare-value")!.value, 12);
  assert.equal(one("My spare time is worth £20 an hour to me.", "time.spare-value")!.value, 20);
  assert.deepEqual(tags("I charge £40 an hour but a spare hour is worth £10 to me."), ["income.hourly", "time.spare-value"]);
  // Not a price on an hour: something sold in spare time, a rate charged, and time worth "a lot".
  assert.deepEqual(tags("In my spare time I sell prints worth £200 a month."), []);
  assert.deepEqual(tags("I charge £35 an hour."), ["income.hourly"]);
  assert.deepEqual(tags("My free time is worth a lot; I have £4,000 saved."), ["capital.liquid"]);

  // A rate is what a client pays for an hour that was sold. Before 12 December 2026 it was taken, as confirmed,
  // for what any hour of the person's is worth (docs/CRITIQUE.md, fault 9).
  const store = new ProfileStore(null);
  store.ingest("I charge £35 an hour.");
  const charged = decisionInputs(store.profile).hourlyValue;
  assert.deepEqual([charged.value, charged.status, charged.range], [35, "inferred", { kind: "uniform", min: 0, max: 35 }]);
  assert.match(charged.why!, /which is what a client pays for an hour\. An hour you would not have sold may be worth less to you\.$/);
  // Said outright, it is theirs and replaces the guess, whichever was said first.
  store.ingest("A spare hour is worth £12 to me.");
  const said = decisionInputs(store.profile).hourlyValue;
  assert.deepEqual([said.value, said.status, said.range], [12, "confirmed", undefined]);
  const other = new ProfileStore(null);
  other.ingest("A spare hour is worth £12 to me. I charge £35 an hour.");
  assert.deepEqual([decisionInputs(other.profile).hourlyValue.value, decisionInputs(other.profile).hourlyValue.status], [12, "confirmed"]);
});

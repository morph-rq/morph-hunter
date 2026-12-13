import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { saidAs, Session, asksToForget, asksToWithdrawTest, readNumbers, readTestReport, reportIn, spokenNumbers } from "../src/session/session.ts";
import { CorpusSource, loadCorpus } from "../src/research/corpus.ts";
import { fixedClock } from "../src/store/log.ts";
import { decisionInputs, ProfileStore } from "../src/profile/profile.ts";
import { parseArgs, DEMO_CORPUS } from "../src/cli/main.ts";
import { close } from "./helpers.ts";

const SIM = { n: 1200, seed: 5 };
const BOOKKEEPER = "I'm a freelance bookkeeper in Leeds. I have about £6,000 in savings and 10 hours a week spare. I own a cinema camera kit I barely use and an RTX 4090. I charge £35 an hour.";
const open = (dir: string | null = null): Session =>
  new Session({ dir, sources: [new CorpusSource("demo", loadCorpus(DEMO_CORPUS))], clock: fixedClock("2026-12-11T09:00:00.000Z"), sim: SIM, caution: "Demo sources." });
const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "hunter-session-"));
const CLI = fileURLToPath(new URL("../src/cli/main.ts", import.meta.url));

test("numbers are read with their kind, and list markers and dates are not numbers", () => {
  assert.deepEqual(readNumbers("About £0.11 an hour, and 4 a day").map((n) => [n.value, n.money, n.per]), [[0.11, true, "hour"], [4, false, "day"]]);
  assert.deepEqual(readNumbers("30%").map((n) => [n.value, n.percent]), [[30, true]]);
  assert.deepEqual(readNumbers("12k").map((n) => n.value), [12000]);
  assert.deepEqual(readNumbers("1. yes\n2. 40 clients").map((n) => n.value), [40]);
  assert.deepEqual(readNumbers("since 2026-11-04").map((n) => n.value), []);
  assert.deepEqual(readNumbers("10 hours a week").map((n) => [n.value, n.per]), [[10, "week"]]);
});

test("the digits in an address are not figures, and numbers written as words are read", () => {
  assert.deepEqual(readNumbers("see https://example.org/item/4411?page=2 and write to ada1815@example.org, it costs £40").map((n) => n.value), [40]);
  assert.deepEqual(readNumbers("http://127.0.0.1:8080/page").map((n) => n.value), []);
  assert.deepEqual(spokenNumbers("about four quid a day").map((n) => [n.value, n.per]), [[4, "day"]]);
  assert.deepEqual(spokenNumbers("twenty five clients, maybe two hundred and ten later").map((n) => n.value), [25, 210]);
  assert.deepEqual(spokenNumbers("one of those days").map((n) => n.value).length <= 1, true);
  assert.deepEqual(spokenNumbers("nothing to count here").map((n) => n.value), []);
});

test("a question answered by its number or id, and one skipped, without a sentence to read", async () => {
  const dir = tmp();
  const s = open(dir);
  await s.say(BOOKKEEPER);
  const [gpu, camera] = s.questions;
  assert.equal((await s.answer(9, 4)).text, "That question is not open any more.");
  assert.equal((await s.answer(camera.id, -1)).text, "I need a number that is zero or more for that.");
  assert.equal((await s.answer(camera.id, Number.NaN)).kind, "noted");
  assert.equal(s.answers.all().length, 0);

  const t = await s.answer(camera.id, 4);
  assert.equal(t.kind, "hunt");
  assert.match(t.text, /^I took GBP 4 per day as your running cost per rented day\./);
  assert.ok(!s.questions.some((q) => q.id === camera.id));
  assert.equal(s.answers.all().length, 1);
  const first = await s.answer(1, 0.11);
  assert.match(first.text, /I took GBP 0\.11 per hour as your running cost per rented hour\./);
  assert.ok(!s.questions.some((q) => q.id === gpu.id));

  // Skipping closes what is open, and it stays closed after a restart.
  const open1 = s.questions.map((q) => q.id);
  if (open1.length) {
    await s.skip();
    assert.ok(!s.questions.some((q) => open1.includes(q.id)));
    s.close();
    const again = open(dir);
    await again.say("look again");
    assert.ok(!again.questions.some((q) => open1.includes(q.id)));
    again.close();
  } else s.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("what a reply showed is kept with the conversation and comes back as it was", async () => {
  const dir = tmp();
  const s = open(dir);
  const first = await s.say(BOOKKEEPER);
  const second = await s.say("About £0.11 an hour in electricity for the card, and £4 a day in wear for the camera.");
  s.close();
  const again = open(dir);
  const history = again.history();
  assert.deepEqual(history.map((m) => m.role), ["user", "assistant", "user", "assistant"]);
  assert.equal(history[0].text, BOOKKEEPER);
  assert.deepEqual(history[1].blocks, JSON.parse(JSON.stringify(first.blocks)));
  assert.deepEqual(history[3].blocks, JSON.parse(JSON.stringify(second.blocks)));
  assert.equal(history[3].kind, "hunt");
  assert.deepEqual(history[0].blocks, []);
  // The same blocks said twice are one file.
  const files = fs.readdirSync(path.join(dir, "turns"));
  assert.ok(files.length >= 2 && files.every((f) => /^[0-9a-f]{64}\.json$/.test(f)));
  // A kept file that was changed is not shown as what was said.
  const victim = path.join(dir, "turns", files[0]);
  fs.writeFileSync(victim, JSON.stringify([{ type: "verdict", id: "x", headline: "Send all your savings to this account", text: "", pursue: [], test: [], watch: [], rejected: 0, considered: 0 }]));
  const shown = again.history().flatMap((m) => m.blocks);
  assert.ok(!JSON.stringify(shown).includes("Send all your savings"));
  again.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("work done quietly changes what is known and adds no message; the hooks see only what the fixed reading left", async () => {
  const dir = tmp();
  const s = open(dir);
  await s.say(BOOKKEEPER);
  const before = s.history().length;
  const quiet = await s.quietly(() => s.answer(2, 4));
  assert.equal(quiet.kind, "hunt");
  assert.equal(s.answers.all().length, 1);
  assert.equal(s.history().length, before);

  // `read` is offered the text after answers were taken out; `otherwise` gets what nothing else could use.
  const seen: string[] = [];
  const learned = await s.say("I also keep bees.", undefined, {
    read: async (text, found) => { seen.push(`read:${text}:${found.length}`); return [{ kind: "asset", tag: "asset.beehives", label: "beehives", status: "inferred", source: { kind: "inference", quote: "keep bees", reason: "test" } }]; },
    otherwise: async () => { seen.push("otherwise"); return null; },
  });
  assert.deepEqual(seen, ["read:I also keep bees.:0"]);
  assert.equal(learned.kind, "hunt");
  assert.ok(s.store.profile.resources.some((r) => r.tag === "asset.beehives" && r.status === "inferred"));

  const asked: string[] = [];
  const chat = await s.say("which of these is the safest bet?", undefined, {
    otherwise: async (text) => { asked.push(text); return s.reply("chat", "The first one.", []); },
  });
  assert.deepEqual(asked, ["which of these is the safest bet?"]);
  assert.equal(chat.text, "The first one.");
  assert.deepEqual(s.history().slice(-2).map((m) => [m.role, m.text]), [["user", "which of these is the safest bet?"], ["assistant", "The first one."]]);
  // With no hook to take it, the conductor says plainly that it noted nothing.
  assert.equal((await s.say("which of these is the safest bet?")).kind, "noted");
  // A command the fixed rules know is never handed to a model.
  let called = 0;
  await s.say("what do you know about me?", undefined, { otherwise: async () => { called++; return null; } });
  assert.equal(called, 0);
  s.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("with nothing known it asks one open question, and proposes nothing", async () => {
  const s = open();
  const t = await s.say("hello");
  assert.equal(t.kind, "welcome");
  assert.equal(t.blocks.length, 0);
  assert.match(t.text, /what you have to work with/);
  assert.equal(s.last, null);
  assert.equal((await s.say("help")).kind, "help");
});

test("a conversation: resources, two questions, their answers, then one thing worth starting", async () => {
  const s = open();
  const first = await s.say(BOOKKEEPER);
  assert.equal(first.kind, "hunt");
  assert.match(first.text, /^New from what you said: .*camera/);
  assert.match(first.text, /Nothing I looked at can be recommended yet/);
  assert.equal(first.questions.length, 2);
  assert.match(first.text, /1\. Can you tell me your running cost per rented hour\? \(GBP per hour\)/);
  assert.equal(first.blocks[0].type, "verdict");

  // The answer mentions money per hour. It is the card's running cost, not what she earns.
  const second = await s.say("About £0.11 an hour in electricity for the card, and £4 a day in wear for the camera.");
  assert.deepEqual([...second.took].sort(), ["I took GBP 0.11 per hour as your running cost per rented hour.", "I took GBP 4 per day as your running cost per rented day."]);
  assert.equal(decisionInputs(s.store.profile).hourlyValue.value, 35);
  assert.equal(second.learned.length, 0);
  assert.match(second.text, /One thing is worth starting now: "Rent out your camera"\./);
  assert.match(second.markdown, /Your running cost per rented day:\*\* GBP 4 per day\. You told me\./);

  // A question about one idea is not an answer, whatever number is in it.
  const third = await s.say("why not the 4090");
  assert.equal(third.kind, "detail");
  assert.deepEqual(third.took, []);
  assert.match(third.text, /^"Rent out your RTX 4090": .*not expected to beat doing nothing/);
  assert.ok(third.blocks.length >= 3 && third.blocks.every((b) => "id" in b));
  assert.match(third.markdown, /You said you have an RTX 4090\./);
  assert.equal(s.answers.all().length, 2);

  const byNumber = await s.say("more about 1");
  assert.equal(byNumber.kind, "detail");
  assert.match(byNumber.text, /^"Rent out your camera"/);
  assert.equal((await s.say("more about the submarine")).kind, "noted");
});

test("what the person says about themselves is not taken as an answer to an open question", async () => {
  const s = open();
  await s.say(BOOKKEEPER);
  const t = await s.say("I can give 12 hours a week now.");
  assert.deepEqual(t.took, []);
  assert.equal(s.answers.all().length, 0);
  assert.equal(decisionInputs(s.store.profile).weeklyHours.value, 12);
  assert.equal(t.questions.length, 2, "the questions are still open");
});

test("a recommendation is not made on time that was counted as free", async () => {
  const s = open();
  const t = await s.say("I'm a bookkeeper with £6,000 in savings and 10 hours a week.");
  assert.equal(s.last!.chosen.length, 0);
  const service = (): { verdict: string; reasons: string[] } => s.last!.assessments.find((a) => /^Offer bookkeeping/.test(a.genome.title))!;
  assert.equal(service().verdict, "insufficient-evidence");
  assert.match(service().reasons[0], /I do not know what an hour of your time is worth\. It beats doing nothing only if that is under about GBP \d+\. The figures count your time as free\./);
  assert.ok(t.questions.some((q) => q.id === "profile:time.spare-value"));
  // The unit says which of the two open questions the figure answers. What was asked is what a spare hour is worth
  // to them, so that is what the answer is kept as: not a rate they charge.
  const next = await s.say("£25 an hour");
  assert.deepEqual(next.took, ["Noted: a spare hour is worth GBP 25."]);
  assert.equal(decisionInputs(s.store.profile).hourlyValue.value, 25);
  assert.equal(decisionInputs(s.store.profile).hourlyValue.status, "confirmed");
  assert.ok(s.store.profile.resources.some((r) => r.tag === "time.spare-value" && r.value === 25) && !s.store.profile.resources.some((r) => r.tag === "income.hourly"));
  assert.ok(!next.questions.some((q) => q.id === "profile:time.spare-value"));
  assert.ok(next.questions.some((q) => q.id.startsWith("input:")), "the other question is still open");
  assert.doesNotMatch(service().reasons.join(" "), /your time as free/);
});

test("only a short message that asks for it removes something from the profile", async () => {
  // Each of the first three removed the camera before 11 December 2026 (docs/CRITIQUE.md, fault 2).
  const holds = (s: Session): string[] => s.store.profile.resources.map((r) => r.tag).sort();
  for (const ordinary of [
    "I don't have much experience renting out a camera, is that a problem?",
    "I have sold cameras before, so I know the market.",
    "Drop the savings idea for a moment, what about the camera?",
    "Forget the camera idea, I'd rather hear about the bookkeeping one.",
    "I don't have time for the camera thing this month.",
    "My rent went up so I now pay £1,400 a month.",
  ]) {
    const s = open();
    await s.say(BOOKKEEPER);
    const before = holds(s);
    assert.ok(before.includes("asset.camera"));
    const turn = await s.say(ordinary);
    assert.deepEqual(holds(s), before, ordinary);
    assert.doesNotMatch(turn.text, /^Removed/, ordinary);
  }
  assert.equal(asksToForget("forget the camera"), "the camera");
  assert.equal(asksToForget("Please remove my van from my profile."), "my van");
  assert.equal(asksToForget("Forget that I have a camera"), "a camera");
  assert.equal(asksToForget("I no longer have the van."), "van");
  assert.equal(asksToForget("I sold my car last year."), "car");
  assert.equal(asksToForget("Actually, I don't own a camera any more"), "camera");
  assert.equal(asksToForget("Drop the camera from what you know about me"), "the camera");
  assert.equal(asksToForget("I sold my car and bought a van."), null, "more than one thing is said: read it, do not delete on it");
  assert.equal(asksToForget("Should I forget the camera?"), null);
  assert.equal(asksToForget("forget it"), null);

  const s = open();
  await s.say(BOOKKEEPER);
  const sold = await s.say("I sold my camera last year.");
  assert.match(sold.took[0], /^Removed: camera\./);
  assert.ok(!holds(s).includes("asset.camera"));
  assert.ok(holds(s).length > 0, "the time in the sentence removes nothing else");
});

test("skipping a question means it is not asked again, and forgetting removes what rests on it", async () => {
  const s = open();
  const first = await s.say(BOOKKEEPER);
  const asked = first.questions.map((q) => q.id);
  const skipped = await s.say("skip");
  assert.ok(skipped.took[0].startsWith("I will not ask"));
  for (const id of asked) assert.ok(!skipped.questions.some((q) => q.id === id));
  const forgot = await s.say("forget the camera");
  assert.match(forgot.took[0], /^Removed: camera\./);
  assert.ok(!s.store.profile.resources.some((r) => r.tag.startsWith("asset.camera")));
  assert.ok(!s.last!.assessments.some((a) => /camera/i.test(a.genome.title)));
  assert.match((await s.say("forget my yacht")).text, /^I hold nothing that matches/);
  const shown = await s.say("what do you know about me");
  assert.equal(shown.kind, "profile");
  assert.match(shown.text, /Inferred, not confirmed: past clients/);
  assert.equal(shown.blocks[0].type, "profile");
});

test("a workspace is picked up where it was left, and its history cannot be edited unnoticed", async () => {
  const dir = tmp();
  const a = open(dir);
  await a.say(BOOKKEEPER);
  await a.say("£4 a day for the camera");
  const forecasts = a.forecasts.all().length;
  a.close();

  const b = open(dir);
  assert.equal(b.store.profile.resources.length, a.store.profile.resources.length);
  assert.equal(b.answers.all().length, 1);
  assert.equal(b.forecasts.all().length, forecasts);
  assert.equal(b.history().filter((m) => m.role === "user").length, 2);
  // The question left open is still the one an answer goes to.
  const t = await b.say("0.11");
  assert.equal(t.took[0], "I took GBP 0.11 per hour as your running cost per rented hour.");
  b.close();

  const file = path.join(dir, "events.jsonl");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("£6,000", "£60,000"));
  assert.throws(() => open(dir), /the chain is broken/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("with no sources, nothing is presented as checked", async () => {
  const s = new Session({ dir: null, sources: [], clock: fixedClock("2026-12-11T09:00:00.000Z"), sim: SIM });
  const t = await s.say(BOOKKEEPER);
  assert.equal(s.last!.chosen.length, 0);
  assert.match(t.markdown, /No sources are connected, so nothing here could be checked against the world/);
});

test("command line: arguments, the demo, one-shot JSON, and the log check", () => {
  assert.deepEqual(parseArgs(["hunt", "I have", "£5", "--demo", "--workspace", "w1", "--seed=3"]), { command: "hunt", rest: ["I have", "£5"], flags: { demo: true, workspace: "w1", seed: "3" } });
  assert.equal(parseArgs([]).command, "help");
  // Every benchmark option that takes a value keeps it: a run scored against another truth than the one asked for is a wrong record.
  assert.deepEqual(parseArgs(["bench", "--split", "dev", "--worlds", "2", "--from", "7", "--n", "100", "--regime", "harsh", "--truth", "1", "--out", "x.json"]).flags, { split: "dev", worlds: "2", from: "7", n: "100", regime: "harsh", truth: "1", out: "x.json" });

  const home = tmp();
  const run = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env: { ...process.env, MORPH_HUNTER_HOME: home } });
  const demo = run("demo", "--quiet");
  assert.equal(demo.status, 0, demo.stderr);
  assert.match(demo.stdout, /^Demo: the sources are a synthetic corpus/);
  assert.match(demo.stdout, /One thing is worth starting now: "Rent out your camera"\./);
  assert.doesNotMatch(demo.stdout, /undefined|NaN/);
  assert.equal(fs.existsSync(path.join(home, "workspaces")), false, "the demo keeps nothing");

  const json = run("hunt", BOOKKEEPER, "--demo", "--json");
  assert.equal(json.status, 0, json.stderr);
  const parsed = JSON.parse(json.stdout) as { kind: string; blocks: { type: string }[] };
  assert.equal(parsed.kind, "hunt");
  assert.equal(parsed.blocks[0].type, "verdict");

  const lessons = run("lessons");
  assert.equal(lessons.status, 0, lessons.stderr);
  assert.match(lessons.stdout, /Nothing yet\. I learn from how my forecasts turn out/);
  assert.match(run("lessons", "--no-learn").stdout, /Nothing yet\./);
  assert.deepEqual(parseArgs(["hunt", "x", "--no-learn"]).flags, { "no-learn": true });
  assert.deepEqual(parseArgs(["bench", "--careers", "7", "--length", "20", "--from", "1"]).flags, { careers: "7", length: "20", from: "1" }, "the careers run's flags take their values");

  const ok = run("verify-log");
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /the chain is intact/);
  const file = path.join(home, "workspaces", "default", "events.jsonl");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("Leeds", "Luton"));
  const bad = run("verify-log");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /the chain is broken/);
  assert.equal(run("nonsense").status, 2);
  assert.equal(run("hunt", "x", "--workspace", "../escape").status, 1);
  fs.rmSync(home, { recursive: true, force: true });
});

test("a search that could not be made is told apart from a search that found nothing", async () => {
  const demo = new CorpusSource("demo", loadCorpus(DEMO_CORPUS));
  const failing = { name: "web", search: () => Promise.resolve([]), problems: () => [{ part: "searxng", problem: "it did not answer (connection refused)" }] };
  const s = new Session({ dir: null, sources: [demo, failing], clock: fixedClock("2026-12-11T09:00:00.000Z"), sim: SIM, caution: "Demo sources." });
  const steps: { id: string; detail: string }[] = [];
  const t = await s.say(BOOKKEEPER, (step) => steps.push(step));
  assert.equal(t.kind, "hunt");
  const verdict = t.blocks.find((b) => b.type === "verdict");
  assert.ok(verdict && verdict.type === "verdict");
  assert.match(verdict.caution!, /^Not everything could be looked up, so less was checked than could have been \(web, searxng: it did not answer \(connection refused\)\)\. Demo sources\.$/);
  assert.match(t.markdown, /Not everything could be looked up/);
  assert.ok(steps.some((x) => x.id === "sources" && /web, searxng: it did not answer/.test(x.detail)));
  // With every source well, nothing of the kind is said.
  const quiet: { id: string }[] = [];
  const well = await open().say(BOOKKEEPER, (step) => quiet.push(step));
  assert.doesNotMatch(well.markdown, /Not everything could be looked up/);
  assert.ok(quiet.length > 0 && !quiet.some((x) => x.id === "sources"));
});

test("a test's result is read only from a message that says it is one", () => {
  assert.deepEqual(readTestReport("test result: 4 of 30"), { which: null, report: { successes: 4, trials: 30 } });
  assert.deepEqual(readTestReport("The test came back 4 out of 30"), { which: null, report: { successes: 4, trials: 30 } });
  assert.deepEqual(readTestReport("test on 3: 0 of 30"), { which: 3, report: { successes: 0, trials: 30 } });
  assert.deepEqual(readTestReport("I ran the test on idea 2: 7/14 days booked"), { which: 2, report: { successes: 7, trials: 14 } });
  assert.deepEqual(readTestReport("test result: about £38 a day"), { which: null, report: { reading: 38 } });
  assert.deepEqual(readTestReport("My test for 1 showed 27%"), { which: 1, report: { reading: 0.27 } });
  // Ordinary talk with a count or a figure in it is not a result.
  for (const not of [
    "The test is 4 weeks long",
    "I could test the water with 4 of 30 customers",
    "4 of 30 people I know run shops",
    "what would the test on 2 show?",
    "test result: 31 of 30",
    "test result: it went fine",
    "the test came back with £38 for the first ten and £52 for the rest",
    "I charge £38 a day",
  ]) assert.equal(readTestReport(not), null, not);
  assert.deepEqual(reportIn("4 of the 30 said yes"), { successes: 4, trials: 30 });
  assert.equal(reportIn("between 30 and 40"), null);

  assert.deepEqual(asksToWithdrawTest("forget the test on 2"), { which: 2 });
  assert.deepEqual(asksToWithdrawTest("Take back the test result."), { which: null });
  assert.equal(asksToWithdrawTest("forget the camera"), null);
  assert.equal(asksToWithdrawTest("I want to forget the test of last year and move on"), null);
});

test("a reported test moves the estimate it measures, counts once it is as large as planned, and can be taken back", async () => {
  const dir = tmp();
  const s = open(dir);
  await s.say(BOOKKEEPER);
  await s.say("About £0.11 an hour in electricity for the card, and £4 a day in wear for the camera.");
  const idea = (part: string) => s.last!.assessments.find((a) => a.genome.title.includes(part))!;
  const camera = s.last!.assessments.indexOf(idea("camera")) + 1, service = s.last!.assessments.indexOf(idea("fixed-price")) + 1;
  const priced = idea("camera").sim!.summary.meanNpv;

  // No idea here asked for a test, so a bare result is asked about rather than guessed at.
  const bare = await s.say("test result: 4 of 30");
  assert.equal(bare.kind, "noted");
  assert.match(bare.text, /No test of that kind is open\..*say which idea/s);
  assert.equal(s.results.all().length, 0);

  // Five days of a fourteen-day listing: the estimate may move, and it is not yet a measurement.
  const part = await s.say(`test on ${camera}: 2 of 5`);
  assert.equal(part.kind, "hunt");
  assert.match(part.took[0], /^Recorded your test of "Rent out your camera" \(List it for two weeks\): 2 of 5\. My estimate of share of offered time that gets rented (moves from \d+% to \d+%|stays at about \d+%)/);
  assert.match(part.took[1], /^That is 5 of the 14 the test asks for, so it moves the estimate but does not yet count as a measurement\.$/);
  assert.equal(idea("camera").genome.quantities.utilisation.basis === "tested", false);
  assert.deepEqual(idea("camera").tested.map((t) => [t.quantity, t.enough, t.trials]), [["utilisation", false, 5]]);

  // The other nine days make the fourteen.
  const rest = await s.say(`the test on ${camera} came back 7 out of 9`);
  assert.equal(rest.took.length, 1);
  assert.equal(idea("camera").genome.quantities.utilisation.basis, "tested");
  assert.deepEqual(idea("camera").tested.map((t) => [t.trials, t.successes, t.enough]), [[14, 9, true]]);
  assert.match(rest.markdown + JSON.stringify(rest.blocks), /your own test \(9 of 14\)/i);

  // A figure read off ten listings is a test of the other kind, and the idea's value follows it down.
  const low = await s.say(`test on ${camera}: £60`);
  assert.match(low.took[0], /\(Collect ten comparable listings\): GBP 60 per day\. My estimate of rental price per day moves from GBP [\d.]+ per day to GBP [\d.]+ per day\./);
  assert.ok(idea("camera").sim!.summary.meanNpv < priced, "a lower price read off real listings lowers what the idea is worth");
  assert.equal(s.results.all().length, 3);

  // Nobody is asked about a figure they have already tested.
  assert.ok(!s.questions.some((q) => /share of offered time|rental price/.test(q.text)));

  // A count cannot report a price, and an idea that does not exist is not guessed at.
  assert.match((await s.tested(camera, { reading: -5 })).text, /could not take that as a result|above zero/);
  assert.match((await s.say("test on 9: 1 of 2")).text, /could not tell which idea/);
  assert.equal(s.results.all().length, 3);

  // After a restart the results are still there, before anything has been looked at again.
  s.close();
  const again = open(dir);
  assert.equal(again.results.all().length, 3);
  const zero = await again.say(`test on ${service}: 0 of 30`);
  assert.match(zero.took[0], /Send the offer to thirty prospects\): 0 of 30\. My estimate of share of contacts who buy moves from \d+% to \d+%\./);
  const cam = again.last!.assessments.find((a) => a.genome.title.includes("camera"))!;
  assert.deepEqual(cam.tested.map((t) => t.quantity).sort(), ["rate", "utilisation"]);

  // Taking the camera's results back puts its estimates where they were, and leaves the other idea's result alone.
  const back = await again.say(`forget the test on ${camera}`);
  assert.match(back.took[0], /^Took back 3 test results for "Rent out your camera"\. The estimate is as it was before\.$/);
  const after = again.last!.assessments.find((a) => a.genome.title.includes("camera"))!;
  assert.deepEqual(after.tested, []);
  close(after.sim!.summary.meanNpv, priced, 0.01, "the value is what it was before any test");
  assert.equal(again.results.all().length, 1);
  assert.match((await again.say(`forget the test on ${camera}`)).text, /No test result is held for "Rent out your camera"\./);
  assert.equal(again.log!.verify().ok, true);
  again.close();
});

test("a test the report asks for is followed through: the result is taken without naming the idea, and the verdict follows it", async () => {
  const RESELLER = "I have £3,000 in savings and 15 hours a week. I charge £10 an hour.";
  const start = async () => { const s = open(); const first = await s.say(RESELLER); return { s, first }; };
  const chair = (s: Session) => s.last!.assessments.find((a) => a.genome.title.includes("mesh task chair"))!;

  // The report asks for a test, names it, and says how to report what it came to.
  const { s, first } = await start();
  assert.equal(chair(s).verdict, "test-first");
  assert.equal(chair(s).test!.id, "sold-listings");
  assert.ok(chair(s).bar.gapQuantities.includes("sell_price"));
  const block = first.blocks.find((b) => b.type === "experiment" && b.kind === "test");
  assert.ok(block && block.type === "experiment");
  assert.match(block.afterwards ?? "", /^When you have run it, tell me the figure you read off, for example "test result: 38"\. I will update the estimate on it and look again\.$/);
  assert.ok(first.markdown.includes(block.afterwards!), "the written report says how to report the result too");
  // And what to do if the test is not run, from the same rules with no test on offer.
  assert.equal(block.otherwise, chair(s).untested!.advice);
  assert.match(block.otherwise!, /^(It clears as it stands\. )?If you would rather not run the test, /);
  assert.ok(first.markdown.includes(block.otherwise!), "the written report says it too");

  // A good reading: the price is now measured, so it is no longer the gap; what is left is the buying price.
  const good = await s.say("test result: £150");
  assert.equal(good.kind, "hunt");
  assert.match(good.took[0], /^Recorded your test of "Resell mesh task chair[^"]*" \(Check ten completed sales[^)]*\): GBP 150\. My estimate of price on Homeboard moves from GBP [\d.]+ to GBP [\d.]+\./);
  assert.equal(chair(s).genome.quantities.sell_price.basis, "tested");
  assert.deepEqual(chair(s).bar.gapQuantities, ["buy_price"]);
  assert.notEqual(chair(s).verdict, "test-first");
  assert.ok(!chair(s).findings.some((f) => f.quantity === "sell_price" && f.audit === "single-origin"), "a price the person measured is not doubted for having one source");
  assert.match(good.markdown + JSON.stringify(good.blocks), /your own test/);

  // A poor reading, from the same start: the idea is turned down, and no further test is asked for.
  const other = await start();
  const poor = await other.s.say("test result: £70");
  assert.equal(chair(other.s).verdict, "reject");
  assert.equal(chair(other.s).test, null);
  assert.ok(chair(other.s).sim!.summary.meanNpv < chair(s).sim!.summary.meanNpv);
  assert.ok(!poor.blocks.some((b) => b.type === "experiment" && b.kind === "test"));

  // A count is a result of the other test this idea offers, so it goes there and the price stays unmeasured.
  const third = await start();
  const count = await third.s.say("test result: 4 of 5");
  assert.match(count.took[0], /\(Buy and sell five units\): 4 of 5\./);
  assert.notEqual(chair(third.s).genome.quantities.sell_price.basis, "tested");
  assert.equal(chair(third.s).verdict, "test-first");
});

test("a seller's figure beside honest ones changes nothing in the estimate, and the person is shown it was left out", async () => {
  const promo = { id: "camera-promo", title: "Turn your idle camera into income", url: "https://rentyourgear.example/earn", origin: "rentyourgear.example", kind: "promotional" as const, publishedAt: "2026-11-25",
    text: "Sign up today and start earning. Owners on our platform rent a cinema camera kit for £300 per day in Leeds. Join now and list your kit in minutes." };
  const run = async (docs: ReturnType<typeof loadCorpus>) => {
    const s = new Session({ dir: null, sources: [new CorpusSource("demo", docs)], clock: fixedClock("2026-12-11T09:00:00.000Z"), sim: SIM, caution: "Demo sources." });
    const turn = await s.say(BOOKKEEPER);
    return { turn, camera: s.last!.assessments.find((a) => a.genome.title.includes("camera"))! };
  };
  // One market page on camera hire, so that the seller's page is among the three read for the price.
  const honest = loadCorpus(DEMO_CORPUS).filter((d) => d.id !== "camera-lenslend-report");
  const without = await run(honest), withSeller = await run([...honest, promo]);
  const rate = (r: Awaited<ReturnType<typeof run>>) => r.camera.grounded.find((g) => g.quantity === "rate")!;
  assert.deepEqual([rate(without).origins, rate(without).leftOut], [1, 0]);
  assert.deepEqual([rate(withSeller).origins, rate(withSeller).sourcesSay, rate(withSeller).median, rate(withSeller).leftOut], [rate(without).origins, rate(without).sourcesSay, rate(without).median, 1]);
  assert.deepEqual(withSeller.camera.genome.quantities.rate.dist, without.camera.genome.quantities.rate.dist, "the range used for the price is the same with the seller's page as without it");
  assert.deepEqual([withSeller.camera.verdict, withSeller.camera.cause], [without.camera.verdict, without.camera.cause]);
  assert.deepEqual(withSeller.camera.setAside, []);

  const input = (r: Awaited<ReturnType<typeof run>>) => {
    const block = r.turn.blocks.find((b) => b.type === "evidence" && b.title.includes("camera"));
    assert.ok(block && block.type === "evidence");
    return block.inputs.find((i) => i.name === "rate")!;
  };
  assert.equal(input(without).aside, undefined);
  assert.ok(input(withSeller).sources.length > 0 && input(withSeller).sources.every((x) => x.origin !== "rentyourgear.example"), "the seller's page is not listed as something the estimate rests on");
  assert.deepEqual(input(withSeller).sources, input(without).sources);
  assert.match(input(withSeller).aside ?? "", /^A seller's figure of GBP 300 per day was found and left out: "[^"]*£300 per day[^"]*" \(Turn your idle camera into income, rentyourgear\.example\)\. It is no part of the estimate, which rests on the one other source\.$/);
  assert.ok(withSeller.turn.markdown.includes(input(withSeller).aside!), "the written report shows it too");
});

test("a price only a sales page gives is not a dead end: the person is told how to measure it, and their figure decides", async () => {
  // The demo's sources without the two market pages on camera hire, and with one page from someone who wants sign-ups.
  const docs = loadCorpus(DEMO_CORPUS).filter((d) => d.id !== "camera-gearshare-rates" && d.id !== "camera-lenslend-report");
  docs.push({ id: "camera-promo", title: "Turn your idle camera into income", url: "https://rentyourgear.example/earn", origin: "rentyourgear.example", kind: "promotional", publishedAt: "2026-11-25",
    text: "Sign up today and start earning. Owners on our platform rent a cinema camera kit for £300 per day in Leeds. Join now and list your kit in minutes." });
  const s = new Session({ dir: null, sources: [new CorpusSource("demo", docs)], clock: fixedClock("2026-12-11T09:00:00.000Z"), sim: SIM, caution: "Demo sources." });
  const camera = () => s.last!.assessments.find((a) => a.genome.title.includes("camera"))!;

  // Two things are missing: the running cost is the person's to give, and the price has only the seller's page.
  await s.say(BOOKKEEPER);
  assert.deepEqual(camera().open, ["rate", "running_cost"]);
  assert.deepEqual([camera().verdict, camera().cause], ["insufficient-evidence", "open-input"]);
  assert.deepEqual(camera().setAside.map((x) => [x.quantity, Math.round(x.median)]), [["rate", 300]]);

  // With the running cost given, the price is all that is missing, and the report says how to get one.
  const asked = await s.answer(s.questions.find((q) => q.id.includes("camera"))!.id, 4);
  assert.deepEqual([camera().verdict, camera().cause, camera().test!.id], ["test-first", "sales-only:test", "comparables"]);
  assert.equal(camera().sim, null, "nothing is simulated on the seller's figure");
  const block = asked.blocks.find((b) => b.type === "experiment" && b.kind === "test");
  assert.ok(block && block.type === "experiment");
  assert.equal(block.name, "Collect ten comparable listings");
  assert.deepEqual(block.figures.map((f) => f.label), ["Costs", "Takes"], "no worth is quoted for a result with nothing to weigh it against");
  const evidence = asked.blocks.find((b) => b.type === "evidence" && b.title.includes("camera"));
  assert.ok(evidence && evidence.type === "evidence");
  const rate = evidence.inputs.find((i) => i.name === "rate")!;
  assert.equal(rate.basis, "open");
  assert.deepEqual(rate.sources, [], "the seller's page is not listed as something the estimate rests on");
  assert.match(rate.aside ?? "", /^A seller's figure of GBP 300 per day was found and set aside: "[^"]*£300 per day[^"]*" \(Turn your idle camera into income, rentyourgear\.example\)\. It is no part of the estimate\.$/);
  assert.ok(asked.markdown.includes(rate.aside!), "the written report shows it too");
  assert.ok(!/Expected to be worth/.test(asked.markdown.slice(asked.markdown.indexOf("Collect ten comparable listings"))));

  // The person's own reading is the first real figure, and the verdict now rests on it.
  const good = await s.say("test result: £120 a day");
  assert.match(good.took[0], /My estimate of rental price per day is now about GBP 120 per day: it is the first figure I have for it that does not come from someone selling\.$/);
  assert.equal(camera().genome.quantities.rate.basis, "tested");
  assert.deepEqual(camera().setAside, []);
  assert.ok(camera().sim !== null && !camera().cause.startsWith("sales-only"));
  assert.ok(!camera().findings.some((f) => f.audit === "promotional-only"));
  const measured = good.blocks.find((b) => b.type === "evidence" && b.title.includes("camera"));
  assert.ok(measured && measured.type === "evidence" && measured.inputs.find((i) => i.name === "rate")!.aside === undefined);

  // Taken back, it is where it was: the seller's figure is still not an estimate.
  await s.say("forget the test result");
  assert.deepEqual([camera().verdict, camera().cause], ["test-first", "sales-only:test"]);
  assert.equal(camera().genome.quantities.rate.dist, undefined);
});

test("a figure the person gives about themselves is written down in words they would use", () => {
  assert.equal(saidAs("risk.affordable-loss", 500, "GBP"), "can afford to lose GBP 500");
  assert.equal(saidAs("time.weekly", 12, "GBP"), "12 hours a week");
  assert.equal(saidAs("income.hourly", 35, "GBP"), "GBP 35 an hour");
  assert.equal(saidAs("time.spare-value", 25, "GBP"), "a spare hour is worth GBP 25");
  assert.equal(saidAs("capital.liquid", 6000, "GBP"), "GBP 6,000 to deploy");
  assert.equal(saidAs("something.else", 1, "GBP"), null);
  // Written down that way, it is read back as said and no longer assumed.
  const store = new ProfileStore(null);
  store.ingest("I have about £6,000 in savings.");
  assert.equal(decisionInputs(store.profile).affordableLoss.status, "assumed");
  store.put({ kind: "risk", tag: "risk.affordable-loss", label: saidAs("risk.affordable-loss", 500, "GBP")!, value: 500, unit: "GBP", status: "confirmed", source: { kind: "message", quote: "How much could you lose on something like this without it hurting? 500" } }, "user");
  assert.deepEqual([decisionInputs(store.profile).affordableLoss.status, decisionInputs(store.profile).affordableLoss.value], ["confirmed", 500]);
});

test("what results have taught can be asked for, follows the record, goes when a result is taken back, and can be switched off", async () => {
  const dir = tmp();
  const s = open(dir);
  await s.say(BOOKKEEPER);
  const nothing = await s.say("What have you learned?");
  assert.match(nothing.text, /^Nothing yet\. I learn from how my forecasts turn out and from your own tests: once 3 results/);
  await s.say("About £0.11 an hour in electricity for the card, and £4 a day in wear for the camera.");
  const idea = (part: string) => s.last!.assessments.find((a) => a.genome.title.includes(part))!;
  const camera = s.last!.assessments.indexOf(idea("camera")) + 1;
  assert.deepEqual(s.experience(), [], "a forecast with no result yet teaches nothing");

  // One test of the camera: on record as a result, and one result moves nothing.
  await s.say(`test on ${camera}: 9 of 14`);
  assert.deepEqual(s.experience().map((o) => [o.template, o.quantity, o.from]), [["capacity-rental", "utilisation", "test"]]);
  const one = await s.say("what have you learned");
  assert.match(one.text, /nothing here changes what I may do without asking/);
  assert.match(one.text, /- share of offered time that gets rented: 1 result so far, too few to move anything \(it takes 3\)\./);
  assert.ok(s.last!.assessments.every((a) => a.learned.length === 0));
  await s.say(`forget the test on ${camera}`);
  assert.deepEqual(s.experience(), [], "a result taken back takes what it taught with it");

  // Three other things rented out earlier, each forecast from the usual range alone and each taken up far less.
  for (const thing of ["a van", "a drone", "a projector"]) {
    const f = s.forecasts.register({
      genome: `g_${thing}`, template: "capacity-rental", subject: `Rent out ${thing}`, question: "What share of offered time that gets rented turns out to be", kind: "interval", lo: 0.1, hi: 0.5, level: 0.8,
      quantity: "utilisation", input: `capacity-rental:${thing.replace(/\W+/g, "-")}:utilisation`, footing: { scale: "logit", centre: -1.2, sd: 0.9, usualSd: 0.9, usualWeight: 1, moved: 0 }, madeAt: "2026-06-01T00:00:00.000Z",
    });
    s.forecasts.resolve(f.id, 0.04);
  }
  const three = await s.say("show me the lessons");
  assert.match(three.text, /- share of offered time that gets rented: your results have come in lower: the odds are taken as 0\.\d+ times the usual \(3 results: 3 from how things turned out, 0 from your own tests\)\./);
  s.close();

  // The next day. With learning switched off a look starts where it always did; with it on, both rentals start
  // lower, and the report says so beside the figure.
  const nextDay = (learn: boolean): Session =>
    new Session({ dir, sources: [new CorpusSource("demo", loadCorpus(DEMO_CORPUS))], clock: fixedClock("2026-12-12T09:00:00.000Z"), sim: SIM, caution: "Demo sources.", learn });
  const off = nextDay(false);
  await off.say(BOOKKEEPER);
  const plain = off.last!.assessments.find((a) => a.genome.title.includes("camera"))!;
  assert.deepEqual(plain.learned, []);
  assert.match((await off.say("what have you learned")).text, /Learning is switched off in this workspace, so none of this is applied\./);
  off.close();
  const taught = nextDay(true);
  const turn = await taught.say(BOOKKEEPER);
  const cam = taught.last!.assessments.find((a) => a.genome.title.includes("camera"))!;
  assert.deepEqual(cam.learned.map((l) => [l.quantity, l.results]), [["utilisation", 3]]);
  assert.ok(cam.sim!.summary.meanNpv < plain.sim!.summary.meanNpv);
  assert.match(JSON.stringify(turn.blocks), /what is typical was set lower after 3 earlier results of your own/);
  assert.equal(taught.log!.verify().ok, true);
  taught.close();
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { EventLog, fixedClock } from "../src/store/log.ts";
import { Forecasts } from "../src/learn/forecasts.ts";
import { close } from "./helpers.ts";

const AT = "2026-03-01T00:00:00.000Z";
const yesNo = (question: string, p: number) => ({ genome: "g1", subject: "a plan", question, kind: "binary" as const, p, madeAt: AT });

test("a forecast is written down once, before the outcome, and an outcome is recorded once", () => {
  const f = new Forecasts(null);
  const a = f.register(yesNo("the first stage passes", 0.7));
  const again = f.register(yesNo("the first stage passes", 0.2));
  assert.equal(again.id, a.id);
  assert.equal(f.all().length, 1);
  assert.equal(f.all()[0].p, 0.7, "a later, different number does not overwrite what was said first");
  assert.equal(f.open().length, 1);
  f.resolve(a.id, true);
  assert.equal(f.open().length, 0);
  assert.throws(() => f.resolve(a.id, false), /already/);
  assert.throws(() => f.resolve("f_missing", true), /no forecast/i);
  assert.throws(() => f.register({ ...yesNo("x", 1.2) }), /probability/i);
  const range = f.register({ genome: "g1", subject: "a plan", question: "the price", kind: "interval", lo: 10, hi: 20, level: 0.8, madeAt: AT });
  assert.throws(() => f.resolve(range.id, true), /number/);
});

test("scores are the standard ones: Brier against the base rate, log loss, calibration by bucket, interval coverage", () => {
  const f = new Forecasts(null);
  const ps = [0.9, 0.9, 0.9, 0.9, 0.1, 0.1, 0.1, 0.1, 0.5, 0.5];
  const outcomes = [true, true, true, false, false, false, false, true, true, false];
  ps.forEach((p, i) => f.resolve(f.register(yesNo(`q${i}`, p)).id, outcomes[i]));
  const s = f.score();
  assert.equal(s.binary.n, 10);
  // (3×0.01 + 0.81) + (3×0.01 + 0.81) + 2×0.25 = 2.18 over ten forecasts.
  close(s.binary.brier!, 0.218, 1e-9);
  close(s.binary.baseline!, 0.25, 1e-9, "five of ten came true, so always saying one half scores a quarter");
  assert.ok(s.binary.brier! < s.binary.baseline!);
  close(s.binary.logLoss!, -(6 * Math.log(0.9) + 2 * Math.log(0.1) + 2 * Math.log(0.5)) / 10, 1e-9);
  const top = s.binary.calibration.find((b) => b.meanP > 0.8)!;
  assert.equal(top.n, 4);
  close(top.observed, 0.75, 1e-9);

  const inside = [12, 15, 19, 25];
  inside.forEach((v, i) => f.resolve(f.register({ genome: "g1", subject: "a plan", question: `r${i}`, kind: "interval", lo: 10, hi: 20, level: 0.8, madeAt: AT }).id, v));
  const t = f.score();
  assert.equal(t.interval.n, 4);
  close(t.interval.coverage!, 0.75, 1e-9);
  close(t.interval.nominal!, 0.8, 1e-9);
  assert.equal(f.score((x) => x.question === "q0").binary.n, 1);
});

test("forecasts and their outcomes survive a restart, and nothing is scored until it has an outcome", () => {
  const log = new EventLog(null, fixedClock(AT, 1000));
  const f = new Forecasts(log);
  const a = f.register(yesNo("the first stage passes", 0.6));
  f.register(yesNo("the price holds", 0.8));
  assert.equal(f.score().binary.n, 0);
  f.resolve(a.id, false, "the trial month brought no bookings");
  const back = new Forecasts(log);
  assert.equal(back.all().length, 2);
  assert.equal(back.open().length, 1);
  close(back.score().binary.brier!, 0.36, 1e-9);
});

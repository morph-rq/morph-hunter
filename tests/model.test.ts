import { test } from "node:test";
import assert from "node:assert/strict";
import { collect, type JsonSchema } from "../src/model/types.ts";
import { findJson, validate } from "../src/model/schema.ts";
import { ScriptedProvider } from "../src/model/scripted.ts";
import { structured } from "../src/model/roles.ts";

const PERSON: JsonSchema = {
  type: "object",
  properties: { name: { type: "string", minLength: 1, maxLength: 20 }, age: { type: "integer", minimum: 0, maximum: 150 }, tags: { type: "array", maxItems: 2, items: { type: "string", enum: ["a", "b"] } } },
  required: ["name"], additionalProperties: false,
};

test("a value is checked against its schema, and each problem says where it is", () => {
  assert.deepEqual(validate(PERSON, { name: "Ada", age: 36, tags: ["a"] }), []);
  assert.equal(validate(PERSON, { age: 3 }).length, 1);
  assert.match(validate(PERSON, { age: 3 })[0], /name/);
  assert.match(validate(PERSON, { name: "Ada", age: 3.5 })[0], /age/);
  assert.match(validate(PERSON, { name: "Ada", age: 200 })[0], /age/);
  assert.match(validate(PERSON, { name: "" })[0], /name/);
  assert.match(validate(PERSON, { name: "Ada", extra: 1 })[0], /extra/);
  assert.match(validate(PERSON, { name: "Ada", tags: ["a", "b", "a"] }).join(" "), /tags/);
  assert.match(validate(PERSON, { name: "Ada", tags: ["z"] }).join(" "), /tags/);
  assert.equal(validate(PERSON, "Ada").length, 1);
  assert.equal(validate(PERSON, null).length, 1);
  assert.equal(validate({ type: "number" }, Number.NaN).length, 1);
});

test("a JSON value is found whole, in a fence, or inside other words", () => {
  assert.deepEqual(findJson('{"a":1}'), { a: 1 });
  assert.deepEqual(findJson('Here it is:\n```json\n{"a":[1,2]}\n```\nDone.'), { a: [1, 2] });
  assert.deepEqual(findJson('Sure. {"a":"a } in a string"} and more'), { a: "a } in a string" });
  assert.equal(findJson("no value here"), undefined);
  assert.equal(findJson('{"a": '), undefined);
});

test("a scripted model streams text in pieces and calls whole, and keeps what it was asked", async () => {
  const model = new ScriptedProvider(["Two words.", { text: "Calling.", calls: [{ name: "look", arguments: { q: "x" } }] }]);
  const pieces: string[] = [];
  const first = await collect(model.chat({ messages: [{ role: "user", content: "hi" }] }), (t) => pieces.push(t));
  assert.equal(first.text, "Two words.");
  assert.equal(pieces.length, 2);
  assert.equal(first.stop, "end");
  const second = await collect(model.chat({ messages: [{ role: "user", content: "again" }] }));
  assert.equal(second.stop, "tool_calls");
  assert.deepEqual(second.calls.map((c) => [c.name, c.arguments]), [["look", { q: "x" }]]);
  assert.equal(model.requests.length, 2);
  await assert.rejects(async () => { await collect(model.chat({ messages: [] })); }, /asked for another/);
});

test("a structured answer is accepted, repaired once, or given up on", async () => {
  const good = await structured<{ name: string }>(new ScriptedProvider(['{"name":"Ada"}']), { system: "s", user: "u", schema: PERSON });
  assert.deepEqual(good, { ok: true, value: { name: "Ada" }, attempts: 1 });

  const repairing = new ScriptedProvider(['{"age":3}', '```json\n{"name":"Ada","age":3}\n```']);
  const repaired = await structured<{ name: string }>(repairing, { system: "s", user: "u", schema: PERSON });
  assert.equal(repaired.ok && repaired.attempts, 2);
  // The second request carries the first reply and what was wrong with it.
  const last = repairing.requests[1].messages.at(-1)!;
  assert.match(last.content, /did not match/);
  assert.match(last.content, /name/);
  assert.equal(repairing.requests[0].json, true);

  const bad = await structured(new ScriptedProvider(["not json", "still not"]), { system: "s", user: "u", schema: PERSON });
  assert.equal(bad.ok, false);
  assert.equal(bad.attempts, 2);
});

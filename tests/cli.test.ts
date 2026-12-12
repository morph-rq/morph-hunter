// The commands' joins: which sources a run gets, what the person is told about them, and which tool servers
// are started for a model. No model, search service or outside server is asked anything here.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { NO_SOURCES, WEB_CAUTION, openAgent, sourceProblems, sourcesFrom } from "../src/cli/main.ts";
import { builtInTools } from "../src/harness/tools.ts";
import type { SearchSource } from "../src/research/types.ts";

const ECHO_SERVER = fileURLToPath(new URL("./fixtures/mcp-echo-server.mjs", import.meta.url));
const tempHome = (t: { after(fn: () => void): void }): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "morph-hunter-cli-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
// A model that is set up and never asked anything: port 9 on this machine answers nobody.
const MODEL = { provider: "openai-compatible", base: "http://127.0.0.1:9/v1", model: "nobody" };

test("with nothing set up a run has no sources, and the line that says so names every way to get one", () => {
  assert.deepEqual(sourcesFrom({}, { env: {} }), { sources: [] });
  assert.match(NO_SOURCES, /--demo/);
  assert.match(NO_SOURCES, /--corpus/);
  assert.match(NO_SOURCES, /MORPH_HUNTER_SEARXNG_URL/);
  assert.match(NO_SOURCES, /MORPH_HUNTER_BRAVE_KEY/);
});

test("a search service the person set up becomes the web source, and they are told where their words go", (t) => {
  const home = tempHome(t);
  const one = sourcesFrom({ home }, { env: { MORPH_HUNTER_SEARXNG_URL: "http://127.0.0.1:8888/search" } });
  assert.equal(one.sources.length, 1);
  assert.equal(one.caution, WEB_CAUTION);
  assert.match(one.notice!, /Web search is on/);
  assert.match(one.notice!, /what you tell me/);
  assert.match(one.notice!, /the SearXNG instance at 127\.0\.0\.1:8888;/);
  // Setting it up fetches nothing and writes nothing.
  assert.deepEqual(fs.readdirSync(home), []);
  assert.deepEqual(one.sources[0]!.problems?.() ?? [], []);

  const key = "BSA-not-a-real-key-0123456789";
  const both = sourcesFrom({ home, memory: true }, { env: { MORPH_HUNTER_SEARXNG_URL: "https://search.example.org", MORPH_HUNTER_BRAVE_KEY: key } });
  assert.match(both.notice!, /the SearXNG instance at search\.example\.org, then Brave Search;/);
  assert.ok(!both.notice!.includes(key) && !JSON.stringify(both.sources[0]!.problems?.() ?? []).includes(key), "the key is not repeated");
  const brave = sourcesFrom({ memory: true }, { env: { MORPH_HUNTER_BRAVE_KEY: key } });
  assert.match(brave.notice!, /go to Brave Search;/);
});

test("the demo and a folder come before the web, and a caller that must not start requests gets no web source", () => {
  const env = { MORPH_HUNTER_SEARXNG_URL: "http://127.0.0.1:8888" };
  const demo = sourcesFrom({ demo: true }, { env });
  assert.equal(demo.sources[0]!.name, "demo");
  assert.equal(demo.notice, undefined);
  assert.match(demo.caution!, /synthetic/);
  assert.throws(() => sourcesFrom({ corpus: path.join(os.tmpdir(), "morph-hunter-no-such-folder") }, { env }), /^Error: no folder /);
  assert.deepEqual(sourcesFrom({}, { env, web: false }), { sources: [], webSkipped: true });
  assert.deepEqual(sourcesFrom({}, { env: {}, web: false }), { sources: [] });
});

test("half-given or unsafe search settings stop the run with a reason, before anything is opened", async (t) => {
  const home = tempHome(t);
  assert.throws(() => sourcesFrom({}, { env: { MORPH_HUNTER_WEB_CONTACT: "someone@example.org" } }), /no search service is/);
  assert.throws(() => sourcesFrom({}, { env: { MORPH_HUNTER_SEARXNG_URL: "http://search.example.org" } }), /must be reached over https/);
  await assert.rejects(openAgent({ home }, { MORPH_HUNTER_SEARXNG_URL: "not an address" }), /MORPH_HUNTER_SEARXNG_URL is not a web address/);
  assert.deepEqual(fs.readdirSync(home), [], "no workspace was made");
  // A mistyped model address is not repeated: it can carry a name and a password.
  await assert.rejects(openAgent({ home, base: "http://user:pass word@ho st", model: "m" }, {}), (e: Error) => {
    assert.match(e.message, /the model server's address is not a web address/);
    assert.ok(!e.message.includes("pass word"));
    return true;
  });
});

test("what is wrong with a source becomes a line for the person", () => {
  const quiet: SearchSource = { name: "folder", search: async () => [] };
  const failing: SearchSource = { name: "web", search: async () => [], problems: () => [{ part: "searxng", problem: "it did not answer" }, { part: "cache", problem: "the folder cannot be written" }] };
  assert.deepEqual(sourceProblems([quiet]), []);
  assert.deepEqual(sourceProblems([quiet, failing]), ["searxng: it did not answer", "cache: the folder cannot be written"]);
});

test("without a model no tool server is started, however the settings file reads", async (t) => {
  const home = tempHome(t);
  fs.writeFileSync(path.join(home, "mcp.json"), "{ this is not json");
  const opened = await openAgent({ home, memory: true }, {});
  try {
    assert.deepEqual(opened.notes, []);
    assert.deepEqual(opened.agent.tools.map((x) => x.name), builtInTools().map((x) => x.name));
    assert.equal(opened.sources.length, 0);
  } finally {
    await opened.close();
  }
});

test("with a model, the tool servers in mcp.json are started, offered beside the built-in tools, and stopped at the end", async (t) => {
  const home = tempHome(t);
  fs.writeFileSync(path.join(home, "mcp.json"), JSON.stringify({ servers: {
    echo: { command: process.execPath, args: [ECHO_SERVER, "normal"], trustReadOnly: true },
    gone: { command: path.join(home, "no-such-program") },
  } }));
  const opened = await openAgent({ home, memory: true, ...MODEL }, {});
  try {
    const names = opened.agent.tools.map((x) => x.name), builtIn = builtInTools().map((x) => x.name);
    assert.deepEqual(names.slice(0, builtIn.length), builtIn, "the built-in tools come first and keep their names");
    const connected = names.slice(builtIn.length);
    assert.ok(connected.length >= 2 && connected.every((n) => n.startsWith("echo__")), `tools of the server that started: ${connected.join(", ")}`);
    // The server that could not be started costs one line and nothing else.
    assert.ok(opened.notes.some((n) => /"gone"/.test(n)), opened.notes.join(" | "));
    assert.ok(opened.notes.some((n) => new RegExp(`^${connected.length} tools from the tool servers in mcp\\.json are offered to the model\\. A call asks you first`).test(n)), opened.notes.join(" | "));
    // A tool that changes something outside asks; none of them is let through by being listed.
    const effects = new Set(opened.agent.tools.filter((x) => x.name.startsWith("echo__")).map((x) => x.effect));
    assert.ok([...effects].every((e) => e === "read" || e === "external"), [...effects].join(", "));
    assert.ok(effects.has("external"), "a tool the server did not mark as read-only asks first");
  } finally {
    await opened.close();
    await opened.close();
  }
});

test("a settings file for tool servers that cannot be used stops the run with a reason and leaves nothing open", async (t) => {
  const home = tempHome(t);
  fs.writeFileSync(path.join(home, "mcp.json"), JSON.stringify({ servers: {}, also: true }));
  await assert.rejects(openAgent({ home, ...MODEL }, {}), /The tool server settings in .*mcp\.json cannot be used: "also" is not a known setting/);
  assert.deepEqual(fs.readdirSync(home), ["mcp.json"], "no workspace was made");
});

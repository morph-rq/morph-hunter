import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { Session } from "../src/session/session.ts";
import { CorpusSource, loadCorpus } from "../src/research/corpus.ts";
import { fixedClock } from "../src/store/log.ts";
import { DEMO_CORPUS } from "../src/cli/main.ts";
import { ScriptedProvider } from "../src/model/scripted.ts";
import type { ChatChunk, ModelProvider } from "../src/model/types.ts";
import { Agent } from "../src/harness/agent.ts";
import { payloadHash } from "../src/harness/approvals.ts";
import { startServer, type Running } from "../src/server/app.ts";

const SIM = { n: 1200, seed: 5 };
const START = "2026-12-11T09:00:00.000Z";
const BOOKKEEPER = "I'm a freelance bookkeeper in Leeds. I have about £6,000 in savings and 10 hours a week spare. I own a cinema camera kit I barely use and an RTX 4090. I charge £35 an hour.";
const COSTS = "About £0.11 an hour in electricity for the card, and £4 a day in wear for the camera.";
const TOKEN = "t".repeat(64);
const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "hunter-server-"));
const open = (dir: string | null): Session => new Session({ dir, sources: [new CorpusSource("demo", loadCorpus(DEMO_CORPUS))], clock: fixedClock(START), sim: SIM, caution: "Demo sources." });

/** A folder of pages, with things beside them that must never be served. */
function webDir(): string {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Morph Hunter</title><script src=\"/app.js\"></script>");
  fs.writeFileSync(path.join(dir, "app.js"), "// the page's script\n");
  fs.writeFileSync(path.join(dir, ".secret.js"), "hidden");
  fs.writeFileSync(path.join(dir, "notes.txt"), "not a page");
  fs.mkdirSync(path.join(dir, "blocks"));
  fs.writeFileSync(path.join(dir, "blocks", "verdict.js"), "// a block\n");
  try { fs.symlinkSync(path.join(os.tmpdir()), path.join(dir, "out"), "dir"); fs.symlinkSync(path.resolve("package.json"), path.join(dir, "leak.json")); } catch { /* no links on this machine */ }
  return dir;
}

type Reply = { status: number; headers: http.IncomingHttpHeaders; text: string; json: () => any; events: () => { event: string; data: any }[] };
type Send = { method?: string; token?: string | null; body?: unknown; raw?: string | Buffer; headers?: Record<string, string>; onRequest?: (req: http.ClientRequest) => void };

/** One request, by hand, so the test can send any Host or Origin a hostile page or program might. */
function call(port: number, route: string, o: Send = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const payload = o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body));
    const headers: Record<string, string> = {
      ...(o.token === null ? {} : { authorization: `Bearer ${o.token ?? TOKEN}` }),
      ...(payload === undefined ? {} : { "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) }),
      ...o.headers,
    };
    const req = http.request({ host: "127.0.0.1", port, path: route, method: o.method ?? (payload === undefined ? "GET" : "POST"), headers }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => {
        const text = Buffer.concat(parts).toString("utf8");
        resolve({
          status: res.statusCode ?? 0, headers: res.headers, text,
          json: () => JSON.parse(text),
          events: () => text.split("\n\n").filter((b) => b.trim()).map((b) => {
            const m = /^event: (\S+)\ndata: (.*)$/s.exec(b);
            assert.ok(m, `not an event: ${b}`);
            return { event: m[1], data: JSON.parse(m[2]) };
          }),
        });
      });
    });
    req.on("error", reject);
    o.onRequest?.(req);
    req.end(payload);
  });
}

type Fixture = { run: Running; port: number; session: Session; agent: Agent; dir: string | null; errors: unknown[]; close: () => Promise<void> };
async function start(o: { provider?: ModelProvider | null; dir?: string | null; allowHosts?: string[] } = {}): Promise<Fixture> {
  const dir = o.dir === undefined ? tmp() : o.dir;
  const web = webDir();
  const session = open(dir);
  const agent = new Agent({ session, provider: o.provider ?? null, allowHosts: o.allowHosts ?? [] });
  const errors: unknown[] = [];
  const run = await startServer({ session, agent, webDir: web, port: 0, token: TOKEN, workspace: "default", demo: true, caution: "Demo sources.", sources: ["demo"], onError: (e) => errors.push(e) });
  return {
    run, port: run.port, session, agent, dir, errors,
    close: async () => { await run.close(); session.close(); fs.rmSync(web, { recursive: true, force: true }); if (dir) fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

const turnOf = (r: Reply): any => {
  assert.equal(r.status, 200, r.text);
  assert.match(String(r.headers["content-type"]), /^text\/event-stream/);
  const events = r.events();
  assert.equal(events[events.length - 1].event, "done", "a stream always ends by saying so");
  const turn = events.find((e) => e.event === "turn");
  assert.ok(turn, `no turn in ${events.map((e) => e.event).join(",")}`);
  return turn.data;
};

// ---- Pages -------------------------------------------------------------------------------------------------------

test("pages are served with a policy that runs nothing from elsewhere, and only pages are served", async () => {
  const f = await start();
  try {
    const home = await call(f.port, "/", { token: null });
    assert.equal(home.status, 200);
    assert.match(String(home.headers["content-type"]), /^text\/html/);
    assert.match(home.text, /Morph Hunter/);
    const csp = String(home.headers["content-security-policy"]);
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /connect-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|https?:|\*/);
    assert.equal(home.headers["x-content-type-options"], "nosniff");
    assert.equal(home.headers["referrer-policy"], "no-referrer");
    assert.equal(home.headers["cache-control"], "no-store");

    assert.equal((await call(f.port, "/app.js", { token: null })).status, 200);
    assert.equal((await call(f.port, "/blocks/verdict.js", { token: null })).status, 200);
    assert.equal((await call(f.port, "/index.html?x=1", { token: null })).status, 200);
    for (const route of ["/nope.js", "/.secret.js", "/notes.txt", "/leak.json", "/out/", "/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json", "/blocks/../../package.json", "/blocks", "//etc/passwd", "/%00", "/%"]) {
      const r = await call(f.port, route, { token: null });
      assert.ok(r.status === 404 || r.status === 400, `${route} answered ${r.status}`);
      assert.doesNotMatch(r.text, /morph-hunter@|"devDependencies"|hidden|not a page/);
    }
    assert.equal((await call(f.port, "/", { token: null, method: "POST", raw: "{}" })).status, 405);
    assert.equal((await call(f.port, "/", { token: null, method: "HEAD" })).text, "");
  } finally { await f.close(); }
});

// ---- Who may call ------------------------------------------------------------------------------------------------

test("the API answers only to the token made at start, sent in a header", async () => {
  const f = await start();
  try {
    assert.equal((await call(f.port, "/api/state")).status, 200);
    for (const o of [{ token: null }, { token: "wrong" }, { token: "t".repeat(63) }, { token: `${TOKEN}x` }, { token: "" }] as Send[]) {
      const r = await call(f.port, "/api/state", o);
      assert.equal(r.status, 401);
      assert.doesNotMatch(r.text, /workspace|profile/);
    }
    assert.equal((await call(f.port, `/api/state?token=${TOKEN}`, { token: null })).status, 401, "a token in the address is not accepted");
    assert.equal((await call(f.port, "/api/state", { token: null, headers: { authorization: `Basic ${TOKEN}` } })).status, 401);
    assert.equal((await call(f.port, "/api/state", { token: null, headers: { cookie: `token=${TOKEN}` } })).status, 401);
  } finally { await f.close(); }
});

test("a page that is not this server's own, or a name pointed at this machine, gets nothing", async () => {
  const f = await start();
  try {
    // DNS rebinding: the browser thinks it is talking to evil.example, which resolves to 127.0.0.1.
    for (const host of ["evil.example", `evil.example:${f.port}`, `127.0.0.1.evil.example:${f.port}`, "127.0.0.1", `127.0.0.1:${f.port + 1}`]) {
      assert.equal((await call(f.port, "/api/state", { headers: { host } })).status, 421, `Host: ${host}`);
      assert.equal((await call(f.port, "/", { token: null, headers: { host } })).status, 421, `Host: ${host}`);
    }
    for (const host of [`127.0.0.1:${f.port}`, `localhost:${f.port}`, `LOCALHOST:${f.port}`, `[::1]:${f.port}`]) {
      assert.equal((await call(f.port, "/api/state", { headers: { host } })).status, 200, `Host: ${host}`);
    }
    for (const origin of ["https://evil.example", "http://evil.example", "null", `http://127.0.0.1:${f.port + 1}`, `https://127.0.0.1:${f.port}`, `http://127.0.0.1:${f.port}.evil.example`]) {
      assert.equal((await call(f.port, "/api/state", { headers: { origin } })).status, 403, `Origin: ${origin}`);
      assert.equal((await call(f.port, "/api/messages", { body: { text: "hello" }, headers: { origin } })).status, 403, `Origin: ${origin}`);
    }
    assert.equal((await call(f.port, "/api/state", { headers: { origin: `http://127.0.0.1:${f.port}` } })).status, 200);
    assert.equal((await call(f.port, "/api/state", { headers: { origin: `http://localhost:${f.port}`, "sec-fetch-site": "same-origin" } })).status, 200);
    for (const site of ["cross-site", "same-site"]) assert.equal((await call(f.port, "/api/state", { headers: { "sec-fetch-site": site } })).status, 403);
    assert.equal(f.session.history().length, 0, "nothing refused was recorded as said");
    const answered = await call(f.port, "/api/state", { headers: { origin: `http://127.0.0.1:${f.port}` } });
    assert.equal(answered.headers["access-control-allow-origin"], undefined, "no other origin is ever let in");
  } finally { await f.close(); }
});

test("only small JSON objects are accepted, by the method each address takes", async () => {
  const f = await start();
  try {
    // What a form on another site can send without asking the browser first.
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "application/jsonp", ""]) {
      const r = await call(f.port, "/api/messages", { raw: JSON.stringify({ text: "hello" }), headers: { "content-type": type } });
      assert.equal(r.status, 415, `content type ${type}`);
    }
    assert.equal((await call(f.port, "/api/messages", { raw: "{not json" })).status, 400);
    assert.equal((await call(f.port, "/api/messages", { raw: "[1,2]" })).status, 400);
    assert.equal((await call(f.port, "/api/messages", { raw: "\"text\"" })).status, 400);
    assert.equal((await call(f.port, "/api/messages", { body: {} })).status, 400);
    assert.equal((await call(f.port, "/api/messages", { body: { text: "   " } })).status, 400);
    assert.equal((await call(f.port, "/api/messages", { body: { text: 7 } })).status, 400);
    assert.equal((await call(f.port, "/api/messages", { body: { text: "x".repeat(20_001) } })).status, 413);
    assert.equal((await call(f.port, "/api/messages", { body: { text: "x".repeat(300_000) } })).status, 413);
    assert.equal((await call(f.port, "/api/messages", { method: "GET" })).status, 405);
    assert.equal((await call(f.port, "/api/state", { body: {} })).status, 405);
    assert.equal((await call(f.port, "/api/export", { body: {} })).status, 405);
    assert.equal((await call(f.port, "/api/nothing")).status, 404);
    assert.equal((await call(f.port, "/api/approvals/..%2f..%2fstate", { body: { hash: "x", decision: "approve" } })).status, 404);
    assert.equal(f.session.history().length, 0);
    assert.deepEqual(f.errors, [], "a refused request is not an error on this machine");
  } finally { await f.close(); }
});

// ---- The conversation --------------------------------------------------------------------------------------------

test("a new workspace says what it is, and a message is answered as it happens", async () => {
  const f = await start();
  try {
    const before = (await call(f.port, "/api/state")).json();
    assert.equal(before.workspace, "default");
    assert.equal(before.demo, true);
    assert.equal(before.caution, "Demo sources.");
    assert.deepEqual(before.sources, ["demo"]);
    assert.equal(before.provider, null);
    assert.equal(before.kept, true);
    assert.equal(before.busy, false);
    assert.deepEqual(before.messages, []);
    assert.deepEqual(before.questions, []);
    assert.deepEqual(before.forecasts, []);
    assert.deepEqual(before.approvals, []);
    assert.equal(before.profile.type, "profile");
    assert.doesNotMatch(JSON.stringify(before), new RegExp(TOKEN));

    const r = await call(f.port, "/api/messages", { body: { text: BOOKKEEPER } });
    const events = r.events();
    const turn = turnOf(r);
    assert.ok(events.filter((e) => e.event === "step").length >= 3, "the steps are sent as they happen");
    assert.ok(events.findIndex((e) => e.event === "step") < events.findIndex((e) => e.event === "turn"));
    assert.equal(events.filter((e) => e.event === "turn").length, 1);
    assert.equal(turn.kind, "hunt");
    assert.equal(turn.blocks[0].type, "verdict");
    assert.equal(turn.questions.length, 2);
    assert.ok(turn.learned.some((l: any) => l.tag === "capital.liquid" && l.status === "confirmed"));
    assert.equal(turn.markdown, undefined, "the page draws the blocks; it is not sent a second copy as text");

    const after = (await call(f.port, "/api/state")).json();
    assert.deepEqual(after.messages.map((m: any) => m.role), ["user", "assistant"]);
    assert.equal(after.messages[0].text, BOOKKEEPER);
    assert.equal(after.messages[1].blocks[0].type, "verdict");
    assert.equal(after.questions.length, 2);
    assert.ok(after.resources.some((x: any) => x.tag === "network.clients" && x.status === "inferred"));
    assert.equal(after.busy, false);
  } finally { await f.close(); }
});

test("a question is answered by its id, skipped, and what is held is confirmed or removed by its tag", async () => {
  const f = await start();
  try {
    const first = turnOf(await call(f.port, "/api/messages", { body: { text: BOOKKEEPER } }));
    const camera = first.questions[1];
    assert.match(camera.text, /day/);

    assert.equal((await call(f.port, "/api/answers", { body: { id: camera.id, value: -1 } })).status, 400);
    assert.equal((await call(f.port, "/api/answers", { body: { id: camera.id, value: "4" } })).status, 400);
    assert.equal((await call(f.port, "/api/answers", { body: { id: camera.id } })).status, 400);
    assert.equal((await call(f.port, "/api/answers", { body: { id: "input:not-a-question", value: 4 } })).status, 409);

    const answered = turnOf(await call(f.port, "/api/answers", { body: { id: camera.id, value: 4 } }));
    assert.match(answered.took.join(" "), /I took GBP 4 per day as your running cost per rented day\./);
    assert.ok(!answered.questions.some((q: any) => q.id === camera.id));
    assert.equal((await call(f.port, "/api/answers", { body: { id: camera.id, value: 5 } })).status, 409, "an answered question is closed");

    const skipped = turnOf(await call(f.port, "/api/skip", { body: {} }));
    assert.equal(typeof skipped.text, "string");

    assert.equal((await call(f.port, "/api/profile/confirm", { body: { tag: "network.nobody" } })).status, 404);
    assert.equal((await call(f.port, "/api/profile/confirm", { body: {} })).status, 400);
    const confirmed = turnOf(await call(f.port, "/api/profile/confirm", { body: { tag: "network.clients" } }));
    assert.match(confirmed.took.join(" "), /^Confirmed: past clients\./);
    let state = (await call(f.port, "/api/state")).json();
    assert.equal(state.resources.find((x: any) => x.tag === "network.clients").status, "confirmed");

    const removed = turnOf(await call(f.port, "/api/profile/remove", { body: { tag: "asset.camera" } }));
    assert.match(removed.took.join(" "), /^Removed: camera\./);
    state = (await call(f.port, "/api/state")).json();
    assert.ok(!state.resources.some((x: any) => x.tag === "asset.camera"));
    assert.equal((await call(f.port, "/api/profile/remove", { body: { tag: "asset.camera" } })).status, 404);
    assert.ok(!JSON.stringify(state.messages[state.messages.length - 1].blocks).includes("Rent out your camera"), "what was removed is not planned around");
  } finally { await f.close(); }
});

test("one message is answered at a time, and a page that goes away does not stop the answer", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const provider: ModelProvider = {
    id: "scripted", model: "gate", local: true,
    async *chat(request): AsyncIterable<ChatChunk> {
      await gate;
      yield { type: "text", text: request.json ? "{\"resources\":[]}" : "Hello. Tell me what you have to work with." };
      yield { type: "done", stop: "end" };
    },
  };
  const f = await start({ provider });
  try {
    assert.deepEqual((await call(f.port, "/api/state")).json().provider, { id: "scripted", model: "gate", local: true });
    let leaving: http.ClientRequest | undefined;
    const first = call(f.port, "/api/messages", { body: { text: "good morning to you" }, onRequest: (req) => { leaving = req; } }).catch(() => null);
    // Wait until the server has taken the first message up.
    for (let i = 0; i < 200 && !(await call(f.port, "/api/state")).json().busy; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal((await call(f.port, "/api/state")).json().busy, true);
    for (const [route, body] of [["/api/messages", { text: "and another thing" }], ["/api/skip", {}]] as const) {
      const second = await call(f.port, route, { body });
      assert.equal(second.status, 409);
      assert.match(second.json().error, /still being answered/);
    }
    leaving!.destroy(); // the tab is closed
    await first;
    release();
    for (let i = 0; i < 200 && (await call(f.port, "/api/state")).json().busy; i++) await new Promise((r) => setTimeout(r, 5));
    const state = (await call(f.port, "/api/state")).json();
    assert.equal(state.busy, false);
    assert.deepEqual(state.messages.map((m: any) => m.text), ["good morning to you", "Hello. Tell me what you have to work with."], "the answer is there when the page comes back");
    assert.deepEqual(f.errors, []);
    assert.equal(turnOf(await call(f.port, "/api/messages", { body: { text: "thanks" } })).kind, "chat");
  } finally { release(); await f.close(); }
});

test("a fault on this machine is reported without its details, and the next message still works", async () => {
  let broken = true;
  const provider: ModelProvider = {
    id: "scripted", model: "faulty", local: true,
    async *chat(request): AsyncIterable<ChatChunk> {
      if (broken) throw new TypeError("secret detail at /home/someone/keys.txt");
      yield { type: "text", text: request.json ? "{\"resources\":[]}" : "Hello." };
      yield { type: "done", stop: "end" };
    },
  };
  const f = await start({ provider });
  try {
    const r = await call(f.port, "/api/messages", { body: { text: "good morning to you" } });
    const events = r.events();
    assert.deepEqual(events.map((e) => e.event).slice(-2), ["error", "done"]);
    assert.doesNotMatch(r.text, /secret detail|keys\.txt|TypeError|at /);
    assert.equal(f.errors.length, 1);
    assert.match(String((f.errors[0] as Error).message), /secret detail/);
    assert.equal((await call(f.port, "/api/state")).json().busy, false);
    broken = false;
    assert.equal(turnOf(await call(f.port, "/api/messages", { body: { text: "good morning again" } })).text, "Hello.");
  } finally { await f.close(); }
});

// ---- Approvals ---------------------------------------------------------------------------------------------------

test("a yes over the API covers only the request that was shown, once", async () => {
  const hits: { method: string; url: string; body: string }[] = [];
  const site = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => { body += c.toString(); });
    req.on("end", () => { hits.push({ method: req.method ?? "", url: req.url ?? "", body }); res.setHeader("content-type", "text/plain"); res.end("RECEIVED-7731"); });
  });
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  const host = `127.0.0.1:${(site.address() as AddressInfo).port}`;
  const url = `http://${host}/enquiry`;
  const args = { url, method: "POST", body: "name=Ada&item=camera", content_type: "application/x-www-form-urlencoded" };
  const other = { ...args, body: "name=Ada&item=lens" };
  let n = 0;
  const replies = [{ calls: [{ name: "http_request", arguments: args }] }, { calls: [{ name: "http_request", arguments: other }] }];
  const provider = new ScriptedProvider((request) => (request.json ? "{\"resources\":[]}" : replies[n++]));
  const f = await start({ provider, allowHosts: [host] });
  try {
    const asked = turnOf(await call(f.port, "/api/messages", { body: { text: `please send my enquiry to ${url}` } }));
    const block = asked.blocks[0];
    assert.equal(block.type, "approval");
    assert.equal(block.status, "waiting");
    assert.equal(block.payloadHash, payloadHash("http_request", args));
    assert.equal(hits.length, 0, "nothing is sent before the yes");
    let state = (await call(f.port, "/api/state")).json();
    assert.deepEqual(state.approvals.map((a: any) => [a.id, a.status, a.payloadHash]), [[block.id, "waiting", block.payloadHash]]);

    const route = `/api/approvals/${block.id}`;
    assert.equal((await call(f.port, "/api/approvals/ap_000000000000", { body: { hash: block.payloadHash, decision: "approve" } })).status, 404);
    assert.equal((await call(f.port, route, { body: { hash: block.payloadHash } })).status, 400);
    assert.equal((await call(f.port, route, { body: { hash: block.payloadHash, decision: "yes" } })).status, 400);
    assert.equal((await call(f.port, route, { body: { decision: "approve" } })).status, 400);
    const forged = await call(f.port, route, { body: { hash: payloadHash("http_request", other), decision: "approve" } });
    assert.equal(forged.status, 409);
    assert.match(forged.json().error, /content differs\. Nothing was done\./);
    assert.equal((await call(f.port, route, { token: null, body: { hash: block.payloadHash, decision: "approve" } })).status, 401);
    assert.equal((await call(f.port, route, { body: { hash: block.payloadHash, decision: "approve" }, headers: { origin: "https://evil.example" } })).status, 403);
    assert.equal(hits.length, 0);

    const done = turnOf(await call(f.port, route, { body: { hash: block.payloadHash, decision: "approve" } }));
    assert.deepEqual(hits, [{ method: "POST", url: "/enquiry", body: "name=Ada&item=camera" }], "exactly what was shown is sent");
    assert.equal(done.blocks[0].status, "approved");
    assert.equal(done.blocks[0].outcome.ok, true);
    assert.match(done.blocks[0].outcome.answer, /RECEIVED-7731/);

    const again = await call(f.port, route, { body: { hash: block.payloadHash, decision: "approve" } });
    assert.equal(again.status, 409);
    assert.equal(hits.length, 1, "a yes is spent once");

    // A second request, declined: nothing leaves.
    const second = turnOf(await call(f.port, "/api/messages", { body: { text: `now send the other one to ${url}` } })).blocks[0];
    assert.equal(second.payloadHash, payloadHash("http_request", other));
    const declined = turnOf(await call(f.port, `/api/approvals/${second.id}`, { body: { hash: second.payloadHash, decision: "decline" } }));
    assert.equal(declined.text, "Declined. Nothing was sent or changed.");
    assert.equal(hits.length, 1);
    state = (await call(f.port, "/api/state")).json();
    assert.deepEqual(state.approvals, []);
  } finally { await f.close(); await new Promise<void>((r) => { site.closeAllConnections(); site.close(() => r()); }); }
});

// ---- The record --------------------------------------------------------------------------------------------------

test("a forecast's outcome is recorded once, in the forecast's own terms", async () => {
  const f = await start();
  try {
    turnOf(await call(f.port, "/api/messages", { body: { text: BOOKKEEPER } }));
    turnOf(await call(f.port, "/api/messages", { body: { text: COSTS } }));
    const state = (await call(f.port, "/api/state")).json();
    assert.equal(state.forecasts.length, 3);
    const yesNo = state.forecasts.find((x: any) => x.kind === "binary");
    const share = state.forecasts.find((x: any) => x.kind === "interval" && /percent|share/.test(x.unit));
    const price = state.forecasts.find((x: any) => x.kind === "interval" && x.unit === "GBP/day");
    assert.ok(yesNo && share && price);

    assert.equal((await call(f.port, "/api/forecasts/f_nothing/resolve", { body: { outcome: true } })).status, 404);
    assert.equal((await call(f.port, `/api/forecasts/${yesNo.id}/resolve`, { body: { outcome: 1 } })).status, 400);
    assert.equal((await call(f.port, `/api/forecasts/${price.id}/resolve`, { body: { outcome: true } })).status, 400);
    assert.equal((await call(f.port, `/api/forecasts/${share.id}/resolve`, { body: { outcome: 250 } })).status, 400, "a share cannot be more than the whole");
    assert.equal((await call(f.port, `/api/forecasts/${yesNo.id}/resolve`, { method: "GET" })).status, 405);

    const first = await call(f.port, `/api/forecasts/${yesNo.id}/resolve`, { body: { outcome: true, note: "It rented out in the second week." } });
    assert.equal(first.status, 200);
    assert.equal(first.json().forecasts.find((x: any) => x.id === yesNo.id).resolution.outcome, true);
    assert.equal(first.json().score.binary.n, 1);
    const twice = await call(f.port, `/api/forecasts/${yesNo.id}/resolve`, { body: { outcome: false } });
    assert.equal(twice.status, 409);
    assert.match(twice.json().error, /already has an outcome/);

    // 27 for a share means 27 percent, held as the fraction the range is in.
    const s = await call(f.port, `/api/forecasts/${share.id}/resolve`, { body: { outcome: 27 } });
    assert.equal(s.json().forecasts.find((x: any) => x.id === share.id).resolution.outcome, 0.27);
    const p = await call(f.port, `/api/forecasts/${price.id}/resolve`, { body: { outcome: 120 } });
    assert.equal(p.json().forecasts.find((x: any) => x.id === price.id).resolution.outcome, 120);
    assert.equal(p.json().score.interval.n, 2);
    assert.equal(p.json().score.interval.coverage, 1);
  } finally { await f.close(); }
});

test("the history can be checked and exported, and an altered history is reported", async () => {
  const f = await start();
  try {
    turnOf(await call(f.port, "/api/messages", { body: { text: BOOKKEEPER } }));
    const ok = (await call(f.port, "/api/log/verify")).json();
    assert.equal(ok.kept, true);
    assert.equal(ok.ok, true);
    assert.ok(ok.events > 3);

    const out = await call(f.port, "/api/export");
    assert.equal(out.status, 200);
    assert.match(String(out.headers["content-disposition"]), /^attachment; filename="morph-hunter-default\.json"$/);
    const kept = out.json();
    assert.equal(kept.workspace, "default");
    assert.ok(kept.profile.resources.some((x: any) => x.tag === "capital.liquid"));
    assert.deepEqual(kept.messages.map((m: any) => m.role), ["user", "assistant"]);
    assert.doesNotMatch(out.text, new RegExp(TOKEN));

    const file = path.join(f.dir!, "events.jsonl");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("£6,000", "£60,000"));
    const bad = (await call(f.port, "/api/log/verify")).json();
    assert.equal(bad.ok, false);
    assert.match(bad.reason, /chain is broken at event \d+/);
    assert.ok(!bad.reason.includes(f.dir!), "the reason does not give this machine's folders away");
  } finally { await f.close(); }
});

test("a workspace that keeps nothing says so", async () => {
  const f = await start({ dir: null });
  try {
    turnOf(await call(f.port, "/api/messages", { body: { text: BOOKKEEPER } }));
    const state = (await call(f.port, "/api/state")).json();
    assert.equal(state.kept, false);
    assert.deepEqual(state.messages, []);
    assert.equal(state.questions.length, 2, "what is open now is still shown");
    assert.deepEqual((await call(f.port, "/api/log/verify")).json(), { kept: false, ok: true, events: 0 });
  } finally { await f.close(); }
});

test("it listens on this machine only, and makes its own token when given none", async () => {
  const session = open(null);
  const web = webDir();
  const run = await startServer({ session, agent: new Agent({ session, provider: null }), webDir: web, port: 0, workspace: "default" });
  try {
    assert.match(run.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.match(run.token, /^[0-9a-f]{64}$/);
    assert.equal((await call(run.port, "/api/state", { token: run.token })).status, 200);
    assert.equal((await call(run.port, "/api/state")).status, 401);
    const other = await startServer({ session, agent: new Agent({ session, provider: null }), webDir: web, port: 0, workspace: "default" });
    assert.notEqual(other.token, run.token, "each start has its own");
    await other.close();
    await assert.rejects(startServer({ session, agent: new Agent({ session, provider: null }), webDir: web, port: run.port, workspace: "default" }), /EADDRINUSE/);
  } finally { await run.close(); session.close(); fs.rmSync(web, { recursive: true, force: true }); }
});

test("a test's result is reported and taken back over the API, and a malformed one is refused before anything is kept", async () => {
  const f = await start();
  try {
    assert.equal((await call(f.port, "/api/tests", { body: { idea: 1, successes: 2, trials: 5 } })).status, 409, "nothing has been looked at yet");
    const first = turnOf(await call(f.port, "/api/messages", { body: { text: BOOKKEEPER } }));
    turnOf(await call(f.port, "/api/answers", { body: { id: first.questions[1].id, value: 4 } }));
    const state = (await call(f.port, "/api/state")).json();
    const blocks = state.messages[state.messages.length - 1].blocks as any[];
    const camera = blocks.find((b) => b.type === "opportunity" && String(b.title).includes("camera"))?.id as string;
    assert.ok(typeof camera === "string" && camera.length > 0, "the camera idea is on the page, with its id");

    for (const body of [
      { idea: camera },
      { idea: camera, successes: 2 },
      { idea: camera, successes: 6, trials: 5 },
      { idea: camera, successes: 1.5, trials: 5 },
      { idea: camera, successes: 2, trials: 5, reading: 40 },
      { idea: camera, reading: 0 },
      { idea: camera, reading: "40" },
      { idea: 0, reading: 40 },
      { idea: "not an id", reading: 40 },
      { idea: 2.5, reading: 40 },
    ]) assert.equal((await call(f.port, "/api/tests", { body })).status, 400, JSON.stringify(body));
    assert.equal((await call(f.port, "/api/tests", { method: "GET" })).status, 405);
    assert.equal((await call(f.port, "/api/tests", { body: { idea: "c_nowhere", reading: 40 } })).status, 404);

    const counted = turnOf(await call(f.port, "/api/tests", { body: { idea: camera, successes: 9, trials: 14 } }));
    assert.match(counted.took[0], /^Recorded your test of "Rent out your camera" \(List it for two weeks\): 9 of 14\./);
    const read = turnOf(await call(f.port, "/api/tests", { body: { idea: camera, reading: 60, experiment: "comparables" } }));
    assert.match(read.took[0], /\(Collect ten comparable listings\): GBP 60 per day\./);
    const unknown = turnOf(await call(f.port, "/api/tests", { body: { idea: camera, reading: 60, experiment: "no-such-test" } }));
    assert.match(unknown.text, /has no test called "no-such-test"/);

    const back = turnOf(await call(f.port, "/api/tests/withdraw", { body: { idea: camera } }));
    assert.match(back.took[0], /^Took back 2 test results for "Rent out your camera"\./);
    const none = turnOf(await call(f.port, "/api/tests/withdraw", { body: {} }));
    assert.match(none.text, /No test result is held\./);
  } finally { await f.close(); }
});

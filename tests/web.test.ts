// The page, tested without a browser: static checks over every file in web/, the real server serving them, and
// the page's own modules run against a small stand-in for the DOM (tests/fixtures/fake-dom.ts).
//
// None of this shows that the page looks right or that a browser accepts it. Layout, the style sheet, focus as a
// person meets it and the file download are not covered here and need a look in a real browser.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Session } from "../src/session/session.ts";
import { CorpusSource, loadCorpus } from "../src/research/corpus.ts";
import { fixedClock } from "../src/store/log.ts";
import { DEMO_CAUTION, DEMO_CORPUS, DEMO_SCRIPT } from "../src/cli/main.ts";
import { Agent } from "../src/harness/agent.ts";
import { startServer, type Running } from "../src/server/app.ts";
import { BLOCK_TYPES } from "../src/report/blocks.ts";
import type { ApprovalBlock, Block, CashflowBlock, PortfolioBlock, QuestionBlock } from "../src/report/blocks.ts";
import { FakeDocument, FakeElement, FakeEvent, all, button, buttons, byClass, byTag, everything, outline, shown, text } from "./fixtures/fake-dom.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "web");
/** The page's modules are plain JavaScript and are not type-checked, so they are loaded by address. */
const load = (name: string): Promise<any> => import(pathToFileURL(path.join(WEB, name)).href);

const blocksJs = await load("blocks.js");
const apiJs = await load("api.js");
const sseJs = await load("sse.js");
const formatJs = await load("format.js");
const panelJs = await load("panel.js");
const shellJs = await load("shell.js");
const appJs = await load("app.js");
const chartsJs = await load("charts.js");

// Fewer simulated paths than the demonstration uses: the cards are the same in kind, and the turns are quicker.
const SIM = { n: 300, seed: 5 };
const START = "2026-12-11T09:00:00.000Z";
const TOKEN = "a1".repeat(32);
const SERVED = new Set([".html", ".js", ".css", ".svg", ".png", ".ico", ".woff2", ".json"]);
const NAMESPACES = ["http://www.w3.org/2000/svg", "http://www.w3.org/1999/xhtml"];
const BAD_WORDS = /undefined|NaN|\[object Object\]|\bnull\b/;
const FAILED = "This result could not be shown";
const NEWER = "A newer kind of result cannot be shown here";

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
async function settle(times = 6): Promise<void> { for (let i = 0; i < times; i++) await tick(); }

// ---- The files -------------------------------------------------------------------------------------------------

function filesIn(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) out.push(...filesIn(path.join(dir, entry.name), `${prefix}${entry.name}/`));
    else out.push(`${prefix}${entry.name}`);
  }
  return out.sort();
}
const FILES = filesIn(WEB);
const read = (name: string): string => fs.readFileSync(path.join(WEB, ...name.split("/")), "utf8");
const TEXT_FILES = FILES.filter((f) => /\.(html|js|css|svg|json)$/.test(f));

/** The modules a script reaches through its imports, by name within web/. */
function imports(name: string): string[] {
  const source = read(name);
  const found: string[] = [];
  for (const m of source.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["']/gm)) found.push(m[1]);
  for (const m of source.matchAll(/^\s*import\s*["']([^"']+)["']/gm)) found.push(m[1]);
  return found;
}

type Tag = { name: string; attrs: Map<string, string> };
function tagsOf(markup: string): Tag[] {
  const out: Tag[] = [];
  const noComments = markup.replace(/<!--[\s\S]*?-->/g, "");
  for (const m of noComments.matchAll(/<([A-Za-z][A-Za-z0-9-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))?)*)\s*\/?>/g)) {
    const attrs = new Map<string, string>();
    for (const a of m[2].matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g)) attrs.set(a[1].toLowerCase(), a[2] ?? a[3] ?? a[4] ?? "");
    out.push({ name: m[1].toLowerCase(), attrs });
  }
  return out;
}

test("every file in web/ is one the server serves, and none is hidden or nested too deep", () => {
  assert.ok(FILES.includes("index.html") && FILES.includes("app.js") && FILES.includes("style.css"));
  for (const file of FILES) {
    assert.ok(SERVED.has(path.extname(file)), `${file} has an ending the server does not serve`);
    assert.ok(!file.split("/").some((part) => part.startsWith(".")), `${file} is a dotfile`);
    assert.ok(file.split("/").length <= 4, `${file} is more than three folders deep`);
  }
});

test("nothing in web/ can turn text into markup, script or inline style", () => {
  const forbidden: [what: string, pattern: RegExp][] = [
    ["innerHTML", /\binnerHTML\b/],
    ["outerHTML", /\bouterHTML\b/],
    ["insertAdjacentHTML", /\binsertAdjacentHTML\b/],
    ["document.write", /\bdocument\s*\.\s*write(ln)?\b/],
    ["eval", /\beval\s*\(/],
    ["new Function", /\bnew\s+Function\b|\bFunction\s*\(/],
    ["a timer given a string", /\bset(Timeout|Interval)\s*\(\s*["'`]/],
    ["a style attribute set from script", /setAttribute\s*\(\s*["'`]style["'`]/i],
    ["a handler attribute set from script", /setAttribute\s*\(\s*["'`]on[a-z]+["'`]/i],
    ["a handler property", /\.\s*on(click|load|error|input|change|submit|key\w+|mouse\w+|focus|blur)\s*=[^=]/],
    ["style text set whole", /\.cssText\b|\.style\s*=[^=]/],
    ["a markup parser", /\bDOMParser\b|\bcreateContextualFragment\b|\bparseFromString\b|\bsetHTML\w*\b/],
    ["a javascript: address", /javascript\s*:/i],
    ["a way out of the page", /\bwindow\s*\.\s*open\b|\blocation\s*\.\s*(href|assign|replace)\b/],
    ["another way to make requests", /\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b|\bnew\s+Image\b|\bimportScripts\b|\bimport\s*\(/],
    ["something written to the console", /\bconsole\s*\./],
    ["storage that outlives the tab, or a cookie", /\blocalStorage\b|\bdocument\s*\.\s*cookie\b|\bindexedDB\b/],
  ];
  for (const file of TEXT_FILES.filter((f) => f.endsWith(".js"))) {
    const source = read(file);
    for (const [what, pattern] of forbidden) assert.ok(!pattern.test(source), `${file} holds ${what}`);
  }
  // Requests are made in one place, with the browser's own fetch handed in by the entry module.
  for (const file of TEXT_FILES.filter((f) => f.endsWith(".js"))) {
    if (file === "api.js" || file === "app.js") continue;
    assert.ok(!/\bfetch\s*\(/.test(read(file)), `${file} makes a request of its own`);
  }
});

test("no file in web/ names an address outside the page", () => {
  for (const file of TEXT_FILES) {
    let source = read(file);
    for (const ns of NAMESPACES) source = source.split(ns).join("");
    assert.ok(!/\b(https?|wss?|ftp):\/\//i.test(source), `${file} names an outside address`);
    assert.ok(!/["'`(=]\s*\/\/[A-Za-z0-9]/.test(source), `${file} holds an address that starts with two slashes`);
    assert.ok(!/data\s*:\s*text\/html/i.test(source), `${file} holds a data: page`);
  }
});

test("the page's HTML has no inline script, style or handlers and refers only to its own files", () => {
  const pages = FILES.filter((f) => f.endsWith(".html"));
  assert.deepEqual(pages, ["index.html"]);
  const html = read("index.html");
  const allowed = new Set(["html", "head", "meta", "title", "link", "script", "body", "div", "p", "noscript", "main", "h1"]);
  let scripts = 0;
  for (const tag of tagsOf(html)) {
    assert.ok(allowed.has(tag.name), `index.html holds a <${tag.name}>`);
    for (const [name, value] of tag.attrs) {
      assert.ok(name !== "style", `a <${tag.name}> has a style attribute`);
      assert.ok(!name.startsWith("on"), `a <${tag.name}> has the handler attribute ${name}`);
      assert.ok(name !== "http-equiv" && name !== "srcdoc" && name !== "action" && name !== "formaction", `a <${tag.name}> has ${name}`);
      if (name === "href" || name === "src") {
        assert.match(value, /^\/[A-Za-z0-9._/-]*$/, `${name}="${value}" is not a plain path on this server`);
        assert.ok(!value.startsWith("//"), `${name}="${value}" leaves this server`);
        const file = value === "/" ? "index.html" : value.slice(1);
        assert.ok(FILES.includes(file), `${value} is referred to but is not in web/`);
      }
    }
    if (tag.name === "script") {
      scripts += 1;
      assert.equal(tag.attrs.get("type"), "module");
      assert.ok(tag.attrs.has("src"), "a script without a src is an inline script");
    }
    if (tag.name === "link") assert.ok(["stylesheet", "icon"].includes(tag.attrs.get("rel") ?? ""), "a link that is neither the style sheet nor the icon");
  }
  assert.equal(scripts, 1);
  for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) assert.equal(m[1].trim(), "", "a script element has code inside it");
  assert.ok(!/<style\b/i.test(html), "index.html has a style element");
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport"/);

  // The picture and the style sheet carry nothing that runs or reaches out either.
  for (const file of FILES.filter((f) => f.endsWith(".svg"))) {
    const svg = read(file);
    for (const tag of tagsOf(svg)) {
      assert.ok(!["script", "foreignobject", "style", "a", "image", "use", "iframe"].includes(tag.name), `${file} holds a <${tag.name}>`);
      for (const name of tag.attrs.keys()) assert.ok(!name.startsWith("on") && name !== "style" && !name.endsWith("href"), `${file} has the attribute ${name}`);
    }
  }
  for (const file of FILES.filter((f) => f.endsWith(".css"))) {
    const css = read(file);
    assert.ok(!/@import\b/i.test(css), `${file} imports another sheet`);
    assert.ok(!/\burl\s*\(/i.test(css), `${file} loads something by address`);
    assert.ok(!/expression\s*\(|behavior\s*:|-moz-binding/i.test(css), `${file} holds script in a style`);
  }
});

test("every script is reached from the page through relative imports of files that exist", () => {
  const seen = new Set<string>();
  const queue = ["app.js"];
  while (queue.length) {
    const name = queue.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    for (const spec of imports(name)) {
      assert.match(spec, /^\.\/[A-Za-z0-9._-]+\.js$/, `${name} imports "${spec}", which is not a file beside it`);
      const target = spec.slice(2);
      assert.ok(FILES.includes(target), `${name} imports ${target}, which is not in web/`);
      queue.push(target);
    }
  }
  assert.deepEqual([...seen].sort(), FILES.filter((f) => f.endsWith(".js")), "a script in web/ is not used by the page, or the other way round");
});

test("a module does nothing with the page when it is loaded", () => {
  // Every module was imported at the top of this file, in Node, where there is no document: getting here is the test.
  assert.equal(typeof appJs.createApp, "function");
  assert.equal(typeof blocksJs.renderBlock, "function");
  assert.equal(typeof (globalThis as any).document, "undefined");
  assert.equal(typeof (globalThis as any).window, "undefined");
});

// ---- The real server -------------------------------------------------------------------------------------------

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "hunter-web-"));
const openSession = (dir: string | null): Session => new Session({ dir, sources: [new CorpusSource("demo", loadCorpus(DEMO_CORPUS))], clock: fixedClock(START), sim: SIM, caution: DEMO_CAUTION });

type Fixture = { run: Running; base: string; dir: string | null; errors: unknown[]; close: () => Promise<void> };
async function startReal(dir: string | null): Promise<Fixture> {
  const session = openSession(dir);
  const agent = new Agent({ session, provider: null, allowHosts: [] });
  const errors: unknown[] = [];
  const run = await startServer({ session, agent, webDir: WEB, port: 0, token: TOKEN, workspace: "default", demo: true, caution: DEMO_CAUTION, sources: ["demo"], onError: (e) => errors.push(e) });
  return { run, base: `http://127.0.0.1:${run.port}`, dir, errors, close: async () => { await run.close(); session.close(); } };
}

test("the server serves the page and every file it needs, with the right types and the strict policy", async () => {
  const f = await startReal(null);
  try {
    const types: Record<string, RegExp> = { ".html": /^text\/html/, ".js": /^text\/javascript/, ".css": /^text\/css/, ".svg": /^image\/svg\+xml/, ".json": /^application\/json/ };
    const wanted = ["/", ...FILES.map((file) => `/${file}`)];
    for (const route of ["/", "/app.js", "/style.css", "/blocks.js", "/sse.js", "/api.js", "/format.js", "/charts.js", "/favicon.svg"]) assert.ok(wanted.includes(route), `${route} is not among the files`);
    for (const route of wanted) {
      const res = await fetch(`${f.base}${route}`);
      const body = Buffer.from(await res.arrayBuffer());
      assert.equal(res.status, 200, `${route} was not served`);
      const file = route === "/" ? "index.html" : route.slice(1);
      assert.match(res.headers.get("content-type") ?? "", types[path.extname(file)], `${route} has the wrong type`);
      assert.ok(body.equals(fs.readFileSync(path.join(WEB, ...file.split("/")))), `${route} is not the file on disk`);
      const policy = res.headers.get("content-security-policy") ?? "";
      assert.match(policy, /script-src 'self'(;|$)/);
      assert.match(policy, /style-src 'self'(;|$)/);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    }
    assert.equal((await fetch(`${f.base}/missing.js`)).status, 404);
    assert.deepEqual(f.errors, []);
  } finally { await f.close(); }
});

// ---- Reading the stream ----------------------------------------------------------------------------------------

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
function parsePieces(pieces: (Uint8Array | string)[]): { event: string; data: string }[] {
  const events: { event: string; data: string }[] = [];
  const parser = sseJs.createSseParser((e: { event: string; data: string }) => events.push(e));
  for (const piece of pieces) parser.push(piece);
  parser.end();
  return events;
}

test("the stream reader gives the same events however the bytes are cut", () => {
  const stream = "event: step\ndata: {\"id\":\"a\",\"title\":\"Søk — 調べる 🔎\"}\n\n: a comment\nevent: turn\ndata: {\"text\":\"line one\ndata: line two\"}\n\nevent: done\ndata: {}\n\n";
  const whole = bytes(stream);
  const expected = [
    { event: "step", data: "{\"id\":\"a\",\"title\":\"Søk — 調べる 🔎\"}" },
    { event: "turn", data: "{\"text\":\"line one\nline two\"}" },
    { event: "done", data: "{}" },
  ];
  assert.deepEqual(parsePieces([whole]), expected);
  assert.deepEqual(sseJs.parseSse(stream), expected);
  // Every single cut point, which splits each multi-byte character in every possible place.
  for (let cut = 1; cut < whole.length; cut++) assert.deepEqual(parsePieces([whole.slice(0, cut), whole.slice(cut)]), expected, `cut at byte ${cut}`);
  // One byte at a time.
  assert.deepEqual(parsePieces([...whole].map((b) => Uint8Array.of(b))), expected);
  // Uneven pieces.
  for (const size of [2, 3, 5, 7, 11, 64]) {
    const pieces: Uint8Array[] = [];
    for (let i = 0; i < whole.length; i += size) pieces.push(whole.slice(i, i + size));
    assert.deepEqual(parsePieces(pieces), expected, `pieces of ${size}`);
  }
});

test("the stream reader follows the format: line endings, comments, fields and an unfinished last event", () => {
  // CRLF and bare CR end lines as LF does, also when a CR and its LF arrive in different pieces.
  const crlf = "event: step\r\ndata: one\r\n\r\nevent: step\rdata: two\r\r";
  const expected = [{ event: "step", data: "one" }, { event: "step", data: "two" }];
  assert.deepEqual(parsePieces([crlf]), expected);
  const raw = bytes(crlf);
  for (let cut = 1; cut < raw.length; cut++) assert.deepEqual(parsePieces([raw.slice(0, cut), raw.slice(cut)]), expected, `cut at byte ${cut}`);

  // Several data lines are joined with a line feed; an empty data line is an empty line of data.
  assert.deepEqual(parsePieces(["data: a\ndata:\ndata: b\n\n"]), [{ event: "message", data: "a\n\nb" }]);
  // Only one space after the colon is dropped, and a line with no colon is a field with no value.
  assert.deepEqual(parsePieces(["data:  two spaces\n\n", "data\n\n"]), [{ event: "message", data: " two spaces" }, { event: "message", data: "" }]);
  // Comments and fields that mean nothing here are passed over; an event with no data is not sent.
  assert.deepEqual(parsePieces([": keep-alive\n\nid: 7\nretry: 100\nevent: lonely\n\nevent: step\ndata: x\n\n"]), [{ event: "step", data: "x" }]);
  // The name of an event does not carry over to the next one.
  assert.deepEqual(parsePieces(["event: step\ndata: 1\n\ndata: 2\n\n"]), [{ event: "step", data: "1" }, { event: "message", data: "2" }]);
  // A last event with no empty line after it is still given, with or without its final line ending.
  assert.deepEqual(parsePieces(["event: turn\ndata: {\"a\":1}"]), [{ event: "turn", data: "{\"a\":1}" }]);
  assert.deepEqual(parsePieces(["event: turn\ndata: {\"a\":1}\n"]), [{ event: "turn", data: "{\"a\":1}" }]);
  assert.deepEqual(parsePieces(["event: turn\r\ndata: {\"a\":1}\r"]), [{ event: "turn", data: "{\"a\":1}" }]);
  // A byte-order mark at the very start is not part of the first field.
  assert.deepEqual(parsePieces([Uint8Array.of(0xef, 0xbb, 0xbf), "event: step\ndata: x\n\n"]), [{ event: "step", data: "x" }]);
  // A character cut off by the end of the stream does not throw.
  assert.doesNotThrow(() => parsePieces([bytes("data: ok\n\ndata: ").slice(0), Uint8Array.of(0xe8, 0xaa)]));
  assert.deepEqual(parsePieces([]), []);
});

// ---- The token -------------------------------------------------------------------------------------------------

function tab(hash: string, stored?: string) {
  const location = { hash, pathname: "/", search: "" };
  const replaced: string[] = [];
  const history = { replaceState: (_state: unknown, _title: string, address: string) => { replaced.push(address); location.hash = ""; } };
  const kept = new Map<string, string>();
  if (stored !== undefined) kept.set(apiJs.TOKEN_KEY, stored);
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
  return { location, history, storage, replaced, kept };
}

test("a token is 64 hexadecimal characters after #token= and nothing else", () => {
  assert.equal(apiJs.parseToken(`#token=${TOKEN}`), TOKEN);
  assert.equal(apiJs.parseToken(`token=${TOKEN}`), TOKEN);
  assert.equal(apiJs.parseToken(`#a=b&token=${TOKEN}&c=d`), TOKEN);
  assert.equal(apiJs.parseToken(`#token=${TOKEN.toUpperCase()}`), TOKEN.toUpperCase());
  for (const bad of ["", "#", "#token=", `#token=${TOKEN.slice(1)}`, `#token=${TOKEN}0`, `#token=${"g".repeat(64)}`, `#token=${TOKEN.slice(0, 63)}%`, `#token= ${TOKEN}`, `#Token=${TOKEN}`, `#xtoken=${TOKEN}`, `#token=${TOKEN}<script>`, "#token=javascript:alert(1)"]) {
    assert.equal(apiJs.parseToken(bad), null, `"${bad}" was taken as a token`);
  }
  for (const bad of [null, undefined, 7, {}, [TOKEN]]) assert.equal(apiJs.parseToken(bad), null);
});

test("the token is taken out of the address, kept for the tab only, and its absence is reported", () => {
  const first = tab(`#token=${TOKEN}`);
  assert.equal(apiJs.takeToken(first), TOKEN);
  assert.deepEqual(first.replaced, ["/"], "the address keeps its path and loses the token");
  assert.equal(first.kept.get(apiJs.TOKEN_KEY), TOKEN);

  // After a reload the address has no token; the one kept for the tab is used.
  const reloaded = tab("", TOKEN);
  assert.equal(apiJs.takeToken(reloaded), TOKEN);
  assert.deepEqual(reloaded.replaced, []);

  // A wrong token is still taken off show, and is not kept.
  const wrong = tab("#token=not-a-token");
  assert.equal(apiJs.takeToken(wrong), null);
  assert.deepEqual(wrong.replaced, ["/"]);
  assert.equal(wrong.kept.size, 0);

  // No token anywhere, and something kept that is not a token.
  assert.equal(apiJs.takeToken(tab("")), null);
  assert.equal(apiJs.takeToken(tab("#section")), null);
  assert.equal(apiJs.takeToken(tab("", "<script>")), null);

  // A tab whose storage is closed still works until it reloads.
  const closed = tab(`#token=${TOKEN}`);
  closed.storage.setItem = () => { throw new Error("closed"); };
  closed.storage.getItem = () => { throw new Error("closed"); };
  assert.equal(apiJs.takeToken(closed), TOKEN);
  assert.equal(apiJs.takeToken({ ...tab(""), storage: null }), null);

  const held = tab("", TOKEN);
  apiJs.forgetToken(held.storage);
  assert.equal(held.kept.size, 0);
});

type Call = { method: string; url: string; route: string; body: any; headers: Record<string, string>; init: any };
function fakeFetch(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = async (url: string, init: any = {}): Promise<Response> => {
    const call: Call = { method: init.method ?? "GET", url: String(url), route: String(url).replace(/^https?:\/\/[^/]+/, ""), body: typeof init.body === "string" ? JSON.parse(init.body) : undefined, headers: init.headers ?? {}, init };
    calls.push(call);
    return answer(call);
  };
  return { fetch: fetcher, calls };
}
const jsonAnswer = (body: unknown, status = 200, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });
const streamText = (events: [string, unknown][]): string => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join("");
const streamAnswer = (events: [string, unknown][]): Response => new Response(streamText(events), { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8" } });

test("the token travels in the Authorization header and never in an address", async () => {
  const net = fakeFetch((call) => (call.method === "GET" || call.route.endsWith("/resolve") ? jsonAnswer({ ok: true }) : streamAnswer([["turn", { kind: "chat", text: "Hello.", blocks: [] }], ["done", {}]])));
  const api = apiJs.createApi({ fetch: net.fetch, token: TOKEN, base: "" });
  await api.state();
  await api.say("hello");
  await api.answer("q1", 4);
  await api.skip();
  await api.confirm("network.clients");
  await api.remove("network.clients");
  await api.decide("a/../b?x=1#y", "hash", "approve");
  await api.resolveForecast("f 1/2", true);
  await api.verifyLog();
  await api.exportFile();
  assert.equal(net.calls.length, 10);
  for (const call of net.calls) {
    assert.ok(!call.url.includes(TOKEN), `${call.url} holds the token`);
    assert.ok(call.url.startsWith("/api/"), `${call.url} is not on this server`);
    assert.equal(call.headers.authorization, `Bearer ${TOKEN}`);
    assert.equal(call.init.credentials, "omit");
    assert.equal(call.init.mode, "same-origin");
    assert.equal(call.init.redirect, "error");
    assert.ok(!JSON.stringify(call.body ?? {}).includes(TOKEN));
  }
  // An id from the server cannot steer a request to another route.
  assert.equal(net.calls[6].route, "/api/approvals/a%2F..%2Fb%3Fx%3D1%23y");
  assert.deepEqual(net.calls[6].body, { hash: "hash", decision: "approve" });
  assert.equal(net.calls[7].route, "/api/forecasts/f%201%2F2/resolve");
});

test("a turn's stream ends in an answer, the server's error, or a plain statement that it was interrupted", async () => {
  const one = async (res: Response) => {
    const seen: [string, any][] = [];
    const api = apiJs.createApi({ fetch: fakeFetch(() => res).fetch, token: TOKEN });
    const result = await api.say("x", { event: (name: string, payload: any) => seen.push([name, payload]) });
    return { result, seen };
  };
  const good = await one(streamAnswer([["step", { id: "a", title: "Read", detail: "it" }], ["tool", { name: "search", status: "running" }], ["notice", { text: "n" }], ["weird", { x: 1 }], ["turn", { kind: "chat", text: "Hi.", blocks: [] }], ["done", {}]]));
  assert.equal(good.result.turn.text, "Hi.");
  assert.equal(good.result.interrupted, false);
  assert.deepEqual(good.seen.map((s) => s[0]), ["step", "tool", "notice"]);

  const failed = await one(streamAnswer([["error", { message: "The sources could not be read." }], ["done", {}]]));
  assert.equal(failed.result.error, "The sources could not be read.");
  assert.equal(failed.result.interrupted, false);

  const cut = await one(streamAnswer([["step", { id: "a", title: "Read", detail: "" }], ["done", {}]]));
  assert.equal(cut.result.turn, null);
  assert.equal(cut.result.interrupted, true);
  assert.equal((await one(new Response("", { headers: { "content-type": "text/event-stream" } }))).result.interrupted, true);
  // Data that is not JSON, or not an object, is passed over, not trusted.
  assert.equal((await one(new Response("event: turn\ndata: <b>not json</b>\n\nevent: turn\ndata: 7\n\nevent: done\ndata: {}\n\n", { headers: { "content-type": "text/event-stream" } }))).result.interrupted, true);

  // A refusal carries the server's own words; a failed connection has words of its own.
  const api = (res: () => Response | Promise<Response>) => apiJs.createApi({ fetch: fakeFetch(res).fetch, token: TOKEN });
  await assert.rejects(api(() => jsonAnswer({ error: "Another message is still being answered. Wait for it to finish." }, 409)).say("x"), (e: any) => e instanceof apiJs.ApiError && e.status === 409 && e.message === "Another message is still being answered. Wait for it to finish.");
  await assert.rejects(api(() => new Response("<html>", { status: 500 })).state(), (e: any) => e.status === 500 && /error \(500\)/.test(e.message));
  await assert.rejects(api(() => jsonAnswer({ error: 7 }, 401)).state(), (e: any) => e.status === 401 && e.message === "This tab does not hold the token the server expects.");
  await assert.rejects(api(() => { throw new TypeError("fetch failed"); }).state(), (e: any) => e.status === 0 && /could not be reached/.test(e.message));
  await assert.rejects(api(() => jsonAnswer({ a: 1 })).say("x"), (e: any) => /cannot read/.test(e.message));
  assert.equal(apiJs.downloadName('attachment; filename="morph-hunter-default.json"'), "morph-hunter-default.json");
  for (const bad of [null, "", 'attachment; filename="../../etc/passwd"', 'attachment; filename="x.html"', 'attachment; filename="<img>.json"']) assert.equal(apiJs.downloadName(bad), "morph-hunter-export.json");
});

// ---- Numbers and words -----------------------------------------------------------------------------------------

test("figures are written with the block's currency, ranges with 'to', and nothing unreadable ever comes out", () => {
  const { money, moneyRange, percent, date, dateTime, number, duration, count, typedValue, withUnit, clean, cleanInfo } = formatJs;
  assert.equal(money(6000, "GBP", "en-GB"), "£6,000");
  assert.equal(money(-280, "GBP", "en-GB"), "−£280");
  assert.equal(money(0.27, "GBP", "en-GB"), "£0.27");
  assert.equal(moneyRange(100, 136, "GBP", "en-GB"), "£100 to £136");
  assert.match(money(1200, "EUR", "en-GB"), /€1,200/);
  assert.match(money(1200, "USD", "en-US"), /\$1,200/);
  assert.equal(percent(0.18), "18%");
  assert.equal(date("2026-11-04", "en-GB"), "4 Nov 2026");
  assert.match(dateTime("2026-12-11T09:00:00.000Z", "en-GB"), /11 Dec 2026/);
  assert.equal(duration(1200), "1.2 s");
  assert.equal(count(1, "step", "steps"), "1 step");
  assert.equal(count(9, "step", "steps"), "9 steps");
  assert.equal(withUnit(0.27, "share", "en-GB"), "27%");
  assert.equal(withUnit(4, "GBP per day", "en-GB"), "£4 per day");

  // Whatever arrives where a figure should be, the page writes nothing in its place.
  const junk = [undefined, null, NaN, Infinity, -Infinity, "12", "", {}, [], true, () => 1];
  for (const v of junk) {
    for (const made of [money(v, "GBP", "en-GB"), moneyRange(v, 5, "GBP", "en-GB"), moneyRange(5, v, "GBP", "en-GB"), percent(v), number(v, "en-GB"), date(v, "en-GB"), dateTime(v, "en-GB"), duration(v), withUnit(v, "GBP", "en-GB"), clean(v)]) {
      assert.equal(typeof made, "string");
      assert.ok(!BAD_WORDS.test(made) && !/Invalid|Infinity|∞/.test(made), `"${made}" was written for ${String(v)}`);
    }
  }
  // A currency or a language the browser does not know does not stop the page.
  for (const currency of ["", "POUNDS", "<img>", null, undefined, 7, "gbp"]) assert.ok(!BAD_WORDS.test(money(12, currency, "en-GB")));
  for (const locale of ["", "not a locale", null, undefined, "xx-YY"]) assert.ok(/12/.test(money(12, "GBP", locale)));
  assert.equal(date("not a date", "en-GB"), "");
  assert.equal(date("2026-13-45", "en-GB"), "");

  // What a person types for a figure. A share is typed as a percentage and sent as a fraction.
  assert.deepEqual(typedValue("0.11", "GBP per hour"), { value: 0.11, typed: 0.11 });
  assert.deepEqual(typedValue(" £1,200 ", "GBP"), { value: 1200, typed: 1200 });
  assert.deepEqual(typedValue("27", "share"), { value: 0.27, typed: 27 });
  assert.deepEqual(typedValue("27%", "percent"), { value: 0.27, typed: 27 });
  for (const bad of ["", "abc", "-4", "1e5", "0x10", "4,5", "1.2.3", "Infinity", "NaN", "<b>4</b>"]) assert.equal(typeof typedValue(bad, "GBP").error, "string", `"${bad}" was read as a figure`);
  assert.equal(typeof typedValue("140", "share").error, "string");

  // Characters that draw nothing or turn the line round are taken out, and a very long text is cut.
  const rlo = String.fromCodePoint(0x202e), zero = String.fromCodePoint(0x200b), bell = String.fromCodePoint(7);
  assert.equal(clean(`in${rlo}voice${zero}.exe${bell}`), "invoice.exe");
  const info = cleanInfo(`a${rlo}b`, 100);
  assert.equal(info.text, "ab");
  assert.equal(info.removed, 1);
  const long = cleanInfo("x".repeat(50000), 2000);
  assert.ok(long.text.length <= 2001 && long.cut > 0);
});

// ---- Blocks: the real ones and the ones the demonstration never makes ------------------------------------------

type Demo = { turns: any[]; blocks: Block[]; forecasts: any[]; score: any };
let demoRun: Promise<Demo> | null = null;
function demo(): Promise<Demo> {
  demoRun ??= (async () => {
    const session = openSession(null);
    try {
      const turns: any[] = [];
      for (const line of DEMO_SCRIPT) turns.push(await session.say(line));
      return { turns, blocks: turns.flatMap((t) => t.blocks as Block[]), forecasts: session.forecasts.all(), score: session.forecasts.score() };
    } finally { session.close(); }
  })();
  return demoRun;
}

const CASHFLOW = {
  type: "cashflow", id: "rent-camera", title: "Rent out your camera", currency: "GBP",
  p10: [-340, -310, -280, -220, -150, -60, 40, 130, 220, 300, 380, 450],
  p50: [-340, -230, -110, 20, 150, 290, 430, 560, 700, 830, 960, 1090],
  p90: [-340, -150, 60, 280, 500, 730, 950, 1170, 1400, 1620, 1840, 2060],
  paybackMonth: 4, peak: { typical: 340, bad: 520 },
  byCategory: [{ category: "revenue", total: 2400 }, { category: "fees", total: -380 }, { category: "opex", total: -190 }, { category: "capex", total: -340 }, { category: "something-new", total: -12 }],
  note: "Cash only: your time is not charged here.",
} satisfies CashflowBlock;

const PORTFOLIO = {
  type: "portfolio", titles: ["Rent out your camera", "Help sole traders meet Quarterly Digital Returns"],
  figures: [{ label: "Worth together", value: "GBP 1,900", note: "over 12 months" }, { label: "At stake together", value: "GBP 610" }],
  shared: [{ risk: "your spare hours", titles: ["Rent out your camera", "Help sole traders meet Quarterly Digital Returns"] }],
  leftOut: [{ title: "Rent out your RTX 4090", because: "it is not expected to beat doing nothing" }],
} satisfies PortfolioBlock;

const HASH = "9f".repeat(32);
const approvalIn = (status: ApprovalBlock["status"], outcome?: ApprovalBlock["outcome"]): ApprovalBlock => ({
  type: "approval", id: `ap-${status}`, action: "Save a note to the workspace folder", effect: "write-local",
  summary: "Write notes/camera-listing.md with the draft listing for the camera kit.", payloadHash: HASH, status,
  ...(outcome ? { outcome } : {}),
});
const APPROVALS: ApprovalBlock[] = [
  approvalIn("waiting"), approvalIn("approved"), approvalIn("approved", { ok: true, answer: "Saved 412 bytes." }),
  approvalIn("approved", { ok: false, answer: "The folder is read-only." }), approvalIn("approved", { ok: true }),
  approvalIn("declined"), approvalIn("expired"),
  { ...approvalIn("waiting"), id: "ap-external", effect: "external", action: "Send an enquiry to a supplier" },
  { ...approvalIn("waiting"), id: "ap-financial", effect: "financial", action: "Pay a listing fee" },
];
const QUESTION = { type: "question", id: "q-cost", text: "Can you tell me your running cost per rented day?", why: "Only you know it.", unit: "GBP per day", worth: "GBP 120", bearsOn: ["Rent out your camera"] } satisfies QuestionBlock;
const HAND_BUILT: Block[] = [CASHFLOW, PORTFOLIO, ...APPROVALS, QUESTION];

type Calls = [string, ...unknown[]][];
function actionsInto(calls: Calls) {
  const note = (name: string) => (...args: unknown[]) => { calls.push([name, ...args]); };
  return { answer: note("answer"), skip: note("skip"), confirm: note("confirm"), remove: note("remove"), decide: note("decide"), resolve: note("resolve"), showPanel: note("showPanel"), checkHistory: note("checkHistory"), exportData: note("exportData") };
}
function draw(block: unknown, more: Record<string, unknown> = {}) {
  const doc = new FakeDocument();
  const calls: Calls = [];
  const ctx = { document: doc, locale: "en-GB", actions: actionsInto(calls), ...more };
  const node: FakeElement = blocksJs.renderBlock(block, ctx);
  doc.body.appendChild(node);
  return { doc, node, calls, words: text(node), ctx };
}
const titleOf = (node: FakeElement): string => (all(node).find((e) => /^h[1-6]$/.test(e.localName))?.textContent ?? "");

/** What must hold for anything the page draws: nothing forbidden was tried and nothing unreadable is on show. */
function assertClean(doc: FakeDocument, root: FakeElement, what: string): void {
  assert.deepEqual(doc.violations, [], `${what}: the page tried something forbidden`);
  const words = text(root);
  const bad = BAD_WORDS.exec(words);
  assert.ok(!bad, `${what}: "${bad?.[0]}" is on show in: ${words.slice(Math.max(0, (bad?.index ?? 0) - 80), (bad?.index ?? 0) + 40)}`);
  const hidden = BAD_WORDS.exec(everything(root));
  assert.ok(!hidden, `${what}: "${hidden?.[0]}" is in an attribute or a field`);
}

/** Names, labels and references a person using a keyboard or a screen reader depends on. */
function assertUsable(root: FakeElement, what: string): void {
  const nodes = all(root);
  const ids = nodes.map((n) => n.getAttribute("id")).filter((id): id is string => id !== null);
  assert.equal(new Set(ids).size, ids.length, `${what}: an id is used twice`);
  const known = new Set(ids);
  for (const node of nodes) {
    for (const ref of ["aria-labelledby", "aria-describedby", "aria-controls", "for"]) {
      const value = node.getAttribute(ref);
      if (value === null) continue;
      for (const id of value.split(/\s+/).filter((x) => x !== "")) assert.ok(known.has(id), `${what}: ${ref}="${id}" on <${node.localName}> points at nothing`);
    }
    if (node.localName === "button") {
      assert.notEqual(node.textContent.trim(), "", `${what}: a button has no words`);
      assert.equal(node.getAttribute("type"), "button", `${what}: the button "${node.textContent}" could submit a form`);
    }
    if (node.localName === "input" || node.localName === "textarea") {
      const id = node.getAttribute("id");
      assert.ok(id !== null && nodes.some((n) => n.localName === "label" && n.getAttribute("for") === id && n.textContent.trim() !== ""), `${what}: a field has no label`);
    }
    if (node.localName === "svg") assert.equal(node.getAttribute("aria-hidden"), "true", `${what}: a drawing is not hidden from a screen reader, and has no words of its own`);
    if (node.getAttribute("role") === "group") assert.ok(node.hasAttribute("aria-labelledby") || node.hasAttribute("aria-label"), `${what}: a group has no name`);
    assert.ok(!node.hasAttribute("tabindex") || node.getAttribute("tabindex") === "-1" || node.getAttribute("tabindex") === "0", `${what}: a tab order is forced`);
  }
}

test("the page knows exactly the kinds of block the server can send", () => {
  assert.deepEqual([...blocksJs.BLOCK_TYPES].sort(), [...BLOCK_TYPES].sort());
  assert.deepEqual(Object.keys(blocksJs.RENDERERS).sort(), [...BLOCK_TYPES].sort());
});

test("all fourteen kinds of block are drawn as real cards, from real turns and from hand-built ones", async () => {
  const real = (await demo()).blocks;
  const everyBlock = [...real, ...HAND_BUILT];
  const seen = new Set(everyBlock.map((b) => b.type));
  assert.deepEqual([...seen].sort(), [...BLOCK_TYPES].sort(), "a kind of block has no example in this test");
  assert.ok(real.length > 30, "the demonstration made fewer blocks than expected");
  for (const block of everyBlock) {
    const { doc, node, words } = draw(block);
    const what = `${block.type} card`;
    assert.ok(node.classList.contains(`card-${block.type}`), `${what}: drawn as something else`);
    assert.ok(!words.includes(FAILED) && !words.includes(NEWER), `${what}: fell back`);
    assert.ok(words.length > 20, `${what}: is empty`);
    assertClean(doc, node, what);
    assertUsable(node, what);
  }
});

test("each card shows the facts that matter for its kind", async () => {
  const real = (await demo()).blocks;
  const first = <T extends Block["type"]>(type: T, where: (b: Extract<Block, { type: T }>) => boolean = () => true) => {
    const found = real.find((b): b is Extract<Block, { type: T }> => b.type === type && where(b as Extract<Block, { type: T }>));
    assert.ok(found, `the demonstration made no such ${type}`);
    return found;
  };

  // Verdict: the ruling, the caution, and for each idea the verdict in words as well as by sign.
  const verdict = first("verdict", (b) => b.lines.some((l) => l.verdict === "pursue-staged"));
  const v = draw(verdict);
  assert.ok(v.words.includes(verdict.headline));
  assert.ok(v.words.includes("Caution.") && v.words.includes(verdict.caution!));
  for (const line of verdict.lines) assert.ok(v.words.includes(line.title) && v.words.includes(line.reason));
  assert.ok(v.words.includes("Pursue in stages") && v.words.includes("Reject") && v.words.includes("Not enough evidence"));
  const nothing = draw(first("verdict", (b) => b.nothing));
  assert.ok(nothing.words.includes("No action is the recommended course for now."));

  // Opportunity: verdict word, the figures as the server wrote them, and the stages.
  const opportunity = first("opportunity", (b) => !b.compact && b.verdict === "pursue-staged");
  const o = draw(opportunity);
  assert.equal(titleOf(o.node), opportunity.title);
  assert.ok(o.words.includes("Pursue in stages") && o.words.includes(opportunity.label));
  for (const figure of opportunity.figures) assert.ok(o.words.includes(figure.label) && o.words.includes(figure.value), `the figure "${figure.label}" is missing`);
  for (const stage of opportunity.stages) assert.ok(o.words.includes(stage.name));
  assert.ok(o.words.includes("can be undone"));
  // A setting that was looked at and not advised is said on the card, in the server's words.
  const passed = 'Setting "contacts a month" to 150 looks worth about GBP 1,700 more than the figures here, and is not what is advised yet.';
  assert.ok(!o.words.includes("is not what is advised yet"));
  assert.ok(draw({ ...opportunity, passedOver: passed }).words.includes(passed));
  // So is a change to a setting that waits on a figure of the person's own.
  const held = 'Changing "contacts a month" to 20 would look worth about GBP 1,400 more at the figure I assumed for your hours per job (about 12). Whether it is better turns on that figure, which you know and I do not, so I have left the setting as it is until you tell me.';
  assert.ok(!o.words.includes("left the setting as it is"));
  assert.ok(draw({ ...opportunity, heldBack: held }).words.includes(held));

  // Distribution: a drawing with its numbers beside it as text, money in the block's currency.
  const distribution = first("distribution");
  const d = draw(distribution);
  assert.equal(byTag(d.node, "svg").length, 1);
  assert.ok(byTag(d.node, "rect").length >= distribution.bins.filter((b) => b.share > 0).length);
  assert.ok(d.words.includes(formatJs.money(distribution.marks.p50, distribution.currency, "en-GB")));
  assert.ok(d.words.includes(`${formatJs.money(distribution.marks.p5, "GBP", "en-GB")} to ${formatJs.money(distribution.marks.p95, "GBP", "en-GB")}`));
  assert.ok(d.words.includes(formatJs.percent(distribution.pLoss)) && d.words.includes("Chance of ending behind"));
  assert.ok(/£/.test(d.words) && d.words.includes(distribution.note));

  // Cash over time: the chart, the month the money is back, and a table of the same figures.
  const c = draw(CASHFLOW);
  assert.equal(byTag(c.node, "svg").length, 1);
  assert.ok(c.words.includes("month 4") || c.words.includes("Month 4"), c.words);
  assert.ok(c.words.includes("£340") && c.words.includes("£520"));
  assert.ok(c.words.includes("Money coming in") && c.words.includes("£2,400") && c.words.includes("Fees"));
  assert.equal(byTag(c.node, "table").length, 1);
  assert.equal(byTag(c.node, "tr").length, 13, "a heading row and one row a month");
  assert.ok(byTag(c.node, "th").every((th) => th.getAttribute("scope") === "col" || th.getAttribute("scope") === "row"));
  assert.ok(draw({ ...CASHFLOW, paybackMonth: null }).words.includes("Not back to zero within the period shown"), "a path that never pays back says so");

  // Evidence: every figure with where it comes from, quotations as quotations, addresses as text.
  const evidence = first("evidence", (b) => !b.compact);
  const e = draw(evidence);
  for (const input of evidence.inputs) assert.ok(e.words.includes(formatJs.capital(input.label)) || e.words.includes(input.label), `the input "${input.label}" is missing`);
  const source = evidence.inputs.flatMap((i) => i.sources)[0];
  assert.ok(byTag(e.node, "blockquote").some((q) => q.textContent === source.quote));
  assert.ok(e.words.includes(source.title) && e.words.includes("Supports the figure."));
  assert.ok(source.url && byClass(e.node, "address").some((a) => a.textContent === source.url));
  assert.equal(byTag(e.node, "a").length, 0, "an address from a source became a link");
  // A figure the person measured says so, in the server's words when it sent some and in the page's own otherwise.
  const measured = { ...evidence, inputs: [{ ...evidence.inputs[0], basis: "tested", basisLabel: "your own test (9 of 14)" }, { ...evidence.inputs[0], label: "another figure", basis: "tested", basisLabel: undefined }] };
  const m = draw(measured);
  assert.ok(m.words.includes("Your own test (9 of 14)") && m.words.includes("Your own test"));
  // A number the plan picked is called that, in a short view too, and never the person's word.
  const chosen = draw({ ...evidence, compact: true, inputs: [{ ...evidence.inputs[0], label: "people you contact a month", basis: "choice", basisLabel: undefined, sources: [] }] });
  assert.ok(chosen.words.includes("People you contact a month") && chosen.words.includes("The plan's choice, yours to change") && !chosen.words.includes("You told me"));
  // What is at stake before the first exit is the server's phrase, money and hours apart. A report saved before
  // 12 December 2026 has no such phrase and keeps the sentence it had.
  const AT_STAKE = "no money of yours at stake and about 28 hours of your time (5% of a year of your spare hours)";
  const staked = draw({ ...evidence, bar: { tier: 1, met: true, stake: "GBP 0", share: "0%", atStake: AT_STAKE, gaps: [] } });
  assert.ok(staked.words.includes(`With ${AT_STAKE} before the first exit.`) && !staked.words.includes("GBP 0 at stake"));
  const older = draw({ ...evidence, bar: { tier: 1, met: false, stake: "GBP 500", share: "8%", gaps: ["one more source is needed"] } });
  assert.ok(older.words.includes("With GBP 500 at stake (8% of your capital).") && older.words.includes("One more source is needed."));
  // A seller's figure that was kept out of the estimate is shown as the server worded it, on an open input and in a
  // short view too, and never as a link.
  const ASIDE = 'A seller\'s figure of GBP 300 per day was found and set aside: "rent a kit for £300 per day" (Earn with your gear, rentyourgear.example). It is no part of the estimate.';
  const sold = draw({ ...evidence, compact: true, inputs: [{ ...evidence.inputs[0], label: "rental price per day", basis: "open", value: "not known", sources: [], aside: ASIDE }, { ...evidence.inputs[0], label: "a usual share", basis: "reference-class", sources: [], aside: ASIDE }, { ...evidence.inputs[0], label: "left out when short", basis: "reference-class", sources: [] }] });
  assert.equal(sold.words.split(ASIDE).length - 1, 2, "the sentence about the seller's figure is shown under each input it belongs to");
  assert.ok(sold.words.includes("Not known. Nothing was assumed in its place.") && sold.words.includes("A usual share") && !sold.words.includes("Left out when short"));
  assert.equal(byTag(sold.node, "a").length, 0);

  // Sources far from what is usual: the server's sentence is shown as it stands, and the page adds no flag of its own.
  const CONFLICT = "The sources put this at about 85%, and what is usual for this kind of venture is about 22%. They cannot both be right. Going by what kind of sources these are and how many agree, they were given a 41% chance of being the ones that are right, and the range allows for either.";
  const odd = draw({ ...evidence, inputs: [{ ...evidence.inputs[0], conflictsWithPrior: true, conflict: CONFLICT }] });
  assert.equal(odd.words.split(CONFLICT).length - 1, 1);
  assert.ok(!odd.words.includes("far from what is typical"), "the short flag is for a server that sent no sentence");
  const bare = draw({ ...evidence, inputs: [{ ...evidence.inputs[0], conflictsWithPrior: true, conflict: undefined }] });
  assert.ok(bare.words.toLowerCase().includes("the sources are far from what is typical, and the range allows for either"));

  // Sensitivity: each input with its two results in words, and a bar sized through the style object.
  const sensitivity = first("sensitivity");
  const s = draw(sensitivity);
  for (const row of sensitivity.rows) assert.ok(s.words.includes(formatJs.capital(row.label)));
  assert.ok(s.words.includes(`From ${formatJs.money(sensitivity.rows[0].low, "GBP", "en-GB")} when it is low to ${formatJs.money(sensitivity.rows[0].high, "GBP", "en-GB")} when it is high.`));
  const sized = s.doc.records.filter((r) => r.kind === "property" && r.name.startsWith("style.--"));
  assert.equal(sized.length, sensitivity.rows.length * 3, "each row has where its bar starts, how long it is, and where the average sits");
  for (const r of sized) assert.match(r.kind === "property" ? r.value : "", /^\d+(\.\d+)?%$/);

  // Fit, experiment, portfolio, forecasts, profile, activity.
  const fit = draw(first("fit"));
  assert.ok(fit.words.includes("Open to you.") && fit.words.includes("You have"));
  const experiment = first("experiment");
  const x = draw(experiment);
  assert.ok(x.words.includes(experiment.name) && x.words.includes(experiment.why) && x.words.includes("It can be undone."));
  // A test says how to report its result; a first stage has nothing of the kind to say.
  const asked = draw({ ...experiment, kind: "test", afterwards: 'When you have run it, tell me the figure you read off, for example "test result: 38".' });
  assert.ok(asked.words.includes("Afterwards") && asked.words.includes('tell me the figure you read off, for example "test result: 38".'));
  assert.equal(x.words.includes("Afterwards"), experiment.afterwards !== undefined);
  // A test also says what to do without it.
  const without = draw({ ...experiment, kind: "test", otherwise: "If you would rather not run the test, commit nothing yet: the evidence is not enough for what is at stake." });
  assert.ok(without.words.includes("Without the test") && without.words.includes("commit nothing yet: the evidence is not enough for what is at stake."));
  assert.equal(asked.words.includes("Without the test"), false);
  const p = draw(PORTFOLIO);
  assert.ok(p.words.includes("Taken together") && p.words.includes("Worth together") && p.words.includes("GBP 1,900"));
  assert.ok(p.words.includes("Through your spare hours: Rent out your camera and Help sole traders meet Quarterly Digital Returns."));
  assert.ok(p.words.includes("Rent out your RTX 4090, because it is not expected to beat doing nothing."));
  const forecasts = first("forecasts");
  const f = draw(forecasts);
  for (const item of forecasts.items) assert.ok(f.words.includes(item.subject));
  assert.ok(button(f.node, "Open forecasts"));
  const profile = first("profile");
  const pr = draw(profile);
  for (const r of profile.resources) assert.ok(pr.words.toLowerCase().includes(r.label.toLowerCase()));
  assert.ok(pr.words.includes("Inferred, not confirmed.") && pr.words.includes("Confirmed."));
  const activity = first("activity");
  const a = draw(activity);
  for (const step of activity.steps) assert.ok(a.words.includes(step.title));
  assert.ok(a.words.includes(`${activity.research.documents} documents read`));
});

test("a reply's cards are bound by idea, and the closing notes fold away under their titles", async () => {
  const { turns } = await demo();
  const doc = new FakeDocument();
  const nodes: FakeElement[] = blocksJs.renderBlocks(turns[1].blocks, { document: doc, locale: "en-GB", actions: actionsInto([]) });
  for (const node of nodes) doc.body.appendChild(node);
  assertClean(doc, doc.body, "a whole reply");
  assertUsable(doc.body, "a whole reply");
  assert.ok(nodes[0].classList.contains("card-verdict"), "the verdict comes first");
  const dossiers = byClass(doc.body, "dossier");
  assert.ok(dossiers.length >= 2);
  const full = dossiers.find((d) => !d.classList.contains("dossier-compact"))!;
  for (const kind of ["opportunity", "experiment", "distribution", "evidence", "sensitivity", "fit"]) assert.equal(byClass(full, `card-${kind}`).length, 1, `the dossier has no ${kind}`);
  // One idea, one title: the cards inside do not each repeat it.
  const name = titleOf(full);
  assert.equal(all(full).filter((e) => /^h[1-6]$/.test(e.localName) && e.textContent === name).length, 1);
  // Headings step down without skipping a level.
  const levels = all(doc.body).filter((e) => /^h[1-6]$/.test(e.localName)).map((e) => Number(e.localName.slice(1)));
  assert.ok(levels.every((l) => l >= 4 && l <= 6), `heading levels used: ${[...new Set(levels)].join(", ")}`);
  const folds = byTag(doc.body, "details").filter((d) => d.parentNode === doc.body);
  assert.deepEqual(folds.map((d) => byTag(d, "summary")[0].textContent), ["What I expect, to be checked later", "What I took as given about you", "How I got here"]);
  assert.ok(folds.every((d) => !d.open), "the closing notes start folded");
  assert.deepEqual(blocksJs.renderBlocks(null, { document: doc }), []);
  assert.deepEqual(blocksJs.renderBlocks("nonsense", { document: doc }), []);
});

test("a kind of block this page does not know gets a plain fallback, and its content is not shown", () => {
  const secret = "PAYLOAD-7731";
  for (const block of [{ type: "hologram", html: `<b>${secret}</b>`, title: secret }, { type: "__proto__", x: secret }, { type: "constructor" }, { type: "toString" }, { type: 7, x: secret }, { title: secret }, {}, null, undefined, 7, "verdict", [secret], [{ type: "verdict" }]]) {
    const { doc, node, words } = draw(block);
    assert.ok(node.classList.contains("card-unknown"), `${JSON.stringify(block)} was drawn as a known card`);
    assert.equal(titleOf(node), NEWER);
    assert.ok(!words.includes(secret), "the content of an unknown block was shown");
    assert.ok(!everything(node).includes(secret));
    assertClean(doc, node, "the fallback card");
    assert.equal(buttons(node).length, 0);
  }
  // Its kind is named, as text, and cut short.
  const named = draw({ type: "<img src=x onerror=alert(1)>".repeat(20) });
  assert.ok(named.words.includes("<img src=x onerror=alert(1)>"));
  assert.ok(named.words.length < 400);
  assert.equal(byTag(named.node, "img").length, 0);
  // A card whose content cannot be drawn says so and does not take the rest of the reply with it.
  const doc = new FakeDocument();
  const poisoned = { type: "verdict", get headline(): string { throw new Error("boom"); } };
  const nodes: FakeElement[] = blocksJs.renderBlocks([poisoned, QUESTION], { document: doc, locale: "en-GB", actions: actionsInto([]) });
  assert.equal(titleOf(nodes[0]), FAILED);
  assert.equal(titleOf(nodes[1]), QUESTION.text);
});

// ---- Blocks that arrive incomplete or wrong --------------------------------------------------------------------

type Path = (string | number)[];
/** Every place in a value, parents included. Only the first two entries of a list are followed. */
function places(value: unknown, at: Path = [], out: Path[] = []): Path[] {
  if (at.length > 0) out.push(at);
  if (Array.isArray(value)) value.slice(0, 2).forEach((v, i) => places(v, [...at, i], out));
  else if (value !== null && typeof value === "object") for (const key of Object.keys(value)) places((value as Record<string, unknown>)[key], [...at, key], out);
  return out;
}
const DROP = Symbol("drop");
function changed(block: unknown, at: Path, to: unknown): any {
  const copy = structuredClone(block) as any;
  let holder = copy;
  for (const key of at.slice(0, -1)) holder = holder[key];
  const last = at[at.length - 1];
  if (to === DROP) { if (Array.isArray(holder)) holder.splice(last as number, 1); else delete holder[last]; } else holder[last] = to;
  return copy;
}
/** One block of each kind, the fullest example there is. */
async function oneOfEach(): Promise<Block[]> {
  const real = (await demo()).blocks;
  const size = (b: Block) => JSON.stringify(b).length;
  const out: Block[] = [];
  for (const type of BLOCK_TYPES) {
    const candidates = [...real, ...HAND_BUILT].filter((b) => b.type === type).sort((a, b) => size(b) - size(a));
    out.push(candidates[0]);
  }
  out.push(APPROVALS[2], APPROVALS[5]);
  return out;
}

test("a block with any one field missing is still drawn as its own card", async () => {
  let drawn = 0;
  for (const block of await oneOfEach()) {
    for (const at of places(block)) {
      if (at.length === 1 && at[0] === "type") continue;
      const { doc, node, words } = draw(changed(block, at, DROP));
      const what = `${block.type} without ${at.join(".")}`;
      assert.ok(node.classList.contains(`card-${block.type}`) && !words.includes(FAILED), `${what}: not drawn`);
      assertClean(doc, node, what);
      drawn += 1;
    }
    // With nothing but its kind, a card still says what it is and shows no controls that could not work.
    const bare = draw({ type: block.type });
    assert.ok(bare.node.classList.contains(`card-${block.type}`) && !bare.words.includes(FAILED), `${block.type} with nothing in it`);
    assertClean(bare.doc, bare.node, `${block.type} with nothing in it`);
    assert.notEqual(titleOf(bare.node), "");
    assert.equal(button(bare.node, "Approve"), null);
    assert.equal(button(bare.node, "Answer"), null);
  }
  assert.ok(drawn > 300, `only ${drawn} variants were drawn`);
});

test("a block with a field of the wrong kind never puts nonsense on the page", async () => {
  const wrong: unknown[] = [null, NaN, Infinity, -1, 0, 1e21, "", "x", true, [], {}, [null], [[]], { toString: 7 }, ["a", 1, null, {}]];
  let drawn = 0;
  for (const block of await oneOfEach()) {
    for (const at of places(block)) {
      if (at.length === 1 && at[0] === "type") continue;
      for (const value of wrong) {
        const { doc, node, words } = draw(changed(block, at, value));
        const what = `${block.type} with ${at.join(".")} = ${JSON.stringify(value) ?? String(value)}`;
        assert.ok(node.classList.contains(`card-${block.type}`) && !words.includes(FAILED), `${what}: not drawn`);
        assertClean(doc, node, what);
        assert.ok(!/Infinity|∞|Invalid Date/.test(words), `${what}: an unreadable figure is on show`);
        drawn += 1;
      }
    }
  }
  assert.ok(drawn > 4000, `only ${drawn} variants were drawn`);
});

// ---- Hostile text ----------------------------------------------------------------------------------------------

const RLO = String.fromCodePoint(0x202e), LRO = String.fromCodePoint(0x202d), PDF = String.fromCodePoint(0x202c), RLI = String.fromCodePoint(0x2067), ZWSP = String.fromCodePoint(0x200b);
const HOSTILE: string[] = [
  "<img src=x onerror=alert(1)>",
  "</script><script>alert(document.domain)</script>",
  "javascript:alert(1)",
  "\"><svg onload=alert(1)><a href=\"javascript:alert(2)\">x</a>",
  "' onmouseover='alert(1)' style='position:fixed' x='",
  `invoice${RLO}fdp.exe${PDF} and ${LRO}more${RLI}${ZWSP}`,
  "{{constructor.constructor('alert(1)')()}} ${alert(1)} <!-- --> &lt;b&gt; &#x3C;i&#x3E;",
  `${"long ".repeat(5000)}<img src=x onerror=alert(1)>`,
];
const HIDDEN = new RegExp(`[${RLO}${LRO}${PDF}${RLI}${ZWSP}\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]`);
const MARKUP = /<|>|javascript:|onerror|onload|onmouseover|alert\(|position:fixed/i;

const TAGS = new Set([
  "DIV", "P", "SPAN", "STRONG", "EM", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "DL", "DT", "DD", "DETAILS", "SUMMARY", "BUTTON", "INPUT", "TEXTAREA", "LABEL",
  "FIGURE", "FIGCAPTION", "BLOCKQUOTE", "TABLE", "CAPTION", "THEAD", "TBODY", "TR", "TH", "TD", "HEADER", "MAIN", "ASIDE", "ARTICLE", "SECTION", "TIME",
  "svg", "rect", "line", "polygon", "polyline", "path", "circle", "g",
]);
const ATTRIBUTES = new Set([
  "class", "id", "role", "type", "for", "tabindex", "hidden", "open", "readonly", "inert", "rows", "maxlength", "placeholder", "inputmode", "autocomplete", "spellcheck", "scope", "colspan",
  "aria-hidden", "aria-labelledby", "aria-describedby", "aria-label", "aria-live", "aria-expanded", "aria-controls", "aria-disabled", "aria-invalid", "aria-current",
  "viewBox", "preserveAspectRatio", "focusable", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "points", "d", "cx", "cy", "r", "rx", "ry", "vector-effect", "stroke-dasharray",
]);

/** Where text went, read from the record the stand-in page keeps: only into text nodes, never into the page's structure. */
function assertOnlyText(doc: FakeDocument, what: string, allowDownload = false): void {
  assert.deepEqual(doc.violations, [], `${what}: the page tried something forbidden`);
  for (const r of doc.records) {
    if (r.kind === "element") {
      if (allowDownload && r.tag === "A") continue;
      assert.ok(TAGS.has(r.tag), `${what}: a <${r.tag}> was made`);
    } else if (r.kind === "attribute") {
      if (allowDownload && r.tag === "A") {
        assert.ok(["href", "download", "hidden"].includes(r.name), `${what}: the download link has ${r.name}`);
        if (r.name === "href") assert.match(r.value, /^blob:/, `${what}: the download link points somewhere else`);
        continue;
      }
      assert.ok(ATTRIBUTES.has(r.name), `${what}: the attribute ${r.name} was set on <${r.tag}>`);
      assert.ok(!MARKUP.test(r.value) && !HIDDEN.test(r.value), `${what}: text from outside went into ${r.name}="${r.value.slice(0, 80)}"`);
      // The outline of a drawing is a list of numbers the page worked out, and can be long; nothing else is.
      if (r.name === "points" || r.name === "d") assert.match(r.value, /^[-0-9., MmLlHhVvCcSsQqTtAaZz]{0,6000}$/, `${what}: ${r.name} holds something other than numbers`);
      else assert.ok(r.value.length <= 200, `${what}: ${r.name} holds ${r.value.length} characters`);
    } else if (r.kind === "property") {
      if (r.name === "value") continue;
      assert.match(r.name, /^style\.--(from|size)$/, `${what}: the style property ${r.name} was set`);
      assert.match(r.value, /^\d+(\.\d+)?%$/, `${what}: ${r.name} was set to "${r.value.slice(0, 40)}"`);
    } else if (r.kind === "text") {
      assert.ok(!HIDDEN.test(r.value), `${what}: a hidden or line-turning character reached the page`);
      assert.ok(r.value.length <= 20100, `${what}: a text of ${r.value.length} characters reached the page`);
    }
  }
}

/** Put one hostile string in every place a string can be, or where a list of strings or a figure can be. */
function soaked(value: unknown, hostile: string, top = true): any {
  if (typeof value === "string") return hostile;
  if (Array.isArray(value)) return value.map((v) => soaked(v, hostile, false));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) out[key] = top && key === "type" ? v : soaked(v, hostile, false);
    return out;
  }
  return value;
}

test("hostile text in every field of every kind of block stays text", async () => {
  for (const block of await oneOfEach()) {
    for (const hostile of HOSTILE) {
      // Once with the fixed words (verdict, status, unit, currency) left as they are, so the card is drawn in
      // full, and once with those replaced too.
      const kept = new Set(["verdict", "status", "effect", "basis", "stance", "severity", "kind", "currency", "category"]);
      const careful = (function keep(value: unknown, top: boolean): any {
        if (typeof value === "string") return hostile;
        if (Array.isArray(value)) return value.map((v) => keep(v, false));
        if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, (top && k === "type") || (kept.has(k) && typeof v === "string") ? v : keep(v, false)]));
        return value;
      })(block, true);
      for (const [name, version] of [["text fields", careful], ["every field", soaked(block, hostile)]] as const) {
        const what = `${block.type} with "${hostile.slice(0, 24)}" in ${name}`;
        const { doc, node, words } = draw(version);
        assert.ok(node.classList.contains(`card-${block.type}`) && !words.includes(FAILED), `${what}: not drawn`);
        assertOnlyText(doc, what);
        assertClean(doc, node, what);
        for (const tag of ["img", "script", "a", "iframe", "object", "embed", "link", "style", "form", "base", "meta"]) assert.equal(byTag(node, tag).length, 0, `${what}: a <${tag}> is in the card`);
        if (name === "text fields" && hostile.length < 200 && !HIDDEN.test(hostile)) {
          // It is there to be read, exactly as it was written.
          assert.ok(doc.records.some((r) => r.kind === "text" && r.value.includes(hostile)), `${what}: the text was lost`);
        }
      }
    }
  }
  // Text that turns the line round is shown with those characters taken out and says so. What is then on the
  // screen is not exactly what would be sent, so it can be declined here and not approved.
  const sneaky = draw({ ...approvalIn("waiting"), summary: `Send the file invoice${RLO}fdp.exe to the supplier.` });
  assert.ok(sneaky.words.includes("invoicefdp.exe") && sneaky.words.includes("1 hidden character was taken out of this text before it was shown."));
  assert.equal(button(sneaky.node, "Approve"), null);
  assert.ok(button(sneaky.node, "Decline") && sneaky.words.includes("what is shown is not exactly what would be sent"));
  // The same request as the host writes it, with the character spelled out, can be approved: nothing is hidden.
  const spelled = draw({ ...approvalIn("waiting"), summary: "Send the file\n\nname: invoice\\u{202e}fdp.exe" });
  assert.ok(button(spelled.node, "Approve") && spelled.words.includes("\\u{202e}"));
  // A summary too long to show whole cannot be approved, only declined.
  const long = draw({ ...approvalIn("waiting"), summary: "word ".repeat(8000) });
  assert.equal(button(long.node, "Approve"), null);
  assert.ok(button(long.node, "Decline") && long.words.includes("too long to show in full"));
  const blank = draw({ ...approvalIn("waiting"), summary: `${ZWSP} ` });
  assert.equal(button(blank.node, "Approve"), null);
  assert.ok(blank.words.includes("does not say what would be sent"));
});

// ---- Buttons ---------------------------------------------------------------------------------------------------

const type = (input: FakeElement, value: string): void => { input.value = value; };
const press = (node: FakeElement, key: string, more: { shiftKey?: boolean; isComposing?: boolean } = {}): FakeEvent => {
  const event = new FakeEvent("keydown", { key, ...more });
  node.dispatchEvent(event);
  return event;
};

test("answering a question sends its id and the number, and only an open question can be answered", () => {
  const q = draw(QUESTION);
  assert.equal(titleOf(q.node), QUESTION.text);
  assert.ok(q.words.includes(QUESTION.why) && q.words.includes("GBP per day") && q.words.includes("Knowing is worth about GBP 120."));
  const input = byTag(q.node, "input")[0];
  assert.equal(input.getAttribute("type"), "text");
  assert.equal(input.getAttribute("inputmode"), "decimal");
  assert.deepEqual(buttons(q.node).map((b) => b.textContent), ["Answer", "Skip"]);

  // Nothing typed, or something that is not a figure: nothing is sent and the reason is said by the field.
  button(q.node, "Answer")!.click();
  type(input, "about four");
  button(q.node, "Answer")!.click();
  assert.deepEqual(q.calls, []);
  const error = byClass(q.node, "field-error")[0];
  assert.ok(!error.hidden && error.getAttribute("role") === "alert" && /Enter a number/.test(error.textContent));
  assert.equal(input.getAttribute("aria-invalid"), "true");

  type(input, "4.50");
  button(q.node, "Answer")!.click();
  assert.deepEqual(q.calls, [["answer", "q-cost", 4.5]]);
  assert.ok(error.hidden && !input.hasAttribute("aria-invalid"));

  // Enter in the field answers; Shift and Enter, or Enter while a character is being composed, does not.
  type(input, "6");
  assert.equal(press(input, "Enter", { shiftKey: true }).defaultPrevented, false);
  assert.equal(press(input, "Enter", { isComposing: true }).defaultPrevented, false);
  assert.equal(q.calls.length, 1);
  assert.equal(press(input, "Enter").defaultPrevented, true);
  assert.deepEqual(q.calls[1], ["answer", "q-cost", 6]);
  button(q.node, "Skip")!.click();
  assert.deepEqual(q.calls[2], ["skip"]);

  // A share is typed as a percentage and sent as the fraction the server holds.
  const share = draw({ ...QUESTION, id: "q-share", unit: "share" });
  assert.ok(share.words.includes("A percentage from 0 to 100."));
  type(byTag(share.node, "input")[0], "27");
  button(share.node, "Answer")!.click();
  assert.deepEqual(share.calls, [["answer", "q-share", 0.27]]);

  // Skipping sets every open question aside, and the button says so when there is more than one.
  const several = draw(QUESTION, { openQuestions: 3 });
  assert.ok(button(several.node, "Skip all 3 open questions") && several.words.includes("Skipping sets every open question aside"));

  // Answered, skipped, asked again further down, closed, or on a page that cannot answer: no field and no buttons.
  const states: [unknown, string][] = [[{ status: "answered", value: 4.5 }, "Answered: £4.50 per day."], [{ status: "skipped" }, "Skipped."], [{ status: "later" }, "Still open."], [{ status: "closed" }, "No longer open."]];
  for (const [state, words] of states) {
    const closed = draw(QUESTION, { question: () => state });
    assert.ok(closed.words.includes(words), `${words} is missing in: ${closed.words}`);
    assert.equal(byTag(closed.node, "input").length, 0);
    assert.equal(buttons(closed.node).length, 0);
  }
  const reader = draw(QUESTION, { actions: {} });
  assert.equal(buttons(reader.node).length + byTag(reader.node, "input").length, 0);
  assert.equal(buttons(draw({ ...QUESTION, id: undefined }).node).length, 0, "a question with no id cannot be answered");
});

test("approving sends the block's own hash, and the buttons are there only while the request is waiting", () => {
  const waiting = draw(APPROVALS[0]);
  assert.equal(titleOf(waiting.node), "This needs your yes");
  assert.ok(waiting.words.includes(APPROVALS[0].summary) && waiting.words.includes(APPROVALS[0].action));
  assert.ok(waiting.words.includes("Waiting for your yes.") && waiting.words.includes("It changes files on this machine only."));
  assert.ok(waiting.words.includes("Nothing happens unless you approve."));
  assert.deepEqual(buttons(waiting.node).map((b) => b.textContent), ["Approve", "Decline"]);
  assert.equal(byClass(waiting.node, "payload")[0].textContent, APPROVALS[0].summary);
  button(waiting.node, "Approve")!.click();
  button(waiting.node, "Decline")!.click();
  assert.deepEqual(waiting.calls, [["decide", "ap-waiting", HASH, "approve"], ["decide", "ap-waiting", HASH, "decline"]]);
  assert.ok(draw(APPROVALS[7]).words.includes("It sends something outside this machine."));
  assert.ok(draw(APPROVALS[8]).words.includes("It spends or moves money."));
  assert.ok(draw({ ...APPROVALS[0], effect: "mystery" }).words.includes("Treat it as leaving this machine."));

  // The hash that is sent is the one on the card that was read, whatever else the page knows.
  const other = draw({ ...APPROVALS[0], payloadHash: "ab".repeat(32) });
  button(other.node, "Approve")!.click();
  assert.deepEqual(other.calls, [["decide", "ap-waiting", "ab".repeat(32), "approve"]]);

  const settled: [ApprovalBlock, string][] = [[APPROVALS[1], "Approved."], [APPROVALS[2], "Done, as you approved."], [APPROVALS[3], "Approved, but it did not go through."], [APPROVALS[4], "Done, as you approved."], [APPROVALS[5], "Declined. Nothing was done."], [APPROVALS[6], "Lapsed. Nothing was done."]];
  for (const [block, words] of settled) {
    const card = draw(block);
    assert.equal(titleOf(card.node), "A request for your yes");
    assert.ok(card.words.includes(words) && card.words.includes(block.summary), `${block.status}: ${card.words}`);
    assert.equal(buttons(card.node).length, 0, `a ${block.status} request has buttons`);
  }
  // What came back is outside text: it is shown as a quotation.
  const done = draw(APPROVALS[2]);
  assert.equal(byTag(done.node, "blockquote")[0].textContent, "Saved 412 bytes.");
  assert.ok(done.words.includes("This is outside text, quoted as it was."));

  // A waiting request loses its buttons when the page knows better, cannot act, or lacks what a yes must name.
  for (const more of [{ approval: () => "gone" }, { approval: () => "later" }, { actions: {} }]) assert.equal(buttons(draw(APPROVALS[0], more).node).length, 0);
  for (const broken of [{ ...APPROVALS[0], payloadHash: "" }, { ...APPROVALS[0], payloadHash: undefined }, { ...APPROVALS[0], id: "" }, { ...APPROVALS[0], status: "unheard-of" }]) assert.equal(buttons(draw(broken).node).length, 0);
  assert.ok(draw({ ...APPROVALS[0], status: "unheard-of" }).words.includes("Its state is not known."));
  assert.ok(draw(APPROVALS[0], { approval: () => "gone" }).words.includes("No longer waiting."));
});

test("an inferred entry can be confirmed or removed, and removing asks first", async () => {
  const { turns } = await demo();
  const session = openSession(null);
  let resources: any[];
  try {
    await session.say(DEMO_SCRIPT[0]);
    // As the server lists them in /api/state.
    resources = session.store.profile.resources.map((r) => ({ tag: r.tag, kind: r.kind, label: r.label, status: r.status, quote: r.source.quote ?? null, reason: r.source.reason ?? null }));
  } finally { session.close(); }
  const profile = turns[0].blocks.find((b: Block) => b.type === "profile");
  const inferred = resources.find((r) => r.status === "inferred");
  assert.ok(inferred && typeof inferred.tag === "string", "the demonstration infers nothing");

  // In a card: the buttons come from what is held now, matched on kind and label.
  const card = draw(profile, { resources: () => resources });
  const row = byClass(card.node, "fact").find((li) => li.textContent.toLowerCase().includes(inferred.label.toLowerCase()))!;
  assert.deepEqual(buttons(row).map((b) => b.textContent.replace(/:.*$/, "")), ["Confirm", "Remove"]);
  buttons(row)[0].click();
  assert.deepEqual(card.calls, [["confirm", inferred.tag]]);
  buttons(row)[1].click();
  assert.equal(card.calls.length, 1, "Remove acted at once");
  assert.ok(text(row).includes(`Remove "${inferred.label}" from what I know about you?`));
  assert.equal(card.doc.activeElement?.textContent, "Keep it", "the safe choice has the focus");
  button(row, "Keep it")!.click();
  assert.equal(card.calls.length, 1);
  buttons(row).find((b) => b.textContent === "Remove")!.click();
  button(row, "Yes, remove it")!.click();
  assert.deepEqual(card.calls[1], ["remove", inferred.tag]);
  const confirmedRows = byClass(card.node, "fact").filter((li) => li !== row && byClass(li, "fact-standing").some((p) => p.textContent.startsWith("Confirmed")));
  assert.ok(confirmedRows.length > 3 && confirmedRows.every((li) => buttons(li).length === 0), "a confirmed entry has buttons in a card");

  // Without the page's own record there is nothing to act on, and an entry since removed says so.
  assert.deepEqual(buttons(draw(profile).node).map((b) => b.textContent), ["Open what I know about you"]);
  const gone = draw(profile, { resources: [] });
  assert.ok(gone.words.includes("It is no longer held in this form."));
  assert.deepEqual(buttons(gone.node).map((b) => b.textContent), ["Open what I know about you"]);
  const since = draw(profile, { resources: resources.map((r) => ({ ...r, status: "confirmed" })) });
  assert.ok(since.words.includes("You have since confirmed it."));

  // In the side panel every entry can be removed, and the figures used are listed.
  const doc = new FakeDocument();
  const calls: Calls = [];
  const panel: FakeElement = panelJs.profilePanel({ resources, profile }, { document: doc, locale: "en-GB", actions: actionsInto(calls) });
  doc.body.appendChild(panel);
  assertClean(doc, panel, "the profile panel");
  assertUsable(panel, "the profile panel");
  assert.equal(buttons(panel).filter((b) => b.textContent === "Remove").length, resources.length);
  assert.equal(buttons(panel).filter((b) => b.textContent.startsWith("Confirm")).length, resources.filter((r) => r.status === "inferred").length);
  assert.ok(text(panel).includes("The figures used for you") && text(panel).includes("Money you could put to work"));
  const empty: FakeElement = panelJs.profilePanel({}, { document: doc, locale: "en-GB", actions: actionsInto(calls) });
  assert.ok(text(empty).includes("Nothing is held about you yet."));
});

test("forecasts show what was expected and take an outcome that fits their kind, after asking", async () => {
  const { forecasts, score } = await demo();
  assert.ok(forecasts.some((f) => f.kind === "binary") && forecasts.some((f) => f.kind === "interval"), "the demonstration lacks one kind of forecast");
  const doc = new FakeDocument();
  const calls: Calls = [];
  const ctx = { document: doc, locale: "en-GB", actions: actionsInto(calls) };
  const panel: FakeElement = panelJs.forecastsPanel({ forecasts, score }, ctx);
  doc.body.appendChild(panel);
  assertClean(doc, panel, "the forecasts panel");
  assertUsable(panel, "the forecasts panel");
  const words = text(panel);
  assert.ok(words.includes("Waiting for an outcome") && words.includes("No forecast has an outcome yet, so there is nothing to score."));
  const items = byClass(panel, "forecast");
  assert.equal(items.length, forecasts.length);

  const binary = forecasts.find((f) => f.kind === "binary");
  const yesNo = items[forecasts.indexOf(binary)];
  assert.ok(text(yesNo).includes(`${formatJs.percent(binary.p)} likely`) && text(yesNo).includes("How did it turn out?"));
  assert.deepEqual(buttons(yesNo).map((b) => b.textContent), ["It happened", "It did not happen"]);
  button(yesNo, "It happened")!.click();
  assert.deepEqual(calls, [], "an outcome was recorded without asking");
  assert.ok(text(yesNo).includes("An outcome cannot be changed once it is recorded."));
  button(yesNo, "Not yet")!.click();
  button(yesNo, "It did not happen")!.click();
  button(yesNo, "Yes, record it")!.click();
  assert.deepEqual(calls, [["resolve", binary.id, false]]);

  const interval = forecasts.find((f) => f.kind === "interval");
  const range = items[forecasts.indexOf(interval)];
  assert.ok(text(range).includes(" to ") && text(range).includes(`expected to hold ${formatJs.percent(interval.level)} of the time`), text(range));
  const input = byTag(range, "input")[0];
  type(input, "nonsense");
  button(range, "Record outcome")!.click();
  assert.equal(calls.length, 1);
  type(input, formatJs.isShareUnit(interval.unit) ? "30" : "120");
  button(range, "Record outcome")!.click();
  assert.equal(calls.length, 1, "an outcome was recorded without asking");
  button(range, "Yes, record it")!.click();
  assert.deepEqual(calls[1], ["resolve", interval.id, formatJs.isShareUnit(interval.unit) ? 0.3 : 120]);

  // With outcomes: what happened, when, and what the scores mean, one line each.
  const resolved = forecasts.map((f) => (f === binary ? { ...f, resolution: { id: f.id, outcome: true, at: START, note: "The first booking came in week two." } } : f === interval ? { ...f, resolution: { id: f.id, outcome: f.lo, at: START } } : f));
  const scored: FakeElement = panelJs.forecastsPanel({ forecasts: resolved, score: { binary: { n: 1, brier: 0.0841, baseline: 0, logLoss: 0.34, calibration: [] }, interval: { n: 1, coverage: 1, nominal: 0.8 } } }, ctx);
  doc.body.appendChild(scored);
  assertClean(doc, scored, "the forecasts panel with outcomes");
  const after = text(scored);
  assert.ok(after.includes("With an outcome") && after.includes("Outcome: it happened.") && after.includes("The first booking came in week two."));
  assert.ok(after.includes("Brier score 0.084 over 1 yes-or-no forecast.") && after.includes("0 is perfect, and always saying 50% scores 0.25."));
  assert.ok(after.includes("Always giving the rate at which things did happen would have scored 0"));
  assert.ok(after.includes("Inside the range 100% of the time over 1 range forecast.") && after.includes("The ranges were meant to hold 80% of the time."));
  assert.equal(byClass(scored, "forecast").filter((li) => buttons(li).length > 0).length, forecasts.length - 2, "a forecast with an outcome can be given another");
  assert.ok(text(panelJs.forecastsPanel({}, ctx)).includes("No forecasts yet."));
  assert.equal(buttons(panelJs.forecastsPanel({ forecasts, score }, { document: doc, locale: "en-GB", actions: {} })).length, 0);
});

test("the history check is put in plain words", () => {
  assert.deepEqual(panelJs.checkWords({ kept: true, ok: true, events: 41 }), { ok: true, text: "The history is intact: 41 entries, each one following from the one before." });
  assert.deepEqual(panelJs.checkWords({ kept: false, ok: true, events: 0 }), { ok: true, text: "No history is kept in this workspace, so there is nothing to check." });
  const broken = panelJs.checkWords({ kept: true, ok: false, reason: "Entry 12 does not follow from entry 11." });
  assert.equal(broken.ok, false);
  assert.equal(broken.reason, "Entry 12 does not follow from entry 11.");
  assert.equal(panelJs.checkWords(null).ok, false);
  assert.equal(panelJs.checkWords("<b>").ok, false);
});

// ---- The colours -----------------------------------------------------------------------------------------------

test("every pair of text and background in the style sheet has a contrast of at least 4.5 to 1, in both themes", () => {
  const css = read("style.css");
  const tokens = (source: string): Map<string, string> => new Map([...source.matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)].map((m) => [m[1], m[2]]));
  const darkAt = css.search(/@media\s*\(prefers-color-scheme:\s*dark\)/);
  assert.ok(darkAt > 0, "the style sheet has no dark theme");
  const darkEnd = css.indexOf("\n}", darkAt);
  const light = tokens(css.slice(0, darkAt));
  const dark = new Map([...light, ...tokens(css.slice(darkAt, darkEnd))]);
  const luminance = (hex: string): number => {
    const channel = (i: number) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const ratio = (a: string, b: string): number => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const textPairs: [string, string][] = [
    ["ink", "paper"], ["ink", "sheet"], ["ink", "well"], ["quiet", "paper"], ["quiet", "sheet"], ["quiet", "well"],
    ["accent", "sheet"], ["accent", "paper"], ["accent", "well"], ["on-accent", "accent"], ["red", "sheet"], ["red", "paper"], ["red", "well"],
    ["note-ink", "note-bg"], ["ink", "note-bg"],
  ];
  const edgePairs: [string, string][] = [["edge", "sheet"], ["edge", "paper"], ["edge", "well"], ["note-edge", "note-bg"], ["accent", "sheet"]];
  for (const [name, theme] of [["light", light], ["dark", dark]] as const) {
    for (const [fg, bg] of textPairs) {
      assert.ok(theme.has(fg) && theme.has(bg), `the ${name} theme lacks ${fg} or ${bg}`);
      const r = ratio(theme.get(fg)!, theme.get(bg)!);
      assert.ok(r >= 4.5, `${name}: ${fg} on ${bg} is ${r.toFixed(2)} to 1`);
    }
    // The edge of a field or a button, and the outline that shows focus, need 3 to 1 against what is behind them.
    for (const [fg, bg] of edgePairs) {
      const r = ratio(theme.get(fg)!, theme.get(bg)!);
      assert.ok(r >= 3, `${name}: ${fg} against ${bg} is ${r.toFixed(2)} to 1`);
    }
  }
  assert.notDeepEqual([...light], [...dark]);
  // Every colour in a rule is one of the named ones, so no pair escapes the check above.
  const outsideRoot = css.replace(/:root\s*\{[\s\S]*?\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.deepEqual(outsideRoot.match(/#[0-9A-Fa-f]{3,8}\b|\brgba?\(|\bhsla?\(/g) ?? [], [], "a colour is written outside the named ones");
  // What the brief asks of the sheet itself, as far as a test can read it.
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /\[hidden\]\s*\{[^}]*display:\s*none/);
  assert.ok(!/gradient\(|backdrop-filter|filter\s*:\s*blur/.test(outsideRoot), "the sheet uses a gradient or glass");
  assert.ok(css.includes(`@media ${appJs.NARROW}`), "the drawer's width in the script and in the sheet differ");
});

test("the style sheet is well formed, and every class it styles is one the page uses", () => {
  // No browser reads the sheet in these tests, so the mistakes a browser would pass over in silence are looked for
  // here: a brace left open, a declaration that is not one, a named value that was never defined, a rule for a
  // class no script puts on anything.
  const css = read("style.css").replace(/\/\*[\s\S]*?\*\//g, "");
  let depth = 0;
  for (const ch of css) {
    if (ch === "{") depth += 1;
    if (ch === "}") depth -= 1;
    assert.ok(depth >= 0 && depth <= 2, "a brace is out of place");
  }
  assert.equal(depth, 0, "a brace is left open");
  for (const block of css.matchAll(/\{([^{}]*)\}/g)) {
    assert.match(block[1].trim(), /;$/, `a rule does not end its last declaration: ${block[1].trim().slice(-60)}`);
    for (const declaration of block[1].split(";").map((d) => d.trim()).filter((d) => d !== "")) {
      assert.match(declaration, /^(--)?[a-z-]+\s*:\s*[^:;{}\s][^;{}]*$/i, `not a declaration: ${declaration.slice(0, 80)}`);
    }
  }
  const scripts = FILES.filter((f) => f.endsWith(".js") || f.endsWith(".html")).map(read).join("\n");
  const defined = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const fromScript = new Set([...scripts.matchAll(/setProperty\(\s*"(--[a-z0-9-]+)"/g)].map((m) => m[1]));
  for (const m of css.matchAll(/var\(\s*(--[a-z0-9-]+)/g)) assert.ok(defined.has(m[1]) || fromScript.has(m[1]), `${m[1]} is used and never given a value`);
  const used = new Set([...css.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((m) => m[1]));
  assert.ok(fromScript.size > 0);
  for (const name of fromScript) assert.ok(used.has(name), `a script sets ${name}, which the sheet does not use`);

  const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]).join("\n");
  const styled = new Set([...selectors.matchAll(/\.(-?[A-Za-z_][A-Za-z0-9_-]*)/g)].map((m) => m[1]));
  assert.ok(styled.size > 100);
  const kinds = new Set<string>([...BLOCK_TYPES, "unknown"]);
  for (const name of styled) {
    const literal = new RegExp(`(^|[^A-Za-z0-9_-])${name}([^A-Za-z0-9_-]|$)`).test(scripts);
    const made = (name.startsWith("card-") && kinds.has(name.slice(5))) || (name.startsWith("button-") && scripts.includes(`"${name.slice(7)}"`));
    assert.ok(literal || made, `the sheet styles .${name}, which nothing on the page has`);
  }
  // The states the scripts switch on and off are ones the sheet knows.
  for (const m of scripts.matchAll(/classList\.(?:add|remove|toggle)\(\s*"([a-z-]+)"/g)) assert.ok(styled.has(m[1]), `a script switches .${m[1]}, which the sheet does not style`);
});

// ---- The whole page --------------------------------------------------------------------------------------------

/** The body of index.html as a browser would have built it before the script runs: the mount and its loading note. */
function pageBody(doc: FakeDocument): FakeElement {
  const html = read("index.html");
  assert.match(html, /<div id="app">\s*<main class="locked">\s*<h1 class="product">Morph Hunter<\/h1>\s*<p>Loading the workspace\.<\/p>\s*<\/main>\s*<\/div>/, "index.html changed: bring this stand-in up to date");
  const mount = doc.createElement("div");
  mount.setAttribute("id", "app");
  const main = doc.createElement("main");
  main.setAttribute("class", "locked");
  const h1 = doc.createElement("h1");
  h1.setAttribute("class", "product");
  h1.textContent = "Morph Hunter";
  const p = doc.createElement("p");
  p.textContent = "Loading the workspace.";
  main.appendChild(h1);
  main.appendChild(p);
  mount.appendChild(main);
  doc.body.appendChild(mount);
  return mount;
}

type Timer = { id: number; fn: () => void; ms: number };
function browser(o: { hash?: string; stored?: string; fetch: (url: string, init?: any) => Promise<Response>; base?: string; narrow?: boolean }) {
  const doc = new FakeDocument();
  pageBody(doc);
  const address = tab(o.hash ?? "", o.stored);
  const timers: Timer[] = [];
  let serial = 0, clock = 1000;
  const saved: Blob[] = [], revoked: string[] = [];
  const media = { matches: o.narrow === true, addEventListener: () => {} };
  const env = {
    document: doc, location: address.location, history: address.history, storage: address.storage,
    fetch: o.fetch, base: o.base ?? "", languages: ["en-GB"],
    matchMedia: () => media,
    setTimeout: (fn: () => void, ms: number) => { serial += 1; timers.push({ id: serial, fn, ms }); return serial; },
    clearTimeout: (id: number) => { const at = timers.findIndex((t) => t.id === id); if (at >= 0) timers.splice(at, 1); },
    now: () => { clock += 600; return clock; },
    urls: { createObjectURL: (blob: Blob) => { saved.push(blob); return `blob:tab/${saved.length}`; }, revokeObjectURL: (a: string) => { revoked.push(a); } },
  };
  const app = appJs.createApp(env);
  /** Run the timers that are due for a given wait, as the browser would in time. */
  const fire = (ms: number): number => { const due = timers.filter((t) => t.ms === ms); for (const t of due) { timers.splice(timers.indexOf(t), 1); t.fn(); } return due.length; };
  const part = (cls: string): FakeElement => { const found = byClass(doc.body, cls)[0]; assert.ok(found, `the page has no .${cls}\n${outline(doc.body).slice(0, 1500)}`); return found; };
  return {
    doc, env, app, address, timers, saved, revoked, media, fire, part,
    get input(): FakeElement { return byTag(doc.body, "textarea")[0]; },
    get messages(): FakeElement[] { return byClass(doc.body, "message"); },
    words: (): string => text(doc.body),
    send: async (message: string): Promise<void> => { const box = byTag(doc.body, "textarea")[0]; type(box, message); press(box, "Enter"); await app.idle(); },
  };
}

const emptyScore = { binary: { n: 0, brier: null, baseline: null, logLoss: null, calibration: [] }, interval: { n: 0, coverage: null, nominal: null } };
const stateOf = (over: Record<string, unknown> = {}) => ({
  workspace: "default", demo: false, caution: "", sources: ["demo"], provider: null, kept: false, busy: false, messages: [], questions: [],
  profile: { type: "profile", resources: [], inputs: [] }, resources: [], forecasts: [], score: emptyScore, approvals: [], ...over,
});
const turnOf = (over: Record<string, unknown> = {}) => ({ kind: "chat", text: "Here is what I found.", blocks: [], took: [], learned: [], questions: [], ...over });

test("without a token the page says how to get one, asks the server nothing and shows no workspace", async () => {
  for (const hash of ["", "#token=short", `#token=${"z".repeat(64)}`]) {
    const net = fakeFetch(() => jsonAnswer(stateOf()));
    const page = browser({ hash, fetch: net.fetch });
    await page.app.start();
    assert.equal(net.calls.length, 0, "a request was made without a token");
    assert.ok(page.words().includes("This tab is not connected to a workspace") && page.words().includes("Open the address that Morph Hunter printed in the terminal"));
    assert.equal(byTag(page.doc.body, "textarea").length, 0);
    assert.equal(page.address.location.hash, "", "what was given as a token stayed in the address");
    assertOnlyText(page.doc, "the locked page");
    assertUsable(page.doc.body, "the locked page");
  }
});

test("a token the server refuses is forgotten, and a server that cannot be reached can be tried again", async () => {
  const refused = browser({ hash: `#token=${TOKEN}`, fetch: fakeFetch(() => jsonAnswer({ error: "This request needs the token that was printed when the workspace was opened." }, 401)).fetch });
  await refused.app.start();
  assert.ok(refused.words().includes("The server did not accept this tab's token") && refused.words().includes("Each start makes a new token."));
  assert.equal(refused.address.kept.size, 0, "a refused token was kept");
  assert.ok(!everything(refused.doc.documentElement).includes(TOKEN));

  let up = false;
  const net = fakeFetch(() => { if (!up) throw new TypeError("fetch failed"); return jsonAnswer(stateOf()); });
  const page = browser({ hash: `#token=${TOKEN}`, fetch: net.fetch });
  await page.app.start();
  assert.ok(page.words().includes("The workspace could not be loaded") && page.words().includes("Check that it is still running in the terminal"));
  up = true;
  button(page.doc.body, "Try again")!.click();
  await page.app.idle();
  assert.ok(page.words().includes("Say what you have to work with"));
  assert.equal(byTag(page.doc.body, "textarea").length, 1);
});

test("the status line says in plain words what model is used, whether history is kept and what the sources are", async () => {
  const shows = async (over: Record<string, unknown>): Promise<ReturnType<typeof browser>> => {
    const page = browser({ hash: `#token=${TOKEN}`, fetch: fakeFetch(() => jsonAnswer(stateOf(over))).fetch });
    await page.app.start();
    return page;
  };
  const none = await shows({});
  const status = text(none.part("status"));
  assert.ok(status.includes("Model No language model: fixed rules only"), status);
  assert.ok(status.includes("History Not kept: the conversation is gone when the server stops"));
  assert.ok(status.includes("Sources 1 source: demo"));
  assert.ok(text(none.part("workspace")).includes("Workspace: default"));
  assert.ok(none.part("demo-caution").hidden, "the sample-data caution shows in a workspace that is not a demonstration");

  const local = await shows({ provider: { id: "ollama", model: "qwen3:8b", local: true }, kept: true, sources: ["web", "notes", "prices"] });
  assert.ok(text(local.part("status")).includes("qwen3:8b, on this machine: nothing you write leaves it"));
  assert.ok(text(local.part("status")).includes("Kept in this workspace, on this machine"));
  assert.ok(text(local.part("status")).includes("3 sources: web, notes and prices"));
  const cloud = await shows({ provider: { id: "anthropic", model: "claude-sonnet", local: false }, sources: [] });
  assert.ok(text(cloud.part("status")).includes("claude-sonnet, a cloud model: what you write is sent to it"));
  assert.ok(text(cloud.part("status")).includes("None connected"));
  // Anything short of a plain "local: true" is treated as leaving the machine.
  assert.ok(text((await shows({ provider: { id: "x", model: "m", local: "yes" } })).part("status")).includes("a cloud model"));

  const sample = await shows({ demo: true, caution: DEMO_CAUTION });
  const caution = sample.part("demo-caution");
  assert.ok(!caution.hidden && text(caution).includes("Sample data.") && text(caution).includes(DEMO_CAUTION));
  assert.equal(shellJs.modelWords(null), "No language model: fixed rules only");
  assert.equal(shellJs.modelWords({ model: "", id: "", local: true }), "A language model, on this machine: nothing you write leaves it");
});

test("the page has its landmarks, one live region and words that follow the house style", async () => {
  const page = browser({ hash: `#token=${TOKEN}`, fetch: fakeFetch(() => jsonAnswer(stateOf())).fetch, narrow: true });
  await page.app.start();
  const body = page.doc.body;
  assertUsable(body, "the empty page");
  assertOnlyText(page.doc, "the empty page");
  for (const tag of ["header", "main", "aside", "h1"]) assert.equal(byTag(body, tag).length, 1, `the page has not exactly one <${tag}>`);
  assert.equal(byTag(body, "h1")[0].textContent, "Morph Hunter");
  const live = all(body).filter((e) => e.hasAttribute("aria-live"));
  assert.equal(live.length, 1);
  assert.equal(live[0].getAttribute("aria-live"), "polite");
  assert.ok(byTag(body, "aside")[0].getAttribute("aria-label"));
  assert.deepEqual(byTag(body, "summary").map((s) => s.textContent), ["What I know about you", "Forecasts", "History and export"]);
  assert.ok(byTag(body, "summary").every((s) => byTag(s, "h2").length === 1));
  // Fixed words: no exclamation marks, no emoji, no shouting, and every sentence ends.
  const fixed = page.words();
  assert.ok(!/!/.test(fixed), "an exclamation mark");
  assert.ok(!/\p{Extended_Pictographic}/u.test(fixed), "an emoji");
  assert.ok(!/\b[A-Z]{4,}\b/.test(fixed.replace(/\bRTX\b/g, "")), `capitals: ${fixed.match(/\b[A-Z]{4,}\b/)?.[0]}`);
  for (const p of byTag(body, "p").filter((x) => shown(x, body) && x.textContent.trim() !== "" && !x.classList.contains("workspace"))) assert.match(p.textContent.trim(), /[.:?]$/, `"${p.textContent}" does not end as a sentence`);

  // The drawer: it opens from its button, takes the focus, shuts the page behind it, and Escape gives the focus back.
  const toggle = button(body, "About you, forecasts and history")!;
  toggle.focus();
  toggle.click();
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.ok(page.part("app").classList.contains("is-panel-open") && !page.part("backdrop").hidden);
  assert.ok(byTag(body, "main")[0].hasAttribute("inert") && byTag(body, "header")[0].hasAttribute("inert"));
  assert.equal(page.doc.activeElement?.textContent, "Close");
  press(page.doc.activeElement!, "Escape");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.ok(!byTag(body, "main")[0].hasAttribute("inert") && page.part("backdrop").hidden);
  assert.equal(page.doc.activeElement, toggle);
  toggle.click();
  page.part("backdrop").click();
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  button(body, "Skip to the message box")!.click();
  assert.equal(page.doc.activeElement, page.input);
});

test("an example opener fills the message box and sends nothing; Enter sends and Shift with Enter does not", async () => {
  const net = fakeFetch((call) => (call.method === "GET" ? jsonAnswer(stateOf()) : streamAnswer([["turn", turnOf()], ["done", {}]])));
  const page = browser({ hash: `#token=${TOKEN}`, fetch: net.fetch });
  await page.app.start();
  const empty = page.part("empty");
  assert.ok(!empty.hidden && text(empty).includes("Nothing is sent, bought or signed up for unless you say yes."));
  const openers = buttons(empty);
  assert.ok(openers.length >= 3 && openers.length <= 4);
  openers[0].click();
  assert.equal(page.input.value, shellJs.OPENERS[0].text);
  assert.equal(page.doc.activeElement, page.input);
  assert.equal(net.calls.length, 1, "choosing an opener sent it");

  assert.equal(press(page.input, "Enter", { shiftKey: true }).defaultPrevented, false);
  assert.equal(press(page.input, "Enter", { isComposing: true }).defaultPrevented, false);
  assert.equal(press(page.input, "a").defaultPrevented, false);
  await page.app.idle();
  assert.equal(net.calls.length, 1);
  assert.equal(press(page.input, "Enter").defaultPrevented, true);
  await page.app.idle();
  assert.deepEqual(net.calls.filter((c) => c.method === "POST").map((c) => [c.route, c.body]), [["/api/messages", { text: shellJs.OPENERS[0].text }]]);
  assert.equal(page.input.value, "");
  assert.ok(empty.hidden, "the introduction stays once the conversation has begun");
  assert.deepEqual(page.messages.map((m) => text(byTag(m, "h3")[0])), ["You", "Morph Hunter"]);

  // An empty box sends nothing; the Send button does the same as Enter.
  type(page.input, "   ");
  press(page.input, "Enter");
  button(page.doc.body, "Send")!.click();
  await page.app.idle();
  assert.equal(net.calls.filter((c) => c.method === "POST").length, 1);
  type(page.input, "And another thing");
  button(page.doc.body, "Send")!.click();
  await page.app.idle();
  assert.deepEqual(net.calls.filter((c) => c.method === "POST")[1].body, { text: "And another thing" });
});

test("while an answer is on its way the box is closed and the work shows as it happens, then folds into the answer", async () => {
  const encoder = new TextEncoder();
  let feed!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(controller) { feed = controller; } });
  const say = (events: [string, unknown][]) => feed.enqueue(encoder.encode(streamText(events)));
  let state = stateOf();
  const net = fakeFetch((call) => (call.method === "GET" ? jsonAnswer(state) : new Response(body, { headers: { "content-type": "text/event-stream" } })));
  const page = browser({ hash: `#token=${TOKEN}`, fetch: net.fetch });
  await page.app.start();
  type(page.input, "What can I do with a van?");
  press(page.input, "Enter");
  await settle();

  const send = button(page.doc.body, "Send")!;
  assert.ok(page.input.readOnly && send.getAttribute("aria-disabled") === "true", "the message box stays open while a turn runs");
  assert.ok(text(page.part("composer-hint")).includes("Working on the answer."));
  assert.equal(text(all(page.doc.body).find((e) => e.hasAttribute("aria-live"))!), "Working on it.");
  assert.equal(page.messages.length, 2);
  assert.ok(text(page.messages[1]).includes("Working on it"));

  say([["step", { id: "read", title: "Read what you told me", detail: "" }], ["tool", { name: "search", status: "running" }]]);
  await settle();
  say([["step", { id: "read", title: "Read what you told me", detail: "3 things to work with" }], ["tool", { name: "search", status: "done" }], ["notice", { text: "One source did not answer." }], ["tool", { name: "send_mail", status: "waiting" }], ["approval", { id: "ap-1" }]]);
  await settle();
  const rows = byClass(page.messages[1], "activity-row").map((r) => text(r));
  assert.deepEqual(rows, ["Read what you told me 3 things to work with.", "Tool search : done.", "One source did not answer.", "Tool send_mail : waiting for your yes.", "Stopped to ask for your yes."]);

  // A second message cannot be sent meanwhile, by key or by button.
  type(page.input, "Hurry up");
  press(page.input, "Enter");
  send.click();
  await settle();
  assert.equal(net.calls.filter((c) => c.method === "POST").length, 1);
  // The page says it is still at work every so often, for someone who cannot see the list grow.
  assert.equal(page.fire(10000), 1);
  assert.equal(text(all(page.doc.body).find((e) => e.hasAttribute("aria-live"))!), "Still working. Latest step: Read what you told me.");

  state = stateOf({ questions: [] });
  say([["turn", turnOf({ text: "A van opens up deliveries.\nMore below.", blocks: [PORTFOLIO] })], ["done", {}]]);
  feed.close();
  await page.app.idle();
  assert.ok(!page.input.readOnly && !send.hasAttribute("aria-disabled"));
  assert.ok(text(page.part("composer-hint")).includes("Enter sends."));
  const answer = page.messages[1];
  assert.ok(!answer.classList.contains("message-working") && text(answer).includes("A van opens up deliveries."));
  assert.equal(byClass(answer, "card-portfolio").length, 1);
  const fold = byTag(answer, "details").find((d) => byClass(d, "activity").length === 1)!;
  assert.equal(byTag(fold, "summary")[0].textContent, "Took 0.6 s, 1 step");
  assert.ok(!fold.open && byClass(fold, "activity-row").length === 5, "the work is kept, folded, under how long it took");
  assert.equal(text(all(page.doc.body).find((e) => e.hasAttribute("aria-live"))!), "Morph Hunter answered: A van opens up deliveries.");
  assert.equal(page.timers.length, 0, "a timer was left running");
  assertOnlyText(page.doc, "a finished turn");
  assertUsable(page.doc.body, "a finished turn");
});

test("an error, an interrupted answer and a refusal are each said in place, in the server's words where it gave some", async () => {
  let next: () => Response = () => streamAnswer([["error", { message: "The sources could not be read just now." }], ["done", {}]]);
  let state = stateOf();
  const net = fakeFetch((call) => (call.method === "GET" ? jsonAnswer(state) : next()));
  const page = browser({ hash: `#token=${TOKEN}`, fetch: net.fetch });
  await page.app.start();

  await page.send("first");
  let last = page.messages[page.messages.length - 1];
  assert.ok(last.classList.contains("message-failed"));
  const alert = byClass(last, "message-error")[0];
  assert.equal(alert.getAttribute("role"), "alert");
  assert.equal(text(alert), "The sources could not be read just now.");
  assert.ok(!page.input.readOnly, "the box stays closed after an error");

  // A stream that ends with neither an answer nor an error.
  next = () => streamAnswer([["step", { id: "a", title: "Gathered evidence", detail: "" }], ["done", {}]]);
  await page.send("second");
  last = page.messages[page.messages.length - 1];
  assert.ok(text(last).includes("The answer was interrupted before it arrived."));
  assert.ok(text(byTag(last, "summary")[0]).includes("What was done before it stopped") && text(last).includes("Gathered evidence"));

  // Busy elsewhere: the server's own sentence, and the typed message goes back in the box, not into the conversation.
  next = () => jsonAnswer({ error: "Another message is still being answered. Wait for it to finish." }, 409);
  const before = page.messages.length;
  await page.send("third");
  last = page.messages[page.messages.length - 1];
  assert.equal(text(byClass(last, "message-error")[0]), "Another message is still being answered. Wait for it to finish.");
  assert.equal(page.messages.length, before + 1, "a message the server never took is shown as said");
  assert.equal(page.input.value, "third");

  // The server stops answering altogether.
  next = () => { throw new TypeError("fetch failed"); };
  type(page.input, "");
  await page.send("fourth");
  assert.ok(text(page.messages[page.messages.length - 1]).includes("The workspace server could not be reached."));

  // A reply this page cannot draw at all does not leave the box closed.
  next = () => streamAnswer([["turn", { kind: "chat", text: { nested: true }, blocks: "nope", questions: 7 }], ["done", {}]]);
  type(page.input, "");
  await page.send("fifth");
  assert.ok(!page.input.readOnly);
  assertClean(page.doc, page.doc.body, "after five bad turns");

  // The token stops being accepted part-way: the workspace closes.
  next = () => jsonAnswer({ error: "no" }, 401);
  type(page.input, "");
  await page.send("sixth");
  assert.ok(page.words().includes("The server did not accept this tab's token"));
  assert.equal(page.address.kept.size, 0);
  assert.equal(page.timers.length, 0);
  state = stateOf();
});

test("a request waiting for a yes with no card in the conversation is shown, and Approve sends its own hash once", async () => {
  const waitingBlock = { ...approvalIn("waiting"), id: "ap/7" };
  let state = stateOf({ approvals: [waitingBlock], questions: [{ id: "q-cost", text: QUESTION.text, why: QUESTION.why, unit: QUESTION.unit, bearsOn: QUESTION.bearsOn }] });
  const net = fakeFetch((call) => {
    if (call.method === "GET") return jsonAnswer(state);
    state = stateOf();
    return streamAnswer([["tool", { name: "write_note", status: "done" }], ["turn", turnOf({ text: "Saved.", blocks: [{ ...waitingBlock, status: "approved", outcome: { ok: true, answer: "Saved 412 bytes." } }] })], ["done", {}]]);
  });
  const page = browser({ hash: `#token=${TOKEN}`, fetch: net.fetch });
  await page.app.start();
  const pending = page.part("pending");
  assert.ok(!pending.hidden && text(pending).includes("Still open"));
  assert.equal(byClass(pending, "card-approval").length, 1);
  assert.equal(byClass(pending, "card-question").length, 1);
  assertUsable(page.doc.body, "the page with open items");

  button(pending, "Approve")!.click();
  button(pending, "Approve")?.click();
  await page.app.idle();
  const posts = net.calls.filter((c) => c.method === "POST");
  assert.equal(posts.length, 1, "one press, one request");
  assert.equal(posts[0].route, "/api/approvals/ap%2F7");
  assert.deepEqual(posts[0].body, { hash: HASH, decision: "approve" });
  assert.ok(page.part("pending").hidden, "an answered request is still listed as open");
  assert.equal(buttons(page.doc.body).filter((b) => b.textContent === "Approve" || b.textContent === "Decline").length, 0);
  assert.ok(text(page.messages[page.messages.length - 1]).includes("Done, as you approved.") && text(page.messages[0]).includes("Approve."));
});

test("a page loaded while the server is answering waits, then shows what it produced", async () => {
  let state = stateOf({ busy: true, kept: true });
  const net = fakeFetch(() => jsonAnswer(state));
  const page = browser({ stored: TOKEN, fetch: net.fetch });
  await page.app.start();
  assert.ok(page.input.readOnly && text(page.part("composer-hint")).includes("An answer is still being worked out."));
  assert.equal(page.fire(1500), 1);
  await page.app.idle();
  assert.ok(page.input.readOnly, "the page stopped waiting while the server was still busy");
  state = stateOf({ kept: true, messages: [{ role: "user", text: "A van and six hours a week.", at: START, blocks: [] }, { role: "assistant", text: "Here is what I found.", at: START, kind: "hunt", blocks: [PORTFOLIO] }] });
  assert.equal(page.fire(1500), 1);
  await page.app.idle();
  assert.ok(!page.input.readOnly);
  assert.equal(page.messages.length, 2);
  assert.equal(byClass(page.doc.body, "card-portfolio").length, 1);
  assert.equal(page.timers.length, 0);
  page.app.stop();
});

test("hostile text from the server stays text everywhere on the page", async () => {
  const blocks = await oneOfEach();
  for (const hostile of [HOSTILE[0], HOSTILE[1], HOSTILE[3], HOSTILE[5]]) {
    const dirty = soaked({
      workspace: "w", caution: "c", sources: ["s", "t"], provider: { id: "p", model: "m", local: true },
      messages: [{ role: "user", text: "u", at: "a", blocks: [] }, { role: "assistant", text: "t", at: START, kind: "hunt", blocks }, { role: "narrator", text: "x", at: START, blocks: [{ type: "hologram", x: "y" }] }],
      questions: [{ id: "q1", text: "t", why: "w", unit: "u", bearsOn: ["b"] }],
      profile: { type: "profile", resources: [{ label: "l", kind: "k", status: "inferred", reason: "r" }], inputs: [{ label: "l", value: "v", status: "assumed", why: "w" }] },
      resources: [{ tag: "t", kind: "k", label: "l", status: "inferred", quote: "q", reason: "r" }],
      forecasts: [{ id: "f1", genome: "g", subject: "s", question: "q", kind: "binary", p: 0.4, madeAt: "m", due: "d" }, { id: "f2", genome: "g", subject: "s", question: "q", kind: "interval", lo: 1, hi: 2, level: 0.8, unit: "u", madeAt: START, resolution: { id: "f2", outcome: 1.5, note: "n", at: "a" } }],
      approvals: [{ type: "approval", id: "a1", action: "a", effect: "external", summary: "s", payloadHash: "h", status: "waiting" }],
    }, hostile, false);
    const state = { ...stateOf(), ...dirty, demo: true, kept: true, busy: false, score: emptyScore };
    const events: [string, unknown][] = [
      ["step", { id: hostile, title: hostile, detail: hostile }], ["tool", { name: hostile, status: hostile }], ["tool", { name: hostile, status: "running" }],
      ["notice", { text: hostile }], ["approval", { id: hostile }], [hostile.slice(0, 20).replace(/\s/g, ""), { text: hostile }],
      ["turn", { kind: hostile, text: hostile, blocks: blocks.map((b) => soaked(b, hostile)), took: [hostile], learned: [hostile], questions: dirty.questions }], ["done", {}],
    ];
    let failing = false;
    const net = fakeFetch((call) => {
      if (call.route === "/api/log/verify") return jsonAnswer({ kept: true, ok: false, reason: hostile });
      // A header cannot carry every character, so a name that could not arrive that way is swapped for one that could.
      if (call.route === "/api/export") return new Response("{}", { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="${/^[\x20-\x7e]*$/.test(hostile) ? hostile : "../../evil<b>.html"}"` } });
      if (call.method === "GET") return jsonAnswer(state);
      if (call.route.includes("/resolve")) return jsonAnswer({ error: hostile }, 409);
      return failing ? streamAnswer([["error", { message: hostile }], ["done", {}]]) : streamAnswer(events);
    });
    const page = browser({ hash: `#token=${TOKEN}`, fetch: net.fetch });
    await page.app.start();
    await page.send(hostile);
    failing = true;
    await page.send(`again ${hostile}`);
    for (const label of ["Check history", "Export"]) { button(page.doc.body, label)!.click(); await page.app.idle(); }
    const happened = buttons(page.doc.body).find((b) => b.textContent === "It happened");
    if (happened) { happened.click(); button(page.doc.body, "Yes, record it")!.click(); await page.app.idle(); }

    const what = `the page fed "${hostile.slice(0, 24)}"`;
    assertOnlyText(page.doc, what, true);
    assertClean(page.doc, page.doc.body, what);
    assertUsable(page.doc.body, what);
    for (const tag of ["img", "script", "a", "iframe", "object", "embed", "link", "style", "form", "base", "meta"]) assert.equal(byTag(page.doc.body, tag).length, 0, `${what}: a <${tag}> is on the page`);
    if (!HIDDEN.test(hostile)) {
      // It was shown, as written, in each place it arrived: the header, the conversation, the cards and the panel.
      for (const cls of ["workspace", "status", "demo-caution", "message-user", "message-hunter", "message-error", "panel", "activity"]) assert.ok(byClass(page.doc.body, cls).some((n) => text(n).includes(hostile)), `${what}: not shown as text in .${cls}`);
    }
    assert.equal(page.saved.length, 1, "the export was not handed over");
    assert.ok(page.words().includes("Saved as morph-hunter-export.json."), "a file name from outside was used as given");
  }
});

// ---- The page against the real server --------------------------------------------------------------------------

test("the page works a real workspace end to end: it sends, answers, records, checks and exports", async () => {
  const dir = tmp();
  const f = await startReal(dir);
  const logged: string[] = [];
  const originals = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
  for (const name of Object.keys(originals) as (keyof typeof originals)[]) console[name] = (...args: unknown[]) => { logged.push(args.map(String).join(" ")); };
  const urls: string[] = [];
  let boxAtSend: boolean | null = null;
  let page!: ReturnType<typeof browser>;
  const through = (url: string, init: any = {}): Promise<Response> => {
    urls.push(String(url));
    if (init.method === "POST" && String(url).endsWith("/api/messages")) boxAtSend = page.input.readOnly;
    return fetch(url, init);
  };
  try {
    page = browser({ hash: `#token=${TOKEN}`, fetch: through, base: f.base });
    await page.app.start();
    assert.deepEqual(page.address.replaced, ["/"], "the token stayed in the address");
    const status = text(page.part("status"));
    assert.ok(status.includes("No language model: fixed rules only") && status.includes("Kept in this workspace, on this machine") && status.includes("1 source: demo"), status);
    assert.ok(!page.part("demo-caution").hidden && text(page.part("demo-caution")).includes(DEMO_CAUTION));
    assert.ok(!page.part("empty").hidden);

    // The first message, through the box.
    buttons(page.part("empty"))[0].click();
    assert.equal(page.input.value, DEMO_SCRIPT[0], "the first opener is the demonstration's first line");
    press(page.input, "Enter");
    await page.app.idle();
    assert.equal(boxAtSend, true, "the box was open while the turn ran");
    assert.equal(page.messages.length, 2);
    assert.ok(text(page.messages[0]).includes(DEMO_SCRIPT[0]));
    const first = page.messages[1];
    assert.equal(byClass(first, "card-verdict").length, 1);
    assert.match(byTag(first, "details").map((d) => byTag(d, "summary")[0].textContent).find((s) => s.startsWith("Took")) ?? "", /^Took 0\.6 s, \d+ steps$/);
    assert.ok(byClass(first, "activity-row").length >= 5, "the work done is kept with the answer");
    const questions = byClass(first, "card-question");
    assert.equal(questions.length, 2);
    assert.ok(buttons(questions[0]).some((b) => b.textContent === "Skip all 2 open questions"));

    // The side panel now holds what was read from the message.
    const panel = page.part("panel");
    assert.ok(text(panel).includes("Bookkeeping") && text(panel).includes("Inferred, not confirmed."));
    assert.ok(text(panel).includes("No forecasts yet."));
    assert.ok(text(panel).includes("This workspace keeps its history in a file on this machine."));

    // Answer both questions from their cards.
    const camera = questions.find((q) => text(q).includes("per rented day"))!;
    type(byTag(camera, "input")[0], "4");
    button(camera, "Answer")!.click();
    await page.app.idle();
    assert.ok(text(page.messages[2]).includes("per rented day") && text(page.messages[2]).includes("£4 per day"), text(page.messages[2]));
    const settledCard = byClass(page.messages[1], "card-question").find((q) => text(q).includes("per rented day"))!;
    assert.ok(text(settledCard).includes("Answered: £4 per day.") && buttons(settledCard).length === 0, "an answered question can be answered again");
    // That answer opened a new question. Each open question has its field on one card only: the newest.
    const open = byClass(page.doc.body, "card-question").filter((q) => byTag(q, "input").length === 1);
    assert.deepEqual(open.map((q) => titleOf(q)).sort(), ["Can you tell me how many sole traders you could put the offer to?", "Can you tell me your running cost per rented hour?"]);
    assert.ok(open.every((q) => page.messages[3].contains(q)), "an older card still carries a field");
    const older = byClass(page.messages[1], "card-question").find((q) => text(q).includes("per rented hour"))!;
    assert.ok(text(older).includes("Still open.") && buttons(older).length === 0);
    const hourly = open.find((q) => text(q).includes("per rented hour"))!;
    type(byTag(hourly, "input")[0], "0.11");
    button(hourly, "Answer")!.click();
    await page.app.idle();
    const posts = urls.filter((u) => u.endsWith("/api/answers")).length;
    assert.equal(posts, 2);
    const last = page.messages[page.messages.length - 1];
    assert.equal(byClass(last, "card-verdict").length, 1);
    assert.ok(byClass(last, "dossier").length >= 1 && byTag(last, "svg").length >= 1, "the answer has no full dossier");
    assert.ok(text(last).includes("Pursue in stages"));

    // Forecasts were written down: record how one turned out.
    const forecasts = page.part("panel");
    assert.ok(text(forecasts).includes("Waiting for an outcome") && text(forecasts).includes("nothing to score"));
    const waitingBefore = byClass(forecasts, "forecast").length;
    assert.ok(waitingBefore >= 2);
    buttons(forecasts).find((b) => b.textContent === "It happened")!.click();
    button(forecasts, "Yes, record it")!.click();
    await page.app.idle();
    assert.ok(text(page.part("panel")).includes("Outcome: it happened.") && text(page.part("panel")).includes("Brier score"));
    assert.equal(byClass(page.part("panel"), "forecast").length, waitingBefore);

    // Confirm the inferred entry: a turn of its own, in the person's name.
    const confirm = buttons(page.part("panel")).find((b) => b.textContent.startsWith("Confirm"))!;
    confirm.click();
    await page.app.idle();
    assert.ok(text(page.messages[page.messages.length - 2]).startsWith("You") && text(page.messages[page.messages.length - 2]).includes("Yes: "));
    assert.equal(buttons(page.part("panel")).filter((b) => b.textContent.startsWith("Confirm")).length, 0);

    // Check history and export.
    button(page.doc.body, "Check history")!.click();
    await page.app.idle();
    assert.match(text(page.part("panel")), /The history is intact: \d+ entries, each one following from the one before\./);
    button(page.doc.body, "Export")!.click();
    await page.app.idle();
    assert.ok(text(page.part("panel")).includes("Saved as morph-hunter-default.json."));
    assert.equal(page.saved.length, 1);
    const exported = JSON.parse(await page.saved[0].text());
    assert.ok(Array.isArray(exported.messages) && exported.messages.length >= 6 && "profile" in exported && "forecasts" in exported);
    assert.equal(byTag(page.doc.body, "a").length, 0, "the download link stayed on the page");
    const link = page.doc.records.filter((r) => r.kind === "attribute" && r.tag === "A");
    assert.deepEqual(link.map((r) => (r.kind === "attribute" ? [r.name, r.value] : [])), [["href", "blob:tab/1"], ["download", "morph-hunter-default.json"], ["hidden", ""]]);
    assert.equal(page.fire(30000), 1);
    assert.deepEqual(page.revoked, ["blob:tab/1"]);

    // The whole page, as it stands after all that.
    assertOnlyText(page.doc, "the page after a real session", true);
    assertClean(page.doc, page.doc.body, "the page after a real session");
    assertUsable(page.doc.body, "the page after a real session");
    assert.equal(page.timers.length, 0, "a timer was left running");

    // The token went nowhere but the header of requests to this server.
    assert.ok(urls.length > 10 && urls.every((u) => u.startsWith(`${f.base}/api/`) && !u.includes(TOKEN)));
    assert.ok(!everything(page.doc.documentElement).includes(TOKEN), "the token is on the page");
    assert.ok(!page.doc.records.some((r) => "value" in r && r.value.includes(TOKEN)), "the token passed through the page");
    assert.ok(!logged.join("\n").includes(TOKEN));
    assert.deepEqual(logged, [], "the page wrote to the console");

    // The page is loaded again in the same tab: the token comes from the tab, the conversation from the server.
    const again = browser({ stored: TOKEN, fetch: through, base: f.base });
    await again.app.start();
    assert.equal(again.messages.length, page.messages.length, "the conversation did not come back whole");
    assert.ok(again.part("empty").hidden);
    assert.equal(byClass(again.doc.body, "card-verdict").length, byClass(page.doc.body, "card-verdict").length);
    assert.ok(byClass(again.doc.body, "dossier").length >= 1 && byTag(again.doc.body, "svg").length >= 1, "the cards did not come back");
    const stillOpen = byClass(again.doc.body, "card-question").filter((q) => byTag(q, "input").length > 0);
    assert.deepEqual(stillOpen.map((q) => titleOf(q)), ["Can you tell me how many sole traders you could put the offer to?", "What is an hour of your spare time worth to you?"], "the questions did not come back as they stood");
    assert.ok(again.part("pending").hidden, "a question with a card in the conversation is listed again as open");
    assert.ok(text(again.part("panel")).includes("Outcome: it happened."));
    assertOnlyText(again.doc, "the page loaded again");
    assertClean(again.doc, again.doc.body, "the page loaded again");
    assertUsable(again.doc.body, "the page loaded again");
    again.app.stop();
    page.app.stop();
    assert.deepEqual(f.errors, []);
  } finally {
    Object.assign(console, originals);
    await f.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("in a browser the page starts by itself once the document is there, and takes the token from the address", async () => {
  // The start-up code runs only where there is a window and a document. A second copy of the entry module is
  // loaded with stand-ins for both in place, then they are taken away again.
  const scope = globalThis as any;
  const entry = pathToFileURL(path.join(WEB, "app.js")).href;
  const starts = async (readyState: "loading" | "complete"): Promise<void> => {
    const doc = new FakeDocument();
    doc.readyState = readyState;
    pageBody(doc);
    const address = tab(`#token=${TOKEN}`);
    const net = fakeFetch(() => jsonAnswer(stateOf({ workspace: "started" })));
    const timers: (() => void)[] = [];
    scope.document = doc;
    scope.window = {
      location: address.location, history: address.history, sessionStorage: address.storage, fetch: net.fetch, navigator: { languages: ["en-GB", "en"] },
      matchMedia: () => ({ matches: false, addEventListener: () => {} }), setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; }, clearTimeout: () => {}, URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
    };
    try {
      await import(`${entry}?start=${readyState}`);
      if (readyState === "loading") {
        await settle();
        assert.equal(net.calls.length, 0, "the page started before the document was ready");
        assert.ok(text(doc.body).includes("Loading the workspace."));
        doc.dispatchEvent(new FakeEvent("DOMContentLoaded"));
      }
      for (let i = 0; i < 50 && !text(doc.body).includes("Workspace: started"); i++) await tick();
      assert.ok(text(doc.body).includes("Workspace: started"), `the page did not start: ${text(doc.body).slice(0, 200)}`);
      assert.ok(!text(doc.body).includes("Loading the workspace."), "the loading note was left on the page");
      assert.equal(byTag(doc.body, "main").length, 1);
      assert.equal(byTag(doc.body, "h1").length, 1);
      assert.deepEqual(address.replaced, ["/"]);
      assert.deepEqual(net.calls.map((c) => [c.url, c.headers.authorization]), [["/api/state", `Bearer ${TOKEN}`]]);
      assert.deepEqual(doc.violations, []);
      assertUsable(doc.body, "the page as it starts");
    } finally {
      delete scope.window;
      delete scope.document;
    }
  };
  await starts("loading");
  await starts("complete");
  assert.equal(typeof scope.window, "undefined");
});

test("the drawings are made of shapes only, and none is made from figures that are not there", () => {
  const doc = new FakeDocument();
  const chart: FakeElement = chartsJs.histogram(doc, [{ from: -100, to: 0, share: 0.25 }, { from: 0, to: 100, share: 0.5 }, { from: 100, to: 200, share: 0.25 }], { p5: -80, p25: 10, p50: 60, p75: 120, p95: 180 });
  assert.equal(chart.namespaceURI, "http://www.w3.org/2000/svg");
  assert.equal(chart.getAttribute("aria-hidden"), "true");
  assert.equal(byTag(chart, "text").length, 0, "words inside a stretched drawing would stretch too");
  assert.equal(byClass(chart, "chart-bar-loss").length, 1, "a loss is drawn differently, not only in another colour");
  for (const junk of [null, undefined, [], "bins", [{ from: 0, to: 1, share: NaN }], [{ from: 1, to: 1, share: 1 }], [{ from: 0, to: 1, share: 0 }]]) assert.equal(chartsJs.histogram(doc, junk, {}), null);
  assert.equal(chartsJs.cashflowChart(doc, [1], [1], [1], 1), null);
  assert.equal(chartsJs.cashflowChart(doc, null, [0, NaN, 2], null, null), null);
  assert.ok(chartsJs.cashflowChart(doc, null, [-5, 0, 5], undefined, null), "the middle path alone is still drawn");
  assert.deepEqual(chartsJs.span(0, 50, 0, 100), { from: 0, size: 50 });
  assert.deepEqual(chartsJs.span(150, 50, 0, 100), { from: 50, size: 50 });
  assert.equal(chartsJs.span(0, 1, 5, 5), null);
  for (const r of doc.records) if (r.kind === "attribute") assert.ok(!BAD_WORDS.test(r.value), `a drawing has ${r.name}="${r.value}"`);
});

test("the stand-in page refuses what the real policy forbids, so a test cannot pass by accident", () => {
  const doc = new FakeDocument();
  const div = doc.createElement("div");
  assert.throws(() => { div.innerHTML = "<b>x</b>"; }, /innerHTML/);
  assert.throws(() => div.innerHTML, /innerHTML/);
  assert.throws(() => { div.outerHTML = "<b>x</b>"; }, /outerHTML/);
  assert.throws(() => div.insertAdjacentHTML(), /insertAdjacentHTML/);
  assert.throws(() => doc.write(), /document\.write/);
  assert.throws(() => div.setAttribute("style", "color:red"), /style/);
  assert.throws(() => div.setAttribute("onclick", "alert(1)"), /handler/);
  assert.throws(() => div.setAttribute("a b", "x"), /name/);
  assert.throws(() => doc.createElement("img src=x"), /name/);
  assert.equal(doc.violations.length, 9);
  // It keeps text as text and moves a node when it is put somewhere else.
  const a = doc.createElement("p"), b = doc.createElement("p");
  a.textContent = "<i>kept</i>";
  assert.equal(a.childNodes.length, 1);
  assert.equal(text(a), "<i>kept</i>");
  const child = doc.createElement("span");
  a.appendChild(child);
  b.appendChild(child);
  assert.equal(child.parentNode, b);
  assert.equal(a.children.length, 0);
  // Focus goes only to what is on the page and can take it; a click on a disabled control does nothing.
  let clicks = 0;
  const btn = doc.createElement("button");
  btn.addEventListener("click", () => { clicks += 1; });
  btn.focus();
  assert.equal(doc.activeElement, doc.body);
  doc.body.appendChild(btn);
  btn.focus();
  assert.equal(doc.activeElement, btn);
  btn.click();
  btn.disabled = true;
  btn.click();
  assert.equal(clicks, 1);
  doc.body.removeChild(btn);
  assert.equal(doc.activeElement, doc.body);
});

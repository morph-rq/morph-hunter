// The workspace's server. It listens on this machine only and serves one person: the one who started it.
//
// What keeps another program or another web page out:
// - It binds to 127.0.0.1, never to a network interface.
// - Every API call carries a token made at start and shown only in the terminal. It travels in a header, never in
//   an address, so it is in no history, log or referrer.
// - The Host header must name this machine, so a page that points its own name at 127.0.0.1 gets nothing
//   (DNS rebinding). The Origin, when a browser sends one, must be this server.
// - Bodies are JSON with a JSON content type, which a cross-site form cannot send, and are small.
// - Pages are served with a policy that runs no script and loads nothing from anywhere else.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Session, Turn } from "../session/session.ts";
import { Agent, approvalBlock, type AgentEvent } from "../harness/agent.ts";
import { asOutcome } from "../learn/forecasts.ts";
import { decisionInputs } from "../profile/profile.ts";
import { profileBlock } from "../report/report.ts";
import { EventLog } from "../store/log.ts";

export type ServerOptions = {
  session: Session;
  agent: Agent;
  /** The folder the pages are served from. */
  webDir: string;
  /** 0 picks any free port. */
  port?: number;
  /** Made at random when not given. */
  token?: string;
  workspace: string;
  demo?: boolean;
  caution?: string;
  /** Names of the sources that are connected, for the page to show. */
  sources?: string[];
  /** Where unexpected errors are written. The person is told only that something went wrong. */
  onError?: (error: unknown) => void;
};

export type Running = { url: string; port: number; token: string; close: () => Promise<void> };

const MAX_BODY = 256 * 1024;
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".json": "application/json; charset=utf-8",
};
const SECURITY: Record<string, string> = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "cache-control": "no-store",
};

class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const digest = (s: string): Buffer => createHash("sha256").update(s).digest();

/** The files under `dir` that may be served, by the address they are served at. Nothing else on the disk can be. */
function pagesIn(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (at: string, prefix: string, depth: number): void => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(at, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (depth < 3) walk(path.join(at, e.name), `${prefix}${e.name}/`, depth + 1); }
      else if (e.isFile() && TYPES[path.extname(e.name).toLowerCase()]) out.set(`/${prefix}${e.name}`, path.join(at, e.name));
    }
  };
  walk(dir, "", 0);
  return out;
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/i.test(String(req.headers["content-type"] ?? ""))) throw new Refused(415, "Send JSON, with the content type application/json.");
  const declared = Number(req.headers["content-length"] ?? 0);
  if (declared > MAX_BODY) throw new Refused(413, "That is too large.");
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Refused(413, "That is too large.");
    parts.push(chunk);
  }
  let value: unknown;
  try { value = JSON.parse(Buffer.concat(parts).toString("utf8") || "{}"); } catch { throw new Refused(400, "That is not JSON."); }
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Refused(400, "Send one JSON object.");
  return value as Record<string, unknown>;
}

/** What a page is told of a turn: the reply, its cards, and what was understood. */
function view(t: Turn): Record<string, unknown> {
  return {
    kind: t.kind, text: t.text, blocks: t.blocks, took: t.took,
    learned: t.learned.map((r) => ({ tag: r.tag, label: r.label, status: r.status })),
    questions: t.questions.map((q) => ({ id: q.id, text: q.text, why: q.why, unit: q.unit, bearsOn: q.bearsOn })),
  };
}

export async function startServer(options: ServerOptions): Promise<Running> {
  const { session, agent } = options;
  const token = options.token ?? randomBytes(32).toString("hex");
  const want = digest(token);
  const pages = pagesIn(options.webDir);
  const root = fs.existsSync(options.webDir) ? fs.realpathSync(options.webDir) : options.webDir;
  const onError = options.onError ?? ((e: unknown): void => { process.stderr.write(`${e instanceof Error ? e.stack ?? e.message : String(e)}\n`); });
  let port = 0;
  let busy = false;

  const send = (res: http.ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}): void => {
    const text = JSON.stringify(body);
    res.writeHead(status, { ...SECURITY, "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(text), ...extra });
    res.end(text);
  };

  const state = (): Record<string, unknown> => {
    const profile = session.store.profile;
    return {
      workspace: options.workspace,
      demo: options.demo === true,
      caution: options.caution ?? null,
      sources: options.sources ?? [],
      provider: agent.provider ? { id: agent.provider.id, model: agent.provider.model, local: agent.provider.local } : null,
      /** False when nothing is written to disk, so the conversation will not be there after a restart. */
      kept: session.dir !== null,
      busy,
      messages: session.history(),
      questions: session.questions.map((q) => ({ id: q.id, text: q.text, why: q.why, unit: q.unit, bearsOn: q.bearsOn })),
      profile: profileBlock(profile, decisionInputs(profile)),
      resources: profile.resources.map((r) => ({ tag: r.tag, kind: r.kind, label: r.label, status: r.status, quote: r.source.quote ?? null, reason: r.source.reason ?? null })),
      forecasts: session.forecasts.all(),
      score: session.forecasts.score(),
      approvals: agent.approvals.waiting().map((a) => approvalBlock(a)),
    };
  };

  /** Run one turn and send what happens as it happens. One turn at a time: a workspace has one conversation. */
  const stream = async (res: http.ServerResponse, run: (on: (e: AgentEvent) => void) => Promise<Turn>): Promise<void> => {
    if (busy) return send(res, 409, { error: "Another message is still being answered. Wait for it to finish." });
    busy = true;
    res.writeHead(200, { ...SECURITY, "content-type": "text/event-stream; charset=utf-8", "x-accel-buffering": "no" });
    const emit = (event: string, data: unknown): void => {
      // A page that went away does not stop the work: the turn finishes and is there when the page comes back.
      if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
      const turn = await run((e) => {
        if (e.type === "step") emit("step", { id: e.step.id, title: e.step.title, detail: e.step.detail });
        else if (e.type === "tool") emit("tool", { name: e.name, status: e.status });
        else if (e.type === "notice") emit("notice", { text: e.text });
        else emit("approval", { id: e.approval.id });
      });
      emit("turn", view(turn));
    } catch (e) {
      onError(e);
      emit("error", { message: "Something went wrong on this machine while answering. The details are in the terminal it was started from." });
    } finally {
      busy = false;
      emit("done", {});
      res.end();
    }
  };

  const text = (body: Record<string, unknown>, key: string, max: number): string => {
    const v = body[key];
    if (typeof v !== "string" || v.trim() === "") throw new Refused(400, `"${key}" must be some text.`);
    if (v.length > max) throw new Refused(413, `"${key}" is too long.`);
    return v;
  };

  const api = async (req: http.IncomingMessage, res: http.ServerResponse, route: string): Promise<void> => {
    const method = req.method ?? "GET";
    const step = (on: (e: AgentEvent) => void) => (s: { id: string; title: string; detail: string }): void => on({ type: "step", step: s } as AgentEvent);

    if (route === "/api/state") {
      if (method !== "GET") throw new Refused(405, "Use GET.");
      return send(res, 200, state());
    }
    if (route === "/api/messages") {
      if (method !== "POST") throw new Refused(405, "Use POST.");
      const message = text(await readJson(req), "text", 20_000);
      return stream(res, (on) => agent.say(message, on));
    }
    if (route === "/api/answers") {
      if (method !== "POST") throw new Refused(405, "Use POST.");
      const body = await readJson(req);
      const id = text(body, "id", 300);
      if (typeof body.value !== "number" || !Number.isFinite(body.value) || body.value < 0) throw new Refused(400, "The answer must be a number that is zero or more.");
      if (!session.questions.some((q) => q.id === id)) throw new Refused(409, "That question is not open any more.");
      const value = body.value;
      return stream(res, (on) => session.answer(id, value, step(on)));
    }
    if (route === "/api/skip") {
      if (method !== "POST") throw new Refused(405, "Use POST.");
      await readJson(req);
      return stream(res, (on) => session.skip(step(on)));
    }
    if (route === "/api/tests" || route === "/api/tests/withdraw") {
      if (method !== "POST") throw new Refused(405, "Use POST.");
      const body = await readJson(req);
      // The idea by its number in the last report or by the id its blocks carry; left out when only one idea has a test open.
      const idea = body.idea === undefined || body.idea === null ? null : body.idea;
      const numbered = typeof idea === "number" && Number.isInteger(idea) && idea >= 1 && idea <= 99;
      const named = typeof idea === "string" && /^[A-Za-z0-9_.:-]{1,120}$/.test(idea);
      if (idea !== null && !numbered && !named) throw new Refused(400, "\"idea\" is the idea's number in the last report, starting at 1, or its id.");
      if (named && !session.last?.assessments.some((a) => a.candidate === idea)) throw new Refused(404, "No idea with that id is in the last report.");
      if (!session.last) throw new Refused(409, "Nothing has been looked at yet, so there is no test to report on.");
      if (route.endsWith("withdraw")) return stream(res, (on) => session.untested(idea as string | number | null, step(on)));
      const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1_000_000;
      const count = body.successes !== undefined || body.trials !== undefined, read = body.reading !== undefined;
      if (count === read) throw new Refused(400, "Give either \"successes\" and \"trials\", or one \"reading\".");
      if (count && (!whole(body.successes) || !whole(body.trials) || body.trials < 1 || body.successes > body.trials)) throw new Refused(400, "\"trials\" is a whole number of one or more, and \"successes\" a whole number no larger.");
      if (read && !(typeof body.reading === "number" && Number.isFinite(body.reading) && body.reading > 0)) throw new Refused(400, "\"reading\" must be a number above zero.");
      const experiment = body.experiment === undefined ? undefined : text(body, "experiment", 80);
      const report = count ? { successes: body.successes as number, trials: body.trials as number } : { reading: body.reading as number };
      return stream(res, (on) => session.tested(idea as string | number | null, report, step(on), experiment));
    }
    if (route === "/api/profile/confirm" || route === "/api/profile/remove") {
      if (method !== "POST") throw new Refused(405, "Use POST.");
      const tag = text(await readJson(req), "tag", 200);
      if (!session.store.profile.resources.some((r) => r.tag === tag)) throw new Refused(404, "I do not hold that.");
      return stream(res, (on) => (route.endsWith("confirm") ? session.confirm(tag, step(on)) : session.remove(tag, step(on))));
    }
    const approval = /^\/api\/approvals\/([A-Za-z0-9_-]{1,80})$/.exec(route);
    if (approval) {
      if (method !== "POST") throw new Refused(405, "Use POST.");
      const body = await readJson(req);
      const hash = text(body, "hash", 100);
      if (body.decision !== "approve" && body.decision !== "decline") throw new Refused(400, "\"decision\" is approve or decline.");
      const a = agent.approvals.get(approval[1]);
      if (!a) throw new Refused(404, "There is no such request.");
      if (a.status !== "waiting") throw new Refused(409, `That request is ${a.status}, not waiting.`);
      // The yes must be for what was shown. A page holding an older or altered request gets a refusal, not an action.
      if (a.hash !== hash) throw new Refused(409, "That is not the request that is waiting: its content differs. Nothing was done.");
      const yes = body.decision === "approve";
      return stream(res, (on) => agent.decide(a.id, hash, yes, on));
    }
    const resolve = /^\/api\/forecasts\/([A-Za-z0-9_-]{1,80})\/resolve$/.exec(route);
    if (resolve) {
      if (method !== "POST") throw new Refused(405, "Use POST.");
      const body = await readJson(req);
      const f = session.forecasts.find(resolve[1]);
      if (!f) throw new Refused(404, "There is no such forecast.");
      if (f.resolution) throw new Refused(409, "That forecast already has an outcome. It is not changed.");
      let outcome: number | boolean;
      if (f.kind === "binary") {
        if (typeof body.outcome !== "boolean") throw new Refused(400, "That forecast is a yes or no: send true or false.");
        outcome = body.outcome;
      } else {
        if (typeof body.outcome !== "number") throw new Refused(400, "That forecast needs a number.");
        try { outcome = asOutcome(f, body.outcome); } catch (e) { throw new Refused(400, `That figure does not fit: ${(e as Error).message}.`); }
      }
      const note = typeof body.note === "string" ? body.note.slice(0, 500) : undefined;
      session.forecasts.resolve(f.id, outcome, note);
      return send(res, 200, { forecasts: session.forecasts.all(), score: session.forecasts.score() });
    }
    if (route === "/api/log/verify") {
      if (method !== "GET") throw new Refused(405, "Use GET.");
      if (session.dir === null) return send(res, 200, { kept: false, ok: true, events: 0 });
      // Read from the disk again, not from what this process remembers writing.
      try {
        const log = new EventLog(path.join(session.dir, "events.jsonl"));
        const events = log.length;
        log.close();
        return send(res, 200, { kept: true, ok: true, events });
      } catch (e) {
        return send(res, 200, { kept: true, ok: false, reason: (e as Error).message.replace(session.dir, "the workspace") });
      }
    }
    if (route === "/api/export") {
      if (method !== "GET") throw new Refused(405, "Use GET.");
      const body = {
        exportedAt: new Date().toISOString(), workspace: options.workspace,
        profile: session.store.profile, answers: session.answers.all(), forecasts: session.forecasts.all(),
        messages: session.history().map((m) => ({ role: m.role, at: m.at, text: m.text })),
      };
      return send(res, 200, body, { "content-disposition": `attachment; filename="morph-hunter-${options.workspace.replace(/[^A-Za-z0-9._-]/g, "_")}.json"` });
    }
    throw new Refused(404, "There is nothing at that address.");
  };

  const handle = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);
    if (!hosts.has(String(req.headers.host ?? "").toLowerCase())) throw new Refused(421, "This server answers only as this machine.");
    const origin = req.headers.origin;
    if (origin !== undefined && ![...hosts].some((h) => origin === `http://${h}`)) throw new Refused(403, "Requests from other sites are refused.");
    const site = req.headers["sec-fetch-site"];
    if (site !== undefined && site !== "same-origin" && site !== "none") throw new Refused(403, "Requests from other sites are refused.");

    let route: string;
    try { route = decodeURIComponent((req.url ?? "/").split("?")[0]); } catch { throw new Refused(400, "That address cannot be read."); }

    if (route.startsWith("/api/")) {
      const given = /^Bearer ([A-Za-z0-9._~+/=-]{1,200})$/.exec(String(req.headers.authorization ?? ""));
      // Compared as digests, in constant time, so the answer's timing says nothing about the token.
      if (!given || !timingSafeEqual(digest(given[1]), want)) throw new Refused(401, "This needs the token shown in the terminal when the server started.");
      return api(req, res, route);
    }

    if (req.method !== "GET" && req.method !== "HEAD") throw new Refused(405, "Use GET.");
    const file = pages.get(route === "/" ? "/index.html" : route);
    if (!file) throw new Refused(404, "There is nothing at that address.");
    let real: string;
    try { real = fs.realpathSync(file); } catch { throw new Refused(404, "There is nothing at that address."); }
    if (real !== path.join(root, path.relative(root, real)) || path.relative(root, real).startsWith("..")) throw new Refused(404, "There is nothing at that address.");
    const body = fs.readFileSync(real);
    res.writeHead(200, { ...SECURITY, "content-type": TYPES[path.extname(real).toLowerCase()], "content-length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
  };

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      if (res.headersSent) { res.end(); return; }
      if (e instanceof Refused) return send(res, e.status, { error: e.message });
      onError(e);
      send(res, 500, { error: "Something went wrong on this machine. The details are in the terminal it was started from." });
    });
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.maxHeadersCount = 60;

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, "127.0.0.1", () => { server.off("error", reject); resolve(); });
  });
  port = (server.address() as AddressInfo).port;

  return {
    url: `http://127.0.0.1:${port}/`,
    port, token,
    close: () => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}

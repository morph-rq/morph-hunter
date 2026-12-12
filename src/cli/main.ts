#!/usr/bin/env node
// The command line. `hunter demo` runs the whole path on the synthetic corpus with nothing configured.

import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { Session, type Turn } from "../session/session.ts";
import { CorpusSource, loadCorpus } from "../research/corpus.ts";
import type { SearchSource } from "../research/types.ts";
import { EventLog } from "../store/log.ts";
import type { Step } from "../pipeline/hunt.ts";
import { Agent, type AgentEvent } from "../harness/agent.ts";
import { builtInTools } from "../harness/tools.ts";
import { modelConfig } from "../model/config.ts";
import type { ModelProvider } from "../model/types.ts";
import { webSource, webSourceSettings, type WebSourceOptions } from "../net/web-source.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DEMO_CORPUS = path.join(ROOT, "demo", "corpus");
export const DEMO_CAUTION = "Demo: the sources are a synthetic corpus shipped with the repository. No figure here describes a real market.";
export const DEMO_SCRIPT = [
  "I'm a freelance bookkeeper in Leeds. I have about £6,000 in savings and 10 hours a week spare. I own a cinema camera kit I barely use and an RTX 4090. I charge £35 an hour.",
  "About £0.11 an hour in electricity for the card, and £4 a day in wear for the camera.",
  "why not the 4090",
  "what do you know about me",
];

const USAGE = `Morph Hunter

  hunter demo                         the whole path on a synthetic corpus, nothing to configure
  hunter chat [options]               talk to it in the terminal
  hunter hunt "<about you>" [options] one message in, one report out
  hunter forecasts [options]          what it predicted, and how that turned out
  hunter resolve <id> <yes|no|number> record what happened to a forecast
  hunter lessons [options]            what the outcomes and your own tests have taught it
  hunter verify-log [options]         check that the workspace's history has not been altered
  hunter serve [options]              the workspace in a browser, on this machine only
  hunter mcp [options]                serve the kernel's tools to another agent over stdio
  hunter bench [options]              the benchmark on synthetic worlds
  hunter check-model [options]        ask your language model for each thing the system needs of one, and say what it did

Options
  --workspace <name>   which workspace to use (default "default")
  --home <dir>         where workspaces are kept (default ~/.morph-hunter, or MORPH_HUNTER_HOME)
  --corpus <dir>       a folder of documents to search instead of the web
  --demo               use the synthetic corpus shipped with the repository
  --memory             keep nothing on disk
  --no-learn           start every estimate from what is usual, whatever earlier results of yours say
  --port <n>           (serve) the port on this machine (default 4319; 0 picks a free one)
  --split <dev|heldout> --worlds <n> --from <seed> --n <draws> --regime <name> --truth <1|2> --out <file>
                       (bench) which worlds, and which account of a trial they are scored against; see bench/run.ts
  --compare <record> --with <record>
                       (bench) two records written with --out, compared world by world; nothing is run
  --careers <n> --length <worlds> --from <seed> --n <draws> --regime <name> --ranges-from <world> --out <file>
                       (bench) runs of worlds met by one system, learning from results against not learning;
                       see bench/careers.ts
  --timeout <seconds> --only <ids> --out <file>
                       (check-model) the longest one case may take (default 300), which cases to run, and a file
                       for the result as JSON. The person and the documents in the cases are invented.

Searching the web is optional and uses a search service you set up yourself. Without --demo or --corpus:
  MORPH_HUNTER_SEARXNG_URL      a SearXNG instance, such as http://127.0.0.1:8888
  MORPH_HUNTER_BRAVE_KEY        a Brave Search API key (or MORPH_HUNTER_BRAVE_KEY_FILE, a file that holds it)
  MORPH_HUNTER_WEB_CACHE        where fetched pages are kept (default: web-cache in the home folder)
  MORPH_HUNTER_WEB_CONTACT      a way to reach you, added to the User-Agent that sites see
  Search queries are made from what you tell it (what you own, what you do, where you are) and go to that service.

A language model is optional. Without one it works by its fixed rules.
  --provider <kind>    openai-compatible (any server that speaks that API, local ones included) or anthropic
  --base <address>     where the model server is, such as http://127.0.0.1:11434/v1
  --model <name>       which model to ask for
  The same can be set as MORPH_HUNTER_PROVIDER, MORPH_HUNTER_BASE_URL and MORPH_HUNTER_MODEL. A key goes in
  MORPH_HUNTER_API_KEY, or in a file named by MORPH_HUNTER_API_KEY_FILE, never on the command line.
  --json               (hunt) print the typed blocks as JSON instead of text
  --quiet              do not print the steps as they happen

With a model, tool servers you list in mcp.json in the home folder are started and their tools offered to it.
Each call to such a tool asks you first, with the exact request, unless you marked the server as trusted for
tools that only read.
`;

export type Args = { command: string; rest: string[]; flags: Record<string, string | true> };

export function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | true> = {}, rest: string[] = [];
  const takesValue = new Set(["workspace", "home", "corpus", "port", "seed", "n", "worlds", "split", "regime", "from", "truth", "out", "compare", "with", "careers", "length", "ranges-from", "model", "base", "provider", "timeout", "only"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [name, inline] = a.slice(2).split("=", 2);
      if (inline !== undefined) flags[name] = inline;
      else if (takesValue.has(name) && argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) flags[name] = argv[++i];
      else flags[name] = true;
    } else rest.push(a);
  }
  return { command: rest.shift() ?? "help", rest, flags };
}

export function homeDir(flags: Args["flags"]): string {
  return typeof flags.home === "string" ? path.resolve(flags.home) : process.env.MORPH_HUNTER_HOME ? path.resolve(process.env.MORPH_HUNTER_HOME) : path.join(os.homedir(), ".morph-hunter");
}

export function workspaceDir(flags: Args["flags"]): string {
  const name = typeof flags.workspace === "string" ? flags.workspace : "default";
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name)) throw new Error("a workspace name is letters, digits, dots, dashes and underscores");
  return path.join(homeDir(flags), "workspaces", name);
}

export const WEB_CAUTION = "Figures marked as found were read from web pages that a search service returned. Each is quoted from its page, and a page can be wrong or out of date: open the source before you rely on one.";
export const NO_SOURCES = "No sources are connected, so nothing can be checked against the world yet. Use --demo or --corpus <dir>, or set up a search service (MORPH_HUNTER_SEARXNG_URL or MORPH_HUNTER_BRAVE_KEY).";

/** Who gets the search queries, in a few words, for the line that tells the person so. */
function searchService(web: WebSourceOptions): string {
  const parts: string[] = [];
  if (web.searxng) parts.push(`the SearXNG instance at ${new URL(web.searxng.baseUrl).host}`);
  if (web.brave) parts.push("Brave Search");
  return parts.join(", then ");
}

export type Sources = {
  sources: SearchSource[];
  caution?: string;
  /** Said once at the start when the web is searched: where the queries go. */
  notice?: string;
  /** A search service is set up but was not asked for here. */
  webSkipped?: boolean;
};

/**
 * The sources for this run: the demo corpus, a folder, or the web through the search service the person set up.
 * With `web: false` the web is left out even when it is set up, for a caller that must not start requests.
 */
export function sourcesFrom(flags: Args["flags"], options: { env?: Record<string, string | undefined>; web?: boolean } = {}): Sources {
  if (flags.demo) return { sources: [new CorpusSource("demo", loadCorpus(DEMO_CORPUS))], caution: DEMO_CAUTION };
  if (typeof flags.corpus === "string") {
    const dir = path.resolve(flags.corpus);
    if (!fs.existsSync(dir)) throw new Error(`no folder ${dir}`);
    return { sources: [new CorpusSource(path.basename(dir), loadCorpus(dir))] };
  }
  const web = webSourceSettings(options.env ?? process.env);
  if (!web) return { sources: [] };
  if (options.web === false) return { sources: [], webSkipped: true };
  // Pages are kept beside the workspaces unless the person named a folder. With --memory nothing is written.
  const cacheDir = web.cacheDir ?? (flags.memory ? undefined : path.join(homeDir(flags), "web-cache"));
  return {
    sources: [webSource({ ...web, ...(cacheDir ? { cacheDir } : {}) })],
    caution: WEB_CAUTION,
    notice: `Web search is on. Search queries are made from what you tell me (what you own, what you do, where you are) and go to ${searchService(web)}; pages are then read from the sites it returns.`,
  };
}

export function openSession(flags: Args["flags"]): Session {
  // For commands that only read the workspace. No search is started from them, so the web is not set up.
  const { sources, caution } = sourcesFrom(flags, { web: false });
  return new Session({ dir: flags.memory ? null : workspaceDir(flags), sources, caution, learn: !flags["no-learn"] });
}

export type Opened = {
  session: Session; agent: Agent; sources: SearchSource[]; caution?: string;
  /** Lines for the person at the start: where searches go, and tool servers that could not be used. */
  notes: string[];
  /** Stops the tool servers that were started and closes the workspace. */
  close(): Promise<void>;
};

/** The session with whatever stands around it: the model the person set up, if any, and the tools. */
export async function openAgent(flags: Args["flags"], env: Record<string, string | undefined> = process.env): Promise<Opened> {
  // Settings are checked before the workspace is opened or anything is started, so a mistake in them leaves nothing open.
  const config = modelConfig(flags, env);
  const { sources, caution, notice } = sourcesFrom(flags, { env });
  // Tool servers are for a model to call. Without a model none is started.
  const mcp = config ? await import("../mcp/client.ts") : null;
  const servers = mcp ? mcp.readMcpConfig(path.join(homeDir(flags), "mcp.json")) : null;
  let provider: ModelProvider | null = null;
  if (config) provider = (await import("../model/providers/index.ts")).createProvider(config);
  const session = new Session({ dir: flags.memory ? null : workspaceDir(flags), sources, caution, learn: !flags["no-learn"] });
  // The built-in names are taken, so a connected tool can never stand in for one of them.
  let connected: Awaited<ReturnType<NonNullable<typeof mcp>["mcpTools"]>> | null = null;
  let agent: Agent;
  try {
    connected = mcp && servers ? await mcp.mcpTools(servers, { reserved: builtInTools().map((t) => t.name) }) : null;
    agent = new Agent({ session, provider, sources, ...(connected ? { tools: [...builtInTools(), ...connected.tools] } : {}) });
  } catch (e) {
    // Nothing that was started stays behind when the rest could not be.
    await connected?.close();
    session.close();
    throw e;
  }
  const notes = [...(notice ? [notice] : []), ...(connected?.problems ?? [])];
  if (connected && connected.tools.length > 0) notes.push(`${connected.tools.length} ${connected.tools.length === 1 ? "tool" : "tools"} from the tool servers in mcp.json ${connected.tools.length === 1 ? "is" : "are"} offered to the model. A call asks you first unless you marked its server as trusted for tools that only read.`);
  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await connected?.close();
    session.close();
  };
  return { session, agent, sources, ...(caution ? { caution } : {}), notes, close };
}

/** What is wrong with the sources right now, as lines for the person. Empty when all is well. */
export function sourceProblems(sources: SearchSource[]): string[] {
  return sources.flatMap((s) => (s.problems?.() ?? []).map((p) => `${p.part}: ${p.problem}`));
}

const out = (text: string): void => { process.stdout.write(text.endsWith("\n") ? text : text + "\n"); };
const stepPrinter = (quiet: boolean) => (quiet ? undefined : (s: Step): void => { process.stderr.write(`  · ${s.title}: ${s.detail}\n`); });
const eventPrinter = (quiet: boolean) => (quiet ? undefined : (e: AgentEvent): void => {
  if (e.type === "step") process.stderr.write(`  · ${e.step.title}: ${e.step.detail}\n`);
  else if (e.type === "tool") process.stderr.write(`  · ${e.name}: ${e.status}\n`);
  else if (e.type === "notice") process.stderr.write(`  ! ${e.text}\n`);
});

function show(turn: Turn): void { out("\n" + turn.markdown); }

/** Say what is wrong with the sources, on standard error, unless exactly that was said last time. */
function tellProblems(sources: SearchSource[], told = ""): string {
  const lines = sourceProblems(sources), now = lines.join("\n");
  if (now && now !== told) for (const line of lines) process.stderr.write(`  ! ${line}\n`);
  return now;
}

async function demo(flags: Args["flags"]): Promise<void> {
  const session = new Session({ dir: null, sources: [new CorpusSource("demo", loadCorpus(DEMO_CORPUS))], caution: DEMO_CAUTION });
  out(`${DEMO_CAUTION}\nThe person is invented too. Nothing is kept and no model is used.\n`);
  for (const line of DEMO_SCRIPT) {
    out(`\n${"─".repeat(78)}\n> ${line}\n`);
    show(await session.say(line, stepPrinter(flags.quiet === true)));
  }
}

async function chat(flags: Args["flags"]): Promise<void> {
  const { session, agent, sources, notes, close } = await openAgent(flags);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY === true });
  const known = session.store.profile.resources.length;
  out(known ? `Welcome back. I hold ${known} things about you; say "what do you know about me" to see them, or "look again".` : (await session.say("help")).text);
  if (flags.demo) out(`\n${DEMO_CAUTION}`);
  else if (sources.length === 0) out(`\n${NO_SOURCES}`);
  for (const note of notes) out(`\n${note}`);
  if (agent.provider) out(`\nLanguage model: ${agent.provider.model} (${agent.provider.local ? "on this machine or your network" : "a cloud service: what you type is sent to it"}).`);
  const on = eventPrinter(flags.quiet === true);
  // A request that waits for a yes is answered by the person at the keyboard, with the words yes or no and nothing else.
  const ask = (): void => {
    const a = agent.approvals.waiting()[0];
    if (a) out(`\nWaiting for you: ${a.summary}\nType yes to allow exactly this, once. Type no to decline. Anything else leaves it waiting.`);
  };
  ask();
  let told = "";
  rl.setPrompt("\n> ");
  rl.prompt();
  for await (const line of rl) {
    const said = line.trim();
    if (/^(exit|quit|bye)$/i.test(said)) break;
    try {
      const a = agent.approvals.waiting()[0];
      if (a && /^(yes|y|no|n)$/i.test(said)) show(await agent.decide(a.id, a.hash, /^y/i.test(said), on));
      else if (said) show(await agent.say(line, on));
      told = tellProblems(sources, told);
      ask();
    } catch (e) { out(`Something went wrong: ${(e as Error).message}`); }
    rl.prompt();
  }
  rl.close();
  await close();
}

async function once(args: Args): Promise<void> {
  const message = args.rest.join(" ").trim();
  if (!message) throw new Error("say something about yourself: hunter hunt \"I have £2,000 and ten hours a week...\"");
  const { agent, sources, notes, close } = await openAgent(args.flags);
  try {
    for (const note of notes) process.stderr.write(`${note}\n`);
    const turn = await agent.say(message, eventPrinter(args.flags.quiet === true || args.flags.json === true));
    if (args.flags.json) out(JSON.stringify({ kind: turn.kind, text: turn.text, blocks: turn.blocks }, null, 2));
    else show(turn);
    tellProblems(sources);
  } finally {
    await close();
  }
}

async function forecasts(args: Args): Promise<void> {
  const session = openSession(args.flags);
  if (args.command === "resolve") {
    const [id, raw] = args.rest;
    if (!id || raw === undefined) throw new Error("hunter resolve <forecast id> <yes|no|number>");
    const outcome = /^(yes|true|y)$/i.test(raw) ? true : /^(no|false|n)$/i.test(raw) ? false : Number(raw);
    if (typeof outcome === "number" && !Number.isFinite(outcome)) throw new Error("the outcome is yes, no or a number");
    session.forecasts.resolve(id, outcome, args.rest.slice(2).join(" ") || undefined);
    out(`Recorded. It cannot be changed afterwards.`);
  }
  show(await session.say("what did you predict"));
  session.close();
}

/**
 * The model the person set up, asked for each thing the system needs of one. Returns the exit code: 1 when a case
 * failed, so that a script can tell. It opens no workspace of the person's, starts no tool server and searches nothing.
 */
export async function checkModelCommand(flags: Args["flags"], env: Record<string, string | undefined> = process.env, provided?: ModelProvider, print: (text: string) => void = out): Promise<number> {
  const { checkModel, checkText, caseLine, CHECK_CASES } = await import("../harness/check-model.ts");
  let provider = provided ?? null;
  if (!provider) {
    const config = modelConfig(flags, env);
    if (!config) throw new Error("No language model is set up, so there is nothing to check. Name one with --provider, --base and --model (or MORPH_HUNTER_PROVIDER, MORPH_HUNTER_BASE_URL and MORPH_HUNTER_MODEL); `hunter help` has the details.");
    provider = (await import("../model/providers/index.ts")).createProvider(config);
  }
  const limit = flags.timeout === undefined ? 300 : Number(flags.timeout);
  if (!Number.isFinite(limit) || limit < 5 || limit > 3600) throw new Error("--timeout is a number of seconds between 5 and 3600");
  const known = CHECK_CASES.map((c) => c.id);
  const only = typeof flags.only === "string" ? flags.only.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
  const unknown = (only ?? []).filter((id) => !known.includes(id));
  if (unknown.length || (only && only.length === 0)) throw new Error(`--only takes case names separated by commas. The cases are: ${known.join(", ")}.`);
  const quiet = flags.quiet === true || flags.json === true;
  if (!quiet) {
    print(`Checking "${provider.model}". About fifteen short requests go to the model server and nowhere else.`);
    print(provider.local ? "The server is on this machine or your network." : "The server is a cloud service: it is sent an invented person's details and documents that ship with the repository, nothing of yours, and it may charge for the requests.");
    print("");
  }
  const report = await checkModel(provider, { corpus: DEMO_CORPUS, timeoutMs: limit * 1000, ...(only ? { only } : {}), ...(quiet ? {} : { on: (c) => print(caseLine(c)) }) });
  if (flags.json) print(JSON.stringify(report, null, 2));
  else if (quiet) print(checkText(report));
  else print("\n" + checkText(report, false));
  if (typeof flags.out === "string") {
    const file = path.resolve(flags.out);
    fs.writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
    if (!flags.json) print(`The result is in ${file}. It holds no key and no address.`);
  }
  return report.failed ? 1 : 0;
}

function verifyLog(flags: Args["flags"]): void {
  const file = path.join(workspaceDir(flags), "events.jsonl");
  if (!fs.existsSync(file)) { out(`No history at ${file}.`); return; }
  const log = new EventLog(file); // throws if the chain is broken
  out(`${log.length} events at ${file}: the chain is intact.`);
  log.close();
}

export async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  try {
    switch (args.command) {
      case "demo": await demo(args.flags); break;
      case "chat": await chat(args.flags); break;
      case "hunt": await once(args); break;
      case "forecasts": case "resolve": await forecasts(args); break;
      case "lessons": { const session = openSession(args.flags); show(await session.say("what have you learned")); session.close(); break; }
      case "verify-log": verifyLog(args.flags); break;
      case "serve": { const { serve } = await import("../server/main.ts"); await serve(args); break; }
      case "mcp": { const { serveMcp } = await import("../mcp/main.ts"); await serveMcp(args); break; }
      case "bench": { const { bench } = await import("../../bench/run.ts"); await bench(args); break; }
      case "check-model": return await checkModelCommand(args.flags);
      case "help": case "--help": case "-h": out(USAGE); break;
      default: out(`Unknown command "${args.command}".\n\n${USAGE}`); return 2;
    }
    return 0;
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
}

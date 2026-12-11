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
import { modelConfig } from "../model/config.ts";
import type { ModelProvider } from "../model/types.ts";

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
  hunter verify-log [options]         check that the workspace's history has not been altered
  hunter serve [options]              the workspace in a browser, on this machine only
  hunter mcp [options]                serve the kernel's tools to another agent over stdio
  hunter bench [options]              the benchmark on synthetic worlds

Options
  --workspace <name>   which workspace to use (default "default")
  --home <dir>         where workspaces are kept (default ~/.morph-hunter, or MORPH_HUNTER_HOME)
  --corpus <dir>       a folder of documents to search instead of the web
  --demo               use the synthetic corpus shipped with the repository
  --memory             keep nothing on disk
  --port <n>           (serve) the port on this machine (default 4319; 0 picks a free one)

A language model is optional. Without one it works by its fixed rules.
  --provider <kind>    openai-compatible (any server that speaks that API, local ones included) or anthropic
  --base <address>     where the model server is, such as http://127.0.0.1:11434/v1
  --model <name>       which model to ask for
  The same can be set as MORPH_HUNTER_PROVIDER, MORPH_HUNTER_BASE_URL and MORPH_HUNTER_MODEL. A key goes in
  MORPH_HUNTER_API_KEY, or in a file named by MORPH_HUNTER_API_KEY_FILE, never on the command line.
  --json               (hunt) print the typed blocks as JSON instead of text
  --quiet              do not print the steps as they happen
`;

export type Args = { command: string; rest: string[]; flags: Record<string, string | true> };

export function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | true> = {}, rest: string[] = [];
  const takesValue = new Set(["workspace", "home", "corpus", "port", "seed", "n", "worlds", "split", "out", "model", "base", "provider"]);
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

export function sourcesFrom(flags: Args["flags"]): { sources: SearchSource[]; caution?: string } {
  if (flags.demo) return { sources: [new CorpusSource("demo", loadCorpus(DEMO_CORPUS))], caution: DEMO_CAUTION };
  if (typeof flags.corpus === "string") {
    const dir = path.resolve(flags.corpus);
    if (!fs.existsSync(dir)) throw new Error(`no folder ${dir}`);
    return { sources: [new CorpusSource(path.basename(dir), loadCorpus(dir))] };
  }
  return { sources: [] };
}

export function openSession(flags: Args["flags"]): Session {
  const { sources, caution } = sourcesFrom(flags);
  return new Session({ dir: flags.memory ? null : workspaceDir(flags), sources, caution });
}

export type Opened = { session: Session; agent: Agent; sources: SearchSource[]; caution?: string };

/** The session with whatever stands around it: the model the person set up, if any, and the tools. */
export async function openAgent(flags: Args["flags"]): Promise<Opened> {
  const { sources, caution } = sourcesFrom(flags);
  // Settings are checked before the workspace is opened, so a mistake in them leaves nothing open.
  const config = modelConfig(flags, process.env);
  let provider: ModelProvider | null = null;
  if (config) provider = (await import("../model/providers/index.ts")).createProvider(config);
  const session = new Session({ dir: flags.memory ? null : workspaceDir(flags), sources, caution });
  const agent = new Agent({ session, provider, sources });
  return { session, agent, sources, ...(caution ? { caution } : {}) };
}

const out = (text: string): void => { process.stdout.write(text.endsWith("\n") ? text : text + "\n"); };
const stepPrinter = (quiet: boolean) => (quiet ? undefined : (s: Step): void => { process.stderr.write(`  · ${s.title}: ${s.detail}\n`); });
const eventPrinter = (quiet: boolean) => (quiet ? undefined : (e: AgentEvent): void => {
  if (e.type === "step") process.stderr.write(`  · ${e.step.title}: ${e.step.detail}\n`);
  else if (e.type === "tool") process.stderr.write(`  · ${e.name}: ${e.status}\n`);
  else if (e.type === "notice") process.stderr.write(`  ! ${e.text}\n`);
});

function show(turn: Turn): void { out("\n" + turn.markdown); }

async function demo(flags: Args["flags"]): Promise<void> {
  const session = new Session({ dir: null, sources: [new CorpusSource("demo", loadCorpus(DEMO_CORPUS))], caution: DEMO_CAUTION });
  out(`${DEMO_CAUTION}\nThe person is invented too. Nothing is kept and no model is used.\n`);
  for (const line of DEMO_SCRIPT) {
    out(`\n${"─".repeat(78)}\n> ${line}\n`);
    show(await session.say(line, stepPrinter(flags.quiet === true)));
  }
}

async function chat(flags: Args["flags"]): Promise<void> {
  const { session, agent } = await openAgent(flags);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY === true });
  const known = session.store.profile.resources.length;
  out(known ? `Welcome back. I hold ${known} things about you; say "what do you know about me" to see them, or "look again".` : (await session.say("help")).text);
  if (flags.demo) out(`\n${DEMO_CAUTION}`);
  else if (typeof flags.corpus !== "string") out("\nNo sources are connected, so nothing can be checked against the world yet. Use --demo or --corpus <dir>.");
  if (agent.provider) out(`\nLanguage model: ${agent.provider.model} (${agent.provider.local ? "on this machine or your network" : "a cloud service: what you type is sent to it"}).`);
  const on = eventPrinter(flags.quiet === true);
  // A request that waits for a yes is answered by the person at the keyboard, with the words yes or no and nothing else.
  const ask = (): void => {
    const a = agent.approvals.waiting()[0];
    if (a) out(`\nWaiting for you: ${a.summary}\nType yes to allow exactly this, once. Type no to decline. Anything else leaves it waiting.`);
  };
  ask();
  rl.setPrompt("\n> ");
  rl.prompt();
  for await (const line of rl) {
    const said = line.trim();
    if (/^(exit|quit|bye)$/i.test(said)) break;
    try {
      const a = agent.approvals.waiting()[0];
      if (a && /^(yes|y|no|n)$/i.test(said)) show(await agent.decide(a.id, a.hash, /^y/i.test(said), on));
      else if (said) show(await agent.say(line, on));
      ask();
    } catch (e) { out(`Something went wrong: ${(e as Error).message}`); }
    rl.prompt();
  }
  rl.close();
  session.close();
}

async function once(args: Args): Promise<void> {
  const message = args.rest.join(" ").trim();
  if (!message) throw new Error("say something about yourself: hunter hunt \"I have £2,000 and ten hours a week...\"");
  const { session, agent } = await openAgent(args.flags);
  const turn = await agent.say(message, eventPrinter(args.flags.quiet === true || args.flags.json === true));
  if (args.flags.json) out(JSON.stringify({ kind: turn.kind, text: turn.text, blocks: turn.blocks }, null, 2));
  else show(turn);
  session.close();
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
      case "verify-log": verifyLog(args.flags); break;
      case "serve": { const { serve } = await import("../server/main.ts"); await serve(args); break; }
      case "mcp": { const { serveMcp } = await import("../mcp/main.ts"); await serveMcp(args); break; }
      case "bench": { const { bench } = await import("../../bench/run.ts"); await bench(args); break; }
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

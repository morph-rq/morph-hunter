// A yes from the person, bound to one exact payload. An approval names the tool and carries the hash of its
// arguments; it can be used once, for those arguments and no others. If anything about the call changes, the
// hash changes and the old yes does not cover it.
//
// Only the person decides. The agent can request an approval and can see that one is waiting; nothing a model
// writes, and nothing read from a page or a file, reaches decide().

import { sha256, stableStringify } from "../core/util.ts";
import type { EventLog, Clock } from "../store/log.ts";
import { systemClock } from "../store/log.ts";
import type { Effect } from "./permissions.ts";
import { visible } from "../mcp/text.ts";

export type ApprovalStatus = "waiting" | "approved" | "declined" | "used" | "expired";

export type Approval = {
  id: string;
  tool: string;
  effect: Effect;
  arguments: Record<string, unknown>;
  /** Hash of the tool's name and its exact arguments. */
  hash: string;
  /**
   * What the person is shown: one line on what the yes would do, then every argument of the call, whole. It is built
   * here from the arguments and from nothing else, so no tool can leave part of its own request out of it.
   */
  summary: string;
  status: ApprovalStatus;
  at: string;
  decidedAt?: string;
};

export const payloadHash = (tool: string, args: Record<string, unknown>): string => sha256(stableStringify({ tool, arguments: args }));

/** The most text a person is asked to read for one yes. A call that needs more is not asked for at all. */
export const MAX_APPROVAL_CHARS = 4000;
const MAX_ACTION_CHARS = 300;

/** A call that cannot be shown whole. Nothing is recorded for it and nothing waits. */
export class TooLongToShow extends Error {
  readonly length: number;
  constructor(length: number) {
    super(`the request is ${length} characters long and at most ${MAX_APPROVAL_CHARS} can be shown in full`);
    this.name = "TooLongToShow";
    this.length = length;
  }
}

/**
 * Every argument of a call, whole, as the person is shown it. Nothing is cut, and nothing is left that cannot be
 * seen: a character that draws nothing or would drive a terminal is written as its code. A long value, or one of
 * several lines, is set off with a mark on each line, so text inside one argument cannot pass for another argument.
 */
export function payloadText(args: Record<string, unknown>): string {
  const names = Object.keys(args).sort();
  if (names.length === 0) return "It carries no arguments.";
  return names.map((name) => {
    const value = args[name];
    const text = visible(typeof value === "string" ? value : stableStringify(value));
    const label = visible(name).replace(/\n/g, "\\n");
    if (text === "") return `${label}: (empty)`;
    if (!text.includes("\n") && text.length <= 100) return `${label}: ${text}`;
    return `${label} (${text.length} characters, each line marked):\n${text.split("\n").map((line) => `  | ${line}`).join("\n")}`;
  }).join("\n");
}

/** The whole text for one request: what it would do on one line, then the arguments. Throws when it cannot be shown whole. */
export function approvalText(action: string, args: Record<string, unknown>): string {
  const line = visible(action).replace(/\s+/g, " ").trim();
  const text = `${line.length > MAX_ACTION_CHARS ? `${line.slice(0, MAX_ACTION_CHARS)}…` : line}\n\n${payloadText(args)}`;
  if (text.length > MAX_APPROVAL_CHARS) throw new TooLongToShow(text.length);
  return text;
}

/** How long a request waits before it lapses. An old yes should not act on a changed world. */
export const APPROVAL_TTL_MS = 24 * 3600 * 1000;

/**
 * A request read back from the log. One written before the arguments were shown whole may hold a shortened text, so
 * the text is built again from the stored arguments; a request that cannot be shown whole comes back lapsed.
 */
function restored(d: Approval): Approval {
  const args = d.arguments ?? {};
  const action = String(d.summary ?? "").split("\n")[0] ?? "";
  try {
    const shown = payloadText(args);
    return { ...d, summary: String(d.summary ?? "").endsWith(`\n\n${shown}`) ? d.summary : approvalText(action, args), status: "waiting" };
  } catch {
    return { ...d, summary: `${action.slice(0, MAX_ACTION_CHARS)}\n\nThis request is too long to show in full, so it has lapsed.`, status: "expired" };
  }
}

export class Approvals {
  private readonly items = new Map<string, Approval>();
  private readonly log: EventLog | null;
  private readonly clock: Clock;

  constructor(log: EventLog | null = null, clock: Clock = log?.clock ?? systemClock) {
    this.log = log;
    this.clock = clock;
    for (const e of log?.replay({ prefix: "approval." }) ?? []) {
      const d = e.data as Approval & { id: string; decision?: "approved" | "declined" };
      if (e.type === "approval.requested") this.items.set(d.id, restored(d));
      else {
        const a = this.items.get(d.id);
        if (!a) continue;
        if (e.type === "approval.decided") { a.status = d.decision!; a.decidedAt = e.at; }
        else if (e.type === "approval.used") a.status = "used";
      }
    }
  }

  private expire(a: Approval): Approval {
    if ((a.status === "waiting" || a.status === "approved") && Date.parse(this.clock()) - Date.parse(a.at) > APPROVAL_TTL_MS) a.status = "expired";
    return a;
  }

  /**
   * Ask the person. `action` is one line on what the call would do; the arguments are added here, whole. A call
   * too long to show whole throws TooLongToShow and leaves nothing waiting. Asking twice for the same payload
   * while the first request waits returns the first.
   */
  request(tool: string, effect: Effect, args: Record<string, unknown>, action: string): Approval {
    const hash = payloadHash(tool, args);
    for (const a of this.items.values()) if (a.hash === hash && this.expire(a).status === "waiting") return a;
    const summary = approvalText(action, args);
    const at = this.clock();
    const a: Approval = { id: `ap_${sha256(hash + at + this.items.size).slice(0, 12)}`, tool, effect, arguments: JSON.parse(JSON.stringify(args)) as Record<string, unknown>, hash, summary, status: "waiting", at };
    this.items.set(a.id, a);
    this.log?.append("approval.requested", a, "agent", at);
    return a;
  }

  /** The person's answer. The hash must be the one they were shown. */
  decide(id: string, hash: string, approve: boolean): Approval {
    const a = this.items.get(id);
    if (!a) throw new Error("there is no such request");
    this.expire(a);
    if (a.status !== "waiting") throw new Error(`that request is ${a.status}, not waiting`);
    if (a.hash !== hash) throw new Error("the request is not the one that was shown: the payload hash differs");
    a.status = approve ? "approved" : "declined";
    a.decidedAt = this.clock();
    this.log?.append("approval.decided", { id, decision: a.status }, "user", a.decidedAt);
    return a;
  }

  /** Spend an approval: it must be approved, unused, and for exactly this tool and these arguments. */
  use(id: string, tool: string, args: Record<string, unknown>): Approval {
    const a = this.items.get(id);
    if (!a) throw new Error("there is no such request");
    this.expire(a);
    if (a.status !== "approved") throw new Error(`that request is ${a.status}, not approved`);
    if (a.hash !== payloadHash(tool, args)) throw new Error("the approval is for a different payload");
    a.status = "used";
    this.log?.append("approval.used", { id }, "system");
    return a;
  }

  get(id: string): Approval | undefined { const a = this.items.get(id); return a ? this.expire(a) : undefined; }
  waiting(): Approval[] { return [...this.items.values()].filter((a) => this.expire(a).status === "waiting"); }
}

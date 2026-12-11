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

export type ApprovalStatus = "waiting" | "approved" | "declined" | "used" | "expired";

export type Approval = {
  id: string;
  tool: string;
  effect: Effect;
  arguments: Record<string, unknown>;
  /** Hash of the tool's name and its exact arguments. */
  hash: string;
  /** What the yes would do, in words built by the host from the arguments. */
  summary: string;
  status: ApprovalStatus;
  at: string;
  decidedAt?: string;
};

export const payloadHash = (tool: string, args: Record<string, unknown>): string => sha256(stableStringify({ tool, arguments: args }));

/** How long a request waits before it lapses. An old yes should not act on a changed world. */
export const APPROVAL_TTL_MS = 24 * 3600 * 1000;

export class Approvals {
  private readonly items = new Map<string, Approval>();
  private readonly log: EventLog | null;
  private readonly clock: Clock;

  constructor(log: EventLog | null = null, clock: Clock = log?.clock ?? systemClock) {
    this.log = log;
    this.clock = clock;
    for (const e of log?.replay({ prefix: "approval." }) ?? []) {
      const d = e.data as Approval & { id: string; decision?: "approved" | "declined" };
      if (e.type === "approval.requested") this.items.set(d.id, { ...d, status: "waiting" });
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

  /** Ask the person. Asking twice for the same payload while the first request waits returns the first. */
  request(tool: string, effect: Effect, args: Record<string, unknown>, summary: string): Approval {
    const hash = payloadHash(tool, args);
    for (const a of this.items.values()) if (a.hash === hash && this.expire(a).status === "waiting") return a;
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

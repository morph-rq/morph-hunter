// What the person told us about a specific opportunity's inputs. Kept apart from the profile because it is about
// the opportunity, not about them, and kept under a key that survives the opportunity being discovered again.

import type { EventLog } from "../store/log.ts";
import type { Genome } from "../genome/types.ts";
import { setQuantity } from "../genome/ops.ts";

export type Answer = { key: string; value: number; note: string; at: string };

/** The key for one input of one opportunity. A joined plan's inputs are kept under the plan each came from. */
export function answerKey(genome: Genome, name: string): string {
  const parts = genome.lineage.bindings;
  const dot = name.indexOf(".");
  // Only a joined plan's inputs carry a prefix, and its lineage says which plan each prefix came from.
  if (parts && dot > 0 && parts[name.slice(0, dot)]) return `${parts[name.slice(0, dot)]}:${name.slice(dot + 1)}`;
  return `${genome.lineage.template ?? genome.id}:${name}`;
}

export class Answers {
  private readonly log: EventLog | null;
  private readonly byKey = new Map<string, Answer>();

  constructor(log: EventLog | null = null) {
    this.log = log;
    for (const e of log?.replay({ types: ["answer.set"] }) ?? []) {
      const a = e.data as Omit<Answer, "at">;
      this.byKey.set(a.key, { ...a, at: e.at });
    }
  }

  set(key: string, value: number, note: string): Answer {
    if (!Number.isFinite(value)) throw new Error("an answer must be a number");
    const at = this.log ? this.log.append("answer.set", { key, value, note }, "user").at : new Date().toISOString();
    const answer = { key, value, note, at };
    this.byKey.set(key, answer);
    return answer;
  }

  get(key: string): Answer | undefined { return this.byKey.get(key); }
  all(): Answer[] { return [...this.byKey.values()]; }

  /** Fix every input the person has given a figure for. Their figure replaces any assumption or research. */
  apply(genome: Genome): { genome: Genome; applied: string[] } {
    let g = genome;
    const applied: string[] = [];
    for (const [name, q] of Object.entries(genome.quantities)) {
      if (q.formula !== undefined) continue;
      const a = this.byKey.get(answerKey(genome, name));
      if (!a) continue;
      // Keep the lineage: setQuantity changes only the quantity and the id.
      g = setQuantity(g, name, a.value, a.note);
      applied.push(name);
    }
    return { genome: g, applied };
  }
}

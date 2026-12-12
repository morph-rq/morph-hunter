// What the person's own tests came to. Kept with their answers about an opportunity, under the same key, so a
// result survives the opportunity being discovered again and reaches a joined plan through the part it came from.

import type { EventLog } from "../store/log.ts";
import type { Genome } from "../genome/types.ts";
import { invalidResult, withResults, type SkippedResult, type TestResult, type Tested } from "../genome/tested.ts";
import { answerKey } from "./answers.ts";

export type RecordedResult = { id: string; key: string; result: TestResult; experiment?: string; note: string; at: string };

export class Results {
  private readonly log: EventLog | null;
  private readonly byKey = new Map<string, RecordedResult[]>();
  /** What was last taken back for each input, so that taking it back can be undone. */
  private readonly gone = new Map<string, RecordedResult[]>();
  private count = 0;

  constructor(log: EventLog | null = null) {
    this.log = log;
    for (const e of log?.replay({ types: ["test.result", "test.withdrawn", "test.restored"] }) ?? []) {
      if (e.type === "test.withdrawn") { this.drop((e.data as { key: string }).key); continue; }
      if (e.type === "test.restored") { this.bringBack((e.data as { key: string }).key); continue; }
      const r = e.data as Omit<RecordedResult, "at">;
      this.keep({ ...r, at: e.at });
    }
  }

  private keep(r: RecordedResult): void {
    this.byKey.set(r.key, [...(this.byKey.get(r.key) ?? []), r]);
    this.count++;
  }

  /** Record one result. Several results for one input add up: thirty people asked, then thirty more. */
  add(key: string, result: TestResult, note: string, experiment?: string): RecordedResult {
    const bad = invalidResult(result);
    if (bad) throw new Error(bad);
    const id = `t_${this.count + 1}`;
    const data = { id, key, result, note, ...(experiment ? { experiment } : {}) };
    const at = this.log ? this.log.append("test.result", data, "user").at : new Date().toISOString();
    const recorded = { ...data, at };
    this.keep(recorded);
    return recorded;
  }

  private drop(key: string): number {
    const had = this.byKey.get(key) ?? [];
    if (had.length) this.gone.set(key, had);
    this.byKey.delete(key);
    return had.length;
  }
  private bringBack(key: string): number {
    const back = this.gone.get(key) ?? [];
    if (back.length) this.byKey.set(key, [...back, ...(this.byKey.get(key) ?? [])]);
    this.gone.delete(key);
    return back.length;
  }

  /** Take back every result for one input, for a figure that was reported wrongly. Returns how many went. */
  withdraw(key: string, actor = "user"): number {
    if ((this.byKey.get(key)?.length ?? 0) === 0) return 0;
    this.log?.append("test.withdrawn", { key }, actor);
    return this.drop(key);
  }

  /** Put back the results last taken back for one input. Returns how many came back. */
  restore(key: string, actor = "user"): number {
    if ((this.gone.get(key)?.length ?? 0) === 0) return 0;
    this.log?.append("test.restored", { key }, actor);
    return this.bringBack(key);
  }

  get(key: string): RecordedResult[] { return this.byKey.get(key) ?? []; }
  all(): RecordedResult[] { return [...this.byKey.values()].flat(); }

  /** Update every input the person has tested. Call it on a genome whose inputs already carry what the sources say. */
  apply(genome: Genome): { genome: Genome; tested: Tested[]; skipped: SkippedResult[] } {
    const found: { quantity: string; result: TestResult }[] = [];
    for (const [name, q] of Object.entries(genome.quantities)) {
      if (q.formula !== undefined) continue;
      for (const r of this.byKey.get(answerKey(genome, name)) ?? []) found.push({ quantity: name, result: r.result });
    }
    return withResults(genome, found);
  }
}

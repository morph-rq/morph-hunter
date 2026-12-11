// The event log: the one thing that is persisted. Append-only JSON lines, each event chained to the one before by
// hash, so that any later state is a replay and any edit of history shows. See docs/adr/0003-event-log.md.

import fs from "node:fs";
import path from "node:path";
import { sha256, stableStringify } from "../core/util.ts";

export type Event<T = unknown> = {
  seq: number;
  type: string;
  /** ISO time the event was recorded. */
  at: string;
  /** Who caused it: "user", "system", "agent", a role or a tool name. */
  actor: string;
  data: T;
  prev: string;
  hash: string;
};

export type Clock = () => string;
export const systemClock: Clock = () => new Date().toISOString();
const GENESIS = "0".repeat(64);

function hashOf(e: Omit<Event, "hash">): string {
  return sha256(stableStringify([e.seq, e.type, e.at, e.actor, e.data, e.prev]));
}

export class EventLog {
  private events: Event[] = [];
  private fd: number | null = null;
  readonly file: string | null;
  clock: Clock;

  /** `file` null keeps the log in memory. An existing file is read and its chain checked before anything is added. */
  constructor(file: string | null = null, clock: Clock = systemClock) {
    this.file = file;
    this.clock = clock;
    if (file) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (fs.existsSync(file)) {
        const text = fs.readFileSync(file, "utf8");
        const lines = text.split("\n").filter((l) => l.trim() !== "");
        lines.forEach((line, i) => {
          let e: Event;
          try { e = JSON.parse(line) as Event; } catch { throw new Error(`event log ${file}: line ${i + 1} is not JSON`); }
          this.events.push(e);
        });
        const check = this.verify();
        if (!check.ok) throw new Error(`event log ${file}: the chain is broken at event ${check.brokenAt}: ${check.reason}`);
      }
      this.fd = fs.openSync(file, "a");
    }
  }

  append<T>(type: string, data: T, actor = "system", at: string = this.clock()): Event<T> {
    const last = this.events[this.events.length - 1];
    if (last && at < last.at) at = last.at; // time never runs backwards within a log
    const partial = { seq: this.events.length, type, at, actor, data: JSON.parse(JSON.stringify(data)) as T, prev: last ? last.hash : GENESIS };
    const event: Event<T> = { ...partial, hash: hashOf(partial) };
    if (this.fd !== null) {
      fs.writeSync(this.fd, JSON.stringify(event) + "\n");
      fs.fsyncSync(this.fd);
    }
    this.events.push(event);
    return event;
  }

  get length(): number { return this.events.length; }

  /** Events in order. `asOf` keeps only what had been recorded by that time: the log as it stood then. */
  replay(filter: { asOf?: string; types?: string[]; prefix?: string } = {}): Event[] {
    return this.events.filter((e) =>
      (filter.asOf === undefined || e.at <= filter.asOf) &&
      (filter.types === undefined || filter.types.includes(e.type)) &&
      (filter.prefix === undefined || e.type.startsWith(filter.prefix)));
  }

  verify(): { ok: true } | { ok: false; brokenAt: number; reason: string } {
    let prev = GENESIS;
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i];
      if (e.seq !== i) return { ok: false, brokenAt: i, reason: "sequence number out of order" };
      if (e.prev !== prev) return { ok: false, brokenAt: i, reason: "does not follow the event before it" };
      const { hash, ...rest } = e;
      if (hashOf(rest) !== hash) return { ok: false, brokenAt: i, reason: "content does not match its hash" };
      prev = hash;
    }
    return { ok: true };
  }

  close(): void {
    if (this.fd !== null) { fs.closeSync(this.fd); this.fd = null; }
  }
}

/** A clock that returns set times, for tests and point-in-time runs. */
export function fixedClock(start: string, stepMs = 1000): Clock & { set(at: string): void } {
  let t = Date.parse(start);
  const clock = ((): string => { const at = new Date(t).toISOString(); t += stepMs; return at; }) as Clock & { set(at: string): void };
  clock.set = (at: string): void => { t = Date.parse(at); };
  return clock;
}

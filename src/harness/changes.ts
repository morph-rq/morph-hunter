// What a tool run for a model changed or removed, written down so that the person can put it back. A change by a
// model is made without the person being asked (permission "write-local" is allowed by default), so each one is
// recorded with what is needed to reverse it, the person is told in the same turn, and "undo" reverses the latest.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { Session } from "../session/session.ts";
import { count, list } from "../report/format.ts";

export type FileChange = { kind: "file"; path: string; /** Version id of what was there before; null when there was no file. */ before: string | null; /** Version id of what was written. */ after: string };
export type Change =
  | FileChange
  | { kind: "profile"; tag: string; label: string }
  | { kind: "tests"; key: string; count: number }
  | { kind: "questions"; ids: string[] };

/** The largest file a copy is kept of. A larger file is never replaced. */
export const MAX_KEEP = 20_000_000;

export const versionOf = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");
const versions = (session: Session): string | null => (session.dir === null ? null : path.join(session.dir, "versions"));

/**
 * Keep a copy of a file's content, named by its hash, beside the workspace's files and outside them: the file tools
 * a model has cannot list, read or replace it.
 */
export function keep(session: Session, bytes: Buffer): string {
  const dir = versions(session);
  if (!dir) throw new Error("this workspace keeps nothing on disk");
  const id = versionOf(bytes), file = path.join(dir, id);
  fs.mkdirSync(dir, { recursive: true });
  // A copy that is there but is not what its name says (cut short by a crash, or edited) is written again.
  if (kept(session, id) === null) {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, file);
  }
  return id;
}

/** A kept copy, or null when it is not there or is not what its name says. */
export function kept(session: Session, id: string): Buffer | null {
  const dir = versions(session);
  if (!dir || !/^[0-9a-f]{64}$/.test(id)) return null;
  try {
    const bytes = fs.readFileSync(path.join(dir, id));
    return versionOf(bytes) === id ? bytes : null;
  } catch { return null; }
}

/** What a session holds that a tool could take away. */
export type Held = { tags: Map<string, string>; tests: Map<string, number>; skipped: Set<string> };

export function held(session: Session): Held {
  const tests = new Map<string, number>();
  for (const r of session.results.all()) tests.set(r.key, (tests.get(r.key) ?? 0) + 1);
  return { tags: new Map(session.store.profile.resources.map((r) => [r.tag, r.label])), tests, skipped: new Set(session.skipped) };
}

/** What was held before and is gone now. Found by looking, so a tool need not report it for it to be written down. */
export function lost(before: Held, session: Session): Change[] {
  const now = held(session), out: Change[] = [];
  for (const [tag, label] of before.tags) if (!now.tags.has(tag)) out.push({ kind: "profile", tag, label });
  for (const [key, n] of before.tests) if (!now.tests.has(key)) out.push({ kind: "tests", key, count: n });
  const ids = [...now.skipped].filter((id) => !before.skipped.has(id));
  if (ids.length) out.push({ kind: "questions", ids });
  return out;
}

const said = (c: Change): string =>
  // The name is in quotes, which a file name here cannot hold, so that where it ends cannot be mistaken.
  c.kind === "file" ? (c.before === null ? `wrote a new file, "${c.path}"` : `replaced the file "${c.path}"`)
  : c.kind === "profile" ? `removed "${c.label}" from what I hold about you`
  : c.kind === "tests" ? `took back ${c.count === 1 ? "a test result" : `${count(c.count)} test results`}`
  : `stopped asking ${c.ids.length === 1 ? "an open question" : `${count(c.ids.length)} open questions`}`;

/** One line for the person, in the turn the changes were made. */
export function notice(changes: Change[]): string {
  if (changes.length === 0) return "";
  const what = list(changes.map(said));
  return `Changed this turn: ${what}. Say "undo" to reverse ${changes.length === 1 ? "it" : "the last of these"}.`;
}

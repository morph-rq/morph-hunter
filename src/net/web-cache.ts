// What the web source keeps between requests: pages, robots files and search results, so that the same thing is
// not asked of a site twice. Entries are JSON files in one folder, named by a hash of what they hold the answer
// to. Without a folder the cache lives in memory only, for as long as the source does.
//
// The cache is a convenience and never a reason to fail: a file that cannot be read or written is passed over.
// Only files this module named itself are ever removed, so a folder that also holds other things is safe.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export type CacheKind = "page" | "robots" | "search" | "rest";

type Entry = { v: 1; kind: CacheKind; /** Hash of the whole key, to tell a damaged or foreign file from a real entry. */ hash: string; at: number; value: unknown };

const OURS = /^(?:page|robots|search|rest)-[0-9a-f]{32}\.json$/;
const OUR_TEMP = /^(?:page|robots|search|rest)-[0-9a-f]{32}\.json\.\d+\.\d+\.tmp$/;
const MAX_FILE_BYTES = 4_000_000;

export type WebCacheOptions = { /** Files kept on disk before the oldest are removed. */ maxEntries?: number; /** Entries kept in memory. */ maxMemory?: number };

export class WebCache {
  readonly dir: string | null;
  private readonly maxEntries: number;
  private readonly maxMemory: number;
  private readonly memory = new Map<string, Entry>();
  /** File name to the time its entry was made. Read from the folder at the first write. */
  private files: Map<string, number> | null = null;
  private counter = 0;
  /** Why the folder could not be used, when it could not. The source goes on without it. */
  problem: string | null = null;

  constructor(dir: string | null, options: WebCacheOptions = {}) {
    this.dir = dir === null ? null : path.resolve(dir);
    this.maxEntries = Math.max(1, options.maxEntries ?? 2000);
    this.maxMemory = Math.max(1, options.maxMemory ?? 300);
  }

  /** The file an entry is kept in. Lower-case letters, digits, a dash and a dot: a valid name on every system. */
  static fileName(kind: CacheKind, key: string): string {
    return `${kind}-${createHash("sha256").update(`${kind}\n${key}`, "utf8").digest("hex").slice(0, 32)}.json`;
  }
  private static hash(kind: CacheKind, key: string): string {
    return createHash("sha256").update(`${kind}\n${key}`, "utf8").digest("hex");
  }

  private remember(name: string, entry: Entry): void {
    this.memory.delete(name);
    this.memory.set(name, entry);
    while (this.memory.size > this.maxMemory) this.memory.delete(this.memory.keys().next().value!);
  }

  /** The entry for a key and when it was made, or null. A file that is damaged or is not this entry is as good as absent. */
  get<T>(kind: CacheKind, key: string): { at: number; value: T } | null {
    const name = WebCache.fileName(kind, key), hash = WebCache.hash(kind, key);
    const held = this.memory.get(name);
    if (held && held.hash === hash) return { at: held.at, value: held.value as T };
    if (this.dir === null) return null;
    try {
      const file = path.join(this.dir, name);
      if (fs.statSync(file).size > MAX_FILE_BYTES) return null;
      const e = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Entry> | null;
      if (!e || e.v !== 1 || e.kind !== kind || e.hash !== hash || typeof e.at !== "number" || !Number.isFinite(e.at) || e.value === undefined) return null;
      const entry: Entry = { v: 1, kind, hash, at: e.at, value: e.value };
      this.remember(name, entry);
      return { at: entry.at, value: entry.value as T };
    } catch {
      return null;
    }
  }

  /** Keep a value, replacing whatever was there. `at` is the moment it was fetched, by the source's own clock. */
  put(kind: CacheKind, key: string, value: unknown, at: number): void {
    const name = WebCache.fileName(kind, key);
    const entry: Entry = { v: 1, kind, hash: WebCache.hash(kind, key), at, value };
    this.remember(name, entry);
    if (this.dir === null) return;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const files = this.index();
      const file = path.join(this.dir, name), temp = `${file}.${process.pid}.${++this.counter}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(entry), { flag: "wx" });
      try { fs.renameSync(temp, file); } catch (e) { fs.rmSync(temp, { force: true }); throw e; }
      // The file's own time is set to the entry's, so that "oldest" means the same thing on disk as in the entry.
      try { fs.utimesSync(file, at / 1000, at / 1000); } catch { /* the order of removal is then by the real clock */ }
      files.set(name, at);
      if (files.size > this.maxEntries) this.trim(files);
      this.problem = null;
    } catch (e) {
      this.problem = `the web cache folder could not be written (${(e as NodeJS.ErrnoException).code ?? "error"}); pages are kept in memory only`;
    }
  }

  private index(): Map<string, number> {
    if (this.files) return this.files;
    const files = new Map<string, number>();
    for (const name of fs.readdirSync(this.dir!)) {
      try {
        const full = path.join(this.dir!, name);
        if (OURS.test(name)) files.set(name, fs.statSync(full).mtimeMs);
        // A half-written file left by a run that stopped. Ten minutes is far longer than any write takes.
        else if (OUR_TEMP.test(name) && Date.now() - fs.statSync(full).mtimeMs > 600_000) fs.rmSync(full, { force: true });
      } catch { /* gone or unreadable: not counted */ }
    }
    this.files = files;
    return files;
  }

  /** Remove the oldest entries until a tenth of the room is free again. */
  private trim(files: Map<string, number>): void {
    const keep = Math.max(1, Math.floor(this.maxEntries * 0.9));
    const oldestFirst = [...files.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
    for (const [name] of oldestFirst.slice(0, Math.max(0, files.size - keep))) {
      try { fs.rmSync(path.join(this.dir!, name), { force: true }); } catch { /* tried */ }
      files.delete(name);
      this.memory.delete(name);
    }
  }
}

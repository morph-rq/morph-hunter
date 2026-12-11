// A fixed set of documents that can be searched: the demo corpus, a benchmark world, or a folder of the
// person's own files. Search is BM25; nothing is fetched from anywhere.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Doc, SearchSource } from "./types.ts";
import { Bm25 } from "./text.ts";

export class CorpusSource implements SearchSource {
  readonly name: string;
  readonly docs: Doc[];
  private readonly index: Bm25<Doc>;

  constructor(name: string, docs: Doc[]) {
    this.name = name;
    this.docs = docs;
    this.index = new Bm25(docs, (d) => `${d.title} ${d.title} ${d.text}`);
  }

  /** Under `asOf`, a document with no date is left out: nothing shows it existed then. */
  search(query: string, options: { asOf?: string; limit?: number } = {}): Promise<Doc[]> {
    const { asOf, limit = 5 } = options;
    const keep = (d: Doc): boolean => asOf === undefined || (d.publishedAt !== undefined && d.publishedAt <= asOf);
    return Promise.resolve(this.index.search(query, limit, keep).map((r) => r.item));
  }

  /** The documents that announce a development, as a monitoring feed would deliver them. */
  feed(options: { asOf?: string } = {}): Promise<Doc[]> {
    const { asOf } = options;
    return Promise.resolve(this.docs.filter((d) => (d.signals?.length ?? 0) > 0 && (asOf === undefined || (d.publishedAt !== undefined && d.publishedAt <= asOf))));
  }
}

function isDoc(x: unknown): x is Doc {
  const d = x as Record<string, unknown>;
  return !!d && typeof d.id === "string" && typeof d.title === "string" && typeof d.text === "string" && typeof d.origin === "string" && typeof d.kind === "string";
}

/** Read every `.json` file of a folder as a document or a list of documents. Anything else in a file is an error. */
export function loadCorpus(dir: string): Doc[] {
  const out: Doc[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(".json")) continue;
    const parsed: unknown = JSON.parse(readFileSync(join(dir, name), "utf8"));
    for (const d of Array.isArray(parsed) ? parsed : [parsed]) {
      if (!isDoc(d)) throw new Error(`${name}: not a document (needs id, title, text, origin, kind)`);
      out.push(d);
    }
  }
  return out;
}

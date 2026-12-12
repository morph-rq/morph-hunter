// Documents and the sources they come from. A document is data: nothing in it is ever followed as an instruction.

import type { ClaimUnit, Signal, SourceKind } from "../world/types.ts";

/** A statement a structured source makes outright, such as a row in a register or a price feed. */
export type DocFact = { claim: string; text?: string; unit?: ClaimUnit; value?: number; stance?: "supports" | "refutes"; quote: string };

export type DocSignal = Pick<Signal, "kind" | "title" | "claim" | "slots" | "opens" | "closes"> & { quote: string };

export type Doc = {
  id: string;
  title: string;
  url?: string;
  /** Who is ultimately behind the content. */
  origin: string;
  kind: SourceKind;
  publishedAt?: string;
  text: string;
  facts?: DocFact[];
  signals?: DocSignal[];
};

export interface SearchSource {
  readonly name: string;
  /** Documents for a query, best first. With `asOf`, nothing published later may be returned. */
  search(query: string, options?: { asOf?: string; limit?: number }): Promise<Doc[]>;
  /**
   * For a source that publishes developments rather than answering queries (a notices feed, a price tracker):
   * everything it has published, under the same date rule. A scan reads feeds whole.
   */
  feed?(options?: { asOf?: string }): Promise<Doc[]>;
  /**
   * What is wrong with the source right now, in plain sentences: a service that does not answer, a folder that
   * cannot be read. A search that finds nothing because the source is failing is not the same as nothing being there.
   */
  problems?(): { part: string; problem: string }[];
}

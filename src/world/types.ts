// The economic world model's records. See docs/adr/0005-world-model.md.

export type SourceKind =
  | "official"      // statistics offices, regulators, registries
  | "market"        // live listings, price pages, order books
  | "research"      // papers, studies
  | "press"         // news and trade press
  | "community"     // forums, reviews, social posts
  | "promotional"   // someone selling the thing the claim is about
  | "user"          // the person told us
  | "experiment"    // a measured result of a test the person ran
  | "unknown";

export type Source = {
  id: string;
  title: string;
  url?: string;
  /** Who is ultimately behind the content. Sources that copy one another share an origin and count once. */
  origin: string;
  kind: SourceKind;
  publishedAt?: string;
  retrievedAt: string;
  /** Hash of the text the quotes were checked against. */
  contentHash?: string;
};

export type Evidence = {
  sourceId: string;
  /** The words in the source that carry the claim. Checked by the host to be in the source text. */
  quote: string;
  /** For numeric claims, the value the quote states. */
  value?: number;
  stance: "supports" | "refutes";
  /** True when the host found the quote (and the number) in the source text itself. */
  verified: boolean;
  recordedAt: string;
};

/** What kind of statement a claim is. Reports never blur these. */
export type ClaimStatus = "observation" | "causal" | "assumption" | "speculation";

export type ClaimUnit = "money" | "percent" | "count" | "hours" | "months" | "boolean" | "other";

export type Claim = {
  key: string;
  text: string;
  status: ClaimStatus;
  unit: ClaimUnit;
  /** Days after which a report of this value is half as informative. Prices move; laws mostly do not. */
  halfLifeDays?: number;
  evidence: Evidence[];
  recordedAt: string;
  retractedAt?: string;
};

export type CausalLink = {
  from: string;
  to: string;
  /** +1: more of `from` means more of `to`. −1: less. */
  sign: 1 | -1;
  /** A hypothesis until evidence for the link itself has been recorded. */
  status: "hypothesis" | "observed";
  basis?: string;
  note?: string;
};

export type Estimate = {
  median: number;
  p10: number;
  p90: number;
  /** Independent origins behind it. */
  origins: number;
  sources: number;
  /** How much reports disagree beyond their own stated uncertainty; 1 means as expected. */
  disagreement: number;
  /**
   * True when the lowest and the highest of the reports pooled here lie further apart than their own uncertainty
   * explains: the test `contradictions` uses, on the figures the estimate is made of.
   */
  contradicted: boolean;
  newest: string;
  stale: boolean;
  /**
   * Origins that gave a figure and were left out because a better source gave one too: sources less reliable than
   * a coin flip, which today means pages recognised as a seller's. They are no part of the figures above.
   */
  leftOut: number;
};

export type Contradiction = {
  key: string;
  text: string;
  kind: "boolean" | "numeric";
  detail: string;
  sides: { stance: string; origins: string[]; sourceIds: string[] }[];
};

/**
 * A development that may open or close opportunities: a rule, a technology, a price in a market. A signal is
 * only as believable as the claim behind it; discovery reads signals, verification reads the claim.
 */
export type Signal = {
  id: string;
  kind: "regulation" | "technology" | "price" | "demand";
  title: string;
  /** The claim that carries the signal's evidence: boolean for a rule or technology, money for a price. */
  claim: string;
  /** What the signal is about, in the words a template needs: who is affected, which good, which market. */
  slots: Record<string, string | number>;
  opens?: string;
  closes?: string;
  sourceId: string;
  at: string;
};
